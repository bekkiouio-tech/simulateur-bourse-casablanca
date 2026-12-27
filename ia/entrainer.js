// Entraîne le modèle de l'assistant : npm run entrainer
//
// 1. lit les exemples écrits à la main (exemples.txt) et fabrique des phrases simples à partir des leçons ;
// 2. choisit les réglages par validation croisée, sans jamais regarder les questions de contrôle ;
// 3. entraîne le modèle final, puis le note une seule fois sur controle.txt ;
// 4. enregistre les poids dans data/modele.json et les résultats dans ia/RESULTATS.md.

const fs = require('fs');
const path = require('path');

const ici = (...p) => path.join(__dirname, ...p);
const source = (f) => fs.readFileSync(ici('..', 'src', 'js', f), 'utf8');
const { LECONS, traitsDe, classer, lireModele, masquerSocietes, TAILLE_MODELE } = new Function(
  `${source('20-lecons.js')}\n${source('21-modele.js')}
  return { LECONS, traitsDe, classer, lireModele, masquerSocietes, TAILLE_MODELE };`,
)();

// ---------- Les exemples ----------
// Noms complets et derniers mots des sociétés d'exemple (« Banque Argane » et « Argane »)
const NOMS = ['societes.csv', 'us_societes.csv']
  .flatMap((f) =>
    fs
      .readFileSync(ici('..', 'data', f), 'utf8')
      .trim()
      .split('\n')
      .slice(1),
  )
  .map((l) => l.split(',')[1])
  .flatMap((n) => [n, n.split(' ').at(-1)])
  .sort((a, b) => b.length - a.length);
function lireExemples(fichier) {
  const liste = [];
  let sujet = null;
  for (const l of fs
    .readFileSync(ici(fichier), 'utf8')
    .split('\n')
    .map((x) => x.trim())) {
    if (!l) continue;
    const m = l.match(/^# (m:\w+|\w+)$/);
    if (m) sujet = m[1];
    else if (l[0] !== '#') liste.push({ x: l, y: sujet });
  }
  return liste;
}
const GABARITS = [
  (n) => `c'est quoi ${n}`,
  (n) => `explique-moi ${n}`,
  (n) => `que veut dire ${n}`,
  (n) => `définition ${n}`,
  (n) => `à quoi sert ${n}`,
  (n) => `comment calculer ${n}`,
  (n) => `je ne comprends pas ${n}`,
  (n) => n,
];
// « groupe » garde ensemble les phrases tirées du même mot, pour une validation croisée honnête
const exemples = lireExemples('exemples.txt').map((e, i) => ({ ...e, groupe: 'e' + i, w: 1 }));
for (const [cle, , noms] of LECONS)
  noms.forEach((n, i) =>
    GABARITS.forEach((g) => exemples.push({ x: g(n), y: cle, groupe: cle + i, w: 0.5 })),
  );
// Phrases à variantes : on tire au hasard dans toutes les combinaisons
const tirage = hasard(3);
for (const { x, y } of lireExemples('gabarits.txt')) {
  let phrases = [''];
  for (const m of x.split(/(\([^)]*\))/)) {
    const choix = m[0] === '(' ? m.slice(1, -1).split('|') : [m];
    phrases = phrases.flatMap((p) => choix.map((c) => p + c));
  }
  phrases = phrases.map((p) => p.replace(/\s+/g, ' ').trim());
  for (let i = phrases.length - 1; i > 0; i--) {
    const j = Math.floor(tirage() * (i + 1));
    [phrases[i], phrases[j]] = [phrases[j], phrases[i]];
  }
  const g = phrases.slice(0, 60);
  g.forEach((p) => exemples.push({ x: p, y, groupe: 'variantes', w: 0.35 }));
}
const controle = lireExemples('controle.txt');
const classes = [...new Set([...exemples.map((e) => e.y), ...LECONS.map((l) => l[0])])].sort();
const numero = Object.fromEntries(classes.map((c, i) => [c, i]));
for (const e of [...exemples, ...controle]) {
  if (numero[e.y] === undefined) throw Error('Sujet inconnu : ' + e.y);
  e.x2 = masquerSocietes(e.x, NOMS);
  e.t = traitsDe(e.x2);
}

// ---------- L'entraînement : descente de gradient avec Adagrad ----------
function hasard(graine) {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function entrainer(liste, { tours, pas, l2 }) {
  const n = classes.length,
    poids = new Float32Array(TAILLE_MODELE * n),
    biais = new Float32Array(n),
    memoire = new Float32Array(TAILLE_MODELE * n).fill(1e-2),
    memoireB = new Float32Array(n).fill(1e-2),
    h = hasard(7),
    ordre = liste.map((_, i) => i),
    // Un sujet avec beaucoup d'exemples ne doit pas écraser les autres
    compte = new Float32Array(n);
  liste.forEach((e) => (compte[numero[e.y]] += e.w));
  const moyenne = liste.reduce((a, e) => a + e.w, 0) / n,
    p = new Float64Array(n);
  for (let tour = 0; tour < tours; tour++) {
    for (let i = ordre.length - 1; i > 0; i--) {
      const j = Math.floor(h() * (i + 1));
      [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
    }
    for (const i of ordre) {
      const e = liste[i],
        y = numero[e.y],
        w = e.w * Math.sqrt(moyenne / compte[y]);
      let max = -Infinity,
        somme = 0;
      for (let c = 0; c < n; c++) {
        let s = biais[c];
        for (const [k, v] of e.t) s += v * poids[k * n + c];
        p[c] = s;
        if (s > max) max = s;
      }
      for (let c = 0; c < n; c++) somme += p[c] = Math.exp(p[c] - max);
      for (let c = 0; c < n; c++) {
        // Erreur : probabilité donnée moins bonne réponse (1 pour le vrai sujet, 0 sinon)
        const erreur = (p[c] / somme - (c === y ? 1 : 0)) * w;
        memoireB[c] += erreur * erreur;
        biais[c] -= (pas * erreur) / Math.sqrt(memoireB[c]);
        for (const [k, v] of e.t) {
          const r = k * n + c,
            g = erreur * v + l2 * poids[r];
          memoire[r] += g * g;
          poids[r] -= (pas * g) / Math.sqrt(memoire[r]);
        }
      }
    }
  }
  return { classes, poids, biais: [...biais] };
}

const juste = (modele, liste, n = 1) =>
  liste.filter((e) =>
    classer(e.x2, modele)
      .slice(0, n)
      .some((r) => r.sujet === e.y),
  ).length / liste.length;

// ---------- Choix des réglages : validation croisée en 4 parts ----------
const groupes = [...new Set(exemples.map((e) => e.groupe))],
  h = hasard(11),
  part = Object.fromEntries(groupes.map((g) => [g, Math.floor(h() * 4)]));
const reglages = [];
for (const l2 of [1e-5, 1e-4]) for (const tours of [15]) reglages.push({ tours, pas: 0.3, l2 });
let choix = null;
for (const r of reglages) {
  const notes = [0, 1, 2, 3].map((k) => {
    const m = entrainer(
      exemples.filter((e) => part[e.groupe] !== k),
      r,
    );
    // On note seulement les phrases écrites à la main
    return juste(
      m,
      exemples.filter((e) => part[e.groupe] === k && e.w === 1),
    );
  });
  r.note = notes.reduce((a, b) => a + b) / 4;
  console.log(`l2 ${r.l2}, ${r.tours} tours : ${(r.note * 100).toFixed(1)} %`);
  if (!choix || r.note > choix.note) choix = r;
}

// ---------- Modèle final ----------
const final = entrainer(exemples, choix);
const max = final.poids.reduce((a, x) => Math.max(a, Math.abs(x)), 0),
  echelle = max / 127,
  octets = Int8Array.from(final.poids, (x) => Math.round(x / echelle));
const fichier = {
  classes,
  biais: final.biais.map((x) => +x.toFixed(4)),
  echelle,
  poids: Buffer.from(octets.buffer).toString('base64'),
};
fs.writeFileSync(ici('..', 'data', 'modele.json'), JSON.stringify(fichier));

// ---------- Note sur les questions de contrôle, avec le fichier réellement utilisé par l'app ----------
const modele = lireModele(fichier);
const rates = controle
  .map((e) => ({ ...e, r: classer(e.x2, modele) }))
  .filter((e) => e.r[0].sujet !== e.y);
const pc = (x) => (x * 100).toFixed(0) + ' %';
const rapport = `# Résultats du modèle

Ce fichier est écrit par \`npm run entrainer\`.

| Mesure | Résultat |
| --- | --- |
| Sujets reconnus | ${classes.length} |
| Exemples écrits à la main | ${exemples.filter((e) => e.w === 1).length} |
| Phrases fabriquées (variantes et leçons) | ${exemples.filter((e) => e.w !== 1).length} |
| Bonnes réponses en validation croisée | ${pc(choix.note)} |
| **Bonnes réponses sur ${controle.length} questions de contrôle** | **${pc(juste(modele, controle))}** |
| Bon sujet parmi les 3 premiers | ${pc(juste(modele, controle, 3))} |

Le modèle ne voit jamais les questions de contrôle pendant l'apprentissage. Elles ont été écrites après les exemples, avec des fautes, des abréviations et des tournures de tous les jours.

**À savoir pour lire ce chiffre :**

- Un premier contrôle, trop proche des exemples, donnait 95 %. Il était trompeur : il a été versé dans les exemples et remplacé par celui-ci, plus difficile.
- Les questions de contrôle ont le même auteur que les exemples. Avec de vrais utilisateurs, le score peut encore baisser.
- Quand le modèle hésite, l'app montre ses autres idées sous forme de boutons. C'est pourquoi le « bon sujet parmi les 3 premiers » compte autant que le premier choix.

## Questions de contrôle ratées

| Question | Sujet attendu | Sujet trouvé | Confiance |
| --- | --- | --- | --- |
${rates.map((e) => `| ${e.x} | ${e.y} | ${e.r[0].sujet} | ${pc(e.r[0].p)} |`).join('\n')}
`;
fs.writeFileSync(ici('RESULTATS.md'), rapport);
console.log(rapport);
// Pour choisir le seuil de confiance
if (process.argv.includes('--seuils'))
  for (const s of [0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5]) {
    const surs = controle
      .map((e) => ({ e, r: classer(e.x2, modele)[0] }))
      .filter((x) => x.r.p >= s);
    console.log(
      s,
      'répond à',
      pc(surs.length / controle.length),
      'juste',
      pc(surs.filter((x) => x.r.sujet === x.e.y).length / surs.length),
    );
  }
