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

## Dernière passe d'audit

| Point | Constat | Correction |
|---|---|---|
| Lecture B, base d'ouverture | La base partait du coût historique : 2027 déduisait toute la moins-value antérieure (IS B anormalement bas) | Base = valeur vénale au 31/12/2026 par défaut ; option « coût historique » pour un rattrapage ; test à cours constant |
| Couverture et provision | Tout le résultat différé des options réduisait la provision, calls compris | Résultat suivi par jambe ; seul le gain du put réduit la provision, plafonné à la part couverte ; pertes différées admises à hauteur du gain latent couvert ; call vendu seul non désignable ; efficacité saisie ; affichage « simulation théorique » |
| Seuil de 130 % | Présenté comme un contrôle de l'art. 317-3 / 321-11 | Renommé en estimation ; autres actifs éligibles saisissables |
| Frais généraux | Présentés comme réglementaires | Montant saisi, supposé calculé selon l'art. 13 du règl. (UE) 2019/2033 |
| Flux de trésorerie | Résultat hors bitcoin = trésorerie, par douzièmes | Taux d'encaissement et calendrier (mensuel, trimestriel, annuel) ; scénario krach -70 % puis reprise à -35 % |

### Hypothèses non validées

- Lecture fiscale B (imposition annuelle de la valeur vénale) et sa convention de transition : aucune doctrine officielle.
- Déductibilité fiscale de la provision pour risque (réglable).
- Comptabilité de couverture : désignation, proportion couverte, efficacité, éligibilité des options vendues.
- Primes d'options Black-Scholes (volatilité implicite saisie), frais forfaitaires, dénouement d'un an.
- Comptes 1518 / 6865 / 7865 et 4786 / 4787 / 668 / 768 : choix du simulateur.
- Paramètres de marché (rééchantillonnage historique, modèle à sauts) et scénarios de stress.

### Limites restantes

- Fonds propres réglementaires = capitaux propres − déductions saisies (pas de calcul complet selon le règlement (UE) 575/2013).
- Frais généraux réglementaires et éligibilité des placements non vérifiés.
- Contrôles aux seules clôtures annuelles ; acomptes d'IS ignorés ; pas de dividende.
- Pas de risque de contrepartie, d'appel de marge en cours d'année, ni de liquidité du marché du bitcoin (ventes au cours, sans impact de prix).
- Revenus liés au bitcoin : lien linéaire au cours du mois, sans décalage ni décollecte ; frais généraux fixes.
- Optimisation sur une grille (61 combinaisons, au plus 2 000 trajectoires) : outil d'exploration.

## Interface

- **Vue d'ensemble** (page d'arrivée) : hypothèses principales à gauche, résultats en quatre questions à droite (situation, niveau de risque, scénario défavorable, points à étudier). Une simulation se lance à l'ouverture.
- **Simulation** : un seul formulaire rangé par thème ; en mode Simplifié les paramètres avancés sont repliés, en mode Avancé tout est visible.
- **Analyse des risques** : stress tests (avec stress inversé et journal comptable), sensibilité, liquidité, couverture (décomposition, optimisation), politiques.
- **Méthodologie** : règles classées par nature avec filtre, formules et modèles, limites.
- Les deux modes partagent le même état et le même moteur ; le changement de mode conserve paramètres et résultats.
- **Réaction en direct** : chaque changement d'hypothèse (curseurs, montants) relance un aperçu du moteur sur 1 000 trajectoires (`interface.apercu`), avec le stress inversé et un choc choisi au curseur ; « Relancer » produit le calcul complet (5 000 trajectoires et toutes les analyses).
- **Chiffre héros** : chaque écran commence par la phrase-clé (seuil de rupture, pire scénario, meilleure protection…).
- **Graphiques** : [Apache ECharts](https://echarts.apache.org) (licence Apache 2.0), rendu SVG imprimable ; repli sur des graphiques SVG maison si la bibliothèque ne se charge pas.

### Version de décembre 2026 (relecture critique, 7 points)

| Point | Ce qui a changé |
|---|---|
| L'exemple ne montrait aucun risque | Exemple par défaut avec une vraie tension : capitaux propres 1,5 M€, 30 % des revenus liés au bitcoin. |
| Spécificité Melanion absente | **Double peine** : nouveau paramètre `part_revenus_btc` (0 par défaut dans le moteur : résultats antérieurs inchangés). Revenus = résultat hors bitcoin + frais généraux ; la part liée suit le cours du mois, les frais restent fixes. Le site compare toujours avec et sans ce lien, sur les mêmes trajectoires. |
| Premier chargement lent | Résultats des hypothèses par défaut précalculés au déploiement (`scripts/precalcul.py`, même moteur), affichés avant le chargement de Pyodide ; vérification champ par champ des paramètres (`site/data/parametres_defaut.json`). Téléchargements du moteur en parallèle. |
| Onglets d'analyse en tableaux | Un graphique par onglet (barres des stress, carte de chaleur, point bas par protection, courbes par allocation) ; tableaux repliés en mode Simplifié ; recalcul automatique si les hypothèses ont changé. |
| Esthétique | Vue d'ensemble plus courte (graphique des fonds propres dans le bloc principal) ; position saisie en quantité + prix de revient moyen en Simplifié ; curseurs logarithmiques pour les montants ; « < 0,1 % » au lieu de « 0 % » ; identité visuelle. |
| Tests d'interface hors CI | `tests_interface/` : la page réelle dans jsdom, ECharts réel, moteur réel en CPython ; lancés par GitHub Actions (parcours complet et premier affichage précalculé). |
| Pas de vision d'ensemble | Onglet **Feuille de route IA** (FR/EN, version PDF) : six chantiers pour Melanion, règles de gouvernance, pistes de modèle, plan de stage mars–août 2027. |
| Pas de récit | **Mode présentation** (bouton « Présenter », 5 écrans, flèches du clavier) et note de démarche [`DEMARCHE.md`](DEMARCHE.md). |

Erreur trouvée en route : avec un patrimoine final négatif, le rendement annualisé des politiques valait NaN (JSON
invalide côté navigateur). Il vaut désormais -100 % ; test ajouté.

## Déploiement

Le workflow `Site` lance les tests, télécharge l'historique, assemble `site/` et le moteur, puis publie
sur GitHub Pages (chaque push sur `main` et chaque lundi).

```bash
pip install numpy pytest
pytest -q                                   # moteur
cd tests_interface && npm ci && cd ..       # interface (jsdom, ECharts)
python tests_interface/historique_test.py /tmp/h.csv
node tests_interface/test.js /tmp/h.csv
```

Cas de test : l'exemple des 3 BTC publié par Fiduciaire Yadan, en lecture du texte
(écart de 12 500 € au 4752, frais de 344 € en charges) et en reprenant sa lecture
(frais dans le coût, écart de 12 156 €).

Données publiques ou synthétiques uniquement. Ce n'est ni un conseil fiscal ni un conseil en investissement.
