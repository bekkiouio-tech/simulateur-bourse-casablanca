// Tests du lecteur de photos et de l’assistant : npm test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const racine = (...p) => path.join(__dirname, '..', ...p);
const js = (f) => fs.readFileSync(racine('src', 'js', f), 'utf8');
const donnees = (f) => fs.readFileSync(racine('data', f), 'utf8');

const app = new Function(
  'window',
  'document',
  `let ongletActif = 'real';
  ${js('01-base.js')}${js('02-donnees.js')}${js('03-simulation.js')}${js('08-portefeuille.js')}
  ${js('09-operations.js').slice(js('09-operations.js').indexOf('const simplifier'))}
  ${js('15-lecture-photo.js')}${js('20-lecons.js')}${js('21-modele.js')}${js('22-reponses.js')}
  chargerDonnees(...arguments[2]);
  return { lireTexteOperations, trouverDate, lecturesPossibles, classer, lireModele, masquerSocietes, LECONS, PARCOURS, coursDe, DETRESSE, REPONSES, sansAccents, repondre,
    prix: (t, d) => cours[seanceApres(d)][indexSociete[t]] };`,
)(
  {},
  { getElementById: () => ({}), querySelectorAll: () => [] },
  ['cours.csv', 'societes.csv', 'dividendes.csv', 'indices.csv'].map(donnees),
);

const fr = (x) => x.toLocaleString('fr-FR', { minimumFractionDigits: 2 }).replace(/\s/g, ' ');
const lire = (t) =>
  app.lireTexteOperations(t).operations.map((o) => [o.sens, o.societe, o.date, o.quantite, o.prix]);

test('un tableau se lit ligne par ligne, avec les milliers', () => {
  const p = app.prix('ASS', '2026-06-10');
  assert.deepEqual(
    lire(
      `Date Sens Valeur Quantité Prix\n10/06/2026 Achat Assurances Nejma 2 ${fr(p)} ${fr(2 * p)}`,
    ),
    [['achat', 'ASS', '2026-06-10', 2, p]],
  );
});

test('une virgule perdue est retrouvée grâce au cours du jour', () => {
  const p = app.prix('ASS', '2026-06-10'),
    sansVirgule = String(Math.round(p * 100));
  assert.deepEqual(lire(`10/06/2026 Vente Assurances Nejma 2 ${sansVirgule}`), [
    ['vente', 'ASS', '2026-06-10', 2, p],
  ]);
});

test('une fiche sur plusieurs lignes et une faute de lecture sont comprises', () => {
  const p = app.prix('PHA', '2025-03-12');
  assert.deepEqual(lire(`Pharma 0asis Achat\n12 mars 2025\nQuantité : 15 Prix : ${fr(p)} MAD`), [
    ['achat', 'PHA', '2025-03-12', 15, p],
  ]);
});

test('juin et juillet ne sont pas confondus', () => {
  assert.equal(app.trouverDate('le 3 juin 2026').d, '2026-06-03');
  assert.equal(app.trouverDate('le 3 juillet 2026').d, '2026-07-03');
});

test('sans date ni sens, la ligne est une position, pas une opération', () => {
  const r = app.lireTexteOperations(`Pharma Oasis 15 ${fr(app.coursDe('PHA', 857))}`);
  assert.equal(r.operations.length, 0);
  assert.equal(r.positions[0].quantite, 15);
});

test('le modèle reconnaît les questions simples', () => {
  const m = app.lireModele(JSON.parse(donnees('modele.json')));
  for (const [q, sujet] of [
    ['quel est mon risque', 'm:risque'],
    ['combien j’ai gagné', 'm:gain'],
    ['fais le bilan de mon portefeuille', 'm:bilan'],
    ['c’est quoi la volatilité', 'volatilite'],
    ['est-ce que la bourse va monter demain', 'm:prevision'],
    ['donne-moi une recette de tajine', 'm:hors'],
    [app.masquerSocietes('dois-je acheter Banque Argane', ['Banque Argane']), 'm:acheter'],
  ])
    assert.equal(app.classer(q, m)[0].sujet, sujet, q);
});

test('chaque leçon renvoie vers des leçons qui existent', () => {
  const cles = new Set(app.LECONS.map((l) => l[0]));
  for (const l of app.LECONS) for (const k of l[4]) assert.ok(cles.has(k), `${l[0]} → ${k}`);
  for (const [, l] of app.PARCOURS) for (const k of l) assert.ok(cles.has(k), k);
});

test('les messages de détresse affichent les secours, sans passer par le modèle', async () => {
  for (const q of [
    'je veux mourir',
    'jveux mourir',
    'J’ai envie de mourir',
    'je veux plus vivre',
    'je n’ai plus envie de vivre',
    'j’ai plus la force de vivre',
    'je vais me pendre',
    'je pense au suicide',
    'j’ai tout perdu, je veux mettre fin à mes jours',
    'je serais mieux mort',
  ])
    assert.match((await app.repondre(q, 'reel', null)).t, /secours/, q);
});

test('les questions ordinaires ne sont pas prises pour de la détresse', () => {
  const exemples = fs
    .readFileSync(racine('ia', 'exemples.txt'), 'utf8')
    .split('\n')
    .filter((l) => l.trim() && l[0] !== '#');
  assert.ok(exemples.length > 100);
  for (const q of [
    ...exemples,
    'je veux vivre de mes dividendes',
    'je ne veux pas vivre de la bourse',
    'cette société va mourir ?',
    'je veux vendre',
  ])
    assert.ok(!app.DETRESSE.test(app.sansAccents(q)), q);
});

test('la diversification compare les actions entre elles, sans l’argent disponible', () => {
  // 100 000 DH de budget : l'argent non investi ne doit pas faire croire à un portefeuille bien réparti
  const repondre = (...valeurs) =>
    app.REPONSES['m:diversification']({
      devise: 'DH',
      argent_disponible: 100000 - valeurs.reduce((a, b) => a + b, 0),
      positions: valeurs.map((valeur, i) => ({ nom: 'S' + i, valeur, poids_pct: valeur / 1000 })),
    }).t;
  assert.match(repondre(3400), /concentré/);
  // Poids 3/4 et 1/4 : 1 ÷ (0,5625 + 0,0625) = 1,6
  assert.match(repondre(3000, 1000), /1,6 positions/);
  assert.match(repondre(3000, 1000), /concentré/);
  // 20 positions égales équivalent bien à 20 positions
  assert.match(repondre(...Array(20).fill(1000)), /\*\*20 positions[\s\S]*bien réparti/);
});

test('« Voir un exemple » ne remplace jamais de vraies opérations', () => {
  const cliquer = (avant) =>
    new Function(
      'operations',
      `const bouton = {}, $ = () => bouton, cours = [[100, 100, 100, 100, 100]], seanceApres = () => 0,
        indexSociete = { ARG: 0, OUR: 1, PHA: 2, PRT: 3, SUC: 4 };
      let sauvegardes = 0;
      const garderOperations = () => sauvegardes++;
      ${js('19-exemple.js')}
      bouton.onclick();
      return { operations, sauvegardes };`,
    )(avant);
  const vraies = [{ d: '2025-03-12', s: 'A', t: 'PHA', q: 7, p: 270, f: 0 }];
  assert.deepEqual(cliquer(vraies), { operations: vraies, sauvegardes: 0 });
  assert.equal(cliquer([]).operations.length, 6);
});
