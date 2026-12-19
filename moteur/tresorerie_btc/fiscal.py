"""Impôt sur les sociétés, vectorisé.

Hypothèses réglables, aucune n'étant tranchée par une doctrine officielle :

* ``lecture="A"`` (lecture du texte) : le gain latent reste au compte 4752, hors
  résultat ; seul le résultat de cession est imposé. La provision pour perte latente
  est déductible ou non (``provision_deductible``, cf. CGI art. 39-1-5°).
* ``lecture="B"`` (scénario de sensibilité, non validé juridiquement) : chaque
  exercice, la variation de valeur vénale est imposée, gains comme pertes ; la base
  fiscale du bitcoin devient sa valeur vénale de clôture.

Barème vérifié le 19/12/2026 (CGI art. 219 et 235 ter ZC) : taux normal 25 % ; taux
réduit de 15 % jusqu'à 42 500 € de bénéfice pour les PME éligibles ; contribution
sociale de 3,3 % sur la part de l'IS qui excède 763 000 € (sociétés dont le chiffre
d'affaires atteint 7,63 M€). Report en avant des déficits limité à 1 M€ + 50 % du
bénéfice au-delà (CGI art. 209, I). Tous ces paramètres restent modifiables.
"""

import numpy as np

TAUX_NORMAL = 0.25
TAUX_REDUIT = 0.15
PLAFOND_TAUX_REDUIT = 42_500.0
FRANCHISE_DEFICIT = 1_000_000.0
TAUX_CONTRIBUTION_SOCIALE = 0.033
ABATTEMENT_CONTRIBUTION_SOCIALE = 763_000.0


def impot_societes(base, taux_reduit_pme=False, taux_normal=TAUX_NORMAL,
                   plafond_taux_reduit=PLAFOND_TAUX_REDUIT, contribution_sociale=False):
    base = np.maximum(np.asarray(base, dtype=float), 0.0)
    if taux_reduit_pme:
        tranche = np.minimum(base, plafond_taux_reduit)
        impot = TAUX_REDUIT * tranche + taux_normal * (base - tranche)
    else:
        impot = taux_normal * base
    if contribution_sociale:
        impot = impot + TAUX_CONTRIBUTION_SOCIALE * np.maximum(impot - ABATTEMENT_CONTRIBUTION_SOCIALE, 0.0)
    return impot


def imputer_deficits(resultat_fiscal, deficit_reporte):
    """Renvoie (base imposable, nouveau déficit reporté)."""
    r = np.asarray(resultat_fiscal, dtype=float)
    d = np.asarray(deficit_reporte, dtype=float)
    plafond = FRANCHISE_DEFICIT + 0.5 * np.maximum(r - FRANCHISE_DEFICIT, 0.0)
    imputation = np.where(r > 0, np.minimum(d, np.minimum(r, plafond)), 0.0)
    base = np.where(r > 0, r - imputation, 0.0)
    nouveau = d - imputation + np.where(r < 0, -r, 0.0)
    return base, nouveau
