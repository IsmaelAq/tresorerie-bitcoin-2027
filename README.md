# tresorerie-bitcoin-2027

Simulateur de trésorerie bitcoin d'une société française face aux règles de 2027 :
règlement ANC 2026-01 (crypto-actifs au PCG), RG AMF art. 317-2 et 317-3 (fonds propres
d'une société de gestion), et une question fiscale traitée comme une hypothèse réglable.

**Site : https://ismaelaq.github.io/tresorerie-bitcoin-2027/** (français et anglais). Le moteur Python
tourne dans le navigateur (Pyodide, dans un Web Worker) : aucun serveur, aucune donnée envoyée.

**Bitcoin Treasury Risk Simulator** — *Simplicity for decision-making. Depth for financial analysis.*

- **Deux modes, un seul moteur.** Le mode Simplifié propose un parcours guidé en 4 étapes, avec les paramètres
  avancés repliés. Le mode Expert montre tous les paramètres par catégorie. Changer de mode ne modifie ni les
  paramètres ni les résultats.
- **Tableau de bord.** Quatre indicateurs (marge réglementaire, probabilité de franchir le minimum, probabilité de
  vente forcée, baisse maximale), une synthèse rédigée à partir des chiffres, des éventails de cours, de fonds propres
  et de trésorerie, la distribution de la marge la plus basse, le passage du résultat comptable à l'impôt décaissé,
  et la lecture A comparée à la lecture B.
- **Stress tests** (-20 %, -40 %, -60 %, -75 %, +100 %, choc personnalisé) et **matrice de sensibilité**
  (part en bitcoin × variation du cours → marge réglementaire ou besoin de liquidité), calculés par le même moteur.
- **Couverture** : puts, collar, calls couverts, avec frais, écart achat-vente et collatéral ; comptabilité de
  couverture possible seulement si la relation est déclarée documentée.
- **Méthodologie** : chaque règle avec sa nature (officielle, hypothèse, hypothèse fiscale non validée,
  simplification), sa source et sa date de vérification.
- **Rapport de risque** imprimable en PDF ; **sauvegarde locale** des simulations (renommer, comparer, supprimer,
  exporter et importer les paramètres).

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
| RG AMF art. 321-10 (10/02/2025) et 321-11 (03/01/2018) | Mêmes règles pour les SGP d'OPCVM, et pour les SGP agréées FIA et OPCVM (art. 317-2 V) |
| Règl. délégué (UE) 231/2013, art. 14 | Sans assurance de responsabilité civile professionnelle : fonds propres supplémentaires de 0,01 % des FIA gérés |
| CGI art. 219, 235 ter ZC et 209 | IS à 25 %, taux PME de 15 % jusqu'à 42 500 €, contribution sociale de 3,3 %, report des déficits |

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
  stress.py      scénarios de stress et matrice de sensibilité
  interface.py   points d'entrée JSON pour le site
site/            interface web : index.html, css/, js/ (app, i18n FR/EN, graphiques SVG, méthodologie, worker Pyodide)
scripts/         téléchargement de l'historique BTC/EUR quotidien (Bitstamp)
```

## Hypothèses de modélisation

- Calendrier mensuel ; clôtures au 31/12 ; solde de l'IS payé en mai (acomptes ignorés).
- Fonds propres réglementaires = capitaux propres comptables − déductions prudentielles saisies : le calcul complet
  selon le règlement (UE) 575/2013 n'est pas implémenté.
- Ventes de bitcoin distinguées par motif : volontaires, ou nécessaires pour l'exploitation, l'impôt ou les options.
- Le résultat hors bitcoin est encaissé par douzièmes ; pas de dividende.
- Sous la trésorerie minimale choisie, le simulateur vend juste assez de bitcoin (vente forcée).
- Options d'un an, ouvertes à chaque clôture, réglées en euros, primes par Black-Scholes.
- Comptabilité de couverture (option) : résultat des options différé au bilan, imputé sur la provision,
  libéré à la cession. Sans elle, il passe en résultat à l'échéance.
- IS : taux normal réglable, taux réduit PME en option, report des déficits (1 M€ + 50 %).
- L'historique rééchantillonné hérite de la tendance passée du bitcoin.

## Révision après revue externe (décembre 2026)

| Point soulevé | Constat dans le moteur | Suite donnée |
|---|---|---|
| Minimum AMF avec 4 Md€ d'encours | Calcul juste ; l'exemple a 400 M€ d'encours : max(155 k€ ; 400 k€) = 400 k€ | Tests par régime (FIA, OPCVM, FIA + OPCVM, plafond de 10 M€) ; détail du calcul affiché |
| Écart de 300 000 € entre modules | Les stress tests sont à la clôture 2027 et incluent le résultat hors bitcoin encaissé | Bilan d'ouverture unique (`situation_initiale`), colonne d'ouverture dans les stress, test de cohérence |
| Perte latente d'ouverture | **Vraie erreur** : la perte latente déjà présente au 31/12/2026 était passée en charge en 2027, alors qu'elle est déjà provisionnée dans les capitaux propres | Provision d'ouverture reprise au départ (option pour une provision non encore constatée) |
| 4742, 4752, provision | Déjà séparés | Journal par exercice avec trois contrôles (débit = crédit, 522 = valeur vénale, charges et produits = résultat bitcoin) |
| RC professionnelle | Déjà calculée | Minimum de base et supplément affichés séparément ; tests |
| Collar et 5e centile de marge | Effet réel : call vendu réglé en euros, gain du bitcoin latent au 4752 | Décomposition des pires trajectoires ; dénouement par livraison ; tests de payoff |
| Motifs de cession | Primes, collatéral et règlement regroupés | Cinq motifs de vente forcée ; ventes volontaires et livraisons à part |
| Stress inversé, optimisation, politiques | — | Nouveaux modules dans `analyses.py`, avec tests |
| Lisibilité | — | Sections repliables, explications des chiffres contre-intuitifs, rapport exécutif d'une page |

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
