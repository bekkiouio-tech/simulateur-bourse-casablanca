# Résultats du modèle

Ce fichier est écrit par `npm run entrainer`.

| Mesure | Résultat |
| --- | --- |
| Sujets reconnus | 100 |
| Exemples écrits à la main | 643 |
| Phrases fabriquées (variantes et leçons) | 6460 |
| Bonnes réponses en validation croisée | 73 % |
| **Bonnes réponses sur 125 questions de contrôle** | **70 %** |
| Bon sujet parmi les 3 premiers | 89 % |

Le modèle ne voit jamais les questions de contrôle pendant l'apprentissage. Elles ont été écrites après les exemples, avec des fautes, des abréviations et des tournures de tous les jours.

**À savoir pour lire ce chiffre :**

- Un premier contrôle, trop proche des exemples, donnait 95 %. Il était trompeur : il a été versé dans les exemples et remplacé par celui-ci, plus difficile.
- Les questions de contrôle ont le même auteur que les exemples. Avec de vrais utilisateurs, le score peut encore baisser.
- Quand le modèle hésite, l'app montre ses autres idées sous forme de boutons. C'est pourquoi le « bon sujet parmi les 3 premiers » compte autant que le premier choix.

## Questions de contrôle ratées

| Question | Sujet attendu | Sujet trouvé | Confiance |
| --- | --- | --- | --- |
| quel achat a été mon meilleur coup | m:meilleure | m:prix | 22 % |
| y a une action qui me tire vers le bas laquelle | m:pire | m:acheter | 12 % |
| si demain ça tourne mal je perds jusqu'à combien | m:risque | m:gain | 37 % |
| mon portefeuille bouge beaucoup ou il est calme | m:risque | m:bilan | 36 % |
| j'ai que 5 actions c'est pas un peu juste | m:diversification | action | 4 % |
| la banque m'a pris combien sur mes ordres | m:frais | m:operations | 15 % |
| depuis vendredi dernier j'ai gagné ou perdu | m:semaine | m:gain | 46 % |
| combien il me reste si tout est divisé par deux | m:scenario | m:valeur | 29 % |
| il faut que ça monte jusqu'où pour que je sois remboursé | m:prix | m:ameliorer | 37 % |
| comment prendre moins de risques avec ce que j'ai | m:ameliorer | m:risque | 23 % |
| quelle boite est la plus prometteuse | m:acheter | m:meilleure | 12 % |
| file moi un tuyau | m:acheter | m:hors | 32 % |
| dans 2 ans j'aurai combien | m:prevision | m:gain | 11 % |
| c'est quoi la raison de la chute de sucreries du gharb hier | m:actualite | m:societe | 23 % |
| je pars de zéro tu peux me former | m:apprendre | m:stress | 16 % |
| tu peux m'expliquer comment on investit étape par étape | m:apprendre | m:aide | 16 % |
| t'es capable de faire quoi | m:aide | m:qui | 32 % |
| est-ce que tu gardes ce que je t'écris | m:qui | m:gain | 15 % |
| tu peux faire mes devoirs de maths | m:hors | m:aide | 47 % |
| c'est mieux des obligations ou des actions | obligation | allocation | 20 % |
| ils ont divisé l'action par 5 j'ai perdu de l'argent | split | m:stress | 15 % |
| volatilité et risque c'est pareil | volatilite | m:risque | 89 % |
| et si la perte dépasse la var on perd combien en moyenne | es | m:risque | 18 % |
| après une chute de 40 % il faut combien pour revenir au départ | drawdown | m:scenario | 39 % |
| deux actions qui montent toujours en même temps ça s'appelle comment | correlation | m:hors | 7 % |
| je mets un stop à combien en dessous du prix | stop | m:hors | 29 % |
| les cfd avec levier x10 t'en penses quoi | levier | m:bilan | 19 % |
| on peut gagner quand une action baisse | short | moyenne | 44 % |
| si le dollar chute mes actions us valent moins | devise | m:valeur | 11 % |
| mettre 300 dh par mois en bourse c'est une bonne méthode | dca | m:acheter | 41 % |
| j'attends une baisse ou j'y vais maintenant | moment | m:vendre | 28 % |
| une ligne est passée de 10 à 30 % de mon portefeuille je dois rééquilibrer | reequilibrer | m:scenario | 48 % |
| pourquoi c'est si dur de couper une perte | biais | stop | 13 % |
| mes potes gagnent tous avec cette action je veux en être | fomo | m:journal | 14 % |
| en cas de krach on fait quoi | krach | m:scenario | 18 % |
| on me propose un robot qui gagne à tous les coups | arnaque | m:hors | 33 % |
| j'ai eu une info pas encore publique sur une société | initie | fondamentale | 35 % |
| pourquoi laisser son argent dormir c'est mauvais | inflation | m:pire | 14 % |
