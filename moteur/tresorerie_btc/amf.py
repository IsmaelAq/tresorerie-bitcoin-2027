"""Fonds propres réglementaires d'une société de gestion de portefeuille.

Textes (vérifiés le 19/12/2026 sur amf-france.org) :

* RG AMF art. 317-2 (version en vigueur au 10/02/2025), II :
  fonds propres au moins égaux au plus élevé de
  1° 125 000 € + 0,02 % de l'actif géré au-delà de 250 M€, plafonné à 10 M€ ;
  2° le quart des frais généraux annuels de l'exercice précédent
     (art. 13 du règlement (UE) 2019/2033).
  Le V renvoie à l'art. 321-10 pour une société aussi agréée OPCVM :
  les montants y sont les mêmes.
* RG AMF art. 317-3 (version en vigueur au 29/06/2016) :
  I. les fonds propres sont placés en actifs liquides ou aisément convertibles
     en liquidités à court terme, sans positions spéculatives ;
  II. seule la partie qui excède 130 % du minimum peut être placée autrement,
      sans « risque substantiel » sur les fonds propres réglementaires.
"""

CAPITAL_MINIMUM = 125_000.0
SEUIL_ENCOURS = 250_000_000.0
TAUX_COMPLEMENT = 0.0002
PLAFOND_FONDS_PROPRES = 10_000_000.0
COEFFICIENT_PLACEMENT = 1.30


def fonds_propres_minimum(frais_generaux_annuels: float, encours_geres: float) -> float:
    """Minimum de fonds propres (art. 317-2, II)."""
    if frais_generaux_annuels < 0 or encours_geres < 0:
        raise ValueError("les montants doivent être positifs")
    complement = TAUX_COMPLEMENT * max(0.0, encours_geres - SEUIL_ENCOURS)
    montant_1 = min(CAPITAL_MINIMUM + complement, PLAFOND_FONDS_PROPRES)
    montant_2 = frais_generaux_annuels / 4.0
    return max(montant_1, montant_2)


def seuil_placement_liquide(minimum: float) -> float:
    """Part des fonds propres à placer en actifs liquides (art. 317-3) : 130 % du minimum."""
    return COEFFICIENT_PLACEMENT * minimum
