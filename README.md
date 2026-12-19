# tresorerie-bitcoin-2027

Simulateur de trésorerie bitcoin d'une société française face aux règles de 2027 :
règlement ANC 2026-01 (crypto-actifs au PCG), RG AMF art. 317-2 et 317-3 (fonds propres
d'une société de gestion), et une question fiscale traitée comme une hypothèse réglable.

**Site : https://ismaelaq.github.io/tresorerie-bitcoin-2027/** — le moteur Python tourne dans le
navigateur (Pyodide) : aucun serveur, aucune donnée envoyée.

Quatre écrans : paramètres de la société et du bitcoin, scénarios de cours (historique rééchantillonné
ou modèle à sauts), résultats (provisions, impôt, ventes forcées, fonds propres face au minimum AMF,
lecture A contre lecture B), protections (collar, calls couverts, avec ou sans comptabilité de couverture).

## Ce que disent les textes (vérifiés le 19/12/2026)

| Texte | Règle utilisée |
|---|---|
| PCG art. 619-10 (ANC 2026-01) | Entrée au compte 522 ; frais d'acquisition en charges |
| PCG art. 619-12 | Valeur vénale à chaque clôture ; écart au bilan (4742 actif / 4752 passif) ; provision pour risque si perte latente |
| PCG art. 619-15 | Résultat de cession en FIFO ou CUMP ; comptes 7674 / 6674 |
| PCG art. 619-20, 628-1 à 628-18 | Dérivés sur crypto-actifs ; comptabilité de couverture en option |
| ANC 2026-01 art. 9 | Exercices ouverts à compter du 1/01/2027, application anticipée possible |
| RG AMF art. 317-2 (version 10/02/2025) | Minimum de fonds propres : max(125 000 € + 0,02 % des encours > 250 M€, plafonné à 10 M€ ; ¼ des frais généraux) |
| RG AMF art. 317-3 (version 29/06/2016) | Fonds propres en actifs liquides non spéculatifs jusqu'à 130 % du minimum |

Conséquence : **le gain latent ne passe pas en résultat, la perte latente si** (par la provision).
Ce mécanisme existait déjà pour les « jetons » : le règlement renomme les comptes (art. 5).

**Fiscalité, hypothèse réglable :** lecture A (texte : rien d'imposé avant cession ; provision
déductible ou non) ou lecture B (lecture prudente : variation de valeur vénale imposée chaque année).
Aucune doctrine officielle ne tranche.

## Moteur

```
moteur/tresorerie_btc/
  amf.py         minimum de fonds propres et seuil de 130 %
  comptes.py     registre et écritures (522, 4742, 4752, 1518, 6674, 7674…)
  fiscal.py      IS, taux réduit PME, report des déficits
  options.py     Black-Scholes, collar et calls couverts
  scenarios.py   rééchantillonnage par blocs de l'historique, modèle à sauts de Merton
  simulation.py  simulation vectorisée sur plusieurs exercices, synthèse
  interface.py   point d'entrée JSON pour le site
site/            interface web (HTML, CSS, JavaScript sans dépendance, graphiques SVG)
scripts/         téléchargement de l'historique BTC/EUR quotidien (Bitstamp)
```

## Hypothèses de modélisation

- Calendrier mensuel ; clôtures au 31/12 ; solde de l'IS payé en mai (acomptes ignorés).
- Le résultat hors bitcoin est encaissé par douzièmes ; pas de dividende.
- Sous la trésorerie minimale choisie, le simulateur vend juste assez de bitcoin (vente forcée).
- Options d'un an, ouvertes à chaque clôture, réglées en euros, primes par Black-Scholes.
- Comptabilité de couverture (option) : résultat des options différé au bilan, imputé sur la provision,
  libéré à la cession. Sans elle, il passe en résultat à l'échéance.
- IS : taux normal réglable, taux réduit PME en option, report des déficits (1 M€ + 50 %).
- L'historique rééchantillonné hérite de la tendance passée du bitcoin.

## Déploiement

Le workflow `Site` lance les tests, télécharge l'historique, assemble `site/` et le moteur, puis publie
sur GitHub Pages (chaque push sur `main` et chaque lundi).

```bash
pip install numpy pytest
pytest -q
```

Cas de test : l'exemple des 3 BTC publié par Fiduciaire Yadan, en lecture du texte
(écart de 12 500 € au 4752, frais de 344 € en charges) et en reprenant sa lecture
(frais dans le coût, écart de 12 156 €).

Données publiques ou synthétiques uniquement. Ce n'est ni un conseil fiscal ni un conseil en investissement.
