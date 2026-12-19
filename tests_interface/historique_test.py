"""Historique BTC/EUR synthétique et reproductible pour les tests d'interface (pas d'accès réseau en test)."""
import datetime as dt
import sys
import numpy as np

rng = np.random.default_rng(0)
c = 20000 * np.exp(np.cumsum(rng.normal(0.0005, 0.035, 3800)))
debut = dt.date(2016, 1, 1)
lignes = ["date,cours"] + [f"{debut + dt.timedelta(days=k)},{v:.2f}" for k, v in enumerate(c)]
open(sys.argv[1], "w").write("\n".join(lignes) + "\n")
