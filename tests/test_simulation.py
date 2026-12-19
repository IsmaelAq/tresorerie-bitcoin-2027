import numpy as np
import pytest

from tresorerie_btc import (Couverture, Parametres, Registre, mois_necessaires, modele_sauts,
                            reechantillonnage, simuler, synthese, trajectoires)


def chemin(*cours_clotures, mois=None, p=None):
    """Trajectoire en escalier : cours constant pendant chaque exercice, saut à la clôture."""
    p = p or Parametres()
    m = mois_necessaires(p)
    c = np.empty(m + 1)
    c[0] = cours_clotures[0]
    for t in range(1, m + 1):
        k = min((t - 1) // 12 + 1, len(cours_clotures) - 1)
        c[t] = cours_clotures[k]
    return c[None, :]


def test_cours_constant_au_cout_aucun_effet_bitcoin():
    p = Parametres()
    res = simuler(p, chemin(85_000, 85_000, 85_000, 85_000, p=p))
    assert np.allclose(res["resultat_btc"], 0)
    assert np.allclose(res["impot"], 75_000)
    assert res["capitaux_propres"][0, -1] == pytest.approx(4_500_000 + 3 * 225_000)
    assert res["mois_vente_forcee"][0] == -1


def test_hausse_lecture_A_gain_latent_non_impose():
    p = Parametres(lecture_fiscale="A")
    res = simuler(p, chemin(85_000, 120_000, 120_000, 120_000, p=p))
    assert np.allclose(res["resultat_btc"], 0)
    assert res["compte_4752"][0, 0] == pytest.approx(40 * 35_000)
    assert np.allclose(res["impot"], 75_000)


def test_hausse_lecture_B_gain_latent_impose_une_fois():
    p = Parametres(lecture_fiscale="B")
    res = simuler(p, chemin(85_000, 120_000, 120_000, 120_000, p=p))
    assert res["impot"][0, 0] == pytest.approx(0.25 * (300_000 + 40 * 35_000))
    assert res["impot"][0, 1] == pytest.approx(75_000)       # pas de nouvelle variation


def test_lecture_B_force_une_vente_si_tresorerie_courte():
    p = Parametres(lecture_fiscale="B", tresorerie_eur=100_000, contribution_sociale=False)
    res = simuler(p, chemin(85_000, 170_000, 170_000, 170_000, p=p))
    impot = 0.25 * (300_000 + 40 * 85_000)
    assert res["impot"][0, 0] == pytest.approx(impot)
    assert res["mois_vente_forcee"][0] == 17                 # solde de l'IS en mai 2028
    tresorerie_avant = 100_000 + 17 * 25_000
    besoin = impot - tresorerie_avant
    assert res["btc_vendus_force"][0] == pytest.approx(besoin / (170_000 * 0.998))
    assert synthese(res)["ventes_forcees_par_annee"] == {"2028": 1.0}


def test_baisse_provision_et_minimum_amf():
    p = Parametres(capitaux_propres=1_500_000)
    res = simuler(p, chemin(85_000, 40_000, 40_000, 40_000, p=p))
    provision = 40 * 45_000
    assert res["provision"][0, 0] == pytest.approx(provision)
    assert res["resultat_btc"][0, 0] == pytest.approx(-provision)
    # provision non déductible : l'IS reste dû sur le résultat hors bitcoin
    assert res["impot"][0, 0] == pytest.approx(75_000)
    assert res["capitaux_propres"][0, 0] == pytest.approx(1_500_000 + 300_000 - provision - 75_000)
    assert res["sous_minimum"][0, 0]


def test_provision_deductible_cree_un_deficit():
    p = Parametres(provision_deductible=True)
    res = simuler(p, chemin(85_000, 40_000, 40_000, 40_000, p=p))
    assert res["impot"][0, 0] == 0
    assert res["impot"][0, 1] == 0                           # déficit reporté de 1,5 M€


def test_fifo_vectorise_identique_au_registre():
    lots = [(10.0, 20_000.0), (10.0, 90_000.0)]
    p = Parametres(lots=lots, methode="FIFO", lecture_fiscale="B", tresorerie_eur=0.0, frais_cession=0.0,
                   resultat_hors_btc=0.0)
    res = simuler(p, chemin(60_000, 100_000, 100_000, 100_000, p=p))
    vendus = res["btc_vendus_force"][0]
    reg = Registre(methode="FIFO")
    for q, c in lots:
        reg.acheter("x", q, c)
    attendu = reg.vendre("x", vendus, 100_000)
    # le résultat de cession de l'exercice 2 vient de la vente forcée de mai
    assert res["resultat_cession"][0, 1] == pytest.approx(attendu)


def test_collar_borne_la_perte():
    sans = Parametres()
    avec = Parametres(couverture=Couverture("collar", part=1.0, k_put=0.8, k_call=1.3))
    c = chemin(85_000, 30_000, 30_000, 30_000, p=sans)
    r0, r1 = simuler(sans, c), simuler(avec, c)
    assert r1["resultat_btc"][0, 0] > r0["resultat_btc"][0, 0]
    prime = avec.couverture.prime_nette_relative() * 85_000 * 40
    assert r1["resultat_options"][0, 0] == pytest.approx(40 * (0.8 * 85_000 - 30_000) - prime)


def test_calls_couverts_encaissent_une_prime():
    p = Parametres(couverture=Couverture("calls", part=0.5, k_call=1.3))
    assert p.couverture.prime_nette_relative() < 0
    res = simuler(p, chemin(85_000, 85_000, 85_000, 85_000, p=p))
    assert np.all(res["resultat_options"] > 0)


def test_monte_carlo_bout_en_bout():
    p = Parametres()
    r = modele_sauts(2_000, mois_necessaires(p), graine=1)
    res = simuler(p, trajectoires(85_000, r))
    s = synthese(res)
    assert s["n_trajectoires"] == 2_000
    assert 0 <= s["proba_sous_minimum"] <= 1
    assert s["exercices"] == [2027, 2028, 2029]
    # lecture A, aucune cession la première année : le gain latent n'entre jamais dans le résultat
    assert (res["btc_vendus_force"] == 0).all()
    assert np.all(res["resultat_btc"][:, 0] <= 1e-6)
    assert np.allclose(res["resultat_btc"][:, 0], -res["variation_provision"][:, 0])


def test_reechantillonnage_reproductible():
    rng = np.random.default_rng(0)
    hist = rng.normal(0, 0.03, 3_000)
    a = reechantillonnage(hist, 100, 41, mois_par_bloc=3, graine=5)
    b = reechantillonnage(hist, 100, 41, mois_par_bloc=3, graine=5)
    assert a.shape == (100, 41)
    assert np.array_equal(a, b)
    # chaque rendement mensuel est une somme de 30 rendements quotidiens consécutifs
    cumul = np.concatenate([[0], np.cumsum(hist)])
    mensuels = cumul[30:] - cumul[:-30]
    assert np.isin(np.round(a, 12), np.round(mensuels, 12)).all()


def test_modele_sauts_esperance():
    r = modele_sauts(200_000, 12, derive=0.10, volatilite=0.5, graine=3)
    assert np.exp(r.sum(axis=1)).mean() == pytest.approx(1.10, rel=0.02)


def test_calls_vendus_sans_comptabilite_de_couverture_asymetrie():
    cv = Couverture("calls", part=1.0, k_call=1.3)
    sans = Parametres(couverture=cv)
    avec = Parametres(couverture=cv, comptabilite_couverture=True)
    c = chemin(85_000, 170_000, 170_000, 170_000, p=sans)
    r0, r1 = simuler(sans, c), simuler(avec, c)
    perte_call = 40 * (170_000 - 1.3 * 85_000)
    # la perte sur le call sort en résultat, le gain du bitcoin couvert reste au 4752
    assert r0["resultat_btc"][0, 0] == pytest.approx(r0["resultat_options"][0, 0])
    assert r0["resultat_options"][0, 0] < -perte_call + 40 * 85_000 * 0.2
    # Des calls vendus seuls ne couvrent pas le risque de baisse : pas de report en comptabilité de
    # couverture, même si l'option est cochée (règle documentée du simulateur).
    assert r1["resultat_btc"][0, 0] == pytest.approx(r0["resultat_btc"][0, 0])
    assert r1["couverture_differee"][0, 0] == 0


def test_put_avec_comptabilite_de_couverture_reduit_la_provision():
    cv = Couverture("collar", part=1.0, k_put=0.8, k_call=1.3)
    p = Parametres(couverture=cv, comptabilite_couverture=True)
    res = simuler(p, chemin(85_000, 30_000, 30_000, 30_000, p=p))
    # Seule la jambe put (règlement moins sa prime) réduit la provision ; la prime du call encaissée
    # ne la réduit pas.
    notionnel = 40 * 85_000
    gain_put = 40 * (0.8 * 85_000 - 30_000) - cv.prime_put_relative() * notionnel
    assert res["provision"][0, 0] == pytest.approx(40 * 55_000 - gain_put)
    assert res["provision"][0, 0] > 40 * 55_000 - res["resultat_options"][0, 0]


