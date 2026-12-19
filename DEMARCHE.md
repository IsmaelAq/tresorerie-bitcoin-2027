# Note de démarche — simulateur de trésorerie bitcoin 2027

*Pour Jad Comair, Melanion Capital. Une page.*

## La question

À partir du 1er janvier 2027, le règlement ANC 2026-01 fait évaluer les bitcoins détenus à leur valeur de marché
à chaque clôture : une baisse du cours crée une provision qui réduit directement les fonds propres. Une société de
gestion doit garder des fonds propres au-dessus du minimum AMF (RG AMF 317-2 / 321-10). **À partir de quelle baisse
du bitcoin la société passe-t-elle sous ce minimum, et avec quelle probabilité ?**

Pour Melanion, le risque est double : les revenus (commissions sur des encours exposés au bitcoin) baissent en même temps que
la valeur du bitcoin au bilan. Le simulateur mesure cette **double peine** séparément, sur les mêmes trajectoires.

## Ce que j'ai fait, dans l'ordre

1. **Lire les textes avant de coder** : règlement ANC 2026-01, articles 317-2 et 317-3 du RG AMF, textes fiscaux.
   La question fiscale (gain latent imposable ou non) n'est pas tranchée : elle est traitée comme une hypothèse
   réglable, avec deux lectures comparées côte à côte.
2. **Montrer une maquette avant l'interface**, puis coder le moteur en Python avec des tests (plus de 100), dont
   l'exemple chiffré publié par Fiduciaire Yadan.
3. **Mettre en ligne** un site sans serveur : le moteur Python tourne dans le navigateur (Pyodide). Aucune donnée
   envoyée.
4. **Faire relire et corriger** : deux revues extérieures, puis ma propre relecture critique. De vraies erreurs ont été
   trouvées (minimum AMF, provision avec couverture, base fiscale, rendement NaN) et corrigées. Aucune valeur attendue
   d'un test n'a été ajustée pour faire passer un calcul.
5. **Rendre le résultat lisible** : un chiffre clé par écran, un aperçu qui réagit à chaque curseur, un mode
   présentation de cinq écrans.

## Un exemple, pas les chiffres de Melanion

Les valeurs par défaut décrivent une société de gestion type, avec des chiffres fictifs : capitaux propres, frais
généraux, achats de bitcoin, part des revenus liée au cours. Je n'ai pas accès à vos comptes, et je n'ai rien
inventé en votre nom. Le site le signale tant que ces valeurs n'ont pas été remplacées ; tous les résultats se
recalculent avec les chiffres réels (par exemple la trésorerie de 50 M€ annoncée en septembre 2025).

## Ce que le simulateur calcule

Monte-Carlo (historique BTC/EUR rééchantillonné ou modèle à sauts), sur 1 à 5 exercices : provision, résultat,
impôt, trésorerie mois par mois, fonds propres et minimum AMF à chaque clôture ; ventes forcées et leurs motifs ;
stress tests et stress inversé ; sensibilité allocation × choc ; couvertures par options (puts, collar, calls) ;
comparaison de politiques d'allocation ; journal comptable.

## Ce qui reste une hypothèse

Lecture fiscale B, comptabilité de couverture, lien revenus–cours linéaire, frais généraux fixes, contrôles aux
seules clôtures. Tout est listé dans l'onglet Méthodologie et réglable dans l'interface. Ce n'est ni un conseil
fiscal ni un conseil en investissement.

## Ce que j'en tirerais pour la transformation IA

Le même schéma s'applique à d'autres sujets réglementaires : lire la source, coder la règle une fois, la tester,
l'exposer dans un outil que l'équipe peut manipuler, puis la faire relire. L'IA accélère chaque étape ; la
vérification reste humaine.

— Ismael · [Site](https://ismaelaq.github.io/tresorerie-bitcoin-2027/) · [Code](https://github.com/IsmaelAq/tresorerie-bitcoin-2027)
