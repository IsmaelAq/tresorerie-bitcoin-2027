"""Pont Python pour les tests d'interface : remplace le Web Worker (Pyodide) par le même moteur en CPython.
Lit des messages JSON {id, fonction, parametres} sur l'entrée standard, répond sur la sortie standard."""
import json
import pathlib
import sys

RACINE = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "moteur"))
from tresorerie_btc import interface as i  # noqa: E402

info = i.charger_historique(pathlib.Path(sys.argv[1]).read_text())
print(json.dumps({"id": 0, "info": info}), flush=True)
for ligne in sys.stdin:
    m = json.loads(ligne)
    try:
        f = getattr(i, m["fonction"])
        out = f() if m["fonction"] == "exemple_yadan" else f(json.dumps(m["parametres"]))
        if "NaN" in out or "Infinity" in out:          # JSON invalide pour le navigateur
            raise ValueError(f"{m['fonction']} renvoie NaN ou Infinity")
        print(json.dumps({"id": m["id"], "resultat": json.loads(out)}), flush=True)
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"id": m["id"], "erreur": str(e)}), flush=True)
