# Consignes pour Claude Code

## Le projet

App web de suivi de portefeuille et de simulation boursière (Casablanca et USA). JavaScript simple, sans framework ni dépendance à installer. Lire `README.md`, puis `GUIDE.md`.

Le propriétaire est étudiant en finance et débute en programmation : répondre en français simple, expliquer chaque changement en une ou deux phrases, et lui apprendre au passage.

## Commandes

- `npm start` : assemble l'app et l'ouvre sur http://localhost:8080
- `npm test` : à lancer après chaque changement
- `npm run build` : refait `docs/`. Le dossier `docs/` est publié : le reconstruire avant chaque commit
- `npm run entrainer` : réentraîne l'assistant (quelques minutes)

## Règles du code

- Modifier `src/`, jamais `docs/` à la main.
- Les fichiers de `src/js/` sont collés dans l'ordre des numéros, dans une seule fonction. Ils partagent leurs variables : vérifier qu'un nouveau nom n'existe pas déjà. Du code exécuté au chargement ne peut pas utiliser une constante d'un fichier suivant.
- Noms et commentaires en français.
- Tout texte venu d'un fichier ou de l'utilisateur passe par `echapper()` avant d'aller dans la page.
- Un changement de calcul demande un test avec un résultat vérifiable à la main.

## Règles du projet

- Les sociétés et les cours sont inventés. Ne jamais ajouter de vrais cours officiels (droits de diffusion), ni de vrai portefeuille, mot de passe ou clé.
- L'app ne prédit pas les cours et ne recommande aucun titre. Elle montre des faits, le pour et le contre.
- `ia/controle.txt` sert seulement à noter le modèle. Ne pas copier ses questions dans les exemples et ne pas régler le modèle dessus. Annoncer le score même s'il baisse.
- La réponse aux messages de détresse, dans `22-reponses.js`, passe avant le modèle : ne pas la retirer.

## Idées pour la suite

- Tester la lecture de photos sur de vrais écrans de banque, sans données personnelles.
- Ajouter de vraies questions d'utilisateurs aux exemples de l'assistant.
- Ajouter l'expected shortfall à côté de la VaR.
- Compter les dividendes américains.
