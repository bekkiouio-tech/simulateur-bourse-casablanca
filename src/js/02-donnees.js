// Lecture des données, bêta et volatilité, futur simulé

// S : sociétés ; DAYS : séances réelles ; P[séance][société] : cours ; M[séance] : indice du marché
let societes = [],
  indexSociete = {},
  joursReels = [],
  cours = [],
  indiceMarche = [],
  nbReelles = 0,
  titreRadie = null,
  trousDeDonnees = new Set(),
  dividendesReels = {},
  dividendesFuturs = {},
  volMarche = 0,
  indice2Brut = [],
  indice1 = [],
  indice2 = [],
  extremesIndices = [],
  debutIndices = 0,
  betaIndice2 = 1,
  volIndice2 = 0,
  rendementDividendes = [0, 0],
  aleaIndice2,
  alea,
  partie,
  bilanPartie,
  titreChoisi = 'ARG',
  pret = false,
  sauvegardeCompte = null;

// Lit les fichiers CSV, range les cours par séance et mesure le bêta et la volatilité de chaque société
function chargerDonnees(fichierCours, soc, divs, ind) {
  societes = soc
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => {
      const [t, n, s, d, q] = l.split(',');
      return { t, n, s, d, q: +q || 0 };
    });
  indexSociete = Object.fromEntries(societes.map((s, i) => [s.t, i]));
  for (const l of fichierCours.trim().split('\n').slice(1)) {
    const c = l.split(',');
    joursReels.push(c[0]);
    indiceMarche.push(+c[1]);
    cours.push(c.slice(2).map((x) => (x ? +x : null)));
  }
  nbReelles = joursReels.length;
  for (let i = 1; i < nbReelles; i++)
    if ((new Date(joursReels[i]) - new Date(joursReels[i - 1])) / 864e5 > 9) trousDeDonnees.add(i);
  // Indices officiels : MASI (XP), MASI 20 (X2) et MASI 20 dividendes inclus (N2)
  const il = ind
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(','));
  debutIndices = joursReels.indexOf(il[0][0]);
  il.forEach((c, i) => {
    const d = debutIndices + i,
      n = c.slice(1).map((x) => (x ? +x : null));
    indice1[d] = n[0];
    indice2[d] = n[3];
    indice2Brut[d] = n[6];
    extremesIndices[d] = n;
  });
  // Dividendes réels, rangés par séance de détachement ; ceux de 2026 se répètent dans le futur simulé
  for (const l of divs.trim().split('\n').slice(1)) {
    const [t, d, m] = l.split(','),
      k = joursReels.findIndex((x) => x >= d);
    if (k > 0) (dividendesReels[k] ??= []).push([t, +m, IMPOT_DIVIDENDES[d.slice(0, 4)] ?? 0.1]);
    if (d.startsWith('2026') && t !== titreRadie) {
      const n =
        Math.ceil(
          (((new Date('2027' + d.slice(4)) - new Date(joursReels[nbReelles - 1])) / 864e5) *
            SEANCES_PAR_AN) /
            365,
        ) - 1;
      (dividendesFuturs[((n % SEANCES_PAR_AN) + SEANCES_PAR_AN) % SEANCES_PAR_AN] ??= []).push([
        t,
        +m,
        0.1,
      ]);
    }
  }
  // Paramètres du futur : mesurés sur les 250 dernières séances réelles
  const w = [];
  for (let i = nbReelles - 250; i < nbReelles; i++) if (!trousDeDonnees.has(i)) w.push(i);
  const m = w.map((i) => indiceMarche[i] / indiceMarche[i - 1] - 1),
    mm = moyenne(m),
    vm = moyenne(m.map((x) => (x - mm) ** 2));
  volMarche = Math.sqrt(vm * SEANCES_PAR_AN);
  // MASI 20 : sensibilité au MASI, risque propre et rendement quotidien des dividendes
  {
    const y = w.map((i) => indice2Brut[i] / indice2Brut[i - 1] - 1),
      a = moyenne(y),
      q = moyenne(y.map((v, j) => (v - a) * (m[j] - mm)));
    betaIndice2 = q / vm;
    volIndice2 = Math.sqrt(
      Math.max(0, moyenne(y.map((v, j) => (v - a - betaIndice2 * (m[j] - mm)) ** 2))) *
        SEANCES_PAR_AN,
    );
    const g = (tr, pr) =>
      (tr[nbReelles - 1] / tr[nbReelles - 251] / (pr[nbReelles - 1] / pr[nbReelles - 251])) **
      (1 / 250);
    rendementDividendes = [g(indiceMarche, indice1), g(indice2Brut, indice2)];
  }
  for (const [i, s] of societes.entries()) {
    const k = w.filter((d) => cours[d - 1][i]);
    if (k.length < 60) continue;
    const r = k.map((d) => cours[d][i] / cours[d - 1][i] - 1),
      x = k.map((d) => indiceMarche[d] / indiceMarche[d - 1] - 1),
      a = moyenne(r),
      b = moyenne(x),
      cv = moyenne(r.map((v, j) => (v - a) * (x[j] - b)));
    s.b = cv / moyenne(x.map((v) => (v - b) ** 2));
    s.v = Math.sqrt(
      Math.max(0, moyenne(r.map((v, j) => (v - a - s.b * (x[j] - b)) ** 2))) * SEANCES_PAR_AN,
    );
  }
  const med = (k) => {
      const z = societes
        .filter((s) => s.v)
        .map((s) => s[k])
        .sort((a, b) => a - b);
      return z[z.length >> 1];
    },
    mb = med('b'),
    mv = med('v');
  for (const s of societes)
    if (!s.v) {
      s.b = mb;
      s.v = mv;
    }
}
// Impôt retenu sur les dividendes, selon l'année
const IMPOT_DIVIDENDES = { 2023: 0.15, 2024: 0.1375, 2025: 0.125, 2026: 0.1125 },
  dividendesDuJour = (d) =>
    (d < nbReelles ? dividendesReels[d] : dividendesFuturs[(d - nbReelles) % SEANCES_PAR_AN]) || [];
const moyenne = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const estRadie = (t, d) => t === titreRadie;
// Générateur aléatoire reproductible : même graine, même futur
function generateurNormal(a) {
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}
// Une séance simulée : rendement = bêta × marché + choc propre à la société, limité à 10 %
function simulerSeance() {
  const dt = {};
  for (const [t, a] of dividendesDuJour(cours.length)) dt[t] = (dt[t] || 0) + a;
  const m = RENDEMENT_FUTUR / SEANCES_PAR_AN + (volMarche / Math.sqrt(SEANCES_PAR_AN)) * alea(),
    last = cours[cours.length - 1];
  indiceMarche.push(indiceMarche[indiceMarche.length - 1] * (1 + m));
  const m2 = betaIndice2 * m + (volIndice2 / Math.sqrt(SEANCES_PAR_AN)) * aleaIndice2(),
    z = indiceMarche.length - 1;
  indice2Brut[z] = indice2Brut[z - 1] * (1 + m2);
  indice1[z] = (indice1[z - 1] * (1 + m)) / rendementDividendes[0];
  indice2[z] = (indice2[z - 1] * (1 + m2)) / rendementDividendes[1];
  cours.push(
    last.map((p, i) => {
      if (societes[i].t === titreRadie) return p;
      const r = societes[i].b * m + (societes[i].v / Math.sqrt(SEANCES_PAR_AN)) * alea();
      return Math.max(
        0.01,
        Math.round(p * (1 + Math.max(-0.1, Math.min(0.1, r))) * 100) / 100 -
          (dt[societes[i].t] || 0),
      );
    }),
  );
}
// Reconstruit le futur simulé jusqu'à la date de la partie, à partir de sa graine
function construireFutur() {
  cours.length = nbReelles;
  indiceMarche.length = nbReelles;
  alea = generateurNormal(partie.seed);
  aleaIndice2 = generateurNormal(partie.seed ^ 0x5bd1e995);
  while (cours.length <= partie.day) simulerSeance();
}
const coursDe = (t, d = partie.day) => cours[d][indexSociete[t]];
const nomSeance = (d) =>
  d < nbReelles ? formatDate(joursReels[d]) : `futur simulé, séance +${d - nbReelles + 1}`;
const nouvellePartie = (i, cap = 100000) => ({
  v: 3,
  cap,
  seed: 1 + Math.floor(Math.random() * 2 ** 31),
  s0: i,
  day: i,
  tx: [],
});
// Numéro de la première séance à cette date ou après
const seanceApres = (d) => {
  const i = joursReels.findIndex((x) => x >= d);
  return i < 0 ? nbReelles - 1 : i;
};
