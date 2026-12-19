"""Cas synthétique « trou d'air » : l'entreprise finit l'année au-dessus du minimum AMF,
mais manque de trésorerie en cours de route. Reproduit les chiffres cités en réponse à Melanion.

Usage : python scripts/cas_trou_air.py
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "moteur"))

from tresorerie_btc.simulation import Parametres, mois_necessaires, simuler, exigence_parametres  # noqa: E402
from tresorerie_btc.stress import trajectoire_choc  # noqa: E402

MOIS = ["31/12", "janv.", "févr.", "mars", "avril", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."]
S0 = 42_844.0   # cours de départ synthétique (€)
p = Parametres(lots=[(25, 60_000.0), (15, 110_000.0)], capitaux_propres=1_500_000.0, frais_generaux=1_600_000.0,
               encours_geres=400e6, resultat_hors_btc=300_000.0, part_revenus_btc=0.6, n_exercices=1,
               tresorerie_eur=150_000.0, tresorerie_minimum=100_000.0)
chemin = trajectoire_choc(S0, ((4, -0.75), (12, 0.10)), mois_necessaires(p))
r = simuler(p, chemin[None, :])
tm, ex = r["tresorerie_mensuelle"][0], exigence_parametres(p)
alerte, vente = int(r["mois_alerte_tresorerie"][0]), int(r["mois_vente_forcee"][0])
print(f"{'mois':>6} {'cours €':>9} {'trésorerie €':>13}")
for t in range(13):
    note = " <- alerte" if t == alerte else " <- vente forcée" if t == vente else ""
    print(f"{MOIS[t]:>6} {chemin[t]:>9,.0f} {tm[t]:>13,.0f}{note}")
print(f"BTC vendus de force : {r['btc_vendus_force'][0]:.2f}")
print(f"Fonds propres réglementaires fin d'année : {r['fonds_propres_reglementaires'][0, 0]:,.0f} € "
      f"(minimum AMF {ex['minimum']:,.0f} €, marge {r['marge_reglementaire'][0, 0]:,.0f} €)")
