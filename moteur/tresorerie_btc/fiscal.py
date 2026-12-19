"""Impôt sur les sociétés, vectorisé.

Hypothèses réglables, aucune n'étant tranchée par une doctrine officielle :

* ``lecture="A"`` (lecture du texte) : le gain latent reste au compte 4752,
  hors résultat ; seul le résultat de cession est imposé. La provision pour
  perte latente est déductible ou non (``provision_deductible``).
* ``lecture="B"`` (lecture prudente évoquée par certains cabinets, via
  l'art. 38 du CGI) : chaque exercice, la variation de valeur vénale est
  imposée, gains comme pertes ; la base fiscale devient la valeur vénale de clôture.

Barème : taux normal 25 % ; taux réduit de 15 % jusqu'à 42 500 € de bénéfice
pour les PME éligibles (CGI art. 219). Report en avant des déficits avec la
limite d'imputation de 1 M€ + 50 % du bénéfice au-delà (CGI art. 209, I).
Paramètres modifiables : vérifiez-les pour l'exercice visé.
"""

import numpy as np

TAUX_NORMAL = 0.25
TAUX_REDUIT = 0.15
PLAFOND_TAUX_REDUIT = 42_500.0
FRANCHISE_DEFICIT = 1_000_000.0


def impot_societes(base, taux_reduit_pme=False, taux_normal=TAUX_NORMAL):
    base = np.maximum(np.asarray(base, dtype=float), 0.0)
    if not taux_reduit_pme:
        return taux_normal * base
    tranche = np.minimum(base, PLAFOND_TAUX_REDUIT)
    return TAUX_REDUIT * tranche + taux_normal * (base - tranche)


def imputer_deficits(resultat_fiscal, deficit_reporte):
    """Renvoie (base imposable, nouveau déficit reporté)."""
    r = np.asarray(resultat_fiscal, dtype=float)
    d = np.asarray(deficit_reporte, dtype=float)
    plafond = FRANCHISE_DEFICIT + 0.5 * np.maximum(r - FRANCHISE_DEFICIT, 0.0)
    imputation = np.where(r > 0, np.minimum(d, np.minimum(r, plafond)), 0.0)
    base = np.where(r > 0, r - imputation, 0.0)
    nouveau = d - imputation + np.where(r < 0, -r, 0.0)
    return base, nouveau
