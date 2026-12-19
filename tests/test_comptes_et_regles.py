import math

import numpy as np
import pytest

from tresorerie_btc import Registre, fonds_propres_minimum, seuil_placement_liquide, prime_relative
from tresorerie_btc.fiscal import impot_societes, imputer_deficits


# --- RG AMF art. 317-2 et 317-3 -------------------------------------------------

def test_minimum_amf_frais_generaux_dominent():
    # 125 000 + 0,02 % x 150 M€ = 155 000 ; quart de 1,6 M€ = 400 000
    assert fonds_propres_minimum(1_600_000, 400_000_000) == pytest.approx(400_000)


def test_minimum_amf_petite_societe():
    assert fonds_propres_minimum(200_000, 50_000_000) == pytest.approx(125_000)


def test_minimum_amf_complement_encours():
    assert fonds_propres_minimum(100_000, 1_250_000_000) == pytest.approx(325_000)


def test_minimum_amf_plafond_10_millions():
    assert fonds_propres_minimum(0, 100e9) == pytest.approx(10_000_000)
    assert fonds_propres_minimum(48_000_000, 100e9) == pytest.approx(12_000_000)


def test_seuil_130_pourcent():
    assert seuil_placement_liquide(400_000) == pytest.approx(520_000)


# --- Exemple chiffré des 3 BTC (Fiduciaire Yadan) ------------------------------

def _yadan(frais_incorpores):
    r = Registre(methode="CUMP", frais_incorpores=frais_incorpores)
    r.acheter("15/09/2027", 2, 55_000, frais=220)
    r.acheter("10/11/2027", 1, 62_000, frais=124)
    return r


def test_yadan_lecture_du_texte():
    r = _yadan(False)
    assert r.cout == pytest.approx(172_000)
    assert r.cout_unitaire_moyen == pytest.approx(57_333.333, abs=0.01)
    c = r.cloturer("31/12/2027", 61_500)
    assert c["valeur_venale"] == pytest.approx(184_500)
    assert c["compte_4752"] == pytest.approx(12_500)
    assert c["provision"] == 0
    # le gain latent reste au bilan : seul l'effet des frais (art. 619-10) touche le résultat
    assert r.charges_et_produits() == pytest.approx(-344)
    assert r.balance()["4752"] == pytest.approx(-12_500)
    assert r.balance()["522"] == pytest.approx(184_500)


def test_yadan_frais_incorpores_retrouve_le_chiffre_de_l_article():
    r = _yadan(True)
    assert r.cout_unitaire_moyen == pytest.approx(57_448)
    c = r.cloturer("31/12/2027", 61_500)
    assert c["compte_4752"] == pytest.approx(12_156)
    assert r.charges_et_produits() == 0


def test_perte_latente_provisionnee_puis_reprise():
    r = _yadan(False)
    c = r.cloturer("31/12/2027", 50_000)
    assert c["compte_4742"] == pytest.approx(22_000)
    assert c["provision"] == pytest.approx(22_000)
    assert c["effet_resultat"] == pytest.approx(-22_000)
    c = r.cloturer("31/12/2028", 56_000)
    assert c["provision"] == pytest.approx(4_000)
    assert c["effet_resultat"] == pytest.approx(18_000)
    c = r.cloturer("31/12/2029", 70_000)
    assert c["compte_4752"] == pytest.approx(38_000)
    assert c["effet_resultat"] == pytest.approx(4_000)
    assert "4742" not in r.balance()
    assert "1518" not in r.balance()


def test_journal_equilibre():
    r = _yadan(False)
    r.cloturer("31/12/2027", 50_000)
    r.vendre("15/05/2028", 1, 58_000, frais=50)
    r.cloturer("31/12/2028", 64_000)
    assert sum(e.debit for e in r.journal) == pytest.approx(sum(e.credit for e in r.journal))


def test_fifo_et_cump_different_a_la_cession():
    fifo = Registre(methode="FIFO")
    cump = Registre(methode="CUMP")
    for reg in (fifo, cump):
        reg.acheter("01/01", 1, 30_000)
        reg.acheter("01/02", 1, 60_000)
    assert fifo.vendre("01/03", 1, 70_000) == pytest.approx(40_000)
    assert cump.vendre("01/03", 1, 70_000) == pytest.approx(25_000)
    assert fifo.cout == pytest.approx(60_000)
    assert cump.cout == pytest.approx(45_000)


def test_vente_superieure_au_stock_refusee():
    r = Registre()
    r.acheter("01/01", 1, 30_000)
    with pytest.raises(ValueError):
        r.vendre("01/02", 2, 30_000)


# --- Fiscalité -------------------------------------------------------------------

def test_is_taux_normal_et_reduit():
    assert impot_societes(100_000) == pytest.approx(25_000)
    assert impot_societes(100_000, taux_reduit_pme=True) == pytest.approx(0.15 * 42_500 + 0.25 * 57_500)
    assert impot_societes(-50_000) == 0


def test_report_des_deficits():
    base, d = imputer_deficits(np.array([-200_000.0]), np.array([0.0]))
    assert base[0] == 0 and d[0] == pytest.approx(200_000)
    base, d = imputer_deficits(np.array([150_000.0]), d)
    assert base[0] == 0 and d[0] == pytest.approx(50_000)
    base, d = imputer_deficits(np.array([3_000_000.0]), np.array([5_000_000.0]))
    assert base[0] == pytest.approx(1_000_000)   # 1 M€ + 50 % de 2 M€ imputés
    assert d[0] == pytest.approx(3_000_000)


# --- Options ---------------------------------------------------------------------

@pytest.mark.parametrize("k,vol,r", [(0.8, 0.55, 0.02), (1.3, 0.8, 0.0), (1.0, 0.3, 0.05)])
def test_parite_call_put(k, vol, r):
    c = prime_relative("call", k, vol, r)
    p = prime_relative("put", k, vol, r)
    assert c - p == pytest.approx(1 - k * math.exp(-r), abs=1e-12)
