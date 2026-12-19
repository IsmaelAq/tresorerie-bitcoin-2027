"""Trajectoires mensuelles du cours du bitcoin.

Deux générateurs, tous deux reproductibles avec une graine :

* ``reechantillonnage`` : rééchantillonnage par blocs de l'historique quotidien,
  avec ou sans sa tendance passée.
  Un mois = 30 jours de cotation (le bitcoin cote tous les jours). Un bloc de
  ``mois_par_bloc`` mois consécutifs garde l'enchaînement des rendements
  (périodes calmes et agitées).
* ``modele_sauts`` : diffusion log-normale avec sauts de Merton.
"""

import numpy as np

JOURS_PAR_MOIS = 30


def rendements_log(cours) -> np.ndarray:
    c = np.asarray(cours, dtype=float)
    if c.ndim != 1 or len(c) < 2 or np.any(c <= 0):
        raise ValueError("série de cours positive attendue")
    return np.diff(np.log(c))


def reechantillonnage(rendements_quotidiens, n_trajectoires: int, n_mois: int,
                      mois_par_bloc: int = 3, graine: int = 2027, tendance_annuelle=None) -> np.ndarray:
    """Rendements log mensuels, forme (n_trajectoires, n_mois).

    ``tendance_annuelle`` : si elle est donnée, la moyenne des rendements log quotidiens
    est remplacée par ln(1 + tendance) / 365. La volatilité, les queues et l'enchaînement
    des rendements de l'historique sont conservés ; seule la tendance passée est retirée.
    """
    r = np.asarray(rendements_quotidiens, dtype=float)
    if tendance_annuelle is not None:
        if tendance_annuelle <= -1:
            raise ValueError("tendance annuelle supérieure à -100 %")
        r = r - r.mean() + np.log1p(tendance_annuelle) / 365.0
    fenetre = JOURS_PAR_MOIS * mois_par_bloc
    if len(r) < fenetre + 1:
        raise ValueError("historique trop court pour cette longueur de bloc")
    cumul = np.concatenate([[0.0], np.cumsum(r)])
    mensuel = cumul[JOURS_PAR_MOIS:] - cumul[:-JOURS_PAR_MOIS]   # somme sur 30 jours glissants
    n_debuts = len(r) - fenetre + 1
    rng = np.random.default_rng(graine)
    n_blocs = -(-n_mois // mois_par_bloc)
    debuts = rng.integers(0, n_debuts, size=(n_trajectoires, n_blocs))
    decalages = JOURS_PAR_MOIS * np.arange(mois_par_bloc)
    indices = (debuts[:, :, None] + decalages[None, None, :]).reshape(n_trajectoires, -1)
    return mensuel[indices[:, :n_mois]]


def modele_sauts(n_trajectoires: int, n_mois: int, derive: float = 0.0, volatilite: float = 0.50,
                 intensite_sauts: float = 2.0, moyenne_saut: float = -0.10, ecart_saut: float = 0.15,
                 graine: int = 2027) -> np.ndarray:
    """Rendements log mensuels d'un modèle de Merton (paramètres annuels).

    ``derive`` est l'espérance de rendement arithmétique annuelle : la dérive du
    log est corrigée de la convexité et de la compensation des sauts.
    """
    dt = 1.0 / 12.0
    rng = np.random.default_rng(graine)
    kappa = np.exp(moyenne_saut + 0.5 * ecart_saut ** 2) - 1.0
    drift = (derive - 0.5 * volatilite ** 2 - intensite_sauts * kappa) * dt
    z = rng.standard_normal((n_trajectoires, n_mois))
    n_sauts = rng.poisson(intensite_sauts * dt, size=(n_trajectoires, n_mois))
    sauts = moyenne_saut * n_sauts + ecart_saut * np.sqrt(n_sauts) * rng.standard_normal((n_trajectoires, n_mois))
    return drift + volatilite * np.sqrt(dt) * z + sauts


def trajectoires(cours_initial: float, rendements_mensuels) -> np.ndarray:
    """Cours mensuels, forme (n, n_mois + 1), la colonne 0 valant le cours initial."""
    r = np.asarray(rendements_mensuels, dtype=float)
    cumul = np.cumsum(r, axis=1)
    return cours_initial * np.exp(np.concatenate([np.zeros((r.shape[0], 1)), cumul], axis=1))


def drawdown_maximal(cours) -> np.ndarray:
    """Plus forte baisse depuis un sommet, par trajectoire (fraction positive)."""
    c = np.asarray(cours, dtype=float)
    sommets = np.maximum.accumulate(c, axis=1)
    return np.max(1.0 - c / sommets, axis=1)
