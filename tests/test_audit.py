"""Tests ajoutés après la revue externe (décembre 2026)."""

import json
from dataclasses import replace

import numpy as np
import pytest

from tresorerie_btc import interface
from tresorerie_btc.amf import exigence, fonds_propres_minimum
from tresorerie_btc.analyses import (comparer_politiques, decomposition_couverture, journal_exercices,
                                     optimiser_couverture, stress_inverse)
from tresorerie_btc.options import Couverture
from tresorerie_btc.simulation import Parametres, mois_necessaires, simuler, situation_initiale
from tresorerie_btc.stress import matrice_sensibilite, scenarios_stress, trajectoire_choc

# Exemple de l'interface : 40 BTC (25 à 60 000 €, 15 à 110 000 €), cours 42 844 €.
EXEMPLE = dict(lots=[(25.0, 60_000.0), (15.0, 110_000.0)], tresorerie_eur=600_000.0, capitaux_propres=2_500_000.0,
               frais_generaux=1_600_000.0, encours_geres=400_000_000.0, resultat_hors_btc=300_000.0)
COURS = 42_844.0


# ------------------------------------------------------------ point 1 : AMF ----

@pytest.mark.parametrize("statut, article", [("FIA", "317-2"), ("OPCVM", "321-10"), ("FIA_OPCVM", "321-10")])
def test_minimum_4_milliards(statut, article):
    # 125 000 + 0,02 % × (4 Md€ − 250 M€) = 875 000 € > 1,6 M€ / 4 = 400 000 €
    e = exigence(statut, 1_600_000, 4_000_000_000)
    assert e["complement_encours"] == pytest.approx(875_000)
    assert e["quart_frais_generaux"] == pytest.approx(400_000)
    assert e["minimum"] == pytest.approx(875_000)
    assert e["article_minimum"] == article


def test_minimum_exemple_400_millions():
    # 125 000 + 0,02 % × 150 M€ = 155 000 € < 400 000 € : le quart des frais généraux l'emporte.
    assert fonds_propres_minimum(1_600_000, 400_000_000) == pytest.approx(400_000)


def test_minimum_petite_sgp_et_plafond():
    assert fonds_propres_minimum(200_000, 100_000_000) == pytest.approx(125_000)
    assert fonds_propres_minimum(0, 100_000_000_000) == pytest.approx(10_000_000)      # plafond du 1°
    assert fonds_propres_minimum(60_000_000, 100_000_000_000) == pytest.approx(15_000_000)  # le 2° n'est pas plafonné


# ----------------------------------------------- point 4 : RC professionnelle ----

def test_rc_pro_supplement_distinct_du_minimum():
    sans = exigence("FIA", 1_600_000, 4_000_000_000, encours_fia=3_000_000_000, assurance_rc_pro=False)
    avec = exigence("FIA", 1_600_000, 4_000_000_000, encours_fia=3_000_000_000, assurance_rc_pro=True)
    assert sans["minimum_base"] == avec["minimum_base"] == pytest.approx(875_000)
    assert sans["supplement_rc_pro"] == pytest.approx(300_000)          # 0,01 % de 3 Md€
    assert sans["minimum"] == pytest.approx(1_175_000)
    assert avec["supplement_rc_pro"] == 0
    assert exigence("OPCVM", 1_600_000, 4e9, 3e9, False)["supplement_rc_pro"] == 0     # pas de FIA


# ------------------------------------------- point 2 : données initiales ----

def test_situation_initiale_identique_partout():
    p = Parametres(**EXEMPLE)
    init = situation_initiale(p, COURS)
    assert init["valeur_btc"] == pytest.approx(40 * COURS)
    assert init["valeur_portefeuille"] == pytest.approx(40 * COURS + 600_000)
    m = matrice_sensibilite(p, COURS, [0.5], [0.0])
    assert m["tresorerie_totale"] == pytest.approx(init["valeur_portefeuille"])
    st = json.loads(interface.stress(json.dumps(dict(_params_json(), choc_personnalise=0.0,
                                                     couverture={"strategie": "aucune"}))))
    assert st["initial"]["valeur_portefeuille"] == pytest.approx(init["valeur_portefeuille"])
    # Sans choc, l'écart entre ouverture et clôture vient du seul résultat hors bitcoin encaissé.
    sans_choc = st["scenarios"]["personnalise"]
    assert sans_choc["valeur_portefeuille"] - init["valeur_portefeuille"] == pytest.approx(300_000)


def test_provision_ouverture_pas_comptee_deux_fois():
    p = Parametres(**EXEMPLE)
    init = situation_initiale(p, COURS)
    assert init["provision"] == pytest.approx(3_150_000 - 40 * COURS)
    cours = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    r = simuler(p, cours)
    assert r["variation_provision"][0, 0] == pytest.approx(0.0)                  # cours inchangé : pas de dotation
    assert r["resultat_btc"][0, 0] == pytest.approx(0.0)
    ancien = simuler(replace(p, provision_ouverture=False), cours)               # provision pas encore constatée
    assert ancien["variation_provision"][0, 0] == pytest.approx(init["provision"])


# ------------------------------------------------- point 3 : journal ----

@pytest.mark.parametrize("choc", [-0.6, 0.0, 0.8, 3.0])
@pytest.mark.parametrize("strategie, reglement, compta", [
    ("aucune", "especes", False), ("collar", "especes", False), ("collar", "livraison", False),
    ("puts", "especes", True), ("calls", "especes", True)])
def test_journal_equilibre_et_coherent(choc, strategie, reglement, compta):
    p = Parametres(**EXEMPLE, couverture=Couverture(strategie, 0.5, 0.8, 1.3, 0.55, 0.02, 0.0025, 0.1),
                   reglement_options=reglement, comptabilite_couverture=compta, tresorerie_minimum=50_000,
                   vente_volontaire=0.1)
    chemin = trajectoire_choc(COURS, choc, mois_necessaires(p))[None, :]
    j = journal_exercices(p, chemin)
    for ex in j["exercices"]:
        c = ex["controles"]
        assert c["equilibre"], c
        assert c["solde_522_ok"], c
        assert c["resultat_ok"], c
        assert c["compte_4752"] * c["compte_4742"] == 0          # jamais les deux à la fois
        assert c["provision"] >= 0


# ------------------------------------------------- point 5 : options ----

def test_payoffs_a_l_echeance():
    s0 = np.array([100.0] * 5)
    s1 = np.array([50.0, 80.0, 100.0, 130.0, 200.0])
    puts = Couverture("puts", k_put=0.8).flux_echeance(s0, s1)
    calls = Couverture("calls", k_call=1.3).flux_echeance(s0, s1)
    collar = Couverture("collar", k_put=0.8, k_call=1.3).flux_echeance(s0, s1)
    assert puts.tolist() == [30.0, 0.0, 0.0, 0.0, 0.0]
    assert calls.tolist() == [0.0, 0.0, 0.0, 0.0, -70.0]
    assert collar.tolist() == (puts + calls).tolist()
    # bitcoin + collar : valeur bornée entre 80 et 130
    assert (s1 + collar).tolist() == [80.0, 80.0, 100.0, 130.0, 130.0]


def test_collar_especes_explique_par_la_hausse():
    """Le collar réglé en euros fait payer la hausse au-dessus du call alors que le gain
    latent du bitcoin reste au 4752 (hors résultat) : la marge baisse quand le cours monte."""
    p = Parametres(**EXEMPLE, couverture=Couverture("collar", 0.5, 0.8, 1.3, 0.55, 0.02))
    chemin = trajectoire_choc(COURS, 2.0, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    sans = simuler(replace(p, couverture=Couverture("aucune")), chemin)
    assert r["flux_options"][0, 0] == pytest.approx(-20 * (3.0 - 1.3) * COURS)
    assert r["compte_4752"][0, 0] > 0
    assert r["marge_reglementaire"][0, 0] < sans["marge_reglementaire"][0, 0]
    d = decomposition_couverture(r, 1.0)
    assert d["pires"]["reglements_euros"] == pytest.approx(r["flux_options"][0, 0])


def test_livraison_pas_une_vente_forcee():
    p = Parametres(**EXEMPLE, couverture=Couverture("calls", 0.5, 0.8, 1.3, 0.55, 0.02),
                   reglement_options="livraison")
    chemin = trajectoire_choc(COURS, 2.0, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    assert r["btc_livres_total"][0] == pytest.approx(20.0)
    assert r["ventes_reglement_options"][0] == 0
    assert r["mois_vente_forcee"][0] == -1
    assert r["livraisons_options"][0] == pytest.approx(20 * 1.3 * COURS * (1 - p.frais_cession))
    # La livraison réalise la plus ou moins-value au prix d'exercice : la marge ne s'effondre plus.
    especes = simuler(replace(p, reglement_options="especes"), chemin)
    assert r["marge_reglementaire"][0, 0] > especes["marge_reglementaire"][0, 0]


def test_motifs_de_vente_separes():
    p = Parametres(**dict(EXEMPLE, tresorerie_eur=0.0), couverture=Couverture("collar", 0.5, 0.8, 1.3, 0.55, 0.02, 0.01, 0.2))
    chemin = trajectoire_choc(COURS, 2.0, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    assert r["ventes_collateral"][0] > 0
    assert r["ventes_reglement_options"][0] > 0
    assert r["ventes_options"][0] == pytest.approx(r["ventes_primes_options"][0] + r["ventes_collateral"][0]
                                                   + r["ventes_reglement_options"][0])


# -------------------------------------------- point 7 : stress inversé ----

def test_stress_inverse_sans_franchissement():
    # Exemple : la perte latente d'ouverture est déjà provisionnée ; même -99 % laisse ~1 M€ de fonds propres.
    inv = stress_inverse(Parametres(**EXEMPLE), COURS)
    assert inv["seuils"]["minimum"]["baisse"] is None


def test_stress_inverse_coherent_avec_les_stress():
    p = Parametres(**dict(EXEMPLE, capitaux_propres=1_500_000.0))
    inv = stress_inverse(p, COURS)
    c = inv["seuils"]["minimum"]["baisse"]["choc"]
    st = scenarios_stress(p, COURS, {"avant": c + 0.005, "apres": c - 0.005})
    assert st["avant"]["marge_reglementaire"] >= 0
    assert st["apres"]["marge_reglementaire"] < 0
    assert inv["seuils"]["minimum"]["hausse"] is None                # sans option, la hausse ne fait rien perdre


def test_stress_inverse_collar_franchit_en_hausse():
    p = Parametres(**dict(EXEMPLE, capitaux_propres=1_500_000.0), couverture=Couverture("collar", 1.0, 0.8, 1.3, 0.55, 0.02))
    inv = stress_inverse(p, COURS)
    assert inv["seuils"]["minimum"]["hausse"] is not None


# ------------------------------------------ points 8 et 9 : grilles ----

def _trajectoires(n=400):
    rng = np.random.default_rng(3)
    r = rng.normal(0, 0.18, (n, 41))
    return COURS * np.exp(np.concatenate([np.zeros((n, 1)), np.cumsum(r, axis=1)], axis=1))


def test_optimisation_respecte_la_contrainte():
    p = Parametres(**EXEMPLE)
    o = optimiser_couverture(p, _trajectoires(), "proba_sous_minimum", 0.15)
    if o["meilleure"]:
        assert o["meilleure"]["proba_sous_minimum"] <= 0.15
        assert all(l["cout_economique"] >= o["meilleure"]["cout_economique"] for l in o["admissibles"])
    d = optimiser_couverture(p, _trajectoires(), "proba_sous_minimum", 1.0, critere_cout="decaisse")
    assert d["meilleure"]["cout_annuel"] == min(l["cout_annuel"] for l in d["admissibles"])
    risques = [l["proba_sous_minimum"] for l in o["frontiere"]]
    assert risques == sorted(risques, reverse=True)


def test_politiques_memes_trajectoires():
    p = Parametres(**EXEMPLE)
    pol = comparer_politiques(p, _trajectoires())
    noms = [l["nom"] for l in pol["politiques"]]
    assert noms[0] == "actuelle" and "0 %" in noms
    zero = pol["politiques"][noms.index("0 %")]
    # 0 % de bitcoin : seul le paiement de l'IS fait baisser la valeur totale en cours d'année.
    assert zero["proba_vente_forcee"] == 0 and zero["drawdown_p95"] < 0.05
    risques = [l["drawdown_p95"] for l in pol["politiques"][1:]]
    assert risques == sorted(risques)


def _params_json():
    return {"lots": [[25, 60_000], [15, 110_000]], "tresorerie_eur": 600_000, "capitaux_propres": 2_500_000,
            "frais_generaux": 1_600_000, "encours_geres": 400_000_000, "resultat_hors_btc": 300_000,
            "cours_depart": COURS, "scenario": {"modele": "sauts", "n_trajectoires": 300, "graine": 1},
            "couverture": {"strategie": "collar", "part": 0.5}}


def test_points_d_entree_json():
    d = json.dumps(_params_json())
    assert json.loads(interface.journal(d))["exercices"][0]["controles"]["equilibre"]
    assert "seuils" in json.loads(interface.inverse(d))
    assert json.loads(interface.optimiser(d))["n_candidats"] == 61
    assert len(json.loads(interface.politiques(d))["politiques"]) == 8
    out = json.loads(interface.lancer(d))
    assert "decomposition" in out["protections"]["collar"]
    assert out["situation_initiale"]["quantite"] == 40


# ------------------------------------------------- dernière passe d'audit ----

def test_lecture_b_base_ouverture_valeur_venale():
    p = Parametres(**EXEMPLE, lecture_fiscale="B")
    chemin = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    # Cours inchangé : variation imposable du bitcoin nulle, seul le résultat hors bitcoin est imposé.
    assert r["resultat_fiscal"][0, 0] == pytest.approx(300_000)
    transition = simuler(replace(p, base_fiscale_b_ouverture="cout"), chemin)
    assert transition["resultat_fiscal"][0, 0] == pytest.approx(300_000 + 40 * COURS - 3_150_000)


def test_couverture_seule_la_jambe_put_reduit_la_provision():
    cv = Couverture("puts", 0.5, 0.8, 1.3, 0.55, 0.02)
    p = Parametres(**EXEMPLE, couverture=cv, comptabilite_couverture=True, provision_ouverture=False)
    chemin = trajectoire_choc(COURS, -0.6, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    perte = 3_150_000 - 40 * COURS * 0.4
    gain_put = 20 * (0.8 - 0.4) * COURS - cv.prime_put_relative() * 20 * COURS
    assert r["provision"][0, 0] == pytest.approx(perte - min(gain_put, 0.5 * perte))
    # Efficacité de 50 % : la moitié du résultat du put va directement en résultat.
    demi = simuler(replace(p, efficacite_couverture=0.5), chemin)
    assert demi["provision"][0, 0] == pytest.approx(perte - 0.5 * gain_put)
    assert demi["options_en_resultat"][0, 0] == pytest.approx(0.5 * gain_put)


def test_perte_differee_du_call_couverte_par_le_gain_latent():
    # Collar payé (pas de prime nette encaissée) : le call fait partie de la relation de couverture.
    cv = Couverture("collar", 1.0, 0.9, 1.3, 0.55, 0.02)
    assert cv.prime_nette_relative() >= 0 and cv.call_designable()
    p = Parametres(**dict(EXEMPLE, lots=[(40.0, COURS)]), couverture=cv, comptabilite_couverture=True)
    chemin = trajectoire_choc(COURS, 1.0, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    assert r["couverture_differee"][0, 0] < 0
    assert r["provision"][0, 0] == 0          # perte du call couverte par le gain latent du bitcoin couvert


def test_seuil_130_avec_autres_actifs_eligibles():
    p = Parametres(**dict(EXEMPLE, tresorerie_eur=0.0, resultat_hors_btc=0.0))
    chemin = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    assert simuler(p, chemin)["sous_seuil_liquide"][0, 0]
    assert not simuler(replace(p, autres_actifs_eligibles=600_000), chemin)["sous_seuil_liquide"][0, 0]


def test_conversion_et_profil_de_flux():
    p = Parametres(**EXEMPLE)
    chemin = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    plein = simuler(p, chemin)["tresorerie"][0, 0]
    moitie = simuler(replace(p, conversion_tresorerie=0.5), chemin)
    assert plein - moitie["tresorerie"][0, 0] == pytest.approx(150_000)
    assert moitie["resultat_comptable_av_is"][0, 0] == pytest.approx(300_000)     # le résultat comptable ne change pas
    annuel = simuler(replace(p, profil_flux="annuel"), chemin)
    assert annuel["tresorerie"][0, 0] == pytest.approx(plein)
    assert annuel["tresorerie_mensuelle"][0, 6] == pytest.approx(600_000)


def test_krach_avec_reprise_vend_plus_que_la_baisse_lineaire():
    # Pertes d'exploitation mensuelles : la trésorerie s'épuise pendant le creux du krach.
    p = Parametres(**dict(EXEMPLE, tresorerie_eur=50_000.0, resultat_hors_btc=-600_000.0))
    st = scenarios_stress(p, COURS, {"lineaire": -0.35, "krach": ((3, -0.70), (12, -0.35))})
    assert st["krach"]["choc"] == pytest.approx(-0.35) and st["krach"]["creux"] == pytest.approx(-0.70)
    assert st["krach"]["cours_final"] == pytest.approx(st["lineaire"]["cours_final"])
    assert st["krach"]["btc_vendus"] > st["lineaire"]["btc_vendus"]
    assert st["krach"]["marge_reglementaire"] < st["lineaire"]["marge_reglementaire"]


def test_apercu_coherent_avec_le_calcul_complet():
    d = _params_json()
    d["couverture"] = {"strategie": "aucune"}
    d["choc_direct"] = -0.4
    a = json.loads(interface.apercu(json.dumps(d)))
    assert a["n_trajectoires"] == 300
    assert a["minimum_amf"] == pytest.approx(400_000)
    p = Parametres(**EXEMPLE)
    direct = scenarios_stress(p, COURS, {"x": -0.4})["x"]
    assert a["stress"]["direct"]["marge_reglementaire"] == pytest.approx(direct["marge_reglementaire"])
    assert a["inverse"]["minimum"]["baisse"] is None
    assert len(a["fonds_propres"]["50"]) == 4


# ------------------------------------------------- revenus liés au bitcoin ----

def test_revenus_lies_au_bitcoin_cours_constant():
    p = Parametres(**EXEMPLE, part_revenus_btc=0.6)
    chemin = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    assert simuler(p, chemin)["resultat_hors_btc"][0, 0] == pytest.approx(300_000)


def test_revenus_lies_au_bitcoin_baisse():
    p = Parametres(**EXEMPLE, part_revenus_btc=0.6)
    chemin = trajectoire_choc(COURS, -0.5, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    revenus = 300_000 + 1_600_000
    indice_moyen = 1 - 0.5 * np.mean(np.arange(1, 13) / 12)        # baisse linéaire sur 12 mois
    attendu = revenus * (0.4 + 0.6 * indice_moyen) - 1_600_000
    assert r["resultat_hors_btc"][0, 0] == pytest.approx(attendu)
    sans = simuler(replace(p, part_revenus_btc=0.0), chemin)
    assert r["marge_reglementaire"][0, 0] < sans["marge_reglementaire"][0, 0]
    # la trésorerie encaisse ce résultat (conversion 100 %, mensuel)
    assert r["tresorerie"][0, 0] - sans["tresorerie"][0, 0] == pytest.approx(attendu - 300_000)


def test_double_peine_rapproche_le_seuil():
    p = Parametres(**dict(EXEMPLE, capitaux_propres=1_300_000.0))
    lie = stress_inverse(replace(p, part_revenus_btc=0.6), COURS)["seuils"]["minimum"]["baisse"]
    seul = stress_inverse(p, COURS)["seuils"]["minimum"]["baisse"]
    assert lie is not None and (seul is None or lie["choc"] > seul["choc"])


def test_profil_trimestriel_encaisse_le_cumul():
    p = Parametres(**EXEMPLE, part_revenus_btc=0.5, profil_flux="trimestriel")
    chemin = trajectoire_choc(COURS, -0.3, mois_necessaires(p))[None, :]
    r = simuler(p, chemin)
    mensuel = simuler(replace(p, profil_flux="mensuel"), chemin)
    assert r["tresorerie"][0, 0] == pytest.approx(mensuel["tresorerie"][0, 0])


def test_politiques_sans_nan_si_patrimoine_negatif():
    """Une trajectoire qui finit à découvert donne -100 %, pas NaN (JSON invalide côté navigateur)."""
    import json
    from tresorerie_btc import interface
    d = {"lots": [[25, 60000], [15, 110000]], "tresorerie_eur": 50000, "capitaux_propres": 300000, "frais_generaux": 3000000,
         "resultat_hors_btc": -800000, "part_revenus_btc": 0.9, "encours_geres": 4e8, "cours_depart": 42844, "n_exercices": 3,
         "scenario": {"modele": "sauts", "n_trajectoires": 500, "graine": 1, "volatilite": 0.9}, "couverture": {"strategie": "aucune"}}
    texte = interface.politiques(json.dumps(d))
    assert "NaN" not in texte
    assert min(x["rendement_p5"] for x in json.loads(texte)["politiques"]) >= -1.0


# ------------------------------------------------ alerte de trésorerie ----

def _cas_trou_air():
    """Cas synthétique : trésorerie 150 k€, plancher 100 k€, 60 % des revenus liés au cours ;
    -75 % en 4 mois puis +10 % à la clôture."""
    p = Parametres(**dict(EXEMPLE, capitaux_propres=1_500_000.0, tresorerie_eur=150_000.0, n_exercices=1),
                   tresorerie_minimum=100_000.0, part_revenus_btc=0.6)
    chemin = trajectoire_choc(COURS, ((4, -0.75), (12, 0.10)), mois_necessaires(p))[None, :]
    return p, simuler(p, chemin)


def test_trou_air_au_dessus_du_minimum_mais_vente_forcee():
    p, r = _cas_trou_air()
    assert r["marge_reglementaire"][0, 0] > 0                      # clôture au-dessus du minimum AMF
    assert r["mois_vente_forcee"][0] == 4                         # trésorerie au plancher en avril
    assert r["btc_vendus_force"][0] > 0


def test_alerte_avant_la_vente_forcee():
    p, r = _cas_trou_air()
    alerte, vente = r["mois_alerte_tresorerie"][0], r["mois_vente_forcee"][0]
    assert 0 < alerte < vente
    tm = r["tresorerie_mensuelle"][0]
    # règle de l'alerte, recalculée à la main : projection à 3 mois au rythme du dernier mois
    assert tm[alerte] + 3 * (tm[alerte] - tm[alerte - 1]) < p.tresorerie_minimum
    for t in range(1, alerte):
        assert tm[t] + 3 * min(tm[t] - tm[t - 1], 0) >= p.tresorerie_minimum


def test_pas_d_alerte_si_tresorerie_stable():
    p = Parametres(**dict(EXEMPLE, n_exercices=1))
    chemin = trajectoire_choc(COURS, 0.0, mois_necessaires(p))[None, :]
    assert simuler(p, chemin)["mois_alerte_tresorerie"][0] == -1
