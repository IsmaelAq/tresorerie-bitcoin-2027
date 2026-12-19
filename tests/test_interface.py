import json

import numpy as np

from tresorerie_btc import interface

PARAMS = {
    "lots": [[25, 60_000], [15, 110_000]], "methode": "FIFO", "tresorerie_eur": 2_000_000,
    "capitaux_propres": 4_500_000, "frais_generaux": 1_600_000, "encours_geres": 400_000_000,
    "resultat_hors_btc": 300_000, "cours_depart": 85_000, "lecture_fiscale": "A",
    "scenario": {"modele": "sauts", "n_trajectoires": 500, "graine": 1},
    "couverture": {"strategie": "collar", "part": 0.5},
}


def test_lancer_modele_sauts():
    out = json.loads(interface.lancer(json.dumps(PARAMS)))
    assert out["synthese"]["n_trajectoires"] == 500
    assert len(out["eventail_cours"]["50"]) == 37
    assert out["eventail_cours"]["50"][0] == 85_000
    assert len(out["fonds_propres"]["50"]) == 4
    assert set(out["comparaison"]) == {"A", "B"}
    assert set(out["protections"]) == {"aucune", "puts", "collar", "calls"}
    assert out["protections"]["calls"]["prime_nette_par_an"] > 0
    assert len(out["histogrammes_resultat_btc"]) == 3


def test_lancer_historique():
    rng = np.random.default_rng(0)
    cours = 30_000 * np.exp(np.cumsum(rng.normal(0, 0.03, 2_000)))
    csv = "date,cours\n" + "\n".join(f"j{i},{c:.2f}" for i, c in enumerate(cours))
    info = interface.charger_historique(csv)
    assert info["n"] == 2_000
    d = dict(PARAMS, scenario={"modele": "historique", "n_trajectoires": 300, "mois_par_bloc": 3})
    out = json.loads(interface.lancer(json.dumps(d)))
    assert out["synthese"]["n_trajectoires"] == 300


def test_exemple_yadan():
    out = json.loads(interface.exemple_yadan())
    assert out["texte"]["cloture"]["compte_4752"] == 12_500
    assert out["texte"]["effet_resultat"] == -344
    assert round(out["article"]["cloture"]["compte_4752"], 2) == 12_156
