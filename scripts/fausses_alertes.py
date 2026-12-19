"""Fiabilité de l'alerte de trésorerie sur des trajectoires synthétiques où les revenus baissent puis remontent.

Question posée par Melanion : sur ces trajectoires, à quelle fréquence l'alerte se déclenche-t-elle sans vente
forcée dans les trois mois suivants ?

Firme : celle du cas « trou d'air » (trésorerie 150 k€, plancher 100 k€, 60 % des revenus liés au cours).
Trajectoires : modèle de Merton (diffusion avec sauts) du simulateur, paramètres par défaut du site
(volatilité 50 %, 2 sauts par an de -10 % en moyenne, écart 15 %, sans tendance), 20 000 trajectoires, un exercice.
« Baisse puis reprise » : le cours (donc la part liée des revenus) passe au moins 20 % sous son niveau de départ
pendant l'année, puis finit l'année au moins 25 % au-dessus de son point bas.

Usage : python scripts/fausses_alertes.py
"""
import pathlib
import sys

import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "moteur"))

import tresorerie_btc.simulation as sim  # noqa: E402
from tresorerie_btc.scenarios import modele_sauts, trajectoires  # noqa: E402

S0, N, GRAINE = 42_844.0, 20_000, 2027
p = sim.Parametres(lots=[(25, 60_000.0), (15, 110_000.0)], capitaux_propres=1_500_000.0, frais_generaux=1_600_000.0,
                   encours_geres=400e6, resultat_hors_btc=300_000.0, part_revenus_btc=0.6, n_exercices=1,
                   tresorerie_eur=150_000.0, tresorerie_minimum=100_000.0)
m = sim.mois_necessaires(p)
cours = trajectoires(S0, modele_sauts(N, m, 0.0, 0.50, 2.0, -0.10, 0.15, GRAINE))
annee = cours[:, :13]
creux = annee[:, 1:].min(axis=1)
selection = (creux <= 0.8 * S0) & (annee[:, 12] >= 1.25 * creux)


def mesurer(horizon, selection=selection):
    sim.HORIZON_ALERTE = horizon
    r = sim.simuler(p, cours)
    a, v = r["mois_alerte_tresorerie"], r["mois_vente_forcee"]
    alerte = selection & (a >= 1) & (a <= 12)
    avec_vente_3m = alerte & (v >= a) & (v <= a + 3)
    anticipee = alerte & ((v < 0) | (v > a))            # alerte avant toute vente (ou sans vente)
    vente = selection & (v >= 1) & (v <= 12)
    sans_avance = vente & (a == v)                        # vente forcée sans alerte antérieure
    return dict(alertes=int(alerte.sum()), fausses=int((alerte & ~avec_vente_3m).sum()),
                anticipees=int(anticipee.sum()), ventes=int(vente.sum()), sans_avance=int(sans_avance.sum()),
                avance_med=float(np.median((v - a)[anticipee & (v > a)])) if (anticipee & (v > a)).any() else float("nan"))


toutes = np.ones(N, dtype=bool)
for titre, sel in (("TOUTES les trajectoires (ce qu'un desk voit en temps réel)", toutes),
                   ("trajectoires « baisse puis reprise » (sélection qui connaît la suite : conditionnel)", selection)):
  print(f"\n{titre} : {sel.sum()} sur {N}")
  for h in (1, 3, 6):
    x = mesurer(h, sel)
    fa = x["fausses"] / x["alertes"] if x["alertes"] else float("nan")
    print("  " + f"horizon {h} mois : alertes {x['alertes']}, sans vente forcée dans les 3 mois {x['fausses']} ({fa:.1%}) ; "
          f"ventes forcées {x['ventes']}, dont sans alerte préalable {x['sans_avance']} ; avance médiane {x['avance_med']:.0f} mois")
