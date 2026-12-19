"""Précalcule, au déploiement, les résultats des hypothèses par défaut du site.

Le site les affiche dès l'ouverture, sans attendre le chargement du moteur dans le navigateur (Pyodide + numpy,
environ 15 Mo). Même moteur, mêmes paramètres : l'interface ne les utilise que si les paramètres qu'elle enverrait
au moteur sont identiques, champ par champ, à ceux enregistrés ici.

Entrées : site/data/parametres_defaut.json (paramètres envoyés par l'interface pour les valeurs par défaut,
vérifiés par les tests d'interface) et l'historique BTC/EUR. Sortie : site/data/precalcul.json.
Sans historique, le site démarre sur le modèle à sauts avec un autre cours : rien n'est précalculé.
"""

import argparse
import json
import pathlib
import sys

RACINE = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "moteur"))

from tresorerie_btc import interface  # noqa: E402


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--csv", default=RACINE / "site" / "data" / "btc_eur_quotidien.csv", type=pathlib.Path)
    a.add_argument("--parametres", default=RACINE / "site" / "data" / "parametres_defaut.json", type=pathlib.Path)
    a.add_argument("--sortie", default=RACINE / "site" / "data" / "precalcul.json", type=pathlib.Path)
    a.add_argument("--choc-direct", default=-0.5, type=float)
    args = a.parse_args()
    if not args.csv.exists():
        print("Pas d'historique : aucun précalcul.")
        args.sortie.unlink(missing_ok=True)
        return
    historique = interface.charger_historique(args.csv.read_text())
    p = json.loads(args.parametres.read_text())
    p["cours_depart"] = round(historique["dernier_cours"])      # comme l'interface : Math.round(dernier cours)
    p["scenario"]["modele"] = "historique"
    texte = json.dumps(p)
    appel = lambda f: json.loads(getattr(interface, f)(texte))
    sortie = {
        "parametres": p,
        "historique": historique,
        "exigence": appel("evaluer_exigence"),
        "lancer": appel("lancer"),
        "stress": appel("stress"),
        "inverse": appel("inverse"),
        "sensibilite": appel("sensibilite"),
        "politiques": appel("politiques"),
        "apercu": json.loads(interface.apercu(json.dumps({**p, "choc_direct": args.choc_direct}))),
    }
    args.sortie.write_text(json.dumps(sortie, separators=(",", ":")))
    s = sortie["lancer"]["synthese"]
    print(f"Précalcul écrit : {args.sortie} ({args.sortie.stat().st_size // 1024} Ko), cours {p['cours_depart']} €, "
          f"P(sous minimum) {s['proba_sous_minimum']:.1%}, seuil {sortie['inverse']['seuils']['minimum']['baisse']}")


if __name__ == "__main__":
    main()
