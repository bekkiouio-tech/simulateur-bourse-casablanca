# Guide du code

Ce guide suit le trajet d'une donnée, du fichier jusqu'à l'écran, puis explique les principaux choix.

## 1. Les données entrent (`02-donnees.js`)

`chargerDonnees()` lit les fichiers CSV et les range dans des tableaux simples :

- `joursReels[d]` : la date de la séance numéro `d`
- `cours[d][i]` : le cours de la société numéro `i` à la séance `d`
- `indiceMarche[d]` : le niveau du marché, dividendes compris

Tout le reste de l'app parle en numéros de séance. Avancer d'un jour, c'est faire `d + 1`, sans se soucier des week-ends.

La même fonction mesure le **bêta** et la **volatilité propre** de chaque société sur les 250 dernières séances.

## 2. Les opérations deviennent un portefeuille (`08-portefeuille.js`)

`calculerPortefeuille()` est le cœur de l'app. Elle ne garde aucun total en mémoire : elle rejoue toutes les opérations depuis la première. Corriger un vieil achat corrige donc tout ce qui suit.

Pour chaque séance, elle fait dans l'ordre :

1. verser les dividendes à ceux qui avaient l'action la veille ;
2. appliquer les achats et les ventes ;
3. calculer la valeur de fin de journée ;
4. mettre à jour la comparaison avec l'indice.

**Exemple de coût moyen.** 10 actions à 100 DH avec 10 DH de frais, puis 30 à 104 DH avec 20 DH de frais : (1 010 + 3 140) ÷ 40 = **103,75 DH** par action. Le premier test vérifie exactement ce cas.

**Division d'actions.** Si une action est divisée par 10, 2 actions achetées 3 000 DH deviennent 20 actions à 300 DH. `convertirOperation()` compare le prix saisi au cours corrigé pour savoir si la conversion est nécessaire. Seules les divisions connues de l'app sont converties : un prix étrange n'est jamais corrigé, l'app demande de le vérifier.

## 3. Le risque (`03-simulation.js`)

`mesurerRisque()` se demande : « si j'avais eu mes positions d'aujourd'hui pendant les 250 dernières séances, que se serait-il passé ? »

- **Volatilité** : écart-type des rendements quotidiens × √250.
- **Bêta** : covariance avec le marché ÷ variance du marché.
- **VaR à 95 %** : on trie les 250 rendements du pire au meilleur et on lit celui qui se trouve à 5 %.
- **Expected shortfall** : la moyenne des pires rendements, jusqu'à celui de la VaR compris. Il répond à « et ces jours-là, je perds combien en moyenne ? ». Exemple : 6 pires séances de −6 % à −1 % donnent une VaR de 1 % et un expected shortfall de 3,5 %. Un test vérifie ce cas.
- **Ratio de Sharpe** : (rendement annuel − taux sans risque) ÷ volatilité.

`pertesExtremes()` calcule la VaR et l'expected shortfall. Les écrans et l'assistant l'utilisent tous, pour suivre la même méthode.

## 4. Le futur simulé (`02-donnees.js`)

`simulerSeance()` applique un modèle à un facteur :

> rendement de l'action = bêta × rendement du marché + choc propre à la société

Le hasard vient de `generateurNormal(graine)`. Avec la même graine, on retrouve le même futur : c'est ce qui permet de sauvegarder une partie et de la tester.

## 5. Deux bourses et trois devises (`10-marches-devises.js`)

`photoMarche()` et `activerMarche()` échangent toutes les données d'un marché contre celles d'un autre. Les fonctions de calcul n'ont donc pas à savoir si elles travaillent sur Casablanca ou sur les États-Unis.

Chaque achat est converti au taux **de son jour**, la valeur actuelle au **dernier** taux. L'écart est l'**effet du change**.

## 6. Une photo devient des opérations (`15-lecture-photo.js`)

1. `preparerImage()` agrandit la photo et inverse les écrans sombres.
2. Tesseract donne le texte, avec des fautes.
3. `trouverSocieteDans()` compare chaque suite de mots aux noms connus, avec une ou deux lettres d'écart.
4. `lecturesPossibles()` énumère les façons de lire les chiffres : « 10 420,85 » peut être un seul nombre, ou 10 et 420,85.
5. `choisirChiffres()` garde la lecture la plus crédible : prix proche du cours du jour, et quantité × prix proche du total écrit.

Rien n'est ajouté sans validation.

## 7. L'assistant (`20`, `21` et `22`)

**Le modèle ne rédige rien.** Il répond à une seule question : « de quel sujet parle cette phrase ? »

- `traitsDe()` découpe la phrase en mots, paires de mots et morceaux de 3 à 5 lettres. Les morceaux permettent de comprendre un mot mal écrit. Chaque morceau est rangé dans une des 4 096 cases.
- `classer()` multiplie ces cases par les poids appris et transforme les totaux en probabilités (softmax).
- `repondre()` appelle la fonction du sujet, qui calcule avec les vrais chiffres, ou affiche une leçon.

**L'entraînement** (`ia/entrainer.js`) part de poids nuls, regarde chaque exemple et corrige les poids quand la réponse est mauvaise. C'est une descente de gradient.

**La mesure.** Un premier contrôle donnait 95 %, mais il ressemblait trop aux exemples. Un second, plus dur, donne 70 %. C'est ce second chiffre qui est annoncé.

**La sécurité.** L'assistant n'invente pas de chiffres, puisqu'ils viennent tous des calculs. Il refuse de prédire un cours et de choisir une action. Un message de détresse reçoit une réponse à part, sans passer par le modèle.

## Petit lexique du code

Quelques clés restent courtes, car elles se répètent dans les données sauvegardées :

| Clé | Sens |
| --- | --- |
| `d` | date (opération saisie) ou numéro de séance |
| `s` | sens : `A` achat, `V` vente ; dans une fiche de société, le secteur |
| `t` | code de la société |
| `q`, `p`, `f` | quantité, prix, frais |
| `n` | raison de l'achat ; dans une fiche de société, le nom |
| `m` | marché : `ma` ou `us` |
| `c` | coût total d'une position |

## Choix assumés

- **Coût moyen pondéré** : un seul prix de revient par action, simple à suivre. Une autre méthode changerait la répartition entre gain réalisé et gain en cours, pas le gain total.
- **VaR historique** : elle ne suppose pas de loi normale, mais ne connaît que les 250 dernières séances. L'*expected shortfall* la complète avec la moyenne des pires cas, mais il ne repose que sur 13 séances.
- **Pas de framework** : l'app tient dans une page et ne demande aucune installation. En contrepartie, les fichiers partagent leurs variables. Un projet plus gros demanderait de vrais modules.
