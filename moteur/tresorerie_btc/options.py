"""Options européennes sur le bitcoin (Black-Scholes, sans dividende).

La prime d'une option dont le prix d'exercice est une fraction ``k`` du cours
est proportionnelle au cours : P(S, kS) = S · P(1, k). On calcule donc une prime
unitaire scalaire, puis on la multiplie par le cours de chaque trajectoire.
"""

import math

from dataclasses import dataclass


def _phi(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def prime_relative(type_option: str, k: float, volatilite: float, taux: float = 0.0, maturite: float = 1.0) -> float:
    """Prime en fraction du cours pour un prix d'exercice k × cours."""
    if k <= 0 or volatilite <= 0 or maturite <= 0:
        raise ValueError("paramètres d'option invalides")
    s = volatilite * math.sqrt(maturite)
    d1 = (math.log(1.0 / k) + (taux + 0.5 * volatilite ** 2) * maturite) / s
    d2 = d1 - s
    actualisation = math.exp(-taux * maturite)
    if type_option == "call":
        return _phi(d1) - k * actualisation * _phi(d2)
    if type_option == "put":
        return k * actualisation * _phi(-d2) - _phi(-d1)
    raise ValueError("type : 'call' ou 'put'")


@dataclass
class Couverture:
    """Options d'un an, ouvertes à chaque clôture et dénouées en euros à la suivante.

    ``strategie`` : "aucune", "collar" (put acheté + call vendu) ou "calls" (calls vendus).
    ``part`` : fraction des bitcoins détenus à l'ouverture qui est couverte.
    """

    strategie: str = "aucune"
    part: float = 0.5
    k_put: float = 0.80
    k_call: float = 1.30
    volatilite: float = 0.55
    taux: float = 0.02

    def __post_init__(self):
        if self.strategie not in ("aucune", "collar", "calls"):
            raise ValueError("stratégie inconnue")
        if not 0.0 <= self.part <= 1.0:
            raise ValueError("part entre 0 et 1")

    def prime_nette_relative(self) -> float:
        """Prime payée (>0) ou encaissée (<0) par bitcoin couvert, en fraction du cours."""
        if self.strategie == "aucune":
            return 0.0
        recu = prime_relative("call", self.k_call, self.volatilite, self.taux)
        paye = prime_relative("put", self.k_put, self.volatilite, self.taux) if self.strategie == "collar" else 0.0
        return paye - recu

    def flux_echeance(self, cours_ouverture, cours_echeance):
        """Flux par bitcoin couvert à l'échéance (vectorisé)."""
        import numpy as np

        s0 = np.asarray(cours_ouverture, dtype=float)
        s1 = np.asarray(cours_echeance, dtype=float)
        if self.strategie == "aucune":
            return np.zeros_like(s1)
        flux = -np.maximum(s1 - self.k_call * s0, 0.0)
        if self.strategie == "collar":
            flux = flux + np.maximum(self.k_put * s0 - s1, 0.0)
        return flux
