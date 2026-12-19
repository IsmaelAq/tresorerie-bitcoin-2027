"""Scénarios de stress déterministes et matrice de sensibilité, calculés par le moteur.

Les chocs sont des hypothèses de stress, pas des prévisions. Chaque scénario est une
trajectoire unique : le cours évolue linéairement de son niveau initial au niveau choqué
pendant le premier exercice, puis reste stable jusqu'au paiement de l'IS. Les indicateurs
portent sur le premier exercice (clôture et paiement de l'impôt qui suit). Les valeurs de
clôture incluent les flux de l'exercice (résultat hors bitcoin encaissé, options) : elles
diffèrent donc de la situation d'ouverture (``situation_initiale``) même sans choc.
"""

from dataclasses import replace

import numpy as np

from .simulation import Parametres, mois_necessaires, simuler

SCENARIOS = {
    "correction": -0.20,
    "baissier": -0.40,
    "severe": -0.60,
    "extreme": -0.75,
    "haussier": 1.00,
}


def trajectoire_choc(cours_initial: float, choc: float, n_mois: int) -> np.ndarray:
    if choc <= -1:
        raise ValueError("choc supérieur à -100 %")
    t = np.arange(n_mois + 1)
    chemin = cours_initial * (1.0 + choc * np.minimum(t, 12) / 12.0)
    return chemin


def _indicateurs(res: dict, k: int = 0, resultat_hors_btc: float = 0.0) -> list:
    """Indicateurs de l'exercice k, une entrée par trajectoire."""
    n = res["capitaux_propres"].shape[0]
    sortie = []
    for i in range(n):
        g = lambda cle: float(res[cle][i, k])
        sortie.append({
            "cours_final": g("cours"),
            "quantite": g("quantite"),
            "valeur_btc": g("valeur_venale"),
            "tresorerie_cloture": g("tresorerie"),
            "valeur_portefeuille": g("valeur_venale") + g("tresorerie"),
            "resultat_hors_btc": resultat_hors_btc,
            "ecart_evaluation": g("valeur_venale") - g("cout"),
            "provision": g("provision"),
            "resultat_comptable": g("resultat_comptable_av_is"),
            "resultat_fiscal": g("resultat_fiscal"),
            "impot": g("impot"),
            "tresorerie_apres_is": g("tresorerie_apres_is"),
            "fonds_propres_reglementaires": g("fonds_propres_reglementaires"),
            "marge_reglementaire": g("marge_reglementaire"),
            "btc_vendus": float(res["btc_vendus_force"][i] + res["btc_vendus_volontaire"][i]),
            "ventes_necessaires": float(res["ventes_impot"][i] + res["ventes_options"][i] + res["ventes_exploitation"][i]),
            "defaut_tresorerie": bool(res["defaut_tresorerie"][i]),
        })
    return sortie


def scenarios_stress(p: Parametres, cours_initial: float, chocs: dict = None) -> dict:
    """Un résultat par scénario nommé (valeurs du premier exercice)."""
    chocs = chocs or SCENARIOS
    q = replace(p, n_exercices=1)
    m = mois_necessaires(q)
    noms = list(chocs)
    cours = np.vstack([trajectoire_choc(cours_initial, chocs[nom], m) for nom in noms])
    res = simuler(q, cours)
    lignes = _indicateurs(res, 0, p.resultat_hors_btc)
    return {nom: dict(choc=chocs[nom], **ligne) for nom, ligne in zip(noms, lignes)}


def matrice_sensibilite(p: Parametres, cours_initial: float, allocations, chocs) -> dict:
    """Marge réglementaire et besoin de liquidité après un exercice.

    Lignes : part de la trésorerie totale (euros + bitcoin au cours initial) placée en
    bitcoin, acheté au cours initial. Colonnes : variation du bitcoin sur l'exercice.
    Les capitaux propres et le reste des paramètres sont ceux de ``p``.
    """
    q0 = sum(q for q, _ in p.lots)
    total = p.tresorerie_eur + q0 * cours_initial
    base = replace(p, n_exercices=1)
    m = mois_necessaires(base)
    cours = np.vstack([trajectoire_choc(cours_initial, c, m) for c in chocs])
    marges, besoins, defauts = [], [], []
    for a in allocations:
        if not 0.0 < a < 1.0:
            raise ValueError("allocation strictement entre 0 et 1")
        variante = replace(base, lots=[(a * total / cours_initial, cours_initial)], methode="CUMP",
                           tresorerie_eur=(1.0 - a) * total)
        res = simuler(variante, cours)
        marges.append([float(x) for x in res["marge_reglementaire"][:, 0]])
        besoins.append([float(x) for x in res["ventes_impot"] + res["ventes_options"] + res["ventes_exploitation"]])
        defauts.append([bool(x) for x in res["defaut_tresorerie"]])
    return {
        "allocations": [float(a) for a in allocations],
        "chocs": [float(c) for c in chocs],
        "tresorerie_totale": float(total),
        "allocation_actuelle": float(q0 * cours_initial / total),
        "marge": marges,
        "besoin_liquidite": besoins,
        "defaut": defauts,
    }
