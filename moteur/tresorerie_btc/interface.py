"""Point d'entrée unique de l'interface web (Pyodide) : JSON en entrée, JSON en sortie."""

import json

import numpy as np

from .comptes import Registre
from .options import Couverture
from .scenarios import modele_sauts, reechantillonnage, rendements_log, trajectoires
from .simulation import Parametres, mois_necessaires, simuler, synthese

_historique = None


def charger_historique(csv_texte: str) -> dict:
    """CSV « date,cours » (cours BTC/EUR de clôture quotidien). Garde la série en mémoire."""
    global _historique
    dates, cours = [], []
    for ligne in csv_texte.strip().splitlines()[1:]:
        d, c = ligne.split(",")[:2]
        dates.append(d)
        cours.append(float(c))
    _historique = np.array(cours)
    return {"debut": dates[0], "fin": dates[-1], "n": len(cours), "dernier_cours": cours[-1]}


def _parametres(d: dict, **remplacements) -> Parametres:
    cv = d.get("couverture", {})
    valeurs = dict(
        lots=[(float(q), float(c)) for q, c in d["lots"]],
        methode=d.get("methode", "CUMP"),
        tresorerie_eur=float(d["tresorerie_eur"]),
        capitaux_propres=float(d["capitaux_propres"]),
        frais_generaux=float(d["frais_generaux"]),
        encours_geres=float(d["encours_geres"]),
        resultat_hors_btc=float(d["resultat_hors_btc"]),
        taux_is=float(d.get("taux_is", 0.25)),
        taux_reduit_pme=bool(d.get("taux_reduit_pme", False)),
        lecture_fiscale=d.get("lecture_fiscale", "A"),
        provision_deductible=bool(d.get("provision_deductible", False)),
        tresorerie_minimum=float(d.get("tresorerie_minimum", 0.0)),
        frais_cession=float(d.get("frais_cession", 0.002)),
        n_exercices=int(d.get("n_exercices", 3)),
        comptabilite_couverture=bool(cv.get("comptabilite_couverture", False)),
        couverture=Couverture(cv.get("strategie", "aucune"), float(cv.get("part", 0.5)),
                              float(cv.get("k_put", 0.8)), float(cv.get("k_call", 1.3)),
                              float(cv.get("volatilite", 0.55)), float(cv.get("taux", 0.02))),
    )
    valeurs.update(remplacements)
    return Parametres(**valeurs)


def _cours(d: dict, p: Parametres) -> np.ndarray:
    sc = d["scenario"]
    n = int(sc.get("n_trajectoires", 5000))
    m = mois_necessaires(p)
    graine = int(sc.get("graine", 2027))
    if sc.get("modele") == "historique":
        if _historique is None:
            raise ValueError("historique non chargé")
        r = reechantillonnage(rendements_log(_historique), n, m, int(sc.get("mois_par_bloc", 3)), graine)
    else:
        r = modele_sauts(n, m, float(sc.get("derive", 0.0)), float(sc.get("volatilite", 0.5)),
                         float(sc.get("intensite_sauts", 2.0)), float(sc.get("moyenne_saut", -0.10)),
                         float(sc.get("ecart_saut", 0.15)), graine)
    return trajectoires(float(d["cours_depart"]), r)


def _histogramme(x, n_classes=30):
    x = np.asarray(x, dtype=float)
    lo, hi = float(np.percentile(x, 0.5)), float(np.percentile(x, 99.5))
    if hi - lo < 1.0:
        lo, hi = lo - 1.0, hi + 1.0
    comptes, bords = np.histogram(np.clip(x, lo, hi), bins=n_classes, range=(lo, hi))
    return {"bords": [float(b) for b in bords], "comptes": [int(c) for c in comptes],
            "part_zero": float((np.abs(x) < 1.0).mean())}


def lancer(params_json: str) -> str:
    d = json.loads(params_json)
    annee = int(d.get("annee_depart", 2026))
    p = _parametres(d)
    cours = _cours(d, p)
    res = simuler(p, cours)
    s = synthese(res, annee)

    pct = [5, 25, 50, 75, 95]
    eventail = np.percentile(cours[:, : 12 * p.n_exercices + 1], pct, axis=0)
    cp = np.concatenate([np.full((cours.shape[0], 1), p.capitaux_propres), res["capitaux_propres"]], axis=1)

    comparaison = {}
    for lecture in ("A", "B"):
        r = res if lecture == p.lecture_fiscale else simuler(_parametres(d, lecture_fiscale=lecture), cours)
        sl = synthese(r, annee)
        annees = sl["ventes_forcees_par_annee"]
        comparaison[lecture] = {
            "impot_cumule_median": sl["impot_cumule_quantiles"][1],
            "impot_cumule_p95": sl["impot_cumule_quantiles"][2],
            "proba_vente_forcee": sl["proba_vente_forcee"],
            "annee_vente_probable": max(annees, key=annees.get) if annees else None,
            "proba_sous_minimum": sl["proba_sous_minimum"],
            "proba_sous_seuil_liquide": sl["proba_sous_seuil_liquide"],
            "ventes_forcees_par_annee": annees,
        }

    protections = {}
    for strat in ("aucune", "collar", "calls"):
        cv = p.couverture
        couverture = Couverture(strat, cv.part, cv.k_put, cv.k_call, cv.volatilite, cv.taux)
        r = simuler(_parametres(d, couverture=couverture), cours)
        rb = simuler(_parametres(d, couverture=couverture, lecture_fiscale="B"), cours)
        sl, sb = synthese(r, annee), synthese(rb, annee)
        protections[strat] = {
            "proba_sous_minimum": sl["proba_sous_minimum"],
            "provision_max_p95": sl["provision_max_quantiles"][1],
            "proba_vente_forcee_B": sb["proba_vente_forcee"],
            "prime_nette_par_an": float(np.median(-r["prime_nette"].mean(axis=1))),
            "hausse_abandonnee_mediane": float(np.median(r["hausse_abandonnee"].sum(axis=1))),
            "prime_relative": float(couverture.prime_nette_relative()),
        }

    return json.dumps({
        "synthese": s,
        "eventail_cours": {str(q): [float(v) for v in row] for q, row in zip(pct, eventail)},
        "capitaux_propres": {str(q): [float(v) for v in row] for q, row in zip(pct, np.percentile(cp, pct, axis=0))},
        "histogrammes_resultat_btc": [_histogramme(res["resultat_btc"][:, k]) for k in range(p.n_exercices)],
        "comparaison": comparaison,
        "protections": protections,
    })


def exemple_yadan() -> str:
    """Journal de l'exemple des 3 BTC, lecture du texte et lecture de l'article."""
    sortie = {}
    for cle, incorpores in (("texte", False), ("article", True)):
        r = Registre(methode="CUMP", frais_incorpores=incorpores)
        r.acheter("15/09/2027", 2, 55_000, frais=220)
        r.acheter("10/11/2027", 1, 62_000, frais=124)
        c = r.cloturer("31/12/2027", 61_500)
        sortie[cle] = {
            "journal": [e.__dict__ for e in r.journal],
            "cloture": c,
            "effet_resultat": r.charges_et_produits(),
        }
    return json.dumps(sortie)
