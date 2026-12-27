# Simulateur Bourse de Casablanca

Une app web pour suivre un portefeuille d'actions et s'entraîner à investir, à Casablanca et aux États-Unis.

*English summary: a portfolio tracker and trading simulator written in plain JavaScript. It computes weighted average cost, net dividends, FX effect, benchmark comparison, volatility, beta, VaR and expected shortfall. It reads broker screenshots in the browser with Tesseract, and answers questions with a small intent classifier trained from scratch. All companies and prices in this repository are fictional.*

![Mon portefeuille, avec la comparaison à l'indice](captures/portefeuille.png)

> **Toutes les sociétés et tous les cours de ce dépôt sont inventés.** Je n'ai pas le droit de redistribuer les cours officiels, donc un script fabrique des données d'exemple.

## Ce que fait l'app

- **Portefeuille** : gains, dividendes nets d'impôt, frais, répartition, risque et comparaison avec l'indice, en dirhams, dollars ou euros.
- **Marché** : graphiques en bougies, outils de dessin (tendances, Fibonacci), indicateurs et fiches des sociétés.
- **Simulation** : de l'argent fictif dans le passé, puis dans un futur tiré au hasard.
- **Alertes et journal** : prix à surveiller, et une phrase pour se rappeler pourquoi on a acheté.
- **Lecture de photos** : une capture de l'app de sa banque devient une liste d'opérations à vérifier.
- **Assistant** : un petit modèle entraîné pour ce projet comprend la question, l'app répond avec les chiffres du portefeuille et 68 leçons. Il ne dit pas quoi acheter.

| Marché | Simulation |
| --- | --- |
| ![Graphique et liste des cours](captures/marche.png) | ![Partie avec de l'argent fictif](captures/simulation.png) |

## Essayer

Il faut [Node.js](https://nodejs.org) 20 ou plus récent. Il n'y a rien d'autre à installer.

```bash
npm start
```

Ouvre ensuite http://localhost:8080 et clique sur « Voir un exemple ».

| Commande | Effet |
| --- | --- |
| `npm start` | assemble l'app et l'ouvre en local |
| `npm run build` | assemble l'app dans `docs/` |
| `npm test` | vérifie les calculs |
| `npm run entrainer` | réentraîne le modèle de l'assistant (quelques minutes) |
| `npm run donnees` | refabrique les données d'exemple |

## Comment les calculs sont faits

| Mesure | Méthode |
| --- | --- |
| Prix de revient | coût moyen pondéré, frais d'achat compris |
| Gain | valeur + ventes + dividendes nets − achats |
| Comparaison à l'indice | les mêmes sommes, aux mêmes dates, placées dans l'indice avec dividendes |
| Volatilité | écart-type des rendements sur 250 séances, ramené à l'année |
| Bêta | covariance avec le marché ÷ variance du marché |
| VaR à 95 % sur un jour | simulation historique : la perte dépassée environ 5 % des séances |
| Expected shortfall à 95 % | moyenne des pertes pendant ces pires séances |
| Rendement annualisé | taux qui annule la valeur actuelle de tous les versements (TRI) |
| Futur simulé | bêta × marché + choc propre à la société, limité à ±10 % par séance |

## La partie IA

Tout tourne dans le navigateur : aucune photo et aucune question ne sont envoyées.

**Lire une photo.** [Tesseract](https://github.com/naptha/tesseract.js) transforme l'image en texte. Un lecteur écrit pour ce projet retrouve ensuite les opérations, avec l'aide des données de l'app : liste des sociétés, tolérance aux fautes, et cours du jour pour distinguer la quantité, le prix et le total. Exemple : si Tesseract perd une virgule et lit `523857`, l'app sait que le cours était proche de 5 238,57.

**Comprendre une question.** Le modèle est une régression logistique à 100 sujets, sur des mots et des morceaux de mots, écrite et entraînée sans bibliothèque.

| Mesure | Résultat |
| --- | --- |
| Bon sujet du premier coup, sur 125 questions jamais vues | 70 % |
| Bon sujet parmi les 3 premiers | 89 % |

Quand il hésite, l'app propose ses autres idées. Les erreurs sont listées dans [ia/RESULTATS.md](ia/RESULTATS.md).

![L'assistant répond avec les chiffres du portefeuille](captures/assistant.png)

## Organisation

```
src/index.html      la page
src/style.css       les styles
src/js/             le code, un fichier par thème, collés dans l'ordre des numéros
data/               les données d'exemple et les poids du modèle
ia/                 exemples, entraînement et résultats du modèle
scripts/            fabrication des données et petit serveur local
tests/              tests des calculs
docs/               l'app assemblée, prête pour GitHub Pages
```

Pour lire le code, commence par `src/js/08-portefeuille.js`, puis `03-simulation.js`. Le fichier [GUIDE.md](GUIDE.md) explique les choix importants.

## Limites connues

- La VaR historique suppose que le futur ressemble au passé récent. L'expected shortfall complète la VaR en mesurant la perte moyenne au-delà du seuil, mais il repose sur 13 séances seulement.
- Le futur simulé suit une loi normale : il sous-estime les krachs.
- Les dividendes américains ne sont pas comptés.
- L'assistant reconnaît un sujet, il ne discute pas librement. Il ne connaît pas l'actualité.
- La lecture de photos a été testée sur des captures fabriquées pour le projet, pas sur les écrans de toutes les banques.
- Une vraie conversation demanderait un grand modèle, donc un serveur et une clé API.
- Les opérations restent dans le navigateur de l'utilisateur : il n'y a pas de compte.

## À propos

Projet d'Omar Bekkioui, étudiant en finance internationale. J'ai défini les besoins, les règles de calcul et l'ergonomie. Le code, les leçons et les exemples d'entraînement ont été écrits avec Claude, l'IA d'Anthropic. L'app, elle, fonctionne sans lui.

Graphiques : [Lightweight Charts de TradingView](https://www.tradingview.com/lightweight-charts/). Lecture des photos : [Tesseract.js](https://github.com/naptha/tesseract.js). Outil d'apprentissage : rien ici n'est un conseil d'investissement.
