"""Options européennes sur le bitcoin (Black-Scholes, sans dividende).

La prime d'une option dont le prix d'exercice est une fraction ``k`` du cours est
proportionnelle au cours : P(S, kS) = S · P(1, k). On calcule donc une prime unitaire
scalaire, puis on la multiplie par le cours de chaque trajectoire.

Ces primes sont théoriques : ce ne sont pas des prix exécutables. Les frais de
transaction et l'écart achat-vente sont modélisés par ``frais_transaction`` (fraction
du notionnel couvert, par jambe et par renouvellement). Le collatéral demandé sur les
calls vendus est immobilisé en trésorerie pendant la durée de l'option
(``collateral``, fraction du notionnel). Le risque de contrepartie n'est pas modélisé.
"""

import math

from dataclasses import dataclass

STRATEGIES = ("aucune", "puts", "collar", "calls")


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

    ``strategie`` : "aucune", "puts" (puts achetés), "collar" (put acheté + call vendu)
    ou "calls" (calls couverts vendus). ``part`` : fraction des bitcoins détenus à
    l'ouverture qui est couverte.
    """

    strategie: str = "aucune"
    part: float = 0.5
    k_put: float = 0.80
    k_call: float = 1.30
    volatilite: float = 0.55
    taux: float = 0.02
    frais_transaction: float = 0.0
    collateral: float = 0.0

    def __post_init__(self):
        if self.strategie not in STRATEGIES:
            raise ValueError("stratégie inconnue")
        if not 0.0 <= self.part <= 1.0:
            raise ValueError("part entre 0 et 1")
        if self.frais_transaction < 0 or self.collateral < 0:
            raise ValueError("frais et collatéral positifs")

    @property
    def put(self) -> bool:
        return self.strategie in ("puts", "collar")

    @property
    def call(self) -> bool:
        return self.strategie in ("collar", "calls")

    def prime_nette_relative(self) -> float:
        """Prime théorique payée (>0) ou encaissée (<0) par bitcoin couvert, en fraction du cours."""
        paye = prime_relative("put", self.k_put, self.volatilite, self.taux) if self.put else 0.0
        recu = prime_relative("call", self.k_call, self.volatilite, self.taux) if self.call else 0.0
        return paye - recu

    def frais_relatifs(self) -> float:
        """Frais et écart achat-vente par bitcoin couvert, en fraction du cours."""
        return self.frais_transaction * (int(self.put) + int(self.call))

    def collateral_relatif(self) -> float:
        return self.collateral if self.call else 0.0

    def prime_put_relative(self) -> float:
        return prime_relative("put", self.k_put, self.volatilite, self.taux) if self.put else 0.0

    def prime_call_relative(self) -> float:
        return prime_relative("call", self.k_call, self.volatilite, self.taux) if self.call else 0.0

    def flux_jambes(self, cours_ouverture, cours_echeance):
        """Flux par bitcoin couvert à l'échéance, jambe put (≥ 0) et jambe call (≤ 0)."""
        import numpy as np

        s0 = np.asarray(cours_ouverture, dtype=float)
        s1 = np.asarray(cours_echeance, dtype=float)
        put = np.maximum(self.k_put * s0 - s1, 0.0) if self.put else np.zeros_like(s1)
        call = -np.maximum(s1 - self.k_call * s0, 0.0) if self.call else np.zeros_like(s1)
        return put, call

    def call_designable(self) -> bool:
        """Hypothèse du simulateur : un call vendu ne couvre pas le risque de baisse. Il n'entre dans la
        relation de couverture qu'au sein d'un collar qui n'encaisse pas de prime nette (pas une vente
        d'option nette). Sinon son résultat va directement en compte de résultat."""
        return self.strategie == "collar" and self.prime_nette_relative() >= 0.0

    def flux_echeance(self, cours_ouverture, cours_echeance):
        """Flux par bitcoin couvert à l'échéance (vectorisé)."""
        import numpy as np

        s0 = np.asarray(cours_ouverture, dtype=float)
        s1 = np.asarray(cours_echeance, dtype=float)
        flux = np.zeros_like(s1)
        if self.call:
            flux = flux - np.maximum(s1 - self.k_call * s0, 0.0)
        if self.put:
            flux = flux + np.maximum(self.k_put * s0 - s1, 0.0)
        return flux
