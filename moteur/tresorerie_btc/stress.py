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
    # Chute brutale puis reprise partielle : -70 % en 3 mois, puis remontée à -35 % à la clôture.
    "krach_reprise": ((3, -0.70), (12, -0.35)),
    # Trou d'air : -75 % en 4 mois, puis remontée au-dessus du cours de départ (+10 %) à la clôture.
    "trou_air": ((4, -0.75), (12, 0.10)),
}


def trajectoire_choc(cours_initial: float, choc, n_mois: int) -> np.ndarray:
    """``choc`` : variation sur 12 mois (trajectoire linéaire), ou suite de points (mois, variation)
    reliés linéairement depuis (0, 0), cours stable après le dernier point."""
    if isinstance(choc, (tuple, list)):
        points = [(0, 0.0)] + [(int(m), float(c)) for m, c in choc]
        if any(c <= -1 for _, c in points) or any(b[0] <= a[0] for a, b in zip(points, points[1:])):
            raise ValueError("points de trajectoire invalides")
        t = np.arange(n_mois + 1)
        mois, variations = zip(*points)
        return cours_initial * (1.0 + np.interp(t, mois, variations))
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
            "resultat_hors_btc": g("resultat_hors_btc"),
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
            # Mois comptés depuis le 31/12 de départ (1 = janvier) ; None si l'événement n'arrive pas.
            "mois_alerte_tresorerie": int(res["mois_alerte_tresorerie"][i]) if res["mois_alerte_tresorerie"][i] >= 0 else None,
            "mois_vente_forcee": int(res["mois_vente_forcee"][i]) if res["mois_vente_forcee"][i] >= 0 else None,
            "tresorerie_min_exercice": float(res["tresorerie_mensuelle"][i, 1:13 * (k + 1)].min()),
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
    sortie = {}
    for nom, ligne in zip(noms, lignes):
        c = chocs[nom]
        if isinstance(c, (tuple, list)):
            ligne = dict(ligne, creux=float(min(v for _, v in c)), chemin=[[int(m), float(v)] for m, v in c],
                         tresorerie_mois=[float(x) for x in res["tresorerie_mensuelle"][noms.index(nom), :13]],
                         cours_mois=[float(x) for x in cours[noms.index(nom), :13]])
            c = float(c[-1][1])
        sortie[nom] = dict(choc=c, **ligne)
    return sortie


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
