"""Télécharge le cours de clôture quotidien BTC/EUR depuis l'interface publique de Bitstamp.

Sortie : site/data/btc_eur_quotidien.csv (date,cours). Lancé par le workflow « Données ».
Source : https://www.bitstamp.net/api/v2/ohlc/btceur/ (bougies d'un jour, 1 000 par appel).
"""

import csv
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.request

URL = "https://www.bitstamp.net/api/v2/ohlc/btceur/?step=86400&limit=1000&start={debut}"
DEBUT = int(dt.datetime(2015, 1, 1, tzinfo=dt.timezone.utc).timestamp())
SORTIE = pathlib.Path(__file__).resolve().parent.parent / "site" / "data" / "btc_eur_quotidien.csv"


def telecharger():
    cours, debut = {}, DEBUT
    aujourd_hui = int(time.time())
    while debut < aujourd_hui:
        req = urllib.request.Request(URL.format(debut=debut), headers={"User-Agent": "tresorerie-bitcoin-2027"})
        with urllib.request.urlopen(req, timeout=60) as r:
            bougies = json.load(r)["data"]["ohlc"]
        if not bougies:
            break
        for b in bougies:
            ts = int(b["timestamp"])
            cours[ts] = float(b["close"])
        dernier = max(int(b["timestamp"]) for b in bougies)
        if dernier + 86400 <= debut:
            break
        debut = dernier + 86400
        time.sleep(1)
    return sorted(cours.items())


def main():
    lignes = telecharger()
    # on écarte la bougie du jour, encore ouverte
    aujourd_hui = dt.datetime.now(dt.timezone.utc).date()
    lignes = [(ts, c) for ts, c in lignes if dt.datetime.fromtimestamp(ts, dt.timezone.utc).date() < aujourd_hui]
    if len(lignes) < 1000:
        sys.exit(f"historique trop court : {len(lignes)} jours")
    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    with SORTIE.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "cours"])
        for ts, c in lignes:
            w.writerow([dt.datetime.fromtimestamp(ts, dt.timezone.utc).date().isoformat(), f"{c:.2f}"])
    jour = lambda ts: dt.datetime.fromtimestamp(ts, dt.timezone.utc).date()
    print(f"{len(lignes)} jours, du {jour(lignes[0][0])} au {jour(lignes[-1][0])} -> {SORTIE}")


if __name__ == "__main__":
    main()
