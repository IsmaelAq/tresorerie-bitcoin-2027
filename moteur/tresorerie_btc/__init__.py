"""Simulateur de trésorerie bitcoin face au règlement ANC 2026-01 et au RG AMF."""

from .amf import exigence, fonds_propres_minimum, seuil_placement_liquide
from .comptes import Registre
from .options import Couverture, prime_relative
from .scenarios import drawdown_maximal, modele_sauts, reechantillonnage, rendements_log, trajectoires
from .simulation import Parametres, exigence_parametres, mois_necessaires, simuler, synthese
from .stress import SCENARIOS, matrice_sensibilite, scenarios_stress

__version__ = "0.2.0"
