"""Fonds propres réglementaires d'une société de gestion de portefeuille (SGP).

Textes vérifiés le 19/12/2026 sur amf-france.org :

* RG AMF art. 317-2 (SGP de FIA, version du 10/02/2025), II : fonds propres au moins
  égaux au plus élevé de 1° 125 000 € + 0,02 % des actifs gérés au-delà de 250 M€,
  plafonné à 10 M€ ; 2° le quart des frais généraux annuels de l'exercice précédent
  (art. 13 du règlement (UE) 2019/2033). IV : responsabilité professionnelle couverte
  par des fonds propres supplémentaires ou par une assurance. V : une SGP aussi agréée
  OPCVM n'est pas soumise aux I à III (elle relève de l'art. 321-10).
* RG AMF art. 321-10 (SGP d'OPCVM, version du 10/02/2025) : mêmes montants.
* RG AMF art. 317-3 (29/06/2016) et 321-11 (03/01/2018) : fonds propres placés en
  actifs liquides non spéculatifs ; seule la part au-delà de 130 % du minimum peut
  être placée autrement, sans risque substantiel pour les fonds propres réglementaires.
* Règlement délégué (UE) 231/2013, art. 14 : fonds propres supplémentaires au titre de
  la responsabilité professionnelle d'au moins 0,01 % de la valeur des portefeuilles
  de FIA gérés, si la SGP ne choisit pas l'assurance.

Simplification : les fonds propres réglementaires sont pris égaux aux capitaux propres
comptables diminués des déductions prudentielles que l'utilisateur saisit
(immobilisations incorporelles, etc.). Le calcul complet des fonds propres selon le
règlement (UE) 575/2013 n'est pas implémenté.
"""

CAPITAL_MINIMUM = 125_000.0
SEUIL_ENCOURS = 250_000_000.0
TAUX_COMPLEMENT = 0.0002
PLAFOND_FONDS_PROPRES = 10_000_000.0
COEFFICIENT_PLACEMENT = 1.30
TAUX_RC_PRO_FIA = 0.0001

STATUTS = {
    "FIA": "SGP de FIA (RG AMF art. 317-2)",
    "OPCVM": "SGP d'OPCVM (RG AMF art. 321-10)",
    "FIA_OPCVM": "SGP agréée FIA et OPCVM (art. 317-2 V, renvoi à l'art. 321-10)",
}


def fonds_propres_minimum(frais_generaux_annuels: float, encours_geres: float) -> float:
    """Minimum de fonds propres, identique aux art. 317-2 II et 321-10 II."""
    if frais_generaux_annuels < 0 or encours_geres < 0:
        raise ValueError("les montants doivent être positifs")
    complement = TAUX_COMPLEMENT * max(0.0, encours_geres - SEUIL_ENCOURS)
    montant_1 = min(CAPITAL_MINIMUM + complement, PLAFOND_FONDS_PROPRES)
    montant_2 = frais_generaux_annuels / 4.0
    return max(montant_1, montant_2)


def exigence(statut: str, frais_generaux_annuels: float, encours_geres: float,
             encours_fia: float = 0.0, assurance_rc_pro: bool = True) -> dict:
    """Exigence totale selon le statut, avec le détail et l'article applicable."""
    if statut not in STATUTS:
        raise ValueError(f"statut inconnu : {statut}")
    if encours_fia < 0:
        raise ValueError("les montants doivent être positifs")
    base = fonds_propres_minimum(frais_generaux_annuels, encours_geres)
    supplement = 0.0
    if statut in ("FIA", "FIA_OPCVM") and not assurance_rc_pro:
        supplement = TAUX_RC_PRO_FIA * encours_fia
    article_minimum = "317-2" if statut == "FIA" else "321-10"
    article_placement = "317-3" if statut == "FIA" else "321-11"
    total = base + supplement
    return {
        "statut": statut,
        "libelle": STATUTS[statut],
        "article_minimum": article_minimum,
        "article_placement": article_placement,
        "minimum_base": base,
        "supplement_rc_pro": supplement,
        "minimum": total,
        "seuil_placement": COEFFICIENT_PLACEMENT * total,
        "complement_encours": min(CAPITAL_MINIMUM + TAUX_COMPLEMENT * max(0.0, encours_geres - SEUIL_ENCOURS),
                                  PLAFOND_FONDS_PROPRES),
        "quart_frais_generaux": frais_generaux_annuels / 4.0,
    }


def seuil_placement_liquide(minimum: float) -> float:
    """Part des fonds propres à placer en actifs liquides (art. 317-3 / 321-11) : 130 % du minimum."""
    return COEFFICIENT_PLACEMENT * minimum
