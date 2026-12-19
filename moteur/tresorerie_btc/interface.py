"""Points d'entrée de l'interface web (Pyodide) : JSON en entrée, JSON en sortie.

Les deux modes de l'interface (simplifié et expert) envoient le même dictionnaire de
paramètres à ces fonctions : il n'y a qu'un moteur.
"""

import json

import numpy as np

from .amf import exigence
from .analyses import (comparer_politiques, decomposition_couverture, journal_exercices,
                       optimiser_couverture, stress_inverse)
from .comptes import Registre
from .options import STRATEGIES, Couverture
from .scenarios import modele_sauts, reechantillonnage, rendements_log, trajectoires
from .simulation import Parametres, exigence_parametres, mois_necessaires, simuler, situation_initiale, synthese
from .stress import SCENARIOS, matrice_sensibilite, scenarios_stress, trajectoire_choc

_historique = None
PCT = (5, 25, 50, 75, 95)


def charger_historique(csv_texte: str) -> dict:
    """CSV « date,cours » (cours BTC/EUR de clôture quotidien). Garde la série en mémoire."""
    global _historique
    dates, cours = [], []
    for ligne in csv_texte.strip().splitlines()[1:]:
        d, c = ligne.split(",")[:2]
        dates.append(d)
        cours.append(float(c))
    _historique = np.array(cours)
    r = rendements_log(_historique)
    return {"debut": dates[0], "fin": dates[-1], "n": len(cours), "dernier_cours": cours[-1],
            "tendance_annuelle": float(np.expm1(r.mean() * 365)), "volatilite_annuelle": float(r.std() * np.sqrt(365))}


def _couverture(cv: dict, strategie=None) -> Couverture:
    return Couverture(strategie or cv.get("strategie", "aucune"), float(cv.get("part", 0.5)),
                      float(cv.get("k_put", 0.8)), float(cv.get("k_call", 1.3)),
                      float(cv.get("volatilite", 0.55)), float(cv.get("taux", 0.02)),
                      float(cv.get("frais_transaction", 0.0)), float(cv.get("collateral", 0.0)))


def _parametres(d: dict, **remplacements) -> Parametres:
    cv = d.get("couverture", {})
    valeurs = dict(
        lots=[(float(q), float(c)) for q, c in d["lots"]],
        methode=d.get("methode", "CUMP"),
        tresorerie_eur=float(d["tresorerie_eur"]),
        capitaux_propres=float(d["capitaux_propres"]),
        deductions_prudentielles=float(d.get("deductions_prudentielles", 0.0)),
        frais_generaux=float(d["frais_generaux"]),
        encours_geres=float(d["encours_geres"]),
        statut=d.get("statut", "FIA_OPCVM"),
        encours_fia=float(d.get("encours_fia", 0.0)),
        assurance_rc_pro=bool(d.get("assurance_rc_pro", True)),
        resultat_hors_btc=float(d["resultat_hors_btc"]),
        taux_is=float(d.get("taux_is", 0.25)),
        taux_reduit_pme=bool(d.get("taux_reduit_pme", False)),
        plafond_taux_reduit=float(d.get("plafond_taux_reduit", 42_500.0)),
        contribution_sociale=bool(d.get("contribution_sociale", True)),
        lecture_fiscale=d.get("lecture_fiscale", "A"),
        provision_deductible=bool(d.get("provision_deductible", False)),
        deficit_reporte=float(d.get("deficit_reporte", 0.0)),
        tresorerie_minimum=float(d.get("tresorerie_minimum", 0.0)),
        frais_cession=float(d.get("frais_cession", 0.002)),
        vente_volontaire=float(d.get("vente_volontaire", 0.0)),
        mois_paiement_is=int(d.get("mois_paiement_is", 5)),
        n_exercices=int(d.get("n_exercices", 3)),
        comptabilite_couverture=bool(cv.get("comptabilite_couverture", False)),
        reglement_options=cv.get("reglement", "especes"),
        provision_ouverture=bool(d.get("provision_ouverture", True)),
        base_fiscale_b_ouverture=d.get("base_fiscale_b_ouverture", "valeur_venale"),
        efficacite_couverture=float(cv.get("efficacite", 1.0)),
        conversion_tresorerie=float(d.get("conversion_tresorerie", 1.0)),
        profil_flux=d.get("profil_flux", "mensuel"),
        autres_actifs_eligibles=float(d.get("autres_actifs_eligibles", 0.0)),
        part_revenus_btc=float(d.get("part_revenus_btc", 0.0)),
        couverture=_couverture(cv),
    )
    valeurs.update(remplacements)
    return Parametres(**valeurs)


def _cours(d: dict, p: Parametres) -> np.ndarray:
    sc = d["scenario"]
    n = int(sc.get("n_trajectoires", 5000))
    if not 100 <= n <= 50_000:
        raise ValueError("nombre de trajectoires entre 100 et 50 000")
    m = mois_necessaires(p)
    graine = int(sc.get("graine", 2027))
    if sc.get("modele") == "historique":
        if _historique is None:
            raise ValueError("historique non chargé")
        tendance = sc.get("tendance_historique")
        tendance = None if tendance in (None, "", "historique") else float(tendance)
        r = reechantillonnage(rendements_log(_historique), n, m, int(sc.get("mois_par_bloc", 3)), graine, tendance)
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


def _quantiles(a, axis=0):
    return {str(q): [float(v) for v in np.ravel(row)] for q, row in zip(PCT, np.percentile(a, PCT, axis=axis))}


def evaluer_exigence(d_json: str) -> str:
    d = json.loads(d_json)
    return json.dumps(exigence(d.get("statut", "FIA_OPCVM"), float(d["frais_generaux"]), float(d["encours_geres"]),
                               float(d.get("encours_fia", 0.0)), bool(d.get("assurance_rc_pro", True))))


def lancer(params_json: str) -> str:
    d = json.loads(params_json)
    annee = int(d.get("annee_depart", 2026))
    p = _parametres(d)
    cours = _cours(d, p)
    res = simuler(p, cours)
    s = synthese(res, annee)
    E = p.n_exercices

    cp = np.concatenate([np.full((cours.shape[0], 1), p.capitaux_propres - p.deductions_prudentielles),
                         res["fonds_propres_reglementaires"]], axis=1)

    comparaison = {}
    for lecture in ("A", "B"):
        r = res if lecture == p.lecture_fiscale else simuler(_parametres(d, lecture_fiscale=lecture), cours)
        sl = synthese(r, annee)
        annees = sl["ventes_forcees_par_annee"]
        comparaison[lecture] = {
            "impot_cumule_median": sl["impot_cumule_quantiles"][1],
            "impot_cumule_p95": sl["impot_cumule_quantiles"][2],
            "proba_vente_forcee": sl["proba_vente_forcee"],
            "proba_vente_impot": sl["proba_vente_impot"],
            "proba_vente_options": sl["proba_vente_options"],
            "proba_vente_exploitation": sl["proba_vente_exploitation"],
            "annee_vente_probable": max(annees, key=annees.get) if annees else None,
            "proba_sous_minimum": sl["proba_sous_minimum"],
            "proba_sous_seuil_liquide": sl["proba_sous_seuil_liquide"],
            "marge_min_p5": sl["marge_min_quantiles"][0],
            "ventes_forcees_par_annee": annees,
            "fiscal_median": sl["fiscal_median"],
        }

    protections = {}
    cv = d.get("couverture", {})
    for strat in STRATEGIES:
        couverture = _couverture(cv, strat)
        r = simuler(_parametres(d, couverture=couverture), cours)
        rb = simuler(_parametres(d, couverture=couverture, lecture_fiscale="B"), cours)
        sl, sb = synthese(r, annee), synthese(rb, annee)
        protections[strat] = {
            "proba_sous_minimum": sl["proba_sous_minimum"],
            "marge_min_p5": sl["marge_min_quantiles"][0],
            "provision_max_p95": sl["provision_max_quantiles"][1],
            "proba_vente_forcee": sl["proba_vente_forcee"],
            "proba_vente_forcee_B": sb["proba_vente_forcee"],
            "prime_nette_par_an": float(np.median(-r["prime_nette"].mean(axis=1))),
            "frais_par_an": float(np.median(r["frais_options"].mean(axis=1))),
            "hausse_abandonnee_mediane": float(np.median(r["hausse_abandonnee"].sum(axis=1))),
            "drawdown_tresorerie_p95": sl["drawdown_tresorerie_quantiles"][1],
            "prime_relative": float(couverture.prime_nette_relative()),
            "proba_vente_reglement_options": sl["proba_vente_reglement_options"],
            "proba_livraison_options": sl["proba_livraison_options"],
            "decomposition": decomposition_couverture(r),
        }

    tm = res["tresorerie_mensuelle"][:, : 12 * E + 1]
    return json.dumps({
        "synthese": s,
        "couverture_theorique": bool(p.comptabilite_couverture),
        "situation_initiale": situation_initiale(p, float(d["cours_depart"])),
        "eventail_cours": _quantiles(cours[:, : 12 * E + 1]),
        "tresorerie_mensuelle": _quantiles(tm),
        "fonds_propres": _quantiles(cp),
        "histogrammes_resultat_btc": [_histogramme(res["resultat_btc"][:, k]) for k in range(E)],
        "histogramme_marge_min": _histogramme(res["marge_reglementaire"].min(axis=1)),
        "ventes": {
            "impot_median_si": float(np.median(res["ventes_impot"][res["ventes_impot"] > 0]))
            if (res["ventes_impot"] > 0).any() else 0.0,
            "options_median_si": float(np.median(res["ventes_options"][res["ventes_options"] > 0]))
            if (res["ventes_options"] > 0).any() else 0.0,
            "proba_primes_options": s["proba_vente_primes_options"],
            "proba_collateral": s["proba_vente_collateral"],
            "proba_reglement_options": s["proba_vente_reglement_options"],
            "proba_livraison_options": s["proba_livraison_options"],
            "livraisons_median_si": float(np.median(res["livraisons_options"][res["livraisons_options"] > 0]))
            if (res["livraisons_options"] > 0).any() else 0.0,
            "exploitation_median_si": float(np.median(res["ventes_exploitation"][res["ventes_exploitation"] > 0]))
            if (res["ventes_exploitation"] > 0).any() else 0.0,
            "volontaires_median": float(np.median(res["ventes_volontaires"])),
        },
        "comparaison": comparaison,
        "protections": protections,
        "double_peine": _double_peine(p, cours, float(d["cours_depart"]), res) if p.part_revenus_btc > 0 else None,
    })


def stress(params_json: str) -> str:
    d = json.loads(params_json)
    p = _parametres(d)
    chocs = dict(SCENARIOS)
    perso = d.get("choc_personnalise")
    if perso not in (None, ""):
        chocs["personnalise"] = float(perso)
    return json.dumps({"initial": situation_initiale(p, float(d["cours_depart"])),
                       "scenarios": scenarios_stress(p, float(d["cours_depart"]), chocs)})


def sensibilite(params_json: str) -> str:
    d = json.loads(params_json)
    p = _parametres(d)
    allocations = d.get("allocations") or [0.10, 0.25, 0.40, 0.55, 0.70, 0.85]
    chocs = d.get("chocs") or [-0.80, -0.60, -0.40, -0.20, 0.0, 0.50, 1.00]
    return json.dumps(matrice_sensibilite(p, float(d["cours_depart"]), allocations, chocs))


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


def primes(params_json: str) -> str:
    """Prime théorique nette et frais, en fraction du cours, pour la stratégie affichée."""
    d = json.loads(params_json)
    c = _couverture(d.get("couverture", {}), d.get("couverture", {}).get("strategie_affichee"))
    return json.dumps({"prime": c.prime_nette_relative(), "frais": c.frais_relatifs()})


def journal(params_json: str) -> str:
    """Écritures par exercice sur une trajectoire de stress (choc sur le premier exercice)."""
    d = json.loads(params_json)
    p = _parametres(d)
    choc = float(d.get("choc_journal", d.get("choc_personnalise", -0.5)))
    chemin = trajectoire_choc(float(d["cours_depart"]), choc, mois_necessaires(p))
    sortie = journal_exercices(p, chemin[None, :], 0)
    sortie["choc"] = choc
    return json.dumps(sortie)


def inverse(params_json: str) -> str:
    d = json.loads(params_json)
    return json.dumps(stress_inverse(_parametres(d), float(d["cours_depart"])))


def _cours_reduits(d: dict, p: Parametres, n_max: int = 2000) -> np.ndarray:
    d = dict(d, scenario=dict(d["scenario"], n_trajectoires=min(int(d["scenario"].get("n_trajectoires", 5000)), n_max)))
    return _cours(d, p)


def optimiser(params_json: str) -> str:
    d = json.loads(params_json)
    p = _parametres(d)
    o = d.get("optimisation", {})
    return json.dumps(optimiser_couverture(p, _cours_reduits(d, p), o.get("contrainte", "proba_sous_minimum"),
                                           float(o.get("limite", 0.10)), critere_cout=o.get("cout", "economique")))


def politiques(params_json: str) -> str:
    d = json.loads(params_json)
    p = _parametres(d)
    return json.dumps(comparer_politiques(p, _cours(d, p)))


def apercu(params_json: str) -> str:
    """Aperçu instantané pour l'interface (curseurs) : mêmes paramètres et même moteur, sur au plus
    1 000 trajectoires, plus le stress inversé et un choc choisi. Aucune formule propre à l'aperçu."""
    d = json.loads(params_json)
    p = _parametres(d)
    s0 = float(d["cours_depart"])
    cours = _cours_reduits(d, p, n_max=1000)
    r = simuler(p, cours)
    ex = exigence_parametres(p)
    forcees = r["ventes_impot"] + r["ventes_options"] + r["ventes_exploitation"]
    marge_min = r["marge_reglementaire"].min(axis=1)
    choc = float(d.get("choc_direct", -0.5))
    chocs = {"direct": choc, "severe": SCENARIOS["severe"], "krach_reprise": SCENARIOS["krach_reprise"], "extreme": SCENARIOS["extreme"]}
    return json.dumps({
        "n_trajectoires": int(cours.shape[0]),
        "minimum_amf": ex["minimum"],
        "seuil_liquide": ex["seuil_placement"],
        "proba_sous_minimum": float(r["sous_minimum"].any(axis=1).mean()),
        "marge_mediane_fin": float(np.median(r["marge_reglementaire"][:, -1])),
        "marge_min_p5": float(np.percentile(marge_min, 5)),
        "proba_vente_forcee": float((forcees > 0).reshape(cours.shape[0], -1).any(axis=1).mean()),
        "histogramme_marge_min": _histogramme(marge_min),
        "drawdown_p95": float(np.percentile(r["drawdown_tresorerie"], 95)),
        "drawdown_median": float(np.median(r["drawdown_tresorerie"])),
        "fonds_propres": _quantiles(np.concatenate([np.full((cours.shape[0], 1), p.capitaux_propres - p.deductions_prudentielles),
                                                    r["fonds_propres_reglementaires"]], axis=1)),
        "stress": scenarios_stress(p, s0, chocs),
        "inverse": stress_inverse(p, s0, precision=0.005)["seuils"],
        "situation_initiale": situation_initiale(p, s0),
        "double_peine": _double_peine(p, cours, s0, r) if p.part_revenus_btc > 0 else None,
    })


def _double_peine(p: Parametres, cours, s0: float, avec: dict) -> dict:
    """Effet du lien entre revenus et cours du bitcoin : mêmes trajectoires, part liée ramenée à 0."""
    from dataclasses import replace as _replace
    q = _replace(p, part_revenus_btc=0.0)
    sans = simuler(q, cours)

    def mesure(r, par):
        bas = stress_inverse(par, s0, precision=0.005)["seuils"]["minimum"]["baisse"]
        return {"proba_sous_minimum": float(r["sous_minimum"].any(axis=1).mean()),
                "marge_min_p5": float(np.percentile(r["marge_reglementaire"].min(axis=1), 5)),
                "resultat_hors_btc_p5": float(np.percentile(r["resultat_hors_btc"][:, 0], 5)),
                "seuil": None if bas is None else bas["choc"]}
    return {"part": p.part_revenus_btc, "avec": mesure(avec, p), "sans": mesure(sans, q)}
