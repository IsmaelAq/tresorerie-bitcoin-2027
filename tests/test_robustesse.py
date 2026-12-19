"""Cas limites, cohérence comptable et de trésorerie, statuts AMF, stress et sensibilité."""

import json
from dataclasses import replace

import numpy as np
import pytest

from tresorerie_btc import (Couverture, Parametres, Registre, exigence, interface, matrice_sensibilite,
                            mois_necessaires, modele_sauts, scenarios_stress, simuler, trajectoires)
from tresorerie_btc.fiscal import impot_societes

from test_simulation import chemin


# --- Variations de cours -----------------------------------------------------------

@pytest.mark.parametrize("variation", [0.5, -0.5, -0.8])
def test_variations_de_cours_lecture_A(variation):
    p = Parametres()
    s1 = 85_000 * (1 + variation)
    res = simuler(p, chemin(85_000, s1, s1, s1, p=p))
    vv = 40 * s1
    assert res["valeur_venale"][0, 0] == pytest.approx(vv)
    assert res["valeur_venale"][0, 0] == pytest.approx(res["quantite"][0, 0] * res["cours"][0, 0])
    ecart = vv - 40 * 85_000
    assert res["compte_4752"][0, 0] == pytest.approx(max(ecart, 0))
    assert res["compte_4742"][0, 0] == pytest.approx(max(-ecart, 0))
    assert res["provision"][0, 0] == pytest.approx(max(-ecart, 0))
    assert res["resultat_btc"][0, 0] == pytest.approx(min(ecart, 0))


def test_vente_partielle_et_totale():
    for part in (0.5, 1.0):
        p = Parametres(vente_volontaire=part, frais_cession=0.0)
        res = simuler(p, chemin(85_000, 100_000, 100_000, 100_000, p=p))
        assert res["quantite"][0, 0] == pytest.approx(40 * (1 - part))
        assert res["resultat_cession"][0, 0] == pytest.approx(40 * part * 15_000)
        assert res["ventes_volontaires"][0] > 0
        assert res["mois_vente_forcee"][0] == -1          # une vente volontaire n'est pas une vente forcée
    assert res["valeur_venale"][0, 0] == 0
    assert res["provision"][0, 0] == 0


def test_sans_tresorerie_les_ventes_sont_necessaires():
    p = Parametres(tresorerie_eur=0.0, resultat_hors_btc=-120_000.0, frais_cession=0.0, n_exercices=1)
    res = simuler(p, chemin(85_000, 85_000, 85_000, p=p))
    assert res["mois_vente_forcee"][0] == 1               # le premier mois déjà
    assert res["ventes_exploitation"][0] == pytest.approx(10_000 * mois_necessaires(p))  # 17 mois de pertes
    assert res["tresorerie_libre"][0, 0] >= -1e-6


def test_defaut_si_bitcoin_epuise():
    p = Parametres(lots=[(0.01, 85_000.0)], tresorerie_eur=0.0, resultat_hors_btc=-1_200_000.0, n_exercices=1)
    res = simuler(p, chemin(85_000, 85_000, 85_000, p=p))
    assert res["defaut_tresorerie"][0]
    assert res["quantite"][0, 0] == pytest.approx(0)


def test_flux_de_tresorerie_coherents():
    p = Parametres(frais_cession=0.0, n_exercices=2)
    res = simuler(p, chemin(85_000, 60_000, 120_000, p=p))
    m = mois_necessaires(p)
    attendu = p.tresorerie_eur + m * p.resultat_hors_btc / 12 - res["impot_decaisse"].sum()
    assert res["tresorerie_mensuelle"][0, -1] == pytest.approx(attendu)


def test_pas_de_quantite_ni_provision_negative():
    p = Parametres(lecture_fiscale="B", tresorerie_eur=0.0)
    cours = trajectoires(85_000, modele_sauts(500, mois_necessaires(p), graine=4))
    res = simuler(p, cours)
    assert (res["quantite"] >= -1e-9).all()
    assert (res["provision"] >= -1e-9).all()
    assert (res["impot"] >= 0).all()


def test_meme_graine_meme_resultat():
    p = Parametres()
    a = simuler(p, trajectoires(85_000, modele_sauts(300, mois_necessaires(p), graine=9)))
    b = simuler(p, trajectoires(85_000, modele_sauts(300, mois_necessaires(p), graine=9)))
    assert np.array_equal(a["capitaux_propres"], b["capitaux_propres"])


def test_lecture_fiscale_change_l_impot_pas_la_comptabilite():
    pa, pb = Parametres(lecture_fiscale="A"), Parametres(lecture_fiscale="B")
    c = chemin(85_000, 120_000, 120_000, 120_000, p=pa)
    ra, rb = simuler(pa, c), simuler(pb, c)
    assert np.allclose(ra["resultat_comptable_av_is"], rb["resultat_comptable_av_is"])
    assert rb["impot"][0, 0] > ra["impot"][0, 0]
    assert rb["reintegrations"][0, 0] == pytest.approx(40 * 35_000)


# --- Options ------------------------------------------------------------------------

def test_option_dans_et_hors_de_la_monnaie():
    cv = Couverture("puts", part=1.0, k_put=0.8)
    p = Parametres(couverture=cv)
    prime = cv.prime_nette_relative() * 85_000 * 40
    dedans = simuler(p, chemin(85_000, 40_000, 40_000, 40_000, p=p))
    dehors = simuler(p, chemin(85_000, 100_000, 100_000, 100_000, p=p))
    assert dedans["resultat_options"][0, 0] == pytest.approx(40 * (68_000 - 40_000) - prime)
    assert dehors["resultat_options"][0, 0] == pytest.approx(-prime)


def test_frais_et_collateral_des_options():
    cv = Couverture("calls", part=1.0, k_call=1.3, frais_transaction=0.01, collateral=0.2)
    p = Parametres(couverture=cv, tresorerie_eur=10_000_000.0)
    res = simuler(p, chemin(85_000, 85_000, 85_000, 85_000, p=p))
    assert res["frais_options"][0, 0] == pytest.approx(0.01 * 40 * 85_000)
    assert res["collateral"][0, 0] == pytest.approx(0.2 * 40 * 85_000)
    assert res["tresorerie"][0, 0] - res["tresorerie_libre"][0, 0] == pytest.approx(0.2 * 40 * 85_000)


def test_parametres_invalides():
    with pytest.raises(ValueError):
        Parametres(lots=[(-1.0, 85_000.0)])
    with pytest.raises(ValueError):
        Parametres(tresorerie_eur=-1.0)
    with pytest.raises(ValueError):
        Parametres(vente_volontaire=1.5)
    with pytest.raises(ValueError):
        Couverture("straddle")
    with pytest.raises(ValueError):
        simuler(Parametres(), np.full((1, 10), 85_000.0))


# --- Réglementation -----------------------------------------------------------------

def test_statuts_et_rc_pro():
    fia = exigence("FIA", 1_600_000, 400e6, encours_fia=300e6, assurance_rc_pro=False)
    assert fia["article_minimum"] == "317-2" and fia["article_placement"] == "317-3"
    assert fia["supplement_rc_pro"] == pytest.approx(30_000)
    assert fia["minimum"] == pytest.approx(430_000)
    opcvm = exigence("OPCVM", 1_600_000, 400e6, encours_fia=300e6, assurance_rc_pro=False)
    assert opcvm["article_minimum"] == "321-10" and opcvm["supplement_rc_pro"] == 0
    with pytest.raises(ValueError):
        exigence("BANQUE", 1, 1)


def test_frais_generaux_et_deductions_changent_la_marge():
    p = Parametres()
    c = chemin(85_000, 85_000, 85_000, 85_000, p=p)
    base = simuler(p, c)["marge_reglementaire"][0, 0]
    plus_de_frais = simuler(replace(p, frais_generaux=3_200_000.0), c)["marge_reglementaire"][0, 0]
    deductions = simuler(replace(p, deductions_prudentielles=100_000.0), c)["marge_reglementaire"][0, 0]
    assert base - plus_de_frais == pytest.approx(400_000)
    assert base - deductions == pytest.approx(100_000)


def test_contribution_sociale():
    assert impot_societes(4_000_000, contribution_sociale=True) == pytest.approx(1_000_000 + 0.033 * 237_000)
    assert impot_societes(100_000, contribution_sociale=True) == pytest.approx(25_000)


# --- Stress et sensibilité -----------------------------------------------------------

def test_stress_coherent_avec_simulation():
    p = Parametres()
    st = scenarios_stress(p, 85_000, {"baisse": -0.6})
    b = st["baisse"]
    assert b["cours_final"] == pytest.approx(34_000)
    assert b["provision"] == pytest.approx(40 * 51_000)
    assert b["marge_reglementaire"] == pytest.approx(b["fonds_propres_reglementaires"] - 400_000)


def test_matrice_sensibilite_monotone_en_baisse():
    p = Parametres()
    m = matrice_sensibilite(p, 85_000, [0.2, 0.5, 0.8], [-0.8, -0.4, 0.0])
    marges = np.array(m["marge"])
    assert (np.diff(marges, axis=1) >= -1e-6).all()       # moins de baisse, plus de marge
    assert (np.diff(marges[:, 0]) <= 1e-6).all()          # plus d'allocation, moins de marge dans la baisse


def test_interface_deterministe():
    from test_interface import PARAMS
    j = json.dumps(PARAMS)
    assert interface.lancer(j) == interface.lancer(j)
    assert json.loads(interface.stress(j))["scenarios"]["extreme"]["choc"] == -0.75
    m = json.loads(interface.sensibilite(j))
    assert len(m["marge"]) == 6 and len(m["marge"][0]) == 7
