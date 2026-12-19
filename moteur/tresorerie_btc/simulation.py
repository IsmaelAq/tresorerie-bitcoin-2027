"""Simulation vectorisée d'une trésorerie bitcoin sur plusieurs exercices.

Calendrier mensuel : le mois 0 est la clôture d'ouverture (31/12 de l'année de départ).
Les clôtures tombent aux mois 12, 24, ... L'impôt d'un exercice est payé
``mois_paiement_is`` mois après sa clôture (solde de l'IS en mai ; acomptes ignorés).

Flux de trésorerie en euros :
* le résultat hors bitcoin est encaissé par douzièmes (approximation : résultat = trésorerie) ;
* l'IS est décaissé à sa date ; primes, frais et collatéral des options à chaque clôture ;
  le règlement des options à l'échéance suivante ;
* ventes volontaires : une fraction fixe des bitcoins est vendue à chaque clôture ;
* ventes nécessaires : si la trésorerie libre passe sous ``tresorerie_minimum``, on vend
  juste assez de bitcoin, en notant le motif (exploitation, impôt ou options). Ce qui manque encore une
  fois le bitcoin épuisé est un défaut de trésorerie.

Comptabilité (PCG art. 619-12, 619-15) : valeur vénale à la clôture, écart au bilan
(4742 / 4752), provision pour perte latente, résultat de cession au coût FIFO ou CUMP.
Comptabilité de couverture (option, art. 628-6 et 628-11) : le résultat des options est
différé au bilan tant que le bitcoin couvert est détenu ; il réduit la provision (art.
619-12, renvoi à l'art. 420-6) et passe en résultat à la cession, au prorata. Son
application suppose une relation de couverture éligible et documentée.

Fonds propres : capitaux propres d'ouverture + résultats nets cumulés (pas de dividende).
Fonds propres réglementaires = capitaux propres − déductions prudentielles saisies.
Ils sont comparés au minimum AMF (art. 317-2 ou 321-10 selon le statut) à chaque
clôture, et la trésorerie libre au seuil de placement liquide de 130 % (art. 317-3 / 321-11).
"""

from dataclasses import dataclass, field

import numpy as np

from .amf import exigence
from .fiscal import PLAFOND_TAUX_REDUIT, impot_societes, imputer_deficits
from .options import Couverture

# Ventes nécessaires (comptées comme forcées) : décaissement qui oblige à vendre du bitcoin.
HORIZON_ALERTE = 3   # mois : horizon de l'alerte de trésorerie anticipée
MOTIFS = ("exploitation", "impot", "primes_options", "collateral", "reglement_options")
MOTIFS_OPTIONS = ("primes_options", "collateral", "reglement_options")
# Sorties de bitcoin non forcées : ventes décidées et livraisons prévues au contrat d'option.
MOTIFS_NON_FORCES = ("volontaire", "livraison_options")


@dataclass
class Parametres:
    lots: list = field(default_factory=lambda: [(40.0, 85_000.0)])   # (quantité, prix unitaire), ordre d'achat
    methode: str = "CUMP"
    tresorerie_eur: float = 2_000_000.0
    capitaux_propres: float = 4_500_000.0          # au 31/12 de départ, après la provision d'ouverture (art. 619-12)
    deductions_prudentielles: float = 0.0
    frais_generaux: float = 1_600_000.0
    encours_geres: float = 400_000_000.0
    statut: str = "FIA_OPCVM"
    encours_fia: float = 0.0
    assurance_rc_pro: bool = True
    resultat_hors_btc: float = 300_000.0           # résultat annuel avant IS, hors bitcoin
    taux_is: float = 0.25
    taux_reduit_pme: bool = False
    plafond_taux_reduit: float = PLAFOND_TAUX_REDUIT
    contribution_sociale: bool = True
    lecture_fiscale: str = "A"
    provision_deductible: bool = False
    deficit_reporte: float = 0.0
    frais_cession: float = 0.002
    tresorerie_minimum: float = 0.0
    vente_volontaire: float = 0.0                  # fraction des bitcoins vendue à chaque clôture
    mois_paiement_is: int = 5
    n_exercices: int = 3
    couverture: Couverture = field(default_factory=Couverture)
    comptabilite_couverture: bool = False
    reglement_options: str = "especes"             # "especes" : dénouement en euros ; "livraison" : bitcoin livré
    provision_ouverture: bool = True               # perte latente d'ouverture déjà provisionnée dans les capitaux propres
    # Lecture B : base fiscale d'ouverture du bitcoin. "valeur_venale" : seules les variations à partir du
    # 31/12 de départ sont imposées ; "cout" : la variation antérieure (coût → valeur vénale) est prise en 2027.
    base_fiscale_b_ouverture: str = "valeur_venale"
    # Comptabilité de couverture : part du résultat des options désignée et efficace (différée) ;
    # le reste va directement en résultat. Hypothèse à démontrer (documentation, tests d'efficacité).
    efficacite_couverture: float = 1.0
    # Flux de trésorerie : part du résultat hors bitcoin encaissée dans l'exercice, et calendrier.
    conversion_tresorerie: float = 1.0
    profil_flux: str = "mensuel"                  # "mensuel", "trimestriel" ou "annuel" (fin d'exercice)
    # Autres actifs éligibles au placement des fonds propres (OPC monétaires, dépôts à terme…), hors trésorerie.
    autres_actifs_eligibles: float = 0.0
    # Part des revenus de la société liée au cours du bitcoin (commissions sur des encours en bitcoin) :
    # revenus = (résultat hors bitcoin + frais généraux) × (1 − l + l × S_t / S_0) ; les frais généraux sont fixes.
    part_revenus_btc: float = 0.0

    def __post_init__(self):
        if self.base_fiscale_b_ouverture not in ("valeur_venale", "cout"):
            raise ValueError("base fiscale B d'ouverture : 'valeur_venale' ou 'cout'")
        if not 0.0 <= self.efficacite_couverture <= 1.0 or not 0.0 <= self.conversion_tresorerie <= 1.0:
            raise ValueError("efficacité et conversion entre 0 et 1")
        if self.profil_flux not in ("mensuel", "trimestriel", "annuel"):
            raise ValueError("profil de flux : 'mensuel', 'trimestriel' ou 'annuel'")
        if not 0.0 <= self.part_revenus_btc <= 1.0:
            raise ValueError("part des revenus liée au bitcoin entre 0 et 1")
        if self.autres_actifs_eligibles < 0:
            raise ValueError("autres actifs éligibles positifs")
        if self.reglement_options not in ("especes", "livraison"):
            raise ValueError("règlement des options : 'especes' ou 'livraison'")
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
        if not 0.0 <= self.vente_volontaire <= 1.0:
            raise ValueError("vente volontaire entre 0 et 1")
        if self.tresorerie_eur < 0 or self.frais_generaux < 0 or self.encours_geres < 0:
            raise ValueError("trésorerie, frais généraux et encours positifs")
        if not 0.0 <= self.taux_is < 1.0 or not 0.0 <= self.frais_cession < 1.0:
            raise ValueError("taux invalides")


def mois_necessaires(p: Parametres) -> int:
    return 12 * p.n_exercices + p.mois_paiement_is


def exigence_parametres(p: Parametres) -> dict:
    return exigence(p.statut, p.frais_generaux, p.encours_geres, p.encours_fia, p.assurance_rc_pro)


def situation_initiale(p: Parametres, cours_depart: float) -> dict:
    """Bilan d'ouverture (31/12 de l'année de départ), identique pour tous les modules."""
    q = sum(x for x, _ in p.lots)
    cout = sum(x * c for x, c in p.lots)
    vv = q * cours_depart
    provision = max(cout - vv, 0.0) if p.provision_ouverture else 0.0
    ex = exigence_parametres(p)
    fpr = p.capitaux_propres - p.deductions_prudentielles
    return {
        "cours": cours_depart, "quantite": q, "cout": cout, "valeur_btc": vv,
        "tresorerie_eur": p.tresorerie_eur, "valeur_portefeuille": vv + p.tresorerie_eur,
        "allocation_btc": vv / (vv + p.tresorerie_eur) if vv + p.tresorerie_eur > 0 else 0.0,
        "compte_4752": max(vv - cout, 0.0), "compte_4742": max(cout - vv, 0.0),
        "provision": provision, "provision_ouverture_constatee": p.provision_ouverture,
        "capitaux_propres": p.capitaux_propres, "fonds_propres_reglementaires": fpr,
        "minimum_amf": ex["minimum"], "marge_reglementaire": fpr - ex["minimum"],
    }


def simuler(p: Parametres, cours: np.ndarray) -> dict:
    """``cours`` : forme (n, m+1) avec m ≥ mois_necessaires(p). Renvoie des tableaux (n, n_exercices)."""
    cours = np.asarray(cours, dtype=float)
    n, colonnes = cours.shape
    T = mois_necessaires(p)
    if colonnes - 1 < T:
        raise ValueError(f"il faut au moins {T} mois de trajectoire")
    if np.any(cours <= 0):
        raise ValueError("cours strictement positifs attendus")
    E = p.n_exercices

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
    collateral = np.zeros(n)
    capitaux = np.full(n, p.capitaux_propres)
    deficit = np.full(n, p.deficit_reporte)
    # Perte latente d'ouverture : déjà provisionnée au 31/12 de départ (capitaux propres saisis
    # après provision), sauf si l'utilisateur indique qu'elle ne l'est pas encore.
    provision = (np.maximum(cout_total() - quantite() * cours[:, 0], 0.0) if p.provision_ouverture
                 else np.zeros(n))
    provision_initiale = provision.copy()
    base_fiscale_b = (quantite() * cours[:, 0] if p.base_fiscale_b_ouverture == "valeur_venale"
                      else cout_total())
    realise = np.zeros(n)
    produits_cession = np.zeros(n)
    frais = np.zeros(n)
    is_a_payer = np.zeros(n)
    differe_put = np.zeros(n)        # résultat différé de la jambe put (couvre la baisse)
    differe_call = np.zeros(n)       # résultat différé de la jambe call d'un collar (limite la hausse)
    liberation = np.zeros(n)
    mois_vente_forcee = np.full(n, -1)
    # Alerte de trésorerie anticipée : premier mois où la trésorerie, si elle continuait à baisser au rythme
    # du dernier mois pendant HORIZON_ALERTE mois, passerait sous la trésorerie minimum (ou sous 0).
    mois_alerte_tresorerie = np.full(n, -1)
    defaut_tresorerie = np.zeros(n, dtype=bool)
    btc_vendus_force = np.zeros(n)
    btc_vendus_volontaire = np.zeros(n)
    ventes = {m: np.zeros(n) for m in MOTIFS + MOTIFS_NON_FORCES}
    btc_livres = np.zeros(n)
    tresorerie_mensuelle = np.zeros((n, T + 1))
    valeur_totale_max = tresorerie + quantite() * cours[:, 0]
    drawdown_tresorerie = np.zeros(n)

    ex = exigence_parametres(p)
    minimum_amf, seuil_liquide = ex["minimum"], ex["seuil_placement"]
    cv = p.couverture
    prime_rel, frais_rel, coll_rel = cv.prime_nette_relative(), cv.frais_relatifs(), cv.collateral_relatif()
    q_couverts = np.zeros(n)
    cours_ouverture = cours[:, 0].copy()

    cout_sorti = np.zeros(n)

    def ceder(t, q_vente, prix=None):
        """Cède q_vente bitcoins au cours du mois t (ou au prix donné) ; renvoie le produit net de frais."""
        nonlocal lots
        s = cours[:, t] if prix is None else prix
        q_dispo = quantite()
        cumul = np.cumsum(lots, axis=1)
        pris = np.clip(q_vente[:, None] - (cumul - lots), 0.0, lots)
        cout = pris @ c_lots
        lots = lots - pris
        produit = q_vente * s
        f = produit * p.frais_cession
        produits_cession[:] += produit
        cout_sorti[:] += cout
        realise[:] += produit - cout
        frais[:] += f
        fraction = np.where(q_dispo > 0, q_vente / np.where(q_dispo > 0, q_dispo, 1.0), 0.0)
        liberation[:] += (differe_put + differe_call) * fraction
        differe_put[:] -= differe_put * fraction
        differe_call[:] -= differe_call * fraction
        return produit - f

    def vendre_si_besoin(t, motif):
        nonlocal tresorerie
        manque = p.tresorerie_minimum - tresorerie
        besoin = manque > 1e-9
        if not besoin.any():
            return
        s = cours[:, t]
        q_vente = np.where(besoin, np.minimum(quantite(), manque / (s * (1.0 - p.frais_cession))), 0.0)
        net = ceder(t, q_vente)
        tresorerie = tresorerie + net
        ventes[motif][:] += net
        btc_vendus_force[:] += q_vente
        nouvelle = besoin & (q_vente > 0) & (mois_vente_forcee < 0)
        mois_vente_forcee[nouvelle] = t
        defaut_tresorerie[:] |= besoin & (tresorerie < p.tresorerie_minimum - 1e-6)

    def ouvrir_couverture(t):
        nonlocal q_couverts, tresorerie, collateral
        q_couverts = cv.part * quantite() if cv.strategie != "aucune" else np.zeros(n)
        cours_ouverture[:] = cours[:, t]
        notionnel = q_couverts * cours[:, t]
        tresorerie = tresorerie - (prime_rel + frais_rel) * notionnel
        vendre_si_besoin(t, "primes_options")
        collateral = coll_rel * notionnel
        tresorerie = tresorerie - collateral
        vendre_si_besoin(t, "collateral")

    cles = ("cours", "quantite", "valeur_venale", "cout", "compte_4752", "compte_4742", "provision",
            "variation_provision", "resultat_cession", "resultat_options", "couverture_differee",
            "prime_nette", "frais_options", "hausse_abandonnee", "resultat_btc", "resultat_comptable_av_is",
            "reintegrations", "resultat_fiscal", "base_imposable", "impot", "resultat_net", "capitaux_propres",
            "fonds_propres_reglementaires", "marge_reglementaire", "tresorerie", "tresorerie_libre",
            "collateral", "mois_couverts", "sous_minimum", "sous_seuil_liquide", "impot_decaisse",
            "tresorerie_apres_is", "produits_cession", "cout_sorti", "frais_cession", "flux_options",
            "btc_livres", "provision_ouverture", "options_en_resultat", "couverture_liberee", "resultat_hors_btc")
    sorties = {k: np.zeros((n, E)) for k in cles}

    revenus_annuels = p.resultat_hors_btc + p.frais_generaux
    resultat_exercice = np.zeros(n)      # résultat hors bitcoin cumulé de l'exercice en cours
    a_encaisser = np.zeros(n)            # résultat du mois non encore encaissé (calendrier des flux)

    def resultat_mois(t):
        """Résultat hors bitcoin du mois t : revenus en partie liés au cours, frais généraux fixes."""
        if p.part_revenus_btc == 0.0:
            return np.full(n, p.resultat_hors_btc / 12.0)
        indice = 1.0 - p.part_revenus_btc + p.part_revenus_btc * cours[:, t] / cours[:, 0]
        return (revenus_annuels * indice - p.frais_generaux) / 12.0

    def flux_exploitation(t):
        """Part encaissée du résultat hors bitcoin au mois t, selon le profil."""
        nonlocal a_encaisser
        r = resultat_mois(t)
        resultat_exercice[:] += r
        a_encaisser = a_encaisser + r
        paye = (p.profil_flux == "mensuel" or (p.profil_flux == "trimestriel" and t % 3 == 0)
                or (p.profil_flux == "annuel" and t % 12 == 0))
        if not paye:
            return 0.0
        flux, a_encaisser = p.conversion_tresorerie * a_encaisser, np.zeros(n)
        return flux

    prime_put_rel, prime_call_rel = cv.prime_put_relative(), cv.prime_call_relative()
    frais_jambe = cv.frais_transaction
    call_couvrant = cv.call_designable()

    tresorerie_mensuelle[:, 0] = tresorerie
    tresorerie_precedente = tresorerie.copy()
    ouvrir_couverture(0)
    exercice_paye = 0
    for t in range(1, T + 1):
        tresorerie = tresorerie + flux_exploitation(t)
        vendre_si_besoin(t, "exploitation")
        if t % 12 == 0 and t // 12 <= E:
            k = t // 12 - 1
            s = cours[:, t]
            if p.vente_volontaire > 0:
                q_v = p.vente_volontaire * quantite()
                net = ceder(t, q_v)
                tresorerie = tresorerie + net
                ventes["volontaire"][:] += net
                btc_vendus_volontaire[:] += q_v
            flux = q_couverts * cv.flux_echeance(cours_ouverture, s)
            resultat_options = flux - q_couverts * (prime_rel + frais_rel) * cours_ouverture
            sorties["provision_ouverture"][:, k] = provision
            if p.reglement_options == "livraison" and cv.strategie != "aucune":
                # Dénouement physique : le call exercé est réglé en livrant le bitcoin au prix d'exercice,
                # le put exercé en le cédant au prix d'exercice. Pas de flux en euros sur le règlement.
                k_c = cv.k_call * cours_ouverture
                k_p = cv.k_put * cours_ouverture
                exerce_call = (s > k_c) if cv.call else np.zeros(n, dtype=bool)
                exerce_put = (s < k_p) if cv.put else np.zeros(n, dtype=bool)
                q_liv = np.where(exerce_call | exerce_put, np.minimum(q_couverts, quantite()), 0.0)
                prix = np.where(exerce_call, k_c, np.where(exerce_put, k_p, s))
                net = ceder(t, q_liv, prix)
                tresorerie = tresorerie + net
                ventes["livraison_options"][:] += net
                btc_livres[:] += q_liv
                sorties["btc_livres"][:, k] = q_liv
                # Le résultat de l'option est alors inclus dans le résultat de cession (prix d'exercice).
                flux_compta = np.zeros(n)
                resultat_options = -q_couverts * (prime_rel + frais_rel) * cours_ouverture
                flux_put = flux_call = np.zeros(n)
            else:
                fp, fc = cv.flux_jambes(cours_ouverture, s)
                flux_put, flux_call = q_couverts * fp, q_couverts * fc
                flux_compta = flux
                tresorerie = tresorerie + flux
            tresorerie = tresorerie + collateral
            sorties["flux_options"][:, k] = flux_compta
            sorties["prime_nette"][:, k] = prime_rel * q_couverts * cours_ouverture
            sorties["frais_options"][:, k] = frais_rel * q_couverts * cours_ouverture
            sorties["hausse_abandonnee"][:, k] = (q_couverts * np.maximum(s - cv.k_call * cours_ouverture, 0.0)
                                                  if cv.call else 0.0)
            collateral = np.zeros(n)
            if p.comptabilite_couverture and cv.put:
                # Résultat par jambe (prime, frais et règlement) ; seule la part efficace est différée.
                notion = q_couverts * cours_ouverture
                res_put = flux_put - (prime_put_rel + frais_jambe) * notion
                res_call = (flux_call + (prime_call_rel - frais_jambe) * notion) if cv.call else np.zeros(n)
                e = p.efficacite_couverture
                differe_put += e * res_put
                if call_couvrant:
                    differe_call += e * res_call
                    non_differe = (1 - e) * (res_put + res_call)
                else:
                    non_differe = (1 - e) * res_put + res_call
                options_compta = non_differe + liberation
            else:
                options_compta = resultat_options + liberation
            sorties["options_en_resultat"][:, k] = options_compta
            sorties["couverture_liberee"][:, k] = liberation
            vv = quantite() * s
            cout = cout_total()
            ecart = vv - cout
            # Provision (art. 619-12, renvoi à l'art. 420-6) : seuls les gains différés de la jambe put
            # réduisent la perte latente, dans la limite de la part couverte ; les pertes différées
            # (prime du put, call du collar) ne sont couvertes que par le gain latent de la part couverte,
            # le surplus est provisionné.
            h = cv.part if cv.strategie != "aucune" else 0.0
            perte_latente, gain_latent = np.maximum(cout - vv, 0.0), np.maximum(vv - cout, 0.0)
            gains_put = np.maximum(differe_put, 0.0)
            pertes_differees = np.maximum(-differe_put, 0.0) + np.maximum(-differe_call, 0.0)
            couverture_differee = differe_put + differe_call
            nouvelle_provision = (np.maximum(perte_latente - np.minimum(gains_put, h * perte_latente), 0.0)
                                  + np.maximum(pertes_differees - h * gain_latent, 0.0))
            dprov = nouvelle_provision - provision
            resultat_btc = realise + options_compta - dprov - frais
            rhb = resultat_exercice.copy()
            sorties["resultat_hors_btc"][:, k] = rhb
            resultat_exercice[:] = 0.0
            resultat_av_is = rhb + resultat_btc
            if p.lecture_fiscale == "A":
                fiscal = resultat_av_is + (0.0 if p.provision_deductible else dprov)
            else:
                fiscal = rhb - frais + resultat_options + (vv + produits_cession - base_fiscale_b)
                base_fiscale_b = vv.copy()
            base, deficit = imputer_deficits(fiscal, deficit)
            impot = impot_societes(base, p.taux_reduit_pme, p.taux_is, p.plafond_taux_reduit, p.contribution_sociale)
            resultat_net = resultat_av_is - impot
            capitaux = capitaux + resultat_net
            provision = nouvelle_provision
            fpr = capitaux - p.deductions_prudentielles
            ecrire = {
                "cours": s, "quantite": quantite(), "valeur_venale": vv, "cout": cout,
                "compte_4752": np.maximum(ecart, 0.0), "compte_4742": np.maximum(-ecart, 0.0),
                "provision": provision, "variation_provision": dprov, "resultat_cession": realise,
                "resultat_options": resultat_options, "couverture_differee": couverture_differee,
                "resultat_btc": resultat_btc, "resultat_comptable_av_is": resultat_av_is,
                "reintegrations": fiscal - resultat_av_is, "resultat_fiscal": fiscal, "base_imposable": base,
                "impot": impot, "resultat_net": resultat_net, "capitaux_propres": capitaux,
                "fonds_propres_reglementaires": fpr, "marge_reglementaire": fpr - minimum_amf,
                "sous_minimum": fpr < minimum_amf,
                "produits_cession": produits_cession.copy(), "cout_sorti": cout_sorti.copy(),
                "frais_cession": frais.copy(),
            }
            for cle, v in ecrire.items():
                sorties[cle][:, k] = v
            is_a_payer = impot
            realise[:] = 0.0
            produits_cession[:] = 0.0
            cout_sorti[:] = 0.0
            frais[:] = 0.0
            liberation[:] = 0.0
            vendre_si_besoin(t, "reglement_options")
            if k + 1 < E:
                ouvrir_couverture(t)
            else:
                q_couverts = np.zeros(n)
            sorties["tresorerie"][:, k] = tresorerie + collateral
            sorties["tresorerie_libre"][:, k] = tresorerie
            sorties["collateral"][:, k] = collateral
            sorties["mois_couverts"][:, k] = tresorerie / max(p.frais_generaux / 12.0, 1e-9)
            # Couverture estimée du seuil de 130 % par la trésorerie et les autres actifs éligibles saisis.
            sorties["sous_seuil_liquide"][:, k] = tresorerie + p.autres_actifs_eligibles < np.minimum(fpr, seuil_liquide)
        if t > 12 and (t - p.mois_paiement_is) % 12 == 0 and exercice_paye < E:
            tresorerie = tresorerie - is_a_payer
            sorties["impot_decaisse"][:, exercice_paye] = is_a_payer
            vendre_si_besoin(t, "impot")
            sorties["tresorerie_apres_is"][:, exercice_paye] = tresorerie
            exercice_paye += 1
        tresorerie_mensuelle[:, t] = tresorerie + collateral
        rythme = np.minimum(tresorerie - tresorerie_precedente, 0.0)
        projection = tresorerie + HORIZON_ALERTE * rythme
        alerte = (mois_alerte_tresorerie < 0) & ((projection < p.tresorerie_minimum - 1e-9) | (mois_vente_forcee == t))
        mois_alerte_tresorerie[alerte] = t
        tresorerie_precedente = tresorerie.copy()
        total = tresorerie + collateral + quantite() * cours[:, t]
        valeur_totale_max = np.maximum(valeur_totale_max, total)
        drawdown_tresorerie = np.maximum(drawdown_tresorerie, 1.0 - total / valeur_totale_max)

    sommets = np.maximum.accumulate(cours[:, : T + 1], axis=1)
    sorties.update({
        "minimum_amf": minimum_amf,
        "seuil_liquide": seuil_liquide,
        "exigence": ex,
        "mois_vente_forcee": mois_vente_forcee,
        "mois_alerte_tresorerie": mois_alerte_tresorerie,
        "btc_vendus_force": btc_vendus_force,
        "btc_vendus_volontaire": btc_vendus_volontaire,
        "ventes_impot": ventes["impot"],
        "ventes_options": sum(ventes[m] for m in MOTIFS_OPTIONS),
        "ventes_primes_options": ventes["primes_options"],
        "ventes_collateral": ventes["collateral"],
        "ventes_reglement_options": ventes["reglement_options"],
        "ventes_exploitation": ventes["exploitation"],
        "ventes_volontaires": ventes["volontaire"],
        "livraisons_options": ventes["livraison_options"],
        "btc_livres_total": btc_livres,
        "provision_initiale": provision_initiale,
        "cours_depart": cours[:, 0].copy(),
        "defaut_tresorerie": defaut_tresorerie,
        "tresorerie_mensuelle": tresorerie_mensuelle,
        "drawdown_btc": np.max(1.0 - cours[:, : T + 1] / sommets, axis=1),
        "drawdown_tresorerie": drawdown_tresorerie,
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
    quantiles = lambda cle, pcts=(5, 25, 50, 75, 95): {str(p): q(res[cle], p) for p in pcts}
    forcees = res["ventes_impot"] + res["ventes_options"] + res["ventes_exploitation"]
    return {
        "n_trajectoires": int(n),
        "exercices": [annee_depart + k + 1 for k in range(E)],
        "minimum_amf": float(res["minimum_amf"]),
        "seuil_liquide": float(res["seuil_liquide"]),
        "exigence": res["exigence"],
        "proba_sous_minimum": float(res["sous_minimum"].any(axis=1).mean()),
        "proba_sous_seuil_liquide": float(res["sous_seuil_liquide"].any(axis=1).mean()),
        "proba_vente_forcee": float((vf >= 0).mean()),
        "proba_vente_impot": float((res["ventes_impot"] > 0).mean()),
        "proba_vente_options": float((res["ventes_options"] > 0).mean()),
        "proba_vente_primes_options": float((res["ventes_primes_options"] > 0).mean()),
        "proba_vente_collateral": float((res["ventes_collateral"] > 0).mean()),
        "proba_vente_reglement_options": float((res["ventes_reglement_options"] > 0).mean()),
        "proba_livraison_options": float((res["btc_livres_total"] > 0).mean()),
        "proba_vente_exploitation": float((res["ventes_exploitation"] > 0).mean()),
        "proba_defaut_tresorerie": float(res["defaut_tresorerie"].mean()),
        "ventes_forcees_par_annee": {str(k): v / n for k, v in sorted(annees.items())},
        "vente_forcee_mediane_si_vente": float(np.median(forcees[vf >= 0])) if (vf >= 0).any() else 0.0,
        "ventes_volontaires_mediane": float(np.median(res["ventes_volontaires"])),
        "impot_cumule_quantiles": q(res["impot"].sum(axis=1), [5, 50, 95]),
        "impot_quantiles": quantiles("impot", (5, 50, 95)),
        "resultat_btc_quantiles": quantiles("resultat_btc"),
        "capitaux_propres_quantiles": quantiles("capitaux_propres"),
        "marge_quantiles": quantiles("marge_reglementaire"),
        "marge_min_quantiles": q(res["marge_reglementaire"].min(axis=1), [5, 50]),
        "tresorerie_quantiles": quantiles("tresorerie_libre"),
        "mois_couverts_quantiles": quantiles("mois_couverts", (5, 50, 95)),
        "cours_quantiles": quantiles("cours"),
        "provision_max_quantiles": q(res["provision"].max(axis=1), [50, 95]),
        "drawdown_btc_quantiles": q(res["drawdown_btc"], [50, 95]),
        "drawdown_tresorerie_quantiles": q(res["drawdown_tresorerie"], [50, 95]),
        "gain_latent_median": q(res["compte_4752"], 50),
        "fiscal_median": {k: q(res[k], 50) for k in ("resultat_comptable_av_is", "reintegrations", "resultat_fiscal",
                                                    "base_imposable", "impot", "impot_decaisse")},
        "part_resultat_btc_nul": float((np.abs(res["resultat_btc"][:, 0]) < 1.0).mean()),
    }
