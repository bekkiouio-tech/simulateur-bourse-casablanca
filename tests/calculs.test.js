// Tests des calculs : npm test
// On charge seulement les fichiers de calcul, avec un petit marché écrit à la main,
// et on compare chaque résultat à un chiffre que l'on peut refaire sur papier.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const lire = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'js', f), 'utf8');
const CODE = ['01-base', '02-donnees', '03-simulation', '08-portefeuille']
  .map((f) => lire(f + '.js'))
  .join('\n');

// Chaque test part d'un marché neuf
function marche({ prix, prixB, dividendes = '' } = {}) {
  const app = new Function(
    'window',
    'document',
    `let ongletActif = 'real';
    ${CODE}
    return {
      chargerDonnees, nouvellePartie, construireFutur, rejouerOrdres, mesurerRisque, pertesExtremes,
      convertirOperation, calculerPortefeuille, generateurNormal, echapper, montantSigne,
      formatEntier, formatPourcent, set usa(x) { estUSA = x; },
      get cours() { return cours; }, get jours() { return joursReels; },
      get n() { return nbReelles; }, get indice() { return indiceMarche; },
      set partie(p) { partie = p; }, get partie() { return partie; },
      set divisions(d) { divisions = d; }, get frais() { return tauxFrais; },
      placer() { societes.forEach((s) => (s.m = 'ma')); },
    };`,
  )({}, { getElementById: () => ({}) });

  // 300 jours de semaine à partir du 2 janvier 2025
  const jours = [];
  for (
    const d = new Date('2025-01-02T12:00Z');
    jours.length < 300;
    d.setUTCDate(d.getUTCDate() + 1)
  )
    if (d.getUTCDay() % 6) jours.push(d.toISOString().slice(0, 10));
  const indice = (i) => 1000 * (1 + i / 1000) * (1 + 0.004 * Math.sin(i));
  const a = prix || ((i) => 100 + i / 10);
  const b = prixB || ((i) => 50 * (1 + 0.01 * Math.sin(i * 1.7)));
  const f = (x) => x.toFixed(4);
  app.chargerDonnees(
    [
      'date,INDICE,AAA,BBB',
      ...jours.map((d, i) => [d, f(indice(i)), f(a(i)), f(b(i))].join(',')),
    ].join('\n'),
    'ticker,nom,secteur,debut,titres\nAAA,Alpha,Test,2025-01-02,1000\nBBB,Beta,Test,2025-01-02,1000',
    'ticker,date,montant\n' + dividendes,
    [
      'date,masi,h,l,masi20,h,l,masi20r',
      ...jours.map((d, i) => {
        const v = f(indice(i));
        return [d, v, v, v, v, v, v, v].join(',');
      }),
    ].join('\n'),
  );
  app.placer();
  return { app, jours };
}
const proche = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} devrait valoir ${b}`);
const calculer = (app, ops) =>
  app.calculerPortefeuille(
    ops.map((o, i) => ({ ...app.convertirOperation(o), m: 'ma', i })),
    { ma: app.indice },
    ['ma'],
  );

test('le coût moyen comprend les frais et tient compte des quantités', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'A', t: 'AAA', q: 10, p: 100, f: 10 }, // 1 010
    { d: jours[20], s: 'A', t: 'AAA', q: 30, p: 104, f: 20 }, // 3 140
  ]);
  proche(r.h.AAA.c / r.h.AAA.q, 4150 / 40); // 103,75 par action
  proche(r.v, 4000);
  proche(r.g, 4000 - 4150);
});

test('une vente réalise le gain sur le coût moyen, frais déduits', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'A', t: 'AAA', q: 10, p: 100, f: 10 },
    { d: jours[20], s: 'V', t: 'AAA', q: 4, p: 110, f: 5 },
  ]);
  proche(r.rea, 4 * 110 - 5 - 4 * 101); // 31
  assert.equal(r.h.AAA.q, 6);
  proche(r.h.AAA.c, 6 * 101);
});

test('des frais vides sont estimés avec le taux du marché', () => {
  const { app, jours } = marche();
  const o = app.convertirOperation({ d: jours[5], s: 'A', t: 'AAA', q: 10, p: 100, f: null });
  proche(o.fr, 1000 * app.frais);
  assert.equal(o.est, true);
});

test('une vente plus grande que la position est limitée et signalée', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'A', t: 'AAA', q: 2, p: 100, f: 0 },
    { d: jours[20], s: 'V', t: 'AAA', q: 5, p: 100, f: 0 },
  ]);
  assert.equal(r.h.AAA, undefined);
  proche(r.sale, 200);
  assert.equal(r.W.length, 1);
});

test('un dividende est versé net d’impôt à qui avait l’action la veille', () => {
  const { app, jours } = marche({ prix: () => 100, dividendes: `AAA,2025-06-10,2` });
  const avant = calculer(app, [{ d: jours[10], s: 'A', t: 'AAA', q: 10, p: 100, f: 0 }]);
  proche(avant.div, 10 * 2 * (1 - 0.125)); // impôt de 12,5 % en 2025
  const leJourMeme = calculer(app, [{ d: '2025-06-10', s: 'A', t: 'AAA', q: 10, p: 100, f: 0 }]);
  proche(leJourMeme.div, 0);
});

test('une division d’actions convertit les opérations plus anciennes', () => {
  const { app, jours } = marche({ prix: () => 100 });
  app.divisions = { AAA: [jours[50], 10] };
  const ancien = app.convertirOperation({ d: jours[10], s: 'A', t: 'AAA', q: 3, p: 1000, f: 0 });
  assert.deepEqual([ancien.q, ancien.p], [30, 100]);
  // Un prix déjà ajusté n'est pas converti une deuxième fois
  const ajuste = app.convertirOperation({ d: jours[10], s: 'A', t: 'AAA', q: 30, p: 100, f: 0 });
  assert.deepEqual([ajuste.q, ajuste.p], [30, 100]);
});

test('le même jour, un achat saisi après la vente passe avant elle', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'V', t: 'AAA', q: 5, p: 110, f: 0 },
    { d: jours[10], s: 'A', t: 'AAA', q: 5, p: 100, f: 0 },
  ]);
  assert.equal(r.h.AAA, undefined);
  assert.equal(r.W.length, 0);
  proche(r.rea, 50); // 5 × (110 − 100)
});

test('le même jour, vendre puis racheter garde l’ordre de saisie', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'A', t: 'AAA', q: 10, p: 100, f: 0 },
    { d: jours[20], s: 'V', t: 'AAA', q: 10, p: 110, f: 0 },
    { d: jours[20], s: 'A', t: 'AAA', q: 10, p: 112, f: 0 },
  ]);
  proche(r.rea, 100); // 10 × (110 − 100) : le rachat à 112 ne change pas ce gain
  proche(r.h.AAA.c, 1120);
});

test('une vente sans aucun achat reste signalée', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [
    { d: jours[10], s: 'V', t: 'AAA', q: 5, p: 100, f: 0 },
    { d: jours[11], s: 'A', t: 'AAA', q: 5, p: 100, f: 0 },
  ]);
  assert.equal(r.W.length, 1);
  assert.equal(r.h.AAA.q, 5);
});

test('aux USA, un prix saisi en double n’est pas pris pour une division', () => {
  const { app, jours } = marche({ prix: () => 100 });
  app.usa = true;
  const o = app.convertirOperation({ d: jours[10], s: 'A', t: 'AAA', q: 5, p: 200, f: 0 });
  assert.deepEqual([o.q, o.p, o.sp], [5, 200, false]);
  const r = app.calculerPortefeuille([{ ...o, m: 'us', i: 0 }], { us: app.indice }, ['us']);
  assert.match(r.W[0], /loin du cours/);
  // Une division connue reste convertie
  app.divisions = { AAA: [jours[50], 2] };
  const c = app.convertirOperation({ d: jours[10], s: 'A', t: 'AAA', q: 5, p: 200, f: 0 });
  assert.deepEqual([c.q, c.p], [10, 100]);
});

test('une perte de quelques centimes ne s’affiche pas « −0 »', () => {
  const { app } = marche();
  assert.equal(app.montantSigne(-0.3), '+0 DH');
  assert.equal(app.montantSigne(-0.6), '−1 DH');
  assert.equal(app.formatEntier(-0.3), '0');
  assert.match(app.formatPourcent(-0.00001), /^\+0,00/);
  assert.match(app.formatPourcent(-0.0123), /^−1,23/);
});

test('la comparaison place la même somme dans l’indice', () => {
  const { app, jours } = marche({ prix: () => 100 });
  const r = calculer(app, [{ d: jours[10], s: 'A', t: 'AAA', q: 10, p: 100, f: 0 }]);
  const attendu = 1000 * (app.indice[app.n - 1] / app.indice[10]) - 1000;
  proche(r.mg.at(-1), attendu);
});

test('la simulation retrouve liquidités, frais et valeur', () => {
  const { app } = marche({ prix: () => 100 });
  app.partie = {
    ...app.nouvellePartie(10, 10000),
    day: 30,
    tx: [
      { d: 10, s: 'A', t: 'AAA', q: 20, p: 100 },
      { d: 20, s: 'V', t: 'AAA', q: 5, p: 100 },
    ],
  };
  const b = app.rejouerOrdres();
  proche(b.fees, 2500 * app.frais);
  proche(b.cash, 10000 - 2000 + 500 - 2500 * app.frais);
  proche(b.v, 10000 - 2500 * app.frais);
});

test('la même graine donne le même futur, limité à 10 % par séance', () => {
  const futur = () => {
    const { app } = marche();
    app.partie = { ...app.nouvellePartie(10), seed: 42, day: app.n + 100 };
    app.construireFutur();
    return app.cours.slice(app.n - 1).map((l) => l[0]);
  };
  const a = futur();
  assert.deepEqual(a, futur());
  for (let i = 1; i < a.length; i++) assert.ok(Math.abs(a[i] / a[i - 1] - 1) < 0.1005);
});

test('le hasard suit bien une loi normale centrée réduite', () => {
  const h = marche().app.generateurNormal(7);
  const x = Array.from({ length: 50000 }, h);
  const m = x.reduce((a, b) => a + b) / x.length;
  const v = x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length;
  proche(m, 0, 0.02);
  proche(v, 1, 0.03);
});

test('la VaR à 95 % est la perte dépassée 5 % des séances', () => {
  // L'action perd 5 % une séance sur dix, et reprend le reste du temps
  let p = 100;
  const serie = Array.from({ length: 300 }, (_, i) => (i ? (p *= i % 10 ? 1.006 : 0.95) : p));
  const { app } = marche({ prix: (i) => serie[i] });
  app.partie = {
    ...app.nouvellePartie(280, 10000),
    day: 299,
    tx: [{ d: 280, s: 'A', t: 'AAA', q: 10, p: serie[280] }],
  };
  const b = app.rejouerOrdres();
  proche(app.mesurerRisque(b).va, 0.05 * 10 * serie[299], 0.05);
});

test('l’expected shortfall est la moyenne des pires séances, VaR comprise', () => {
  const { app } = marche();
  // 100 séances : 6 pertes de 1 % à 6 %, le reste à zéro. La VaR est la 6e pire perte
  const r = [...Array(94).fill(0), -0.03, -0.01, -0.06, -0.02, -0.05, -0.04];
  proche(app.pertesExtremes(r).va, 0.01);
  proche(app.pertesExtremes(r).es, 0.035); // (6 + 5 + 4 + 3 + 2 + 1) ÷ 6 = 3,5 %
  // Sans aucune perte, les deux valent zéro
  assert.deepEqual(app.pertesExtremes(Array(100).fill(0.01)), { va: 0, es: 0 });
});

test('l’expected shortfall voit les grosses pertes que la VaR ignore', () => {
  // Sur 250 séances : 5 pertes de 10 % et 20 pertes de 5 %
  let p = 100;
  const serie = Array.from({ length: 300 }, (_, i) =>
    i ? (p *= i % 50 === 0 ? 0.9 : i % 10 === 0 ? 0.95 : 1.007) : p,
  );
  const { app } = marche({ prix: (i) => serie[i] });
  app.partie = {
    ...app.nouvellePartie(280, 10000),
    day: 299,
    tx: [{ d: 280, s: 'A', t: 'AAA', q: 10, p: serie[280] }],
  };
  const k = app.mesurerRisque(app.rejouerOrdres()),
    position = 10 * serie[299];
  proche(k.va, 0.05 * position, 0.05);
  // Les 13 pires séances : 5 à 10 % et 8 à 5 %, soit 90 ÷ 13 = 6,92 %
  proche(k.es, ((5 * 0.1 + 8 * 0.05) / 13) * position, 0.05);
});

test('un texte venu de l’extérieur ne peut pas injecter de HTML', () => {
  const { app } = marche();
  assert.ok(!/[<>"]/.test(app.echapper('<img src=x onerror="alert(1)">')));
});
