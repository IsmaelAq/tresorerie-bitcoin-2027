"""Analyses complémentaires calculées par le même moteur (``simuler``).

* ``journal_exercices`` : écritures de chaque exercice pour une trajectoire, avec contrôles
  (débit = crédit, solde du 522 = valeur vénale, charges et produits = résultat bitcoin).
* ``stress_inverse`` : choc sur le premier exercice à partir duquel un seuil est franchi.
* ``decomposition_couverture`` : d'où vient le résultat d'une stratégie d'options.
* ``optimiser_couverture`` : recherche sur une grille de la couverture la moins coûteuse
  respectant une contrainte de risque. Outil d'exploration, pas une recommandation.
* ``comparer_politiques`` : plusieurs allocations bitcoin / euros sur les mêmes trajectoires.
"""

from dataclasses import replace

import numpy as np

from .options import Couverture
from .simulation import Parametres, mois_necessaires, simuler, situation_initiale
from .stress import trajectoire_choc

# Comptes des options : choix du simulateur (le PCG renvoie aux art. 628-1 à 628-18
# sans imposer ces numéros de sous-comptes).
COMPTES_OPTIONS = {
    "prime": ("4786", "Primes d'options (compte d'attente)"),
    "differe": ("4787", "Résultat de couverture différé (art. 628-11)"),
    "gain": ("768", "Produit sur instruments financiers à terme"),
    "perte": ("668", "Charge sur instruments financiers à terme"),
}


# ---------------------------------------------------------------- journal ----

def journal_exercices(p: Parametres, cours: np.ndarray, i: int = 0) -> dict:
    """Écritures agrégées par exercice pour la trajectoire ``i`` de ``cours``.

    Les opérations de l'exercice sont regroupées (une écriture par nature) et datées
    de la clôture. Le résultat hors bitcoin n'est pas journalisé (il n'est pas modélisé
    ligne à ligne) ; l'IS de l'exercice l'est.
    """
    cours = np.asarray(cours, dtype=float)
    res = simuler(p, cours)
    init = situation_initiale(p, float(cours[i, 0]))
    cv = p.couverture
    exercices = []
    vv_prec, cout_prec = init["valeur_btc"], init["cout"]
    solde_522 = vv_prec
    for k in range(p.n_exercices):
        g = lambda cle: float(res[cle][i, k])
        annee = f"31/12/{2027 + k}"
        lignes = []

        def ecrire(compte, libelle, debit=0.0, credit=0.0):
            if abs(debit) > 0.005 or abs(credit) > 0.005:
                lignes.append({"date": annee, "compte": compte, "libelle": libelle,
                               "debit": round(debit, 2), "credit": round(credit, 2)})

        # 1. Extourne de l'écart de la clôture précédente (522 ramené au coût).
        ecart_prec = vv_prec - cout_prec
        if ecart_prec > 0:
            ecrire("4752", "Extourne du gain latent précédent", debit=ecart_prec)
            ecrire("522", "Extourne du gain latent précédent", credit=ecart_prec)
        elif ecart_prec < 0:
            ecrire("522", "Extourne de la perte latente précédente", debit=-ecart_prec)
            ecrire("4742", "Extourne de la perte latente précédente", credit=-ecart_prec)
        solde_522 -= ecart_prec

        # 2. Primes et frais d'options payés à l'ouverture (clôture précédente).
        prime, frais_opt = g("prime_nette"), g("frais_options")
        cp, lp = COMPTES_OPTIONS["prime"]
        if prime > 0:
            ecrire(cp, lp + " : prime nette payée", debit=prime)
            ecrire("512", "Banque : prime nette payée", credit=prime)
        elif prime < 0:
            ecrire("512", "Banque : prime nette encaissée", debit=-prime)
            ecrire(cp, lp + " : prime nette encaissée", credit=-prime)
        if frais_opt:
            ecrire("627", "Frais et écart achat-vente sur options", debit=frais_opt)
            ecrire("512", "Banque : frais sur options", credit=frais_opt)

        # 3. Cessions de l'exercice (ventes, livraisons d'options), art. 619-15.
        produit, cout_sorti, frais_c = g("produits_cession"), g("cout_sorti"), g("frais_cession")
        if produit > 0 or cout_sorti > 0:
            ecrire("512", "Produit de cession net de frais", debit=produit - frais_c)
            ecrire("627", "Frais de cession", debit=frais_c)
            ecrire("522", "Sortie au coût (art. 619-15)", credit=cout_sorti)
            pv = produit - cout_sorti
            if pv >= 0:
                ecrire("7674", "Produit net sur cession de crypto-actifs", credit=pv)
            else:
                ecrire("6674", "Charge nette sur cession de crypto-actifs", debit=-pv)
        solde_522 -= cout_sorti

        # 4. Dénouement des options à l'échéance.
        flux = g("flux_options")
        resultat_brut = flux - prime                    # hors frais, déjà en 627
        if prime or flux:
            if flux > 0:
                ecrire("512", "Banque : règlement reçu sur options", debit=flux)
            elif flux < 0:
                ecrire("512", "Banque : règlement payé sur options", credit=-flux)
            if prime > 0:
                ecrire(cp, lp + " : solde à l'échéance", credit=prime)
            elif prime < 0:
                ecrire(cp, lp + " : solde à l'échéance", debit=-prime)
            # Part du résultat de l'exercice en compte de résultat (hors frais déjà en 627) et part différée,
            # telles que le moteur les a réparties (art. 628-11 ; seule la part désignée et efficace est différée).
            en_resultat = g("options_en_resultat") - g("couverture_liberee") + frais_opt
            differe = resultat_brut - en_resultat
            cg, lg = COMPTES_OPTIONS["gain"] if en_resultat > 0 else COMPTES_OPTIONS["perte"]
            if en_resultat > 0:
                ecrire(cg, lg, credit=en_resultat)
            elif en_resultat < 0:
                ecrire(cg, lg, debit=-en_resultat)
            cd, ld = COMPTES_OPTIONS["differe"]
            if differe > 0.005:
                ecrire(cd, ld, credit=differe)
            elif differe < -0.005:
                ecrire(cd, ld, debit=-differe)
        liberee = g("couverture_liberee")
        if liberee:
            cd, ld = COMPTES_OPTIONS["differe"]
            if liberee > 0:
                ecrire(cd, ld + " : libéré à la cession", debit=liberee)
                ecrire(COMPTES_OPTIONS["gain"][0], COMPTES_OPTIONS["gain"][1] + " (couverture libérée)", credit=liberee)
            else:
                ecrire(COMPTES_OPTIONS["perte"][0], COMPTES_OPTIONS["perte"][1] + " (couverture libérée)", debit=-liberee)
                ecrire(cd, ld + " : libéré à la cession", credit=-liberee)

        # 5. Nouvelle évaluation à la clôture, art. 619-12.
        vv, cout = g("valeur_venale"), g("cout")
        ecart = vv - cout
        if ecart > 0:
            ecrire("522", "Gain latent (art. 619-12)", debit=ecart)
            ecrire("4752", "Différence d'évaluation, passif", credit=ecart)
        elif ecart < 0:
            ecrire("4742", "Différence d'évaluation, actif", debit=-ecart)
            ecrire("522", "Perte latente (art. 619-12)", credit=-ecart)
        solde_522 += ecart

        # 6. Provision pour risque.
        dprov = g("variation_provision")
        if dprov > 0:
            ecrire("6865", "Dotation à la provision pour risque", debit=dprov)
            ecrire("1518", "Provision pour risque, perte latente", credit=dprov)
        elif dprov < 0:
            ecrire("1518", "Reprise de provision", debit=-dprov)
            ecrire("7865", "Reprise de provision pour risque", credit=-dprov)

        # 7. Impôt sur les sociétés de l'exercice (tout le résultat, bitcoin compris).
        impot = g("impot")
        ecrire("695", "Impôt sur les bénéfices", debit=impot)
        ecrire("444", "État, impôt sur les bénéfices", credit=impot)

        debit = sum(l["debit"] for l in lignes)
        credit = sum(l["credit"] for l in lignes)
        resultat_journal = sum(l["credit"] - l["debit"] for l in lignes
                               if l["compte"][0] in "67" and l["compte"] != "695")
        exercices.append({
            "annee": 2027 + k,
            "ecritures": lignes,
            "controles": {
                "total_debit": round(debit, 2),
                "total_credit": round(credit, 2),
                "equilibre": abs(debit - credit) < 0.05,
                "solde_522": round(solde_522, 2),
                "valeur_venale": round(vv, 2),
                "solde_522_ok": abs(solde_522 - vv) < 0.05,
                "resultat_bitcoin_journal": round(resultat_journal, 2),
                "resultat_bitcoin_moteur": round(g("resultat_btc"), 2),
                "resultat_ok": abs(resultat_journal - g("resultat_btc")) < 0.05,
                "compte_4752": round(g("compte_4752"), 2),
                "compte_4742": round(g("compte_4742"), 2),
                "provision": round(g("provision"), 2),
            },
        })
        vv_prec, cout_prec = vv, cout
    return {"situation_initiale": init, "exercices": exercices}


# ------------------------------------------------------------ stress inverse ----

def _premier_franchissement(chocs, franchi):
    """Choc le plus proche de 0 pour lequel ``franchi`` est vrai (chocs triés depuis 0)."""
    for c, f in zip(chocs, franchi):
        if f:
            return float(c)
    return None


def stress_inverse(p: Parametres, cours_initial: float, precision: float = 0.001) -> dict:
    """Chocs sur le premier exercice qui font franchir chaque seuil.

    Méthode : on calcule une grille de chocs, de 0 vers -99 % et de 0 vers +500 %
    (trajectoire linéaire sur 12 mois, puis cours stable jusqu'au paiement de l'IS),
    on repère le premier choc qui franchit le seuil, puis on affine par dichotomie
    jusqu'à ``precision``. On suppose le franchissement monotone entre deux points
    de la grille ; si le seuil est déjà franchi sans choc, le résultat est 0.
    """
    q = replace(p, n_exercices=1)
    m = mois_necessaires(q)

    def indicateurs(chocs):
        cours = np.vstack([trajectoire_choc(cours_initial, c, m) for c in chocs])
        r = simuler(q, cours)
        forcees = r["ventes_impot"] + r["ventes_options"] + r["ventes_exploitation"]
        return {
            "minimum": r["marge_reglementaire"][:, 0] < 0,
            "seuil_130": r["sous_seuil_liquide"][:, 0].astype(bool),
            "vente_forcee": forcees > 0,
            "defaut": r["defaut_tresorerie"].astype(bool),
        }

    criteres = ("minimum", "seuil_130", "vente_forcee", "defaut")
    sortie = {}
    for sens, borne in (("baisse", -0.99), ("hausse", 5.0)):
        grille = np.linspace(0.0, borne, 200)
        ind = indicateurs(grille)
        for cle in criteres:
            c = _premier_franchissement(grille, ind[cle])
            if c is not None and c != 0.0:
                j = int(np.flatnonzero(grille == c)[0])
                bas, haut = float(grille[j - 1]), c          # bas : pas franchi ; haut : franchi
                while abs(haut - bas) > precision:
                    milieu = 0.5 * (bas + haut)
                    if indicateurs([milieu])[cle][0]:
                        haut = milieu
                    else:
                        bas = milieu
                c = haut
            sortie.setdefault(cle, {})[sens] = None if c is None else {
                "choc": c, "cours": cours_initial * (1.0 + c)}
    return {
        "seuils": sortie,
        "methode": {"horizon": "premier exercice", "grille": 200, "precision": precision,
                    "borne_baisse": -0.99, "borne_hausse": 5.0},
        "situation_initiale": situation_initiale(p, cours_initial),
    }


# --------------------------------------------------- décomposition options ----

def decomposition_couverture(res: dict, part_pires: float = 0.05) -> dict:
    """Composantes du résultat des options, en moyenne sur toutes les trajectoires et sur les
    ``part_pires`` trajectoires dont la marge la plus basse est la plus faible."""
    marge_min = res["marge_reglementaire"].min(axis=1)
    pire_k = res["marge_reglementaire"].argmin(axis=1)
    n = marge_min.size
    idx = np.argsort(marge_min)[: max(1, int(round(part_pires * n)))]
    lignes = np.arange(n)
    composantes = {
        "prime_nette_payee": res["prime_nette"].sum(axis=1),
        "frais_options": res["frais_options"].sum(axis=1),
        "reglements_euros": res["flux_options"].sum(axis=1),
        "resultat_options_compta": res["options_en_resultat"].sum(axis=1),
        "btc_livres": res["btc_livres_total"],
        "produit_livraisons": res["livraisons_options"],
        "hausse_abandonnee": res["hausse_abandonnee"].sum(axis=1),
        "ventes_forcees_options": res["ventes_options"],
        "gain_latent_non_comptabilise": res["compte_4752"][lignes, pire_k],
        "provision": res["provision"][lignes, pire_k],
        "resultat_cession": res["resultat_cession"][lignes, pire_k],
        "variation_cours": res["cours"][lignes, pire_k] / res["cours_depart"] - 1.0,
        "marge_min": marge_min,
    }
    return {
        "toutes": {k: float(np.mean(v)) for k, v in composantes.items()},
        "pires": {k: float(np.mean(v[idx])) for k, v in composantes.items()},
        "part_pires": part_pires,
        "n_pires": int(idx.size),
    }


# ------------------------------------------------------- optimisation ----

def _risques(res: dict) -> dict:
    forcees = res["ventes_impot"] + res["ventes_options"] + res["ventes_exploitation"]
    return {
        "proba_sous_minimum": float(res["sous_minimum"].any(axis=1).mean()),
        "proba_vente_forcee": float((forcees > 0).mean()),
        "marge_min_p5": float(np.percentile(res["marge_reglementaire"].min(axis=1), 5)),
    }


def optimiser_couverture(p: Parametres, cours: np.ndarray, contrainte: str = "proba_sous_minimum",
                         limite: float = 0.10, parts=(0.2, 0.4, 0.6, 0.8, 1.0),
                         k_puts=(0.7, 0.8, 0.9), k_calls=(1.3, 1.5, 2.0), critere_cout: str = "economique") -> dict:
    """Couvertures (puts, collar) testées sur une grille, sur les mêmes trajectoires.

    Deux coûts par an : « decaisse », prime nette + frais payés (médiane), ce que la trésorerie
    décaisse pour la protection ; « economique », perte moyenne des options sur les mêmes
    trajectoires (primes, frais et règlements), qui compte la hausse abandonnée d'un collar.
    ``critere_cout`` choisit celui qui classe les solutions.
    Une solution est admissible si l'indicateur ``contrainte`` est ≤ ``limite``
    (probabilité) ou ≥ ``limite`` (marge au 5e centile, en euros).
    """
    if contrainte not in ("proba_sous_minimum", "proba_vente_forcee", "marge_min_p5"):
        raise ValueError("contrainte inconnue")
    if critere_cout not in ("economique", "decaisse"):
        raise ValueError("critère de coût : 'economique' ou 'decaisse'")
    cle_cout = "cout_economique" if critere_cout == "economique" else "cout_annuel"
    base = replace(p.couverture)
    candidats = [("aucune", 0.0, base.k_put, base.k_call)]
    for part in parts:
        for kp in k_puts:
            candidats.append(("puts", part, kp, base.k_call))
            for kc in k_calls:
                candidats.append(("collar", part, kp, kc))
    lignes = []
    for strat, part, kp, kc in candidats:
        cv = replace(base, strategie=strat, part=part, k_put=kp, k_call=kc)
        r = simuler(replace(p, couverture=cv), cours)
        E = r["prime_nette"].shape[1]
        cout = float(np.median((r["prime_nette"] + r["frais_options"]).sum(axis=1) / E))
        risques = _risques(r)
        valeur = risques[contrainte]
        admissible = valeur >= limite if contrainte == "marge_min_p5" else valeur <= limite
        lignes.append({
            "strategie": strat, "part": part, "k_put": kp, "k_call": kc if strat == "collar" else None,
            "cout_annuel": cout,
            "cout_economique": float(-np.mean((r["flux_options"] - r["prime_nette"] - r["frais_options"]).sum(axis=1) / E)),
            "resultat_options_moyen": float(np.mean(r["options_en_resultat"].sum(axis=1) / E)),
            "hausse_abandonnee": float(np.median(r["hausse_abandonnee"].sum(axis=1))),
            **risques, "admissible": bool(admissible),
        })
    admissibles = sorted((l for l in lignes if l["admissible"]), key=lambda l: l[cle_cout])
    # Frontière : pour chaque niveau de coût croissant, la solution qui améliore le risque.
    croissant = contrainte != "marge_min_p5"
    frontiere, meilleur = [], None
    for l in sorted(lignes, key=lambda l: l[cle_cout]):
        v = l[contrainte]
        if meilleur is None or (v < meilleur if croissant else v > meilleur):
            frontiere.append(l)
            meilleur = v
    return {
        "contrainte": contrainte, "limite": limite, "critere_cout": critere_cout, "n_candidats": len(lignes),
        "n_trajectoires": int(cours.shape[0]),
        "meilleure": admissibles[0] if admissibles else None,
        "admissibles": admissibles[:10],
        "frontiere": frontiere,
        "sans_couverture": lignes[0],
    }


# ------------------------------------------------------ politiques ----

def comparer_politiques(p: Parametres, cours: np.ndarray, allocations=(0.0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85)) -> dict:
    """Allocations bitcoin / euros sur les mêmes trajectoires.

    Valeur totale = trésorerie (euros + collatéral) + bitcoin à la valeur de marché. Pour
    chaque allocation, la trésorerie totale d'ouverture est répartie au cours de départ
    (achat ou vente au cours, sans frais) ; la politique « actuelle » garde les lots
    réels, avec leur coût historique. Le rendement inclut le résultat hors bitcoin et
    l'impôt, identiques d'une politique à l'autre hors effet du bitcoin.
    """
    cours = np.asarray(cours, dtype=float)
    s0 = float(cours[0, 0])
    if np.any(cours[:, 0] != s0):
        raise ValueError("toutes les trajectoires doivent partir du même cours")
    init = situation_initiale(p, s0)
    total = init["valeur_portefeuille"]
    E = p.n_exercices

    def mesurer(nom, q, allocation):
        r = simuler(q, cours)
        final = r["tresorerie"][:, -1] + r["valeur_venale"][:, -1]
        # Patrimoine final négatif (trésorerie à découvert après épuisement du bitcoin) : perte totale, -100 %.
        rendement = np.where(final > 0, (np.maximum(final, 1e-12) / total) ** (1.0 / E) - 1.0, -1.0)
        forcees = r["ventes_impot"] + r["ventes_options"] + r["ventes_exploitation"]
        avec = forcees > 0
        return {
            "nom": nom, "allocation": allocation,
            "rendement_median": float(np.median(rendement)),
            "rendement_p5": float(np.percentile(rendement, 5)),
            "perte_p5": float(np.percentile(final - total, 5)),
            "drawdown_p95": float(np.percentile(r["drawdown_tresorerie"], 95)),
            "proba_sous_minimum": float(r["sous_minimum"].any(axis=1).mean()),
            "proba_sous_seuil_liquide": float(r["sous_seuil_liquide"].any(axis=1).mean()),
            "proba_vente_forcee": float(avec.mean()),
            "vente_forcee_mediane_si": float(np.median(forcees[avec])) if avec.any() else 0.0,
            "proba_defaut": float(r["defaut_tresorerie"].mean()),
            "marge_min_p5": float(np.percentile(r["marge_reglementaire"].min(axis=1), 5)),
        }

    lignes = [mesurer("actuelle", p, init["allocation_btc"])]
    for a in allocations:
        if not 0.0 <= a < 1.0:
            raise ValueError("allocation entre 0 et 1 (1 exclu)")
        q_btc = max(a * total / s0, 1e-9)
        variante = replace(p, lots=[(q_btc, s0)], methode="CUMP", tresorerie_eur=(1.0 - a) * total)
        lignes.append(mesurer(f"{round(a * 100)} %", variante, a))
    return {"tresorerie_totale": total, "cours_depart": s0, "politiques": lignes,
            "n_trajectoires": int(cours.shape[0]), "n_exercices": E}
