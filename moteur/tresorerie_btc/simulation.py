"""Simulation vectorisée d'une trésorerie bitcoin sur plusieurs exercices.

Calendrier mensuel : le mois 0 est la clôture d'ouverture (31/12 de l'année de
départ). Les clôtures tombent aux mois 12, 24, ... L'impôt d'un exercice est payé
``mois_paiement_is`` mois après sa clôture (solde de l'IS en mai, acomptes ignorés).

Flux de trésorerie en euros :
* le résultat hors bitcoin est encaissé par douzièmes (approximation : résultat = trésorerie) ;
* comptabilité de couverture (option) : le résultat des options est différé au bilan
  tant que le bitcoin couvert est détenu ; il réduit la provision (art. 619-12 et 420-6)
  et passe en résultat à la cession. Sans elle, une perte sur call vendu passe en
  résultat alors que le gain latent du bitcoin couvert reste au 4752 ;
* l'IS est décaissé à sa date ; les primes d'options à chaque clôture ;
* si la trésorerie passe sous ``tresorerie_minimum``, on vend juste assez de bitcoin
  (vente forcée). Ce qui manque encore une fois le bitcoin épuisé est un défaut de trésorerie.

Fonds propres : capitaux propres d'ouverture + résultats nets cumulés (pas de dividende).
Ils sont comparés au minimum AMF (art. 317-2) et la trésorerie en euros au seuil de
placement liquide de 130 % (art. 317-3).
"""

from dataclasses import dataclass, field

import numpy as np

from .amf import fonds_propres_minimum, seuil_placement_liquide
from .fiscal import impot_societes, imputer_deficits
from .options import Couverture


@dataclass
class Parametres:
    lots: list = field(default_factory=lambda: [(40.0, 85_000.0)])   # (quantité, prix unitaire), ordre d'achat
    methode: str = "CUMP"
    tresorerie_eur: float = 2_000_000.0
    capitaux_propres: float = 4_500_000.0          # y compris le bitcoin au coût
    frais_generaux: float = 1_600_000.0
    encours_geres: float = 400_000_000.0
    resultat_hors_btc: float = 300_000.0             # résultat annuel avant IS, hors bitcoin
    taux_is: float = 0.25
    taux_reduit_pme: bool = False
    lecture_fiscale: str = "A"
    provision_deductible: bool = False
    deficit_reporte: float = 0.0
    frais_cession: float = 0.002
    tresorerie_minimum: float = 0.0
    mois_paiement_is: int = 5
    n_exercices: int = 3
    couverture: Couverture = field(default_factory=Couverture)
    comptabilite_couverture: bool = False

    def __post_init__(self):
        if self.methode not in ("CUMP", "FIFO"):
            raise ValueError("méthode : 'CUMP' ou 'FIFO'")
        if self.lecture_fiscale not in ("A", "B"):
            raise ValueError("lecture fiscale : 'A' ou 'B'")
        if not self.lots or any(q <= 0 or p <= 0 for q, p in self.lots):
            raise ValueError("au moins un lot de bitcoin positif")
        if self.n_exercices < 1:
            raise ValueError("au moins un exercice")
        if not 1 <= self.mois_paiement_is <= 11:
            raise ValueError("mois de paiement de l'IS entre 1 et 11")


def mois_necessaires(p: Parametres) -> int:
    return 12 * p.n_exercices + p.mois_paiement_is


def simuler(p: Parametres, cours: np.ndarray) -> dict:
    """``cours`` : forme (n, m+1) avec m ≥ mois_necessaires(p). Renvoie des tableaux (n, n_exercices)."""
    cours = np.asarray(cours, dtype=float)
    n, colonnes = cours.shape
    if colonnes - 1 < mois_necessaires(p):
        raise ValueError(f"il faut au moins {mois_necessaires(p)} mois de trajectoire")
    E = p.n_exercices

    # lots : quantités par trajectoire, coûts unitaires communs
    q_lots = np.array([q for q, _ in p.lots], dtype=float)
    c_lots = np.array([c for _, c in p.lots], dtype=float)
    if p.methode == "CUMP":
        c_lots = np.array([np.dot(q_lots, c_lots) / q_lots.sum()])
        q_lots = np.array([q_lots.sum()])
    lots = np.tile(q_lots, (n, 1))

    def quantite():
        return lots.sum(axis=1)

    def cout_total():
        return lots @ c_lots

    tresorerie = np.full(n, p.tresorerie_eur)
    capitaux = np.full(n, p.capitaux_propres)
    deficit = np.full(n, p.deficit_reporte)
    provision = np.zeros(n)
    base_fiscale_b = cout_total()                  # lecture B : base = coût à l'ouverture
    realise = np.zeros(n)                           # résultat de cession de l'exercice
    produits_cession = np.zeros(n)
    cout_cede = np.zeros(n)
    frais = np.zeros(n)
    is_a_payer = np.zeros(n)
    mois_vente_forcee = np.full(n, -1)
    defaut_tresorerie = np.zeros(n, dtype=bool)
    btc_vendus_force = np.zeros(n)
    couverture_differee = np.zeros(n)              # résultat de couverture en attente (art. 628-11)
    liberation = np.zeros(n)

    minimum_amf = fonds_propres_minimum(p.frais_generaux, p.encours_geres)
    seuil_liquide = seuil_placement_liquide(minimum_amf)
    cv = p.couverture
    prime_rel = cv.prime_nette_relative()
    q_couverts = np.zeros(n)
    cours_ouverture = cours[:, 0].copy()

    def ouvrir_couverture(t):
        nonlocal q_couverts, tresorerie
        q_couverts = cv.part * quantite() if cv.strategie != "aucune" else np.zeros(n)
        cours_ouverture[:] = cours[:, t]
        tresorerie = tresorerie - prime_rel * q_couverts * cours[:, t]

    def vendre_si_besoin(t):
        nonlocal tresorerie, lots
        manque = p.tresorerie_minimum - tresorerie
        besoin = manque > 1e-9
        if not besoin.any():
            return
        s = cours[:, t]
        q_dispo = quantite()
        q_vente = np.where(besoin, np.minimum(q_dispo, manque / (s * (1.0 - p.frais_cession))), 0.0)
        # coût de sortie : FIFO par cumul des lots (un seul lot en CUMP)
        cumul = np.cumsum(lots, axis=1)
        avant = cumul - lots
        pris = np.clip(q_vente[:, None] - avant, 0.0, lots)
        cout = pris @ c_lots
        lots = lots - pris
        produit = q_vente * s
        f = produit * p.frais_cession
        tresorerie = tresorerie + produit - f
        produits_cession[:] += produit
        cout_cede[:] += cout
        realise[:] += produit - cout
        fraction = np.where(q_dispo > 0, q_vente / np.where(q_dispo > 0, q_dispo, 1.0), 0.0)
        liberation[:] += couverture_differee * fraction
        couverture_differee[:] -= couverture_differee * fraction
        frais[:] += f
        btc_vendus_force[:] += q_vente
        nouvelle = besoin & (q_vente > 0) & (mois_vente_forcee < 0)
        mois_vente_forcee[nouvelle] = t
        defaut_tresorerie[:] |= besoin & (tresorerie < p.tresorerie_minimum - 1e-6)

    sorties = {k: np.zeros((n, E)) for k in (
        "cours", "quantite", "valeur_venale", "cout", "compte_4752", "provision", "variation_provision",
        "resultat_cession", "resultat_options", "resultat_btc", "resultat_fiscal", "impot",
        "resultat_net", "capitaux_propres", "couverture_differee", "prime_nette", "hausse_abandonnee", "tresorerie", "sous_minimum", "sous_seuil_liquide")}
    tresorerie_apres_is = np.zeros((n, E))

    ouvrir_couverture(0)
    vendre_si_besoin(0)
    exercice_paye = 0
    for t in range(1, mois_necessaires(p) + 1):
        tresorerie = tresorerie + p.resultat_hors_btc / 12.0
        if t % 12 == 0 and t // 12 <= E:
            k = t // 12 - 1
            s = cours[:, t]
            resultat_options = q_couverts * (cv.flux_echeance(cours_ouverture, s) - prime_rel * cours_ouverture)
            sorties["prime_nette"][:, k] = prime_rel * q_couverts * cours_ouverture
            sorties["hausse_abandonnee"][:, k] = q_couverts * np.maximum(s - cv.k_call * cours_ouverture, 0.0) \
                if cv.strategie != "aucune" else 0.0
            if p.comptabilite_couverture:
                couverture_differee += resultat_options
                options_compta = liberation.copy()
            else:
                options_compta = resultat_options + liberation
            tresorerie = tresorerie + q_couverts * cv.flux_echeance(cours_ouverture, s)
            vv = quantite() * s
            cout = cout_total()
            nouvelle_provision = np.maximum(cout - vv - couverture_differee, 0.0)
            dprov = nouvelle_provision - provision
            resultat_btc = realise + options_compta - dprov - frais
            resultat_av_is = p.resultat_hors_btc + resultat_btc
            if p.lecture_fiscale == "A":
                fiscal = resultat_av_is + (0.0 if p.provision_deductible else dprov)
            else:
                variation_b = vv + produits_cession - base_fiscale_b
                fiscal = p.resultat_hors_btc - frais + resultat_options + variation_b
                base_fiscale_b = vv.copy()
            base, deficit = imputer_deficits(fiscal, deficit)
            impot = impot_societes(base, p.taux_reduit_pme, p.taux_is)
            resultat_net = resultat_av_is - impot
            capitaux = capitaux + resultat_net
            provision = nouvelle_provision
            sorties["cours"][:, k] = s
            sorties["quantite"][:, k] = quantite()
            sorties["valeur_venale"][:, k] = vv
            sorties["cout"][:, k] = cout
            sorties["compte_4752"][:, k] = np.maximum(vv - cout, 0.0)
            sorties["provision"][:, k] = provision
            sorties["variation_provision"][:, k] = dprov
            sorties["resultat_cession"][:, k] = realise
            sorties["resultat_options"][:, k] = resultat_options
            sorties["couverture_differee"][:, k] = couverture_differee
            sorties["resultat_btc"][:, k] = resultat_btc
            sorties["resultat_fiscal"][:, k] = fiscal
            sorties["impot"][:, k] = impot
            sorties["resultat_net"][:, k] = resultat_net
            sorties["capitaux_propres"][:, k] = capitaux
            sorties["tresorerie"][:, k] = tresorerie
            sorties["sous_minimum"][:, k] = capitaux < minimum_amf
            sorties["sous_seuil_liquide"][:, k] = tresorerie < np.minimum(capitaux, seuil_liquide)
            is_a_payer = impot
            realise[:] = 0.0
            liberation[:] = 0.0
            produits_cession[:] = 0.0
            cout_cede[:] = 0.0
            frais[:] = 0.0
            if k + 1 < E:
                ouvrir_couverture(t)
            else:
                q_couverts = np.zeros(n)
            vendre_si_besoin(t)
        if t > 12 and (t - p.mois_paiement_is) % 12 == 0 and exercice_paye < E:
            tresorerie = tresorerie - is_a_payer
            vendre_si_besoin(t)
            tresorerie_apres_is[:, exercice_paye] = tresorerie
            exercice_paye += 1

    sorties.update({
        "minimum_amf": minimum_amf,
        "seuil_liquide": seuil_liquide,
        "mois_vente_forcee": mois_vente_forcee,
        "btc_vendus_force": btc_vendus_force,
        "defaut_tresorerie": defaut_tresorerie,
        "tresorerie_apres_is": tresorerie_apres_is,
        "prime_nette_relative": prime_rel,
    })
    return sorties


def synthese(res: dict, annee_depart: int = 2026) -> dict:
    """Indicateurs agrégés, prêts à afficher (types Python simples)."""
    n, E = res["capitaux_propres"].shape
    def q(a, pct):
        v = np.percentile(a, pct, axis=0)
        return [float(x) for x in np.ravel(v)]
    vf = res["mois_vente_forcee"]
    annees = {}
    for m in vf[vf >= 0]:
        annee = annee_depart + -(-int(m) // 12)       # mois 1 à 12 : année de départ + 1
        annees[annee] = annees.get(annee, 0) + 1
    return {
        "n_trajectoires": int(n),
        "exercices": [annee_depart + k + 1 for k in range(E)],
        "minimum_amf": float(res["minimum_amf"]),
        "seuil_liquide": float(res["seuil_liquide"]),
        "proba_sous_minimum": float(res["sous_minimum"].any(axis=1).mean()),
        "proba_sous_seuil_liquide": float(res["sous_seuil_liquide"].any(axis=1).mean()),
        "proba_vente_forcee": float((vf >= 0).mean()),
        "proba_defaut_tresorerie": float(res["defaut_tresorerie"].mean()),
        "ventes_forcees_par_annee": {str(k): v / n for k, v in sorted(annees.items())},
        "impot_cumule_quantiles": q(res["impot"].sum(axis=1), [5, 50, 95]),
        "impot_quantiles": {str(p): q(res["impot"], p) for p in (5, 50, 95)},
        "resultat_btc_quantiles": {str(p): q(res["resultat_btc"], p) for p in (5, 25, 50, 75, 95)},
        "capitaux_propres_quantiles": {str(p): q(res["capitaux_propres"], p) for p in (5, 25, 50, 75, 95)},
        "cours_quantiles": {str(p): q(res["cours"], p) for p in (5, 25, 50, 75, 95)},
        "provision_max_quantiles": q(res["provision"].max(axis=1), [50, 95]),
        "gain_latent_median": q(res["compte_4752"], 50),
        "part_resultat_btc_nul": float((np.abs(res["resultat_btc"][:, 0]) < 1.0).mean()),
    }
