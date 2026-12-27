(() => {
// ===== 01-base.js =====
// Constantes, formats de nombres et de dates

const $ = (i) => document.getElementById(i),
  RENDEMENT_FUTUR = 0.07,
  TAUX_SANS_RISQUE = 0.025,
  SEANCES_PAR_AN = 250,
  MAX_SEANCES_SIMULEES = 2500;
let tauxFrais = 0.0099,
  cleSauvegarde = 'bvc-sim-2',
  symboleDevise = 'DH',
  estUSA = false,
  nomsIndices = ['MASI', 'MASI 20'];
// « + 0 » : JavaScript connaît un zéro négatif, qui s'afficherait « -0 »
const formatEntier = (x) => (Math.round(x) + 0).toLocaleString('fr-FR'),
  formatDecimal = (x) =>
    x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatPourcent = (x) => (x > -0.00005 ? '+' : '−') + formatDecimal(Math.abs(x * 100)) + ' %',
  classeSigne = (x) => (x >= 0 ? 'g' : 'l'),
  montantSigne = (x) => (x > -0.5 ? '+' : '−') + formatEntier(Math.abs(x)) + ' ' + symboleDevise;
// Neutralise les caractères spéciaux : un texte venu de l'extérieur ne peut pas injecter de HTML
const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const formatDate = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const [a, m, j] = d.split('-');
  return new Date(+a, m - 1, +j).toLocaleDateString('fr-FR', o);
};

// ===== 02-donnees.js =====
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

// ===== 03-simulation.js =====
// Calcul de la partie : ordres, frais, dividendes et risque

// Rejoue tous les ordres pour retrouver liquidités, positions et valeur de chaque séance
function rejouerOrdres() {
  let liquidites = partie.cap,
    gainRealise = 0,
    fraisPayes = 0,
    prochain = 0,
    dividendes = 0;
  const positions = {},
    valeurs = [],
    detailDividendes = [];
  for (let d = partie.s0; d <= partie.day; d++) {
    // Dividende net versé à ceux qui avaient l'action la veille
    if (d > partie.s0)
      for (const [t, a, tx] of dividendesDuJour(d))
        if (positions[t]) {
          const n = positions[t].q * a * (1 - tx);
          liquidites += n;
          dividendes += n;
          detailDividendes.push({ d, t, q: positions[t].q, a, n });
        }
    for (; prochain < partie.tx.length && partie.tx[prochain].d <= d; prochain++) {
      const o = partie.tx[prochain],
        a = o.q * o.p,
        f = a * tauxFrais,
        x = positions[o.t] || (positions[o.t] = { q: 0, c: 0 });
      fraisPayes += f;
      if (o.s === 'A') {
        liquidites -= a + f;
        x.q += o.q;
        x.c += a + f;
      } else {
        const c = (x.c / x.q) * o.q;
        liquidites += a - f;
        gainRealise += a - f - c;
        x.q -= o.q;
        x.c -= c;
        if (!x.q) delete positions[o.t];
      }
    }
    let v = liquidites;
    for (const t in positions) v += positions[t].q * cours[d][indexSociete[t]];
    valeurs.push(v);
  }
  return {
    cash: liquidites,
    real: gainRealise,
    fees: fraisPayes,
    h: positions,
    eq: valeurs,
    div: dividendes,
    dl: detailDividendes,
    v: valeurs[valeurs.length - 1],
  };
}
// Pires séances, en part du portefeuille : la VaR est le seuil des 5 % pires, l'expected shortfall la moyenne des pertes à partir de ce seuil
function pertesExtremes(rendements) {
  const tries = [...rendements].sort((x, y) => x - y),
    seuil = Math.floor(tries.length * 0.05);
  return {
    va: Math.max(0, -tries[seuil]),
    es: Math.max(0, -moyenne(tries.slice(0, seuil + 1))),
  };
}
// Risque : ce qu'aurait vécu ton portefeuille d'aujourd'hui sur les 250 séances passées
function mesurerRisque(b) {
  const titres = Object.keys(b.h),
    rendements = [],
    rendementsMarche = [];
  let plusHaut = partie.cap,
    pireBaisse = 0,
    sharpe = null;
  for (const e of b.eq) {
    plusHaut = Math.max(plusHaut, e);
    pireBaisse = Math.min(pireBaisse, e / plusHaut - 1);
  }
  const e = [];
  for (let i = 1; i < b.eq.length; i++)
    if (!trousDeDonnees.has(partie.s0 + i)) e.push(b.eq[i] / b.eq[i - 1] - 1);
  if (e.length >= 60) {
    const a = moyenne(e),
      sd = Math.sqrt(e.reduce((x, c) => x + (c - a) ** 2, 0) / (e.length - 1));
    if (sd > 1e-9)
      sharpe = (a * SEANCES_PAR_AN - TAUX_SANS_RISQUE) / (sd * Math.sqrt(SEANCES_PAR_AN));
  }
  for (let d = Math.max(1, partie.day - 249); d <= partie.day; d++) {
    if (trousDeDonnees.has(d) || titres.some((t) => !cours[d - 1][indexSociete[t]])) continue;
    let x = 0;
    for (const t of titres)
      x +=
        ((b.h[t].q * coursDe(t)) / b.v) *
        (cours[d][indexSociete[t]] / cours[d - 1][indexSociete[t]] - 1);
    rendements.push(x);
    rendementsMarche.push(indiceMarche[d] / indiceMarche[d - 1] - 1);
  }
  if (rendements.length < 60) return { dd: pireBaisse, sh: sharpe, n: rendements.length, ko: true };
  const a = moyenne(rendements),
    c = moyenne(rendementsMarche),
    pertes = pertesExtremes(rendements);
  return {
    dd: pireBaisse,
    sh: sharpe,
    n: rendements.length,
    vol: Math.sqrt(
      (rendements.reduce((x, v) => x + (v - a) ** 2, 0) / (rendements.length - 1)) * SEANCES_PAR_AN,
    ),
    be:
      moyenne(rendements.map((v, i) => (v - a) * (rendementsMarche[i] - c))) /
      moyenne(rendementsMarche.map((v) => (v - c) ** 2)),
    va: pertes.va * b.v,
    es: pertes.es * b.v,
  };
}

// ===== 04-graphique.js =====
// Graphique principal (Lightweight Charts de TradingView)

const Graphiques = window.LightweightCharts,
  VERT = '#089981',
  ROUGE = '#f23645',
  BLEU = '#2962ff';
let graphique = null,
  series = [],
  bougies = [],
  bougiesReelles = {},
  cleGraphique = '',
  dateGraphique = -1,
  symbole = '@',
  periode = 'D',
  typeGraphique = 'c',
  comparaisons = [true, true];
let INDICES = { '#': 'MASI', '%': 'MASI 20' };
// Deux réglages indépendants : le graphique de la partie (p) et celui de l'étude (e)
let reglagesGraphiques = { p: { sym: '@', tf: 'D', kd: 'c' }, e: { sym: 'ARG', tf: 'D', kd: 'c' } };
// Dernière séance visible : la date de la partie, ou la dernière séance réelle dans l'étude
const derniereVisible = () => (estMarche() ? nbReelles - 1 : partie.day);
try {
  const g = JSON.parse(localStorage.getItem('bvc-graph'));
  if (g) {
    for (const k of ['p', 'e']) {
      const x = g[k] || (k === 'p' ? g : {});
      if (x.tf && 'DWMY'.includes(x.tf)) reglagesGraphiques[k].tf = x.tf;
      if (x.kd && 'cl'.includes(x.kd)) reglagesGraphiques[k].kd = x.kd;
    }
    if (typeof g.e?.sym === 'string') reglagesGraphiques.e.sym = g.e.sym;
    periode = reglagesGraphiques.p.tf;
    typeGraphique = reglagesGraphiques.p.kd;
    if (Array.isArray(g.cmp)) comparaisons = g.cmp.map(Boolean);
  }
} catch {}
// Date d'une séance ; dans le futur simulé, 250 séances couvrent un an
const dateSeance = (d) =>
  d < nbReelles
    ? joursReels[d]
    : new Date(
        Date.parse(joursReels[nbReelles - 1]) +
          Math.ceil(((d - nbReelles + 1) * 365) / SEANCES_PAR_AN) * 864e5,
      )
        .toISOString()
        .slice(0, 10);
// Regroupe les dates : même jour, même semaine, même mois ou même année
const cleDePeriode = (t) => {
  if (periode === 'M') return t.slice(0, 7);
  if (periode === 'Y') return t.slice(0, 4);
  if (periode === 'D') return t;
  const x = new Date(t);
  return Math.floor((x / 864e5 + 3) / 7);
};
// Une bougie par séance pour la société, l'indice ou le portefeuille demandé
function bougiesDuJour(k) {
  const o = [];
  if (k === '@') {
    bilanPartie.eq.forEach((c, i) => {
      const p = i ? bilanPartie.eq[i - 1] : c;
      o.push({ d: partie.s0 + i, o: p, h: Math.max(p, c), l: Math.min(p, c), c, v: 0 });
    });
    return o;
  }
  if (INDICES[k]) {
    const A = k === '#' ? indice1 : indice2,
      j = k === '#' ? 1 : 4;
    for (let d = debutIndices; d <= derniereVisible(); d++) {
      const c = A[d],
        p = d > debutIndices ? A[d - 1] : c,
        z = d < nbReelles ? extremesIndices[d] : null;
      o.push({
        d,
        o: p,
        h: Math.max(p, c, z?.[j] || 0),
        l: Math.min(p, c, z?.[j + 1] || 1e9),
        c,
        v: 0,
      });
    }
    return o;
  }
  const i = indexSociete[k],
    b = bougiesReelles[k];
  if (estUSA && !b) chargerBougiesUSA(k);
  let q = null;
  for (let d = 0; d <= derniereVisible(); d++) {
    const c = cours[d][i];
    if (!c) continue;
    const z = d < nbReelles && b ? b.r[d - b.s] : null;
    if (z) {
      const e = z.split(','),
        op = e[0] ? +e[0] : c;
      o.push({
        d,
        o: op,
        h: e[1] ? +e[1] : Math.max(op, c),
        l: e[2] ? +e[2] : Math.min(op, c),
        c,
        v: +e[3] || 0,
      });
    } else {
      const p = q ?? c;
      o.push({ d, o: p, h: Math.max(p, c), l: Math.min(p, c), c, v: 0 });
    }
    q = c;
  }
  return o;
}
// Fusionne les bougies d'une même période : premier prix, plus haut, plus bas, dernier prix, volume total
function regrouperBougies(a) {
  const o = [];
  let k = null;
  for (const x of a) {
    const t = dateSeance(x.d),
      b = cleDePeriode(t),
      y = o[o.length - 1];
    if (b === k) {
      y.h = Math.max(y.h, x.h);
      y.l = Math.min(y.l, x.l);
      y.c = x.c;
      y.v += x.v;
      y.e = x.d;
    } else {
      o.push({ ...x, t, e: x.d });
      k = b;
    }
  }
  return o;
}
const nomSymbole = () =>
    symbole === '@' ? 'Ma simulation' : INDICES[symbole] || societes[indexSociete[symbole]].n,
  NOMS_PERIODES = { D: '1 jour', W: '1 semaine', M: '1 mois', Y: '1 an' };
const formatPrix = (v) => (symbole === '@' ? formatEntier(v) : formatDecimal(v));
// Indices comparés au portefeuille, dividendes inclus
const indicesCompares = () =>
  [
    [
      partie.s0 < debutIndices ? 'Marché (calculé)' : nomsIndices[0],
      '#ff9800',
      indiceMarche,
      comparaisons[0],
    ],
    [nomsIndices[1], '#26c6da', indice2Brut, comparaisons[1] && partie.s0 >= debutIndices],
  ].filter((x) => x[3]);
function dessinerLegende(i) {
  const x = bougies[i ?? bougies.length - 1];
  if (!x) return;
  const p = bougies[(i ?? bougies.length - 1) - 1],
    g = x.c / (p ? p.c : x.o) - 1,
    k = g >= 0 ? 'g' : 'l',
    n = (v) => `<span class="${k}">${formatPrix(v)}</span>`;
  $('leg').innerHTML =
    `<b>${echapper(nomSymbole())}</b> <span class="s">· ${NOMS_PERIODES[periode]}${x.e >= nbReelles ? ' · futur simulé' : ''}</span><br><span class="num">${typeGraphique === 'c' ? `O ${n(x.o)} H ${n(x.h)} B ${n(x.l)} C ${n(x.c)}` : n(x.c)}</span> <span class="num ${k}">${formatPourcent(g)}</span>${x.v ? ` <span class="s num">Vol ${formatEntier(x.v)}</span>` : ''}${
      symbole === '@'
        ? '<br>' +
          indicesCompares()
            .map(
              ([n, c, A]) =>
                `<span class="num" style="color:${c}">${echapper(n)} ${formatPourcent(A[x.e] / A[partie.s0] - 1)}</span>`,
            )
            .join(' &nbsp; ')
        : ''
    }`;
}
// Construit le graphique principal : bougies ou ligne, volumes, comparaison aux indices et repères
function dessinerGraphique() {
  if ((estPortefeuille() && !portefeuille) || !bilanPartie) return;
  if (!Graphiques) {
    $('leg').textContent = 'Le graphique n’a pas pu se charger. Le reste de l’app fonctionne.';
    return;
  }
  if (!graphique) {
    graphique = Graphiques.createChart($('chart'), {
      autoSize: true,
      layout: {
        background: { color: '#131722' },
        textColor: '#b2b5be',
        fontFamily: 'Inter,system-ui,sans-serif',
        fontSize: 12,
      },
      grid: { vertLines: { color: '#1f2430' }, horzLines: { color: '#1f2430' } },
      crosshair: {
        mode: 0,
        vertLine: { color: '#787b86', labelBackgroundColor: '#363a45' },
        horzLine: { color: '#787b86', labelBackgroundColor: '#363a45' },
      },
      rightPriceScale: { borderColor: '#2a2e39', scaleMargins: { top: 0.2, bottom: 0.12 } },
      timeScale: { borderColor: '#2a2e39', rightOffset: 4, minBarSpacing: 0.2 },
      handleScroll: { vertTouchDrag: false },
      localization: { locale: 'fr-FR', dateFormat: 'dd MMM yyyy' },
    });
    graphique.subscribeCrosshairMove((e) =>
      estPortefeuille()
        ? legendePortefeuille(
            e.point && e.logical !== undefined ? Math.round(e.logical) : undefined,
          )
        : dessinerLegende(
            e.point && e.logical !== undefined && bougies[Math.round(e.logical)]
              ? Math.round(e.logical)
              : undefined,
          ),
    );
  }
  if (estPortefeuille()) {
    dessinerCourbePortefeuille();
    return;
  }
  for (const x of series) graphique.removeSeries(x);
  series = [];
  bougies = regrouperBougies(bougiesDuJour(symbole));
  const pf = {
      type: 'custom',
      minMove: symbole === '@' ? 1 : 0.01,
      formatter: (v) => formatPrix(v),
    },
    fu = (x) => x.e >= nbReelles;
  let m;
  if (bougies.some((x) => x.v)) {
    const v = graphique.addHistogramSeries({
      priceScaleId: 'v',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    graphique.priceScale('v').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    v.setData(
      bougies.map((x) => ({
        time: x.t,
        value: x.v,
        color: x.c >= x.o ? VERT + '66' : ROUGE + '66',
      })),
    );
    series.push(v);
  }
  if (typeGraphique === 'c') {
    m = graphique.addCandlestickSeries({
      upColor: VERT,
      downColor: ROUGE,
      borderUpColor: VERT,
      borderDownColor: ROUGE,
      wickUpColor: VERT,
      wickDownColor: ROUGE,
      priceFormat: pf,
    });
    m.setData(
      bougies.map((x) => {
        const b = { time: x.t, open: x.o, high: x.h, low: x.l, close: x.c };
        if (fu(x)) {
          const c = (x.c >= x.o ? VERT : ROUGE) + '80';
          b.color = b.borderColor = b.wickColor = c;
        }
        return b;
      }),
    );
  } else {
    m = graphique.addAreaSeries({
      lineColor: BLEU,
      topColor: BLEU + '47',
      bottomColor: BLEU + '00',
      lineWidth: 2,
      priceFormat: pf,
    });
    m.setData(
      bougies.map((x) =>
        fu(x)
          ? {
              time: x.t,
              value: x.c,
              lineColor: '#7da2ff',
              topColor: '#7da2ff30',
              bottomColor: '#7da2ff00',
            }
          : { time: x.t, value: x.c },
      ),
    );
  }
  series.push(m);
  serieDessin = m;
  m.attachPrimitive(coucheDessins);
  if (estMarche()) {
    dessinerIndicateurs(pf);
  } else graphique.priceScale('right').applyOptions({ scaleMargins: { top: 0.2, bottom: 0.12 } });
  if (symbole === '@')
    for (const [, co, A] of indicesCompares()) {
      const q = graphique.addLineSeries({
        color: co,
        lineWidth: 1.5,
        priceFormat: pf,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
      });
      q.setData(bougies.map((x) => ({ time: x.t, value: (A[x.e] / A[partie.s0]) * partie.cap })));
      series.push(q);
    }
  // Repères : tes achats et ventes, et l'entrée dans le futur simulé
  const mk = [],
    f = bougies.find(fu);
  if (f)
    mk.push({
      time: f.t,
      position: 'aboveBar',
      color: '#b2b5be',
      shape: 'square',
      size: 0.5,
      text: 'Futur simulé',
    });
  if (!estMarche() && indexSociete[symbole] !== undefined)
    for (const o of partie.tx)
      if (o.t === symbole) {
        const b = bougies.find((x) => x.e >= o.d);
        if (b)
          mk.push(
            o.s === 'A'
              ? {
                  time: b.t,
                  position: 'belowBar',
                  color: BLEU,
                  shape: 'arrowUp',
                  text: 'Achat ' + o.q,
                }
              : {
                  time: b.t,
                  position: 'aboveBar',
                  color: '#ff9800',
                  shape: 'arrowDown',
                  text: 'Vente ' + o.q,
                },
          );
      }
  m.setMarkers(mk.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)));
  const key = [symbole, periode, partie.seed, partie.s0].join();
  if (key !== cleGraphique || dateGraphique !== derniereVisible()) {
    const n = bougies.length,
      w = $('chart').clientWidth,
      max = symbole === '@' ? n : Math.min(n, Math.round(w / 7)),
      see = Math.max(max, Math.round(w / 16));
    graphique.timeScale().setVisibleLogicalRange({ from: n - see, to: n + 3 });
  }
  cleGraphique = key;
  dateGraphique = derniereVisible();
  dessinerLegende();
  document
    .querySelectorAll('[data-tf]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.tf === periode));
  document
    .querySelectorAll('[data-kd]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.kd === typeGraphique));
  $('c1').setAttribute('aria-pressed', comparaisons[0]);
  $('c2').setAttribute('aria-pressed', comparaisons[1] && partie.s0 >= debutIndices);
  $('c1').hidden = $('c2').hidden = $('sepm').hidden = symbole !== '@';
  $('sym').value = symbole;
  $('sym').options[0].hidden = $('sym').options[0].disabled = estMarche();
  Object.assign(reglagesGraphiques[estMarche() ? 'e' : 'p'], {
    sym: symbole,
    tf: periode,
    kd: typeGraphique,
  });
  try {
    localStorage.setItem(
      estUSA ? 'bvc-graph-us' : 'bvc-graph',
      JSON.stringify({ ...reglagesGraphiques, cmp: comparaisons }),
    );
  } catch {}
}
function montrerSociete(k) {
  symbole = k;
  dessinChoisi = null;
  brouillon = null;
  if (!estMarche() && indexSociete[k] !== undefined && titreChoisi !== k) {
    titreChoisi = k;
    dessinerListeActions();
    dessinerOrdre();
  }
  dessinerGraphique();
  dessinerFenetres();
  if (estMarche()) dessinerBarreOutils();
}
document.querySelectorAll('[data-tf]').forEach(
  (b) =>
    (b.onclick = () => {
      periode = b.dataset.tf;
      dessinerGraphique();
    }),
);
document.querySelectorAll('[data-kd]').forEach(
  (b) =>
    (b.onclick = () => {
      typeGraphique = b.dataset.kd;
      dessinerGraphique();
    }),
);
$('c1').onclick = () => {
  comparaisons[0] = !comparaisons[0];
  dessinerGraphique();
};
$('c2').onclick = () => {
  if (partie.s0 < debutIndices) {
    dire(
      `Pour comparer au MASI 20, commence ta partie à partir du ${formatDate(joursReels[debutIndices])}.`,
    );
    return;
  }
  comparaisons[1] = !comparaisons[1];
  dessinerGraphique();
};
$('sym').onchange = (e) => {
  const k = e.target.value;
  if (INDICES[k] && derniereVisible() < debutIndices) {
    dire(`${INDICES[k]} : disponible à partir du ${formatDate(joursReels[debutIndices])}.`);
    $('sym').value = symbole;
    return;
  }
  if (indexSociete[k] !== undefined && !cours[derniereVisible()][indexSociete[k]]) {
    dire(
      `${societes[indexSociete[k]].n} : cours disponibles à partir du ${formatDate(societes[indexSociete[k]].d)}.`,
    );
    $('sym').value = symbole;
    return;
  }
  montrerSociete(k);
};

// ===== 05-dessins.js =====
// Outils de dessin : tendances, Fibonacci, texte, annulation

const SEANCES_PAR_PERIODE = { D: 1, W: 5, M: 21, Y: SEANCES_PAR_AN },
  // Vrai quand la section Marché est ouverte
  estMarche = () => ongletActif === 'etude';
const OUTILS_DESSIN = [
  ['cur', 'Curseur', '<path d="M4 2l12 7-5 1.5L8 16z"/>', 0],
  [
    'trend',
    'Ligne de tendance',
    '<path d="M3 15L15 3"/><circle cx="3" cy="15" r="1.6"/><circle cx="15" cy="3" r="1.6"/>',
    2,
  ],
  [
    'ray',
    'Demi-droite',
    '<path d="M3 15L17 3"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="9.8" r="1.6"/>',
    2,
  ],
  ['hl', 'Ligne horizontale', '<path d="M1 9h16"/><circle cx="9" cy="9" r="1.6"/>', 1],
  ['vl', 'Ligne verticale', '<path d="M9 1v16"/><circle cx="9" cy="9" r="1.6"/>', 1],
  ['chan', 'Canal parallèle', '<path d="M2 11L13 2M5 16L16 7"/>', 3],
  ['fib', 'Retracement de Fibonacci', '<path d="M2 3h14M2 7h14M2 10.5h14M2 15h14"/>', 2],
  ['rect', 'Rectangle', '<path d="M3 4h12v10H3z"/>', 2],
  ['arrow', 'Flèche', '<path d="M3 15L15 3M8 3h7v7"/>', 2],
  ['brush', 'Dessin libre', '<path d="M2 14c3-1 3-9 6-9s1 8 4 8 2-5 4-6"/>', 99],
  ['text', 'Texte', '<path d="M3 4h12M9 4v11"/>', 1],
  ['meas', 'Mesurer', '<path d="M2 12L12 2l4 4L6 16zM6 8l2 2M9 5l2 2"/>', 2],
];
const NB_POINTS = Object.fromEntries(OUTILS_DESSIN.map((t) => [t[0], t[3]])),
  PALETTE = ['#2962ff', '#f7525f', '#22ab94', '#ff9800', '#ffeb3b', '#26c6da', '#ffffff'];
let outil = 'cur',
  brouillon = null,
  dessinChoisi = null,
  aimant = false,
  dessins = {},
  annulations = [],
  serieDessin = null,
  demanderRendu = null,
  deplacement = null,
  dxy = null,
  styleParDefaut = {},
  indicateursActifs = { m20: false, m50: false, m200: false, bb: false, rsi: false },
  dessinsModifiesLe = 0,
  dessinsCompte = null;
try {
  const g = JSON.parse(localStorage.getItem('bvc-ind'));
  if (g) for (const k in indicateursActifs) indicateursActifs[k] = !!g[k];
} catch {}
const cleDessins = () => (estUSA ? 'US:' : '') + (symbole === '@' ? '@' + partie.seed : symbole),
  dessinsActuels = () => dessins[cleDessins()] || (dessins[cleDessins()] = []),
  dessinSelectionne = () => dessinsActuels().find((x) => x.i === dessinChoisi),
  rafraichir = () => demanderRendu && demanderRendu();

// Position d'une séance sur l'axe, quelle que soit la période affichée (et l'inverse)
function positionSeance(d) {
  const n = bougies.length,
    z = bougies[n - 1],
    s = SEANCES_PAR_PERIODE[periode];
  if (d > z.e) return n - 1 + (d - z.e) / s;
  if (d < bougies[0].d) return (d - bougies[0].d) / s;
  let a = 0,
    b = n - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (bougies[m].d <= d) a = m;
    else b = m - 1;
  }
  return a;
}
function seanceEn(i) {
  const n = bougies.length;
  return i > n - 1
    ? bougies[n - 1].e + Math.round((i - n + 1) * SEANCES_PAR_PERIODE[periode])
    : i < 0
      ? bougies[0].d + Math.round(i * SEANCES_PAR_PERIODE[periode])
      : bougies[Math.round(i)].d;
}
const versX = (d) => graphique.timeScale().logicalToCoordinate(positionSeance(d)),
  versY = (p) => serieDessin.priceToCoordinate(p);
// Réglages propres à chaque outil, avec leurs valeurs d'origine
const NIVEAUX_FIBONACCI = [
  [0, '#787b86', 1],
  [0.236, '#f7525f', 1],
  [0.382, '#ff9800', 1],
  [0.5, '#22ab94', 1],
  [0.618, '#089981', 1],
  [0.786, '#26c6da', 1],
  [1, '#787b86', 1],
  [1.272, '#ffeb3b', 0],
  [1.618, '#2962ff', 0],
  [2.618, '#f7525f', 0],
].map(([v, c, on]) => ({ v, c, on: !!on }));
const OPTIONS_DESSIN = {
  trend: { el: false, er: false, st: false },
  hl: { px: true },
  rect: { fi: 15 },
  chan: { fi: 12, mid: true, er: false },
  fib: { lv: NIVEAUX_FIBONACCI, tx: 'np', ex: 'n', fi: 10, rev: false, dg: true, side: 'g' },
  text: { sz: 15 },
};
const optionDe = (o, k) => o.o?.[k] ?? OPTIONS_DESSIN[o.t]?.[k],
  transparence = (p) =>
    Math.round(Math.max(0, Math.min(100, p)) * 2.55)
      .toString(16)
      .padStart(2, '0'),
  copier = (x) => JSON.parse(JSON.stringify(x));
// Géométrie d'un dessin en pixels : traits, surfaces et textes
function geometrie(o, W, H) {
  const q = o.p.map((p) => [versX(p.d), versY(p.p)]);
  if (q.some((p) => p[0] === null || p[1] === null)) return null;
  const [a, b, c] = q,
    r = { l: [], f: [], t: [], q };
  const far = (p, z) => {
    const dx = z[0] - p[0],
      dy = z[1] - p[1],
      k = dx || dy ? ((W + H + Math.abs(p[0]) + Math.abs(p[1])) * 2) / Math.hypot(dx, dy) : 0;
    return [p[0] + dx * k, p[1] + dy * k];
  };
  if (o.t === 'trend') {
    let u = a,
      v = b;
    const fl = a[0] <= b[0];
    if (optionDe(o, fl ? 'er' : 'el')) v = far(a, b);
    if (optionDe(o, fl ? 'el' : 'er')) u = far(b, a);
    r.l.push([u, v]);
    if (optionDe(o, 'st')) {
      const n = Math.abs(o.p[1].d - o.p[0].d),
        v = o.p[1].p - o.p[0].p;
      r.t.push([
        b[0] + 8,
        b[1] - 8,
        `${v >= 0 ? '+' : '−'}${formatPrix(Math.abs(v))} (${formatPourcent(o.p[1].p / o.p[0].p - 1)}), ${n} séance${n > 1 ? 's' : ''}`,
        o.c,
        b[0] > W - 190 ? 'right' : 'left',
      ]);
    }
  } else if (o.t === 'arrow') {
    r.l.push([a, b]);
    const g = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const s of [-0.45, 0.45])
      r.l.push([b, [b[0] - 12 * Math.cos(g + s), b[1] - 12 * Math.sin(g + s)]]);
  } else if (o.t === 'ray') {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      k =
        dx || dy
          ? Math.max(1, ((W + H + Math.abs(a[0]) + Math.abs(a[1])) * 2) / Math.hypot(dx, dy))
          : 1;
    r.l.push([a, [a[0] + dx * k, a[1] + dy * k]]);
  } else if (o.t === 'hl') {
    r.l.push([
      [0, a[1]],
      [W, a[1]],
    ]);
    if (optionDe(o, 'px')) r.t.push([W - 6, a[1] - 6, formatPrix(o.p[0].p), o.c, 'right']);
  } else if (o.t === 'vl')
    r.l.push([
      [a[0], 0],
      [a[0], H],
    ]);
  else if (o.t === 'rect') {
    const z = [a, [b[0], a[1]], b, [a[0], b[1]]];
    r.l.push([...z, a]);
    r.f.push([z, o.c + transparence(optionDe(o, 'fi'))]);
  } else if (o.t === 'chan') {
    const X2 = (p) => (optionDe(o, 'er') ? far(...p) : p[1]);
    r.l.push([a, X2([a, b])]);
    if (c) {
      const k = b[0] === a[0] ? 0 : (c[0] - a[0]) / (b[0] - a[0]),
        dy = c[1] - (a[1] + k * (b[1] - a[1])),
        e = [a[0], a[1] + dy],
        f = [b[0], b[1] + dy];
      const B1 = X2([a, b]),
        F1 = X2([e, f]);
      r.l.push([e, F1]);
      r.f.push([[a, B1, F1, e], o.c + transparence(optionDe(o, 'fi'))]);
      if (optionDe(o, 'mid'))
        r.d = [
          [a[0], a[1] + dy / 2],
          [B1[0], B1[1] + dy / 2],
        ];
    }
  } else if (o.t === 'fib') {
    const ex = optionDe(o, 'ex'),
      x1 = ex === 'b' ? 0 : Math.min(a[0], b[0]),
      x2 = ex === 'n' ? Math.max(a[0], b[0], x1 + 40) : W,
      tx = optionDe(o, 'tx'),
      fi = optionDe(o, 'fi'),
      [P0, P1] = optionDe(o, 'rev') ? [o.p[0].p, o.p[1].p] : [o.p[1].p, o.p[0].p],
      rt = optionDe(o, 'side') === 'd';
    let py = null;
    for (const { v: k, c: co } of optionDe(o, 'lv')
      .filter((z) => z.on)
      .sort((m, n) => m.v - n.v)) {
      const v = P0 + (P1 - P0) * k,
        y = versY(v);
      if (y === null) continue;
      r.l.push(
        Object.assign(
          [
            [x1, y],
            [x2, y],
          ],
          { co },
        ),
      );
      if (py !== null && fi)
        r.f.push([
          [
            [x1, py],
            [x2, py],
            [x2, y],
            [x1, y],
          ],
          co + transparence(fi),
        ]);
      const n = tx === 'pp' ? `${formatDecimal(k * 100)} %` : String(k).replace('.', ','),
        t =
          tx === '0' ? '' : tx === 'n' ? n : tx === 'p' ? formatPrix(v) : `${n} (${formatPrix(v)})`;
      if (t) r.t.push([rt ? x2 - 4 : x1 + 4, y - 4, t, co, rt ? 'right' : 'left']);
      py = y;
    }
    if (optionDe(o, 'dg')) r.d = [a, b];
  } else if (o.t === 'brush') r.l.push(q);
  else if (o.t === 'text') r.t.push([a[0], a[1], o.x || 'Texte', o.c, 'left', optionDe(o, 'sz')]);
  else if (o.t === 'meas') {
    const up = o.p[1].p >= o.p[0].p,
      co = up ? '#22ab94' : '#f7525f',
      z = [a, [b[0], a[1]], b, [a[0], b[1]]],
      my = (a[0] + b[0]) / 2,
      n = Math.abs(o.p[1].d - o.p[0].d);
    r.f.push([z, co + '2b']);
    r.l.push(
      Object.assign(
        [
          [my, a[1]],
          [my, b[1]],
        ],
        { co },
      ),
      Object.assign(
        [
          [a[0], (a[1] + b[1]) / 2],
          [b[0], (a[1] + b[1]) / 2],
        ],
        { co },
      ),
    );
    const y = up ? b[1] - 24 : b[1] + 18,
      v = o.p[1].p - o.p[0].p;
    r.t.push(
      [
        my,
        y,
        `${v >= 0 ? '+' : '−'}${formatPrix(Math.abs(v))} (${formatPourcent(o.p[1].p / o.p[0].p - 1)})`,
        co,
        'center',
        13,
      ],
      [my, y + 16, `${n} séance${n > 1 ? 's' : ''}`, co, 'center', 13],
    );
  }
  return r;
}
// Dessine à l'écran les traits, surfaces et textes calculés par geometrie()
function peindre(c, W, H) {
  if (!estMarche() || !bougies.length) return;
  c.lineJoin = c.lineCap = 'round';
  for (const o of [...dessinsActuels(), ...(brouillon ? [brouillon] : [])]) {
    const g = geometrie(o, W, H);
    if (!g) continue;
    for (const [z, co] of g.f) {
      c.fillStyle = co;
      c.beginPath();
      z.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
      c.fill();
    }
    const tr = (z, co, w, da) => {
      c.strokeStyle = co;
      c.lineWidth = w;
      c.setLineDash(da);
      c.beginPath();
      z.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
      c.stroke();
      c.setLineDash([]);
    };
    for (const z of g.l) tr(z, z.co || o.c, o.w, o.s ? [6, 6] : []);
    if (g.d) tr(g.d, o.t === 'fib' ? '#787b86' : o.c, 1, [4, 4]);
    for (const [x, y, t, co, al, fs] of g.t) {
      c.font = `${fs ? 600 : 400} ${fs || 12}px Inter,system-ui,sans-serif`;
      c.textAlign = al;
      c.fillStyle = co;
      c.fillText(t, x, y);
    }
    if (o.i === dessinChoisi || (o === brouillon && o.t !== 'brush'))
      for (const p of o.t === 'brush' ? [g.q[0], g.q[g.q.length - 1]] : g.q) {
        c.beginPath();
        c.arc(p[0], p[1], 5, 0, 7);
        c.fillStyle = '#131722';
        c.fill();
        c.strokeStyle = '#2962ff';
        c.lineWidth = 2;
        c.stroke();
      }
  }
}
const coucheDessins = {
  attached(p) {
    demanderRendu = p.requestUpdate;
  },
  detached() {
    demanderRendu = null;
  },
  updateAllViews() {},
  paneViews: () => [
    {
      zOrder: () => 'top',
      renderer: () => ({
        draw: (t) =>
          t.useMediaCoordinateSpace((s) =>
            peindre(s.context, s.mediaSize.width, s.mediaSize.height),
          ),
      }),
    },
  ],
};

// Quel dessin se trouve sous le pointeur ?
function dessinSousPointeur(x, y, tol) {
  const W = graphique.timeScale().width(),
    H = $('chart').clientHeight - graphique.timeScale().height(),
    s = dessinSelectionne(),
    A = dessinsActuels();
  const sd = (a, b) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy);
  };
  if (s && s.t !== 'brush') {
    const g = geometrie(s, W, H),
      h = g ? g.q.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < tol + 4) : -1;
    if (h >= 0) return { o: s, h };
  }
  for (let i = A.length - 1; i >= 0; i--) {
    const o = A[i],
      g = geometrie(o, W, H);
    if (!g) continue;
    if (g.l.some((z) => z.some((p, j) => j && sd(z[j - 1], p) < tol))) return { o, h: -1 };
    if (
      o.t === 'text' &&
      x > g.q[0][0] - 6 &&
      x < g.q[0][0] + (o.x || 'Texte').length * optionDe(o, 'sz') * 0.6 + 6 &&
      y > g.q[0][1] - optionDe(o, 'sz') - 4 &&
      y < g.q[0][1] + 8
    )
      return { o, h: -1 };
    if (o.t === 'meas') {
      const [a, b] = g.q;
      if (
        x > Math.min(a[0], b[0]) &&
        x < Math.max(a[0], b[0]) &&
        y > Math.min(a[1], b[1]) &&
        y < Math.max(a[1], b[1])
      )
        return { o, h: -1 };
    }
  }
  return null;
}
// Active ou bloque le défilement du graphique pendant qu'on dessine
const libererGraphique = (on) => {
  graphique.applyOptions({
    handleScroll: on
      ? { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false }
      : false,
    handleScale: on,
  });
  $('chart').style.touchAction = on && !dessinChoisi ? '' : 'none';
};
function choisirOutil(t) {
  outil = t;
  brouillon = null;
  if (t !== 'cur') dessinChoisi = null;
  if (graphique) libererGraphique(t === 'cur');
  $('chart').style.cursor = t === 'cur' ? '' : 'crosshair';
  document
    .querySelectorAll('[data-tool]')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t));
  dessinerBarreOutils();
  rafraichir();
}
// Garde l'état actuel des dessins, pour pouvoir annuler
const memoriserAvant = () => {
  annulations.push([cleDessins(), JSON.stringify(dessinsActuels())]);
  if (annulations.length > 60) annulations.shift();
};
function validerDessin() {
  const o = brouillon;
  brouillon = null;
  if (o.t === 'brush' && o.p.length < 2) {
    rafraichir();
    return;
  }
  memoriserAvant();
  dessinsActuels().push(o);
  if (dessinsActuels().length > 200) dessinsActuels().shift();
  if (o.t !== 'brush') {
    choisirOutil('cur');
    dessinChoisi = o.i;
  }
  if (o.t === 'text') demanderTexte(o);
  garderDessins();
  dessinerBarreOutils();
  if (outil === 'cur') libererGraphique(true);
  rafraichir();
}
const positionPointeur = (e) => {
  const r = $('chart').getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
// Convertit un point de l'écran en date et en prix ; avec l'aimant, colle au prix de bougie le plus proche
function pointDuGraphique(x, y) {
  const n = bougies.length,
    i = Math.max(-n, Math.min(n + 400, graphique.timeScale().coordinateToLogical(x) ?? n - 1));
  let p = serieDessin.coordinateToPrice(y);
  const b = bougies[i];
  if (aimant && b) {
    let m = 16;
    for (const v of typeGraphique === 'c' ? [b.o, b.h, b.l, b.c] : [b.c]) {
      const z = Math.abs(versY(v) - y);
      if (z < m) {
        m = z;
        p = v;
      }
    }
  }
  return { d: seanceEn(i), p };
}
$('chart').addEventListener(
  'pointerdown',
  (e) => {
    if (!estMarche() || !serieDessin || !bougies.length || e.button) return;
    const [x, y] = positionPointeur(e);
    if (
      x > graphique.timeScale().width() ||
      y > $('chart').clientHeight - graphique.timeScale().height()
    )
      return;
    dxy = [x, y];
    if (outil !== 'cur') {
      e.preventDefault();
      const p = pointDuGraphique(x, y);
      if (!brouillon)
        brouillon = {
          i: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          t: outil,
          c: PALETTE[0],
          w: 2,
          ...copier(styleParDefaut[outil] || {}),
          p: NB_POINTS[outil] > 1 && outil !== 'brush' ? [p, { ...p }] : [p],
          n: 1,
        };
      else {
        brouillon.p[brouillon.p.length - 1] = p;
        brouillon.n = 0;
      }
      rafraichir();
      return;
    }
    const h = dessinSousPointeur(x, y, e.pointerType === 'touch' ? 16 : 7);
    if (h) {
      dessinChoisi = h.o.i;
      graphique.applyOptions({ handleScroll: false, handleScale: false });
      deplacement = {
        o: h.o,
        h: h.h,
        s: JSON.stringify(h.o.p),
        q: h.o.p.map((p) => [positionSeance(p.d), versY(p.p)]),
        i: graphique.timeScale().coordinateToLogical(x),
        b: JSON.stringify(dessinsActuels()),
      };
    } else if (dessinChoisi) {
      dessinChoisi = null;
      libererGraphique(true);
    }
    dessinerBarreOutils();
    rafraichir();
  },
  true,
);
addEventListener('pointermove', (e) => {
  if (!estMarche() || !serieDessin) return;
  const [x, y] = positionPointeur(e);
  if (brouillon) {
    if (brouillon.t === 'brush') {
      const l = brouillon.p[brouillon.p.length - 1],
        p = pointDuGraphique(x, y);
      if (brouillon.p.length < 400 && (p.d !== l.d || Math.abs(versY(p.p) - versY(l.p)) > 3))
        brouillon.p.push(p);
    } else brouillon.p[brouillon.p.length - 1] = pointDuGraphique(x, y);
    rafraichir();
    return;
  }
  if (deplacement) {
    const o = deplacement.o;
    if (deplacement.h >= 0) o.p[deplacement.h] = pointDuGraphique(x, y);
    else {
      const di = graphique.timeScale().coordinateToLogical(x) - deplacement.i,
        dy = y - dxy[1];
      o.p = deplacement.q.map((q) => ({
        d: seanceEn(Math.round(q[0] + di)),
        p: serieDessin.coordinateToPrice(q[1] + dy),
      }));
    }
    rafraichir();
    return;
  }
  if (outil === 'cur' && e.target.closest?.('#chart'))
    $('chart').style.cursor = dessinSousPointeur(x, y, 7) ? 'pointer' : '';
});
addEventListener('pointerup', (e) => {
  if (!estMarche()) return;
  if (brouillon) {
    const [x, y] = positionPointeur(e),
      mv = Math.hypot(x - dxy[0], y - dxy[1]) > 6,
      need = NB_POINTS[brouillon.t];
    if (need === 1 || brouillon.t === 'brush') {
      validerDessin();
      return;
    }
    if (brouillon.n && !mv) {
      brouillon.n = 0;
      return;
    }
    if (brouillon.p.length < need) {
      brouillon.p.push({ ...brouillon.p[brouillon.p.length - 1] });
      return;
    }
    validerDessin();
    return;
  }
  if (deplacement) {
    if (JSON.stringify(deplacement.o.p) !== deplacement.s) {
      annulations.push([cleDessins(), deplacement.b]);
      garderDessins();
    }
    deplacement = null;
    libererGraphique(true);
  }
});
addEventListener('pointercancel', () => {
  brouillon = null;
  if (deplacement) {
    deplacement.o.p = JSON.parse(deplacement.s);
    deplacement = null;
    libererGraphique(true);
  }
  rafraichir();
});
addEventListener('keydown', (e) => {
  if (
    !estMarche() ||
    /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) ||
    document.querySelector('dialog[open]')
  )
    return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && dessinChoisi) {
    e.preventDefault();
    supprimerDessin();
  } else if (e.key === 'Escape') {
    dessinChoisi = null;
    choisirOutil('cur');
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    annulerDessin();
  }
});
function supprimerDessin() {
  memoriserAvant();
  dessins[cleDessins()] = dessinsActuels().filter((o) => o.i !== dessinChoisi);
  dessinChoisi = null;
  libererGraphique(true);
  garderDessins();
  dessinerBarreOutils();
  rafraichir();
}
// Annule le dernier changement de la société affichée, jamais celui d'une autre
const derniereAnnulation = () => annulations.map((u) => u[0]).lastIndexOf(cleDessins());
function annulerDessin() {
  const i = derniereAnnulation();
  if (i < 0) return;
  const [u] = annulations.splice(i, 1);
  dessins[u[0]] = JSON.parse(u[1]);
  dessinChoisi = null;
  garderDessins();
  dessinerBarreOutils();
  rafraichir();
}
let txo = null;
function demanderTexte(o) {
  txo = o;
  $('txi').value = o.x || '';
  $('txd').showModal();
  $('txi').focus();
}
$('txf').onsubmit = (e) => {
  e.preventDefault();
  if (txo) {
    txo.x = $('txi').value.trim().slice(0, 80) || 'Texte';
    garderDessins();
    rafraichir();
  }
  $('txd').close();
};
// Barre flottante du dessin sélectionné
function dessinerBarreOutils() {
  const o = dessinSelectionne(),
    b = $('dtb');
  b.hidden = !o || !estMarche();
  $('d-undo').disabled = derniereAnnulation() < 0;
  $('d-clr').disabled = !dessinsActuels().length;
  if (!o) return;
  b.innerHTML =
    PALETTE.map(
      (c) =>
        `<button data-c="${c}" aria-label="Couleur ${c}" aria-pressed="${o.c === c}"><i style="background:${c}"></i></button>`,
    ).join('') +
    `<button data-a="w" title="Épaisseur">${o.w} px</button><button data-a="s" title="Pointillés" aria-pressed="${!!o.s}">- - -</button>${o.t === 'text' ? '<button data-a="t">Modifier</button>' : ''}<button data-a="r">Réglages</button><button data-a="x">Supprimer</button>`;
}
$('dtb').onclick = (e) => {
  const b = e.target.closest('button'),
    o = dessinSelectionne();
  if (!b || !o) return;
  const a = b.dataset.a;
  if (a === 'x') {
    supprimerDessin();
    return;
  }
  if (a === 't') {
    demanderTexte(o);
    return;
  }
  if (a === 'r') {
    ouvrirReglages(o);
    return;
  }
  memoriserAvant();
  if (b.dataset.c) o.c = b.dataset.c;
  else if (a === 'w') o.w = (o.w % 4) + 1;
  else o.s = !o.s;
  garderDessins();
  dessinerBarreOutils();
  rafraichir();
};
// Fenêtre de réglages : tout s'applique en direct, Annuler remet comme avant
let dessinRegle = null,
  dessinsAvantReglage = '';
function ouvrirReglages(o) {
  dessinRegle = o;
  dessinsAvantReglage = JSON.stringify(dessinsActuels());
  dessinChoisi = o.i;
  dessinerReglages();
  $('rg').showModal();
  rafraichir();
}
function dessinerReglages() {
  const o = dessinRegle,
    t = o.t,
    ck = (k, l) =>
      `<label class="ck"><input type="checkbox" data-k="${k}" ${optionDe(o, k) ? 'checked' : ''}>${l}</label>`,
    rn = (k, l, a, b) =>
      `<label class="ln"><span>${l}</span><input type="range" data-k="${k}" min="${a}" max="${b}" value="${optionDe(o, k)}"></label>`,
    se = (k, l, z) =>
      `<label class="ln"><span>${l}</span><select data-k="${k}">${z.map(([v, n]) => `<option value="${v}" ${optionDe(o, k) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  $('rgt').textContent = OUTILS_DESSIN.find((x) => x[0] === t)[1];
  let h =
    t === 'fib'
      ? ''
      : `<label class="ln"><span>Couleur</span><input type="color" data-z="c" value="${o.c}"></label>`;
  if (!['text', 'meas'].includes(t))
    h += `<label class="ln"><span>Épaisseur</span><select data-z="w">${[1, 2, 3, 4].map((n) => `<option ${o.w === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="ck"><input type="checkbox" data-z="s" ${o.s ? 'checked' : ''}>Pointillés</label>`;
  if (t === 'trend')
    h +=
      ck('el', 'Prolonger à gauche') +
      ck('er', 'Prolonger à droite') +
      ck('st', 'Afficher la variation et la durée');
  if (t === 'hl') h += ck('px', 'Afficher le prix');
  if (t === 'rect') h += rn('fi', 'Opacité du fond', 0, 60);
  if (t === 'chan')
    h +=
      ck('mid', 'Ligne du milieu') +
      ck('er', 'Prolonger vers l’avant') +
      rn('fi', 'Opacité du fond', 0, 60);
  if (t === 'text')
    h +=
      `<label class="ln"><span>Texte</span><input data-z="x" maxlength="80" value="${echapper(o.x || '')}"></label>` +
      rn('sz', 'Taille', 11, 36);
  if (t === 'fib')
    h +=
      `<h3>Niveaux</h3><div class="lv">${optionDe(o, 'lv')
        .map(
          (l, i) =>
            `<div><input type="checkbox" data-l="${i}" data-f="on" ${l.on ? 'checked' : ''} aria-label="Afficher le niveau"><input type="number" step="any" data-l="${i}" data-f="v" value="${l.v}" aria-label="Valeur du niveau"><input type="color" data-l="${i}" data-f="c" value="${l.c}" aria-label="Couleur du niveau"><button type="button" data-rm="${i}" aria-label="Retirer le niveau">×</button></div>`,
        )
        .join(
          '',
        )}</div><button type="button" id="ladd" ${optionDe(o, 'lv').length >= 16 ? 'disabled' : ''}>Ajouter un niveau</button>` +
      se('tx', 'Étiquettes', [
        ['np', 'Niveau et prix'],
        ['n', 'Niveau'],
        ['pp', 'Pourcentage et prix'],
        ['p', 'Prix'],
        ['0', 'Aucune'],
      ]) +
      se('side', 'Position', [
        ['g', 'À gauche'],
        ['d', 'À droite'],
      ]) +
      se('ex', 'Prolonger', [
        ['n', 'Non'],
        ['r', 'À droite'],
        ['b', 'Des deux côtés'],
      ]) +
      rn('fi', 'Opacité du fond', 0, 60) +
      ck('rev', 'Inverser les niveaux') +
      ck('dg', 'Ligne diagonale');
  if (t !== 'brush')
    h +=
      `<h3>Points</h3>` +
      o.p
        .map(
          (p, i) =>
            `<div class="pt"><span>${i + 1}</span>${t === 'hl' ? '' : `<input type="date" data-p="${i}" data-f="d" min="${joursReels[0]}" max="${joursReels[nbReelles - 1]}" value="${p.d >= 0 && p.d < nbReelles ? joursReels[p.d] : ''}" aria-label="Date du point ${i + 1}">`}${t === 'vl' ? '' : `<input type="number" step="any" data-p="${i}" data-f="p" value="${+p.p.toFixed(2)}" aria-label="Prix du point ${i + 1}">`}</div>`,
        )
        .join('');
  $('rgb').innerHTML = h;
}
$('rgb').oninput = (e) => {
  const o = dessinRegle,
    d = e.target.dataset,
    v = e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    O = () => o.o || (o.o = {});
  if (d.z) o[d.z] = d.z === 'w' ? +v : v;
  else if (d.k) O()[d.k] = typeof OPTIONS_DESSIN[o.t][d.k] === 'number' ? +v : v;
  else if (d.l) {
    const l = O().lv || (O().lv = copier(optionDe(o, 'lv')));
    if (d.f === 'v') {
      if (v === '' || !Number.isFinite(+v)) return;
      l[d.l].v = +v;
    } else l[d.l][d.f] = v;
  } else if (d.p) {
    if (!v) return;
    if (d.f === 'd') o.p[d.p].d = seanceApres(v);
    else if (+v > 0) o.p[d.p].p = +v;
  }
  rafraichir();
};
$('rgb').onclick = (e) => {
  const o = dessinRegle,
    b = e.target.closest('button');
  if (!b) return;
  const O = o.o || (o.o = {}),
    l = O.lv || (O.lv = copier(optionDe(o, 'lv')));
  if (b.id === 'ladd')
    l.push({
      v: l.length ? +(Math.max(...l.map((z) => z.v)) + 0.5).toFixed(3) : 0,
      c: '#2962ff',
      on: true,
    });
  else l.splice(+b.dataset.rm, 1);
  dessinerReglages();
  rafraichir();
};
$('rgf').onsubmit = (e) => {
  e.preventDefault();
  const o = dessinRegle;
  if (o.t === 'text') o.x = (o.x || '').trim() || 'Texte';
  if (dessinsAvantReglage !== JSON.stringify(dessinsActuels()))
    annulations.push([cleDessins(), dessinsAvantReglage]);
  dessinRegle = null;
  garderDessins();
  dessinerBarreOutils();
  rafraichir();
  $('rg').close();
};
$('rgn').onclick = () => $('rg').close();
$('rg').onclose = () => {
  if (dessinRegle) {
    dessins[cleDessins()] = JSON.parse(dessinsAvantReglage);
    dessinRegle = null;
    dessinerBarreOutils();
    rafraichir();
  }
};
$('rgo').onclick = () => {
  const o = dessinRegle;
  delete o.o;
  o.w = 2;
  o.s = false;
  o.c = PALETTE[0];
  dessinerReglages();
  rafraichir();
};
$('rgd').onclick = () => {
  const o = dessinRegle;
  styleParDefaut[o.t] = copier({ c: o.c, w: o.w, s: !!o.s, o: o.o });
  garderDessins();
  $('rgd').textContent = 'Enregistré';
  setTimeout(() => ($('rgd').textContent = 'Garder par défaut'), 1500);
};
$('chart').addEventListener(
  'dblclick',
  (e) => {
    if (!estMarche() || outil !== 'cur') return;
    const h = dessinSousPointeur(...positionPointeur(e), 9);
    if (h) {
      e.stopPropagation();
      ouvrirReglages(h.o);
    }
  },
  true,
);
// Sauvegarde des dessins, par société
let kT = 0;
// Enregistre tout de suite dans le navigateur, puis sur le compte après une courte pause
function garderDessins() {
  dessinsModifiesLe = Date.now();
  for (const k in dessins)
    if ((k[0] === '@' && k !== '@' + partie.seed) || (!dessins[k].length && k !== cleDessins()))
      delete dessins[k];
  try {
    localStorage.setItem(
      'bvc-etudes',
      JSON.stringify({ ts: dessinsModifiesLe, m: dessins, f: styleParDefaut }),
    );
  } catch {}
  clearTimeout(kT);
  kT = setTimeout(envoyerDessins, 900);
}
async function envoyerDessins() {
  if (!dessinsCompte) return;
  try {
    await dessinsCompte.set({
      ts: dessinsModifiesLe,
      json: JSON.stringify(dessins),
      df: JSON.stringify(styleParDefaut),
    });
  } catch {
    dire('Tes dessins restent enregistrés dans ce navigateur seulement pour le moment.');
  }
}
const COULEUR_HEXA = /^#[0-9a-f]{6}$/i,
  optionsValides = (t, x) => {
    const d = OPTIONS_DESSIN[t];
    if (!d || !x || typeof x !== 'object') return undefined;
    const r = {};
    for (const k in d) {
      const v = x[k];
      if (k === 'lv') {
        if (Array.isArray(v))
          r.lv = v
            .filter((z) => z && Number.isFinite(z.v) && COULEUR_HEXA.test(z.c))
            .slice(0, 16)
            .map((z) => ({ v: z.v, c: z.c, on: !!z.on }));
      } else if (typeof v === typeof d[k]) r[k] = v;
    }
    return r;
  };
const stylesValides = (m) => {
  const r = {};
  for (const k in m || {})
    if (NB_POINTS[k] && COULEUR_HEXA.test(m[k]?.c))
      r[k] = {
        c: m[k].c,
        w: Math.min(4, Math.max(1, +m[k].w || 2)),
        s: !!m[k].s,
        o: optionsValides(k, m[k].o),
      };
  return r;
};
// Ne garde que les dessins bien formés : une sauvegarde abîmée ne bloque pas l'app
const dessinsValides = (m) => {
  const r = {};
  for (const k in m)
    if (Array.isArray(m[k]))
      r[k] = m[k]
        .filter(
          (o) =>
            o &&
            NB_POINTS[o.t] &&
            COULEUR_HEXA.test(o.c) &&
            Array.isArray(o.p) &&
            o.p.length &&
            o.p.every((p) => Number.isFinite(p.d) && Number.isFinite(p.p)),
        )
        .map((o) => ({
          ...o,
          w: Math.min(4, Math.max(1, +o.w || 2)),
          o: optionsValides(o.t, o.o),
        }));
  return r;
};
async function chargerDessins(db, id) {
  try {
    const g = JSON.parse(localStorage.getItem('bvc-etudes'));
    if (g) {
      dessins = dessinsValides(g.m);
      styleParDefaut = stylesValides(g.f);
      dessinsModifiesLe = +g.ts || 0;
    }
  } catch {}
  if (!db) return;
  try {
    const d = db.doc('data/users/' + id + '/etudes'),
      s = await d.get();
    if (!s.exists && s.metadata?.fromCache) return;
    if (s.exists) {
      const g = s.data();
      if (+g.ts > dessinsModifiesLe) {
        dessins = dessinsValides(JSON.parse(g.json));
        styleParDefaut = stylesValides(JSON.parse(g.df || '{}'));
        dessinsModifiesLe = +g.ts;
      }
    }
    dessinsCompte = d;
  } catch {}
}

// ===== 06-indicateurs.js =====
// Moyennes mobiles, RSI et autres indicateurs

// Indicateurs, calculés sur la période affichée
function dessinerIndicateurs(pf) {
  const c = bougies.map((b) => b.c),
    ln = (v, co, o = {}) => {
      const q = graphique.addLineSeries({
        color: co,
        lineWidth: 1.5,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: pf,
        ...o,
      });
      q.setData(
        v.map((x, i) => (x === null ? { time: bougies[i].t } : { time: bougies[i].t, value: x })),
      );
      series.push(q);
      return q;
    };
  const mm = (n) => {
    let s = 0;
    return c.map((v, i) => {
      s += v;
      if (i >= n) s -= c[i - n];
      return i >= n - 1 ? s / n : null;
    });
  };
  if (indicateursActifs.m20) ln(mm(20), '#ffeb3b');
  if (indicateursActifs.m50) ln(mm(50), '#ff9800');
  if (indicateursActifs.m200) ln(mm(200), '#f7525f');
  if (indicateursActifs.bb) {
    const m = mm(20),
      sd = m.map((v, i) =>
        v === null
          ? null
          : Math.sqrt(c.slice(i - 19, i + 1).reduce((a, x) => a + (x - v) ** 2, 0) / 20),
      );
    for (const k of [-2, 2])
      ln(
        m.map((v, i) => (v === null ? null : v + k * sd[i])),
        '#26c6da',
      );
    if (!indicateursActifs.m20) ln(m, '#26c6da', { lineStyle: 2 });
  }
  graphique.priceScale('right').applyOptions({
    scaleMargins: { top: 0.12, bottom: indicateursActifs.rsi ? 0.36 : 0.12 },
  });
  if (indicateursActifs.rsi) {
    let g = 0,
      l = 0;
    const n = 14,
      r = c.map((v, i) => {
        if (!i) return null;
        const d = v - c[i - 1],
          u = Math.max(0, d),
          w = Math.max(0, -d);
        if (i <= n) {
          g += u / n;
          l += w / n;
          if (i < n) return null;
        } else {
          g = (g * (n - 1) + u) / n;
          l = (l * (n - 1) + w) / n;
        }
        return l ? 100 - 100 / (1 + g / l) : g ? 100 : 50;
      });
    const q = ln(r, '#7da2ff', {
      priceScaleId: 'rsi',
      lastValueVisible: false,
      priceFormat: { type: 'price', precision: 0, minMove: 1 },
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    });
    graphique.priceScale('rsi').applyOptions({ scaleMargins: { top: 0.78, bottom: 0.02 } });
    for (const [p, t] of [
      [70, '70'],
      [30, '30'],
    ])
      q.createPriceLine({
        price: p,
        color: '#787b86',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: false,
        title: 'RSI ' + t,
      });
  }
  if (series[0] && bougies.some((b) => b.v))
    graphique.priceScale('v').applyOptions({
      scaleMargins: indicateursActifs.rsi ? { top: 0.66, bottom: 0.24 } : { top: 0.84, bottom: 0 },
    });
}
const INDICATEURS = [
  ['m20', 'Moyenne mobile 20', '#ffeb3b'],
  ['m50', 'Moyenne mobile 50', '#ff9800'],
  ['m200', 'Moyenne mobile 200', '#f7525f'],
  ['bb', 'Bandes de Bollinger', '#26c6da'],
  ['rsi', 'RSI 14', '#7da2ff'],
];
$('indm').innerHTML = INDICATEURS.map(
  ([k, n, c]) =>
    `<label><input type="checkbox" id="i-${k}" ${indicateursActifs[k] ? 'checked' : ''}><i style="background:${c}"></i>${n}</label>`,
).join('');
$('indm').onchange = () => {
  for (const [k] of INDICATEURS) indicateursActifs[k] = $('i-' + k).checked;
  try {
    localStorage.setItem('bvc-ind', JSON.stringify(indicateursActifs));
  } catch {}
  dessinerGraphique();
};
$('indb').onclick = () => {
  const o = $('indm').hidden;
  $('indm').hidden = !o;
  $('indb').setAttribute('aria-expanded', o);
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#indm,#indb')) {
    $('indm').hidden = true;
    $('indb').setAttribute('aria-expanded', false);
  }
});
$('fsb').onclick = async () => {
  try {
    document.fullscreenElement
      ? await document.exitFullscreen()
      : await document.documentElement.requestFullscreen();
  } catch {
    dire('Le plein écran n’est pas disponible ici.');
  }
};

// ===== 07-volet-marche.js =====
// Liste des cours, prix du jour et état du marché

// Volet de droite
const deuxDerniers = (k) => {
  const A = k === '#' ? indice1 : k === '%' ? indice2 : null,
    d = derniereVisible(),
    g = (e) => (A ? A[e] : cours[e]?.[indexSociete[k]]);
  return [g(d), d ? g(d - 1) : null];
};
const variationJour = (k) => {
    const [a, b] = deuxDerniers(k);
    return a && b ? a / b - 1 : null;
  },
  htmlPourcent = (v) =>
    v === null
      ? '<span class="num s">—</span>'
      : `<span class="num ${v ? classeSigne(v) : 's'}">${formatPourcent(v)}</span>`;
function dessinerListeCours() {
  const q = $('wq').value.trim().toLowerCase(),
    o = $('wo').value,
    R = societes
      .filter(
        (x) =>
          cours[derniereVisible()][indexSociete[x.t]] &&
          !estRadie(x.t, derniereVisible()) &&
          (x.n + ' ' + x.t).toLowerCase().includes(q),
      )
      .map((x) => [x.t, x.n, variationJour(x.t)]);
  R.sort(
    o === 'n'
      ? (a, b) => a[1].localeCompare(b[1], 'fr')
      : (a, b) => (o === 'h' ? 1 : -1) * ((b[2] ?? 0) - (a[2] ?? 0)),
  );
  const I =
      derniereVisible() >= debutIndices
        ? [
            ['#', INDICES['#'], variationJour('#')],
            ['%', INDICES['%'], variationJour('%')],
          ].filter((x) => x[1].toLowerCase().includes(q))
        : [],
    top = $('wl').scrollTop;
  $('wl').innerHTML =
    [...I, ...R]
      .map(
        ([k, n, v]) =>
          `<button data-w="${echapper(k)}" aria-pressed="${symbole === k}" title="${echapper(n)}"><span>${INDICES[k] ? echapper(n) : `<b>${echapper(k)}</b> <small>${echapper(n)}</small>`}</span><span class="num">${formatDecimal(deuxDerniers(k)[0])}</span>${htmlPourcent(v)}</button>`,
      )
      .join('') || '<p class="s" style="padding:12px">Aucun résultat.</p>';
  $('wl').scrollTop = top;
  $('wall').innerHTML = `<p class="s">${texteCloture()}</p>`;
}
function dessinerCours() {
  const a = bougiesDuJour(symbole),
    n = a.length;
  if (!n) return;
  const z = a[n - 1],
    yr = a.slice(-250),
    hi = Math.max(...yr.map((x) => x.h)),
    lo = Math.min(...yr.map((x) => x.l)),
    v = n > 1 ? z.c / a[n - 2].c - 1 : null,
    y0 = dateSeance(z.d).slice(0, 4);
  let pj = null;
  for (let i = n - 1; i >= 0; i--)
    if (dateSeance(a[i].d).slice(0, 4) < y0) {
      pj = a[i].c;
      break;
    }
  const pf = (l, k) => [l, n > k ? z.c / a[n - 1 - k].c - 1 : null],
    R = [
      pf('1 semaine', 5),
      pf('1 mois', 21),
      pf('3 mois', 63),
      pf('6 mois', 125),
      ['Depuis janv.', pj ? z.c / pj - 1 : null],
      pf('1 an', 250),
    ],
    s = societes[indexSociete[symbole]];
  let g = null;
  const rt = [];
  for (let i = Math.max(1, n - 250); i < n; i++) rt.push(a[i].c / a[i - 1].c - 1);
  if (rt.length >= 60) {
    const m = moyenne(rt);
    g = Math.sqrt(moyenne(rt.map((x) => (x - m) ** 2)) * SEANCES_PAR_AN);
  }
  const K = [['Séance', `${formatPrix(z.l)} à ${formatPrix(z.h)}`]];
  if (g !== null) K.push(['Volatilité 1 an', formatDecimal(g * 100) + ' %']);
  if (s) {
    const w = a.slice(-30).filter((x) => x.d < nbReelles);
    K.unshift(['Secteur', echapper(s.s)]);
    if (z.d < nbReelles) K.push(['Volume', formatEntier(z.v)]);
    if (w.length) K.push(['Volume moyen 30 j', formatEntier(moyenne(w.map((x) => x.v)))]);
    if (s.q) K.push(['Capitalisation env.', formatDecimal((s.q * z.c) / 1e9) + ' Md DH']);
    let dv = 0;
    for (let d = Math.max(1, derniereVisible() - 249); d <= derniereVisible(); d++)
      for (const [t, m] of dividendesDuJour(d)) if (t === symbole) dv += m;
    if (!estUSA)
      K.push([
        'Dividendes 1 an',
        dv
          ? `${formatDecimal(dv)} ${symboleDevise} (${formatDecimal((dv / z.c) * 100)} %)`
          : 'aucun',
      ]);
  }
  const un = INDICES[symbole] && !estUSA ? 'points' : symboleDevise;
  $('fi').innerHTML =
    `<h3>${echapper(nomSymbole())}</h3><div class="num fp">${formatPrix(z.c)} <small>${un}</small> ${htmlPourcent(v)}</div>
<p class="s">${texteCloture()}</p>${INDICES[symbole] || !valeursTaux.length ? '' : `<p class="s num">≈ ${equivalents(z.c, estUSA ? 'USD' : 'MAD')}</p>`}${INDICES[symbole] ? '' : ' <button class="lvb" data-anew>Créer une alerte</button>'}
<div class="rg"><span class="num">${formatPrix(lo)}</span><div><i style="left:${hi > lo ? ((z.c - lo) / (hi - lo)) * 100 : 50}%"></i></div><span class="num">${formatPrix(hi)}</span></div><small class="s">Plus bas et plus haut sur ${yr.length >= 250 ? '1 an' : yr.length + ' séances'}</small>
<div class="pfm">${R.map(([l, x]) => `<div><small>${l}</small>${htmlPourcent(x)}</div>`).join('')}</div><dl>${K.map(([k, x]) => `<dt>${k}</dt><dd class="num">${x}</dd>`).join('')}</dl>`;
}
// Hausses, baisses et moyenne de chaque secteur sur la dernière séance
function dessinerMarche() {
  const R = societes
      .filter((x) => !estRadie(x.t, derniereVisible()))
      .map((x) => ({ t: x.t, n: x.n, s: x.s, v: variationJour(x.t) }))
      .filter((x) => x.v !== null),
    u = R.filter((x) => x.v > 0).length,
    d = R.filter((x) => x.v < 0).length,
    e = R.length - u - d,
    o = [...R].sort((a, b) => b.v - a.v),
    G = {};
  for (const x of R) (G[x.s] ??= []).push(x.v);
  const se = Object.entries(G)
      .map(([k, v]) => [k, moyenne(v)])
      .sort((a, b) => b[1] - a[1]),
    mx = Math.max(1e-9, ...se.map((x) => Math.abs(x[1]))),
    li = (z) =>
      z
        .map(
          (x) =>
            `<button data-w="${echapper(x.t)}"><span>${echapper(x.n)}</span>${htmlPourcent(x.v)}</button>`,
        )
        .join('') || '<p class="s">Aucune.</p>';
  $('s-mar').innerHTML =
    `<p class="s">${nomSeance(derniereVisible())}</p>${derniereVisible() >= debutIndices ? `<div class="two">${['#', '%'].map((k) => `<button class="ix" data-w="${k}"><small>${echapper(INDICES[k])}</small><b class="num">${formatDecimal(deuxDerniers(k)[0])}</b>${htmlPourcent(variationJour(k))}</button>`).join('')}</div>` : ''}
<h3>Hausses et baisses</h3><div class="ud"><i style="flex:${u || 0.01};background:#089981"></i><i style="flex:${e || 0.01};background:#5d606b"></i><i style="flex:${d || 0.01};background:#f23645"></i></div><p class="s"><span class="g">${u} en hausse</span> · ${e} stable${e > 1 ? 's' : ''} · <span class="l">${d} en baisse</span></p>
<h3>Plus fortes hausses</h3><div class="mv">${li(o.filter((x) => x.v > 0).slice(0, 5))}</div><h3>Plus fortes baisses</h3><div class="mv">${li(
      o
        .filter((x) => x.v < 0)
        .slice(-5)
        .reverse(),
    )}</div>
<h3>Secteurs, moyenne du jour</h3>${se.map(([k, v]) => `<div class="sc"><span>${echapper(k)}</span><div><i style="width:${(Math.abs(v) / mx) * 50}%;${v >= 0 ? 'left:50%;background:#089981' : 'right:50%;background:#f23645'}"></i></div>${htmlPourcent(v)}</div>`).join('')}`;
}
$('ws').addEventListener('click', (e) => {
  const w = e.target.closest('[data-w]');
  if (w) {
    dessinChoisi = null;
    brouillon = null;
    montrerSociete(w.dataset.w);
  }
});
$('wq').oninput = () => pret && dessinerListeCours();
$('wo').onchange = () => pret && dessinerListeCours();
$('tools').innerHTML =
  OUTILS_DESSIN.map(
    ([k, n, p]) =>
      `<button data-tool="${k}" title="${n}" aria-label="${n}" aria-pressed="${k === 'cur'}"><svg width="20" height="20" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">${p}</svg></button>`,
  ).join('') +
  `<hr><button id="d-mag" title="Aimant : colle aux prix des bougies" aria-label="Aimant" aria-pressed="false"><svg width="20" height="20" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 3h4v6a2 2 0 004 0V3h4v6a6 6 0 01-12 0zM3 6h4M11 6h4"/></svg></button><button id="d-undo" title="Annuler" aria-label="Annuler" disabled><svg width="20" height="20" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M6 3L2.500 6.500 6 10M3 6.500h7a4.500 4.500 0 010 9H6"/></svg></button><button id="d-clr" title="Effacer tous les dessins" aria-label="Effacer tous les dessins" disabled><svg width="20" height="20" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3 5h12M7 5V3h4v2M5 5l.7 10h6.600L13 5"/></svg></button>`;
document
  .querySelectorAll('[data-tool]')
  .forEach((b) => (b.onclick = () => choisirOutil(b.dataset.tool)));
$('d-mag').onclick = () => {
  aimant = !aimant;
  $('d-mag').setAttribute('aria-pressed', aimant);
};
$('d-undo').onclick = annulerDessin;
$('d-clr').onclick = () => {
  memoriserAvant();
  dessins[cleDessins()] = [];
  dessinChoisi = null;
  garderDessins();
  dessinerBarreOutils();
  rafraichir();
  dire('Dessins effacés. Le bouton Annuler les fait revenir.');
};

let seancesRecues = [],
  nbSeancesFichier = 0;

// ===== 08-portefeuille.js =====
// Vrai portefeuille : coût moyen, gains, dividendes, comparaison à l’indice

let operations = [],
  portefeuille = null,
  operationsModifieesLe = 0,
  operationsCompte = null,
  vueReelle = 'g',
  partieEnAttente = null,
  operationModifiee = null;
let divisions = { OUR: ['2026-07-27', 10] };
const formatDateCourte = (d) =>
  formatDate(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Une opération passée avant une division d'actions connue est convertie, sauf si son prix est déjà ajusté
// On ne devine jamais une division d'après le prix : une faute de frappe y ressemble trop
function convertirOperation(o) {
  const s = divisions[o.t],
    i = indexSociete[o.t],
    k = seanceApres(o.d);
  let q = o.q,
    p = o.p,
    sp = false;
  if (s && o.d < s[0]) {
    const c = cours[k][i] || p;
    if (Math.abs(Math.log(p / (c * s[1]))) < Math.abs(Math.log(p / c))) {
      q *= s[1];
      p /= s[1];
      sp = true;
    }
  }
  return { ...o, k, q, p, sp, fr: o.f ?? o.q * o.p * tauxFrais, est: o.f == null };
}
// Range les opérations par date, puis par ordre de saisie. Si une vente dépasse ce qu'on a,
// les achats du même jour et de la même action passent avant elle
function ordonnerOperations(ops) {
  const a = [...ops].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : x.i - y.i)),
    tenu = {};
  for (let i = 0; i < a.length; i++) {
    const o = a[i],
      n = tenu[o.t] || 0;
    if (o.s === 'V' && o.q > n + 1e-9) {
      const j = a.findIndex((x, k) => k > i && x.d === o.d && x.t === o.t && x.s === 'A');
      if (j > 0) {
        a.splice(i, 0, ...a.splice(j, 1));
        i--; // On reprend à la même place, qui contient maintenant l'achat
        continue;
      }
    }
    tenu[o.t] = o.s === 'A' ? n + o.q : Math.max(0, n - o.q);
  }
  return a;
}
// Rejoue toutes les opérations, séance par séance : positions, coût moyen avec frais, gains, dividendes nets et comparaison avec l'indice
function calculerPortefeuille(ops, indices, marches) {
  ops = ordonnerOperations(ops);
  const avertissements = [];
  const partsIndice = Object.fromEntries(marches.map((m) => [m, 0]));
  const debut = ops[0].k,
    positions = {},
    dernierPrix = {},
    performance = [],
    gains = [],
    valeurs = [],
    argentNet = [],
    gainsIndice = [],
    parAnnee = {},
    flux = [];
  let prochaine = 0,
    achats = 0,
    ventes = 0,
    dividendes = 0,
    gainRealise = 0,
    fraisPayes = 0,
    retireIndice = 0,
    valeurVeille = 0,
    croissance = 1,
    maxInvesti = 0,
    gainVeille = 0;
  // Prix saisi trop loin du cours réel : on prévient, sans rien corriger
  for (const o of ops) {
    const c = cours[o.k][indexSociete[o.t]];
    if (
      c &&
      Math.abs(o.p / c - 1) > 0.15 &&
      !(o.s === 'A' && (o.k < 4 || !cours[o.k - 4][indexSociete[o.t]]))
    )
      avertissements.push(
        `${societes[indexSociete[o.t]].n}, ${formatDateCourte(o.d)} : ton prix (${formatDecimal(o.p)}) est loin du cours du jour (${formatDecimal(c)}). Vérifie la date ou le prix.${o.m === 'us' ? ' Si l’action a été divisée depuis, saisis la quantité et le prix d’après la division.' : ''}`,
      );
  }
  if (ops[0].d < joursReels[0])
    avertissements.push(
      `Tes opérations d’avant le ${formatDate(joursReels[0])} sont prises à leur prix, mais les cours et dividendes de cette période manquent.`,
    );
  for (let d = debut; d < nbReelles; d++) {
    let dividendesJour = 0,
      achatsJour = 0,
      ventesJour = 0;
    const achatsParMarche = {},
      ventesParMarche = {},
      valeurParMarche = {};
    const y = (parAnnee[joursReels[d].slice(0, 4)] ??= { g: 0, d: 0, r: 0 });
    if (d > debut)
      for (const [t, a, tx] of dividendesDuJour(d))
        if (positions[t]) {
          const x = positions[t].q * a * (1 - tx);
          dividendesJour += x;
          flux.push([joursReels[d], x]);
        }
    // Achats et ventes du jour. Le coût moyen comprend les frais d'achat
    for (; prochaine < ops.length && ops[prochaine].k <= d; prochaine++) {
      const o = ops[prochaine],
        x = positions[o.t] || (positions[o.t] = { q: 0, c: 0, t0: o.d }),
        a = o.q * o.p;
      dernierPrix[o.t] = o.p;
      if (o.s === 'A') {
        x.q += o.q;
        x.c += a + o.fr;
        achatsJour += a + o.fr;
        achatsParMarche[o.m] = (achatsParMarche[o.m] || 0) + a + o.fr;
        fraisPayes += o.fr;
        flux.push([o.d, -(a + o.fr)]);
      } else {
        if (o.q > x.q + 1e-9)
          avertissements.push(
            `${societes[indexSociete[o.t]].n}, ${formatDateCourte(o.d)} : tu vends ${o.q} actions mais tu n’en as que ${x.q} à cette date. Il manque sans doute un achat.`,
          );
        const q = Math.min(o.q, x.q);
        if (q > 0) {
          const r = o.q ? q / o.q : 1,
            c = (x.c / x.q) * q,
            s = q * o.p - o.fr * r;
          x.q -= q;
          x.c -= c;
          ventesJour += s;
          ventesParMarche[o.m] = (ventesParMarche[o.m] || 0) + s;
          fraisPayes += o.fr * r;
          gainRealise += s - c;
          y.r += s - c;
          flux.push([o.d, s]);
        }
      }
      if (!(x.q > 1e-9)) delete positions[o.t];
    }
    // Valeur de fin de séance
    let v = 0;
    for (const t in positions) {
      const z = positions[t].q * (cours[d][indexSociete[t]] ?? dernierPrix[t]),
        m = societes[indexSociete[t]].m;
      v += z;
      valeurParMarche[m] = (valeurParMarche[m] || 0) + z;
    }
    // Comparaison : chaque achat place la même somme dans l'indice, chaque vente en retire la même proportion
    achats += achatsJour;
    ventes += ventesJour;
    dividendes += dividendesJour;
    for (const m of marches) {
      const x = indices[m][d];
      if (!x) continue;
      partsIndice[m] += (achatsParMarche[m] || 0) / x;
      if (ventesParMarche[m] > 0) {
        const w =
          (partsIndice[m] * ventesParMarche[m]) / ((valeurParMarche[m] || 0) + ventesParMarche[m]);
        partsIndice[m] -= w;
        retireIndice += w * x;
      }
    }
    // Performance pondérée par le temps : l'argent ajouté ou retiré ne la change pas
    const b = valeurVeille + achatsJour;
    if (b > 0) croissance *= 1 + (v + dividendesJour + ventesJour - valeurVeille - achatsJour) / b;
    valeurVeille = v;
    const g = v + ventes + dividendes - achats;
    y.g += g - gainVeille;
    y.d += dividendesJour;
    gainVeille = g;
    maxInvesti = Math.max(maxInvesti, achats - ventes);
    performance.push(croissance * 1e5);
    valeurs.push(v);
    gains.push(g);
    argentNet.push(achats - ventes);
    gainsIndice.push(
      marches.reduce((a, m) => a + partsIndice[m] * (indices[m][d] || 0), 0) +
        retireIndice -
        achats,
    );
  }
  const prixRevient = Object.values(positions).reduce((a, x) => a + x.c, 0);
  flux.push([joursReels[nbReelles - 1], valeurVeille]);
  // Rendement annualisé qui tient compte de la date de chaque versement
  let rendementAnnuel = null;
  const t1 = Date.parse(joursReels[nbReelles - 1]),
    nbJours = (t1 - Date.parse(ops[0].d)) / 864e5;
  if (nbJours >= 180) {
    const f = (r) =>
      flux.reduce((a, [d, x]) => a + x * (1 + r) ** ((t1 - Date.parse(d)) / 31557600000), 0);
    let a = -0.99,
      b = 10;
    if (f(a) * f(b) < 0) {
      for (let i = 0; i < 90; i++) {
        const m = (a + b) / 2;
        f(a) * f(m) <= 0 ? (b = m) : (a = m);
      }
      rendementAnnuel = (a + b) / 2;
    }
  }
  return {
    T: ops,
    W: avertissements,
    s0: debut,
    h: positions,
    eq: performance,
    va: valeurs,
    ga: gains,
    nv: argentNet,
    mg: gainsIndice,
    yr: parAnnee,
    buy: achats,
    sale: ventes,
    div: dividendes,
    rea: gainRealise,
    fee: fraisPayes,
    v: valeurVeille,
    cash: 0,
    cost: prixRevient,
    lat: valeurVeille - prixRevient,
    g: gainVeille,
    pk: maxInvesti,
    tri: rendementAnnuel,
    est: ops.some((o) => o.est),
    pct: prixRevient ? valeurVeille / prixRevient - 1 : 0,
  };
}
const estPortefeuille = () => ongletActif === 'real';
// Remplace les données de la simulation par celles du vrai portefeuille, puis les remet en sortant
function activerPortefeuille(on) {
  if (on) {
    if (!partieEnAttente) {
      marchesCharges[marcheActif] = photoMarche();
      partieEnAttente = true;
    }
    const x = attentePortefeuille ? null : vuePortefeuille(marchePortefeuille, deviseAffichee);
    portefeuille = x && x.R;
    if (portefeuille) {
      activerMarche(x.V);
      partie = { v: 3, cap: 1e5, seed: 0, s0: portefeuille.s0, day: nbReelles - 1, tx: [] };
      bilanPartie = portefeuille;
    } else bilanPartie = null;
    $('rhold').append($('ring'));
  } else if (partieEnAttente) {
    activerMarche(marchesCharges[marcheActif]);
    partieEnAttente = null;
    $('full').append($('ring'));
  }
}
// Charge ce qui manque (bourse américaine, taux) avant de calculer
function chargerSiBesoin() {
  const us = marchePortefeuille !== 'ma' && !marchesCharges.us,
    tx =
      !joursTaux.length &&
      (marchePortefeuille === 'all' || DEVISE_DU_MARCHE[marchePortefeuille] !== deviseAffichee);
  if (!us && !tx) {
    attentePortefeuille = '';
    return false;
  }
  if (!attentePortefeuille) {
    attentePortefeuille = 'Chargement des données…';
    Promise.all([us && chargerUSA(), chargerTaux()])
      .then(() => {
        attentePortefeuille = '';
        if (estPortefeuille()) actualiserPortefeuille();
      })
      .catch(() => {
        attentePortefeuille = '';
        marchePortefeuille = 'ma';
        deviseAffichee = 'MAD';
        afficherChoixMarche();
        if (estPortefeuille()) actualiserPortefeuille();
        $('rmsg').textContent =
          'Impossible de charger ces données. Vérifie ta connexion et réessaie.';
      });
  }
  return true;
}
const nomReference = () =>
  marchePortefeuille === 'ma'
    ? 'le MASI'
    : marchePortefeuille === 'us'
      ? 'le S&P 500'
      : 'les indices';
function dessinerCourbePortefeuille() {
  if (!Graphiques || !portefeuille) return;
  const o = { type: 'custom', minMove: 1, formatter: formatEntier },
    c = [];
  const add = (m, co, n, z) => {
    const q =
      m === 'a'
        ? graphique.addAreaSeries({
            lineColor: co,
            topColor: co + '40',
            bottomColor: co + '00',
            lineWidth: 2,
            priceFormat: o,
          })
        : graphique.addLineSeries({
            color: co,
            lineWidth: 2,
            lineStyle: n === 'Sorti de ma poche' ? 2 : 0,
            priceLineVisible: false,
            priceFormat: o,
          });
    q.setData(z.map((v, i) => ({ time: joursReels[portefeuille.s0 + i], value: v })));
    series.push(q);
    c.push([n, co, z]);
  };
  for (const x of series) graphique.removeSeries(x);
  series = [];
  serieDessin = null;
  graphique.priceScale('right').applyOptions({ scaleMargins: { top: 0.2, bottom: 0.08 } });
  if (vueReelle === 'g') {
    add('a', BLEU, 'Mon gain', portefeuille.ga);
    add('l', '#ff9800', 'Avec ' + echapper(nomReference()), portefeuille.mg);
  } else {
    add('a', BLEU, 'Valeur', portefeuille.va);
    add('l', '#a3a8b5', 'Sorti de ma poche', portefeuille.nv);
  }
  bougies = [];
  legendePortefeuille = (i) => {
    const k = Math.max(0, Math.min(portefeuille.ga.length - 1, i ?? 1e9));
    $('leg').innerHTML =
      `<b>${formatDate(joursReels[portefeuille.s0 + k])}</b><br>` +
      c
        .map(
          ([n, co, z]) =>
            `<span class="num" style="color:${co === BLEU ? '#6b95ff' : co}">${n} ${vueReelle === 'g' ? montantSigne(z[k]) : formatEntier(z[k]) + ' ' + symboleDevise}</span>`,
        )
        .join(' &nbsp; ');
  };
  legendePortefeuille();
  const n = portefeuille.ga.length;
  graphique.timeScale().setVisibleLogicalRange({
    from: n - Math.max(n, Math.round($('chart').clientWidth / 16)),
    to: n + 2,
  });
  cleGraphique = '';
  $('rg-g').setAttribute('aria-pressed', vueReelle === 'g');
  $('rg-v').setAttribute('aria-pressed', vueReelle === 'v');
}
let legendePortefeuille = () => {};
function afficherPortefeuille() {
  dessinerAlertes();
  const e = !portefeuille && !attentePortefeuille;
  $('rload').hidden = !attentePortefeuille;
  $('rload').textContent = attentePortefeuille;
  if (attentePortefeuille) {
    $('rempty').hidden = true;
    $('rfull').hidden = true;
    document.documentElement.classList.add('rvide');
    return;
  }
  $('reh').textContent =
    marchePortefeuille === 'us' ? 'Ajoute tes actions américaines' : 'Suis ton vrai portefeuille';
  $('rep').textContent =
    marchePortefeuille === 'us'
      ? 'Entre tes achats et ventes d’actions du S&P 500 en dollars. L’app calcule tes gains en dirhams, en dollars ou en euros, et les compare au S&P 500.'
      : 'Ajoute tes achats et tes ventes. L’app calcule tes gains, tes dividendes, ton risque, et compare avec le MASI depuis ton premier achat.';
  $('rempty').hidden = !e;
  // La vue d'une bourse peut être vide alors que l'autre contient de vraies opérations
  $('exemple').hidden = operations.length > 0;
  $('rfull').hidden = e;
  document.documentElement.classList.toggle('rvide', e);
  if (e) return;
  const r = portefeuille,
    m = r.mg[r.mg.length - 1],
    df = r.g - m,
    k = mesurerRisque(r),
    n0 = Object.keys(r.h).length;
  $('rval').textContent = formatEntier(r.v) + ' ' + symboleDevise;
  $('rperf').innerHTML =
    `<span class="${classeSigne(r.g)}">${montantSigne(r.g)} depuis le ${formatDate(r.T[0].d)}</span>${r.pk ? ` · ${formatPourcent(r.g / r.pk)} de l’argent investi` : ''}<br>Cours ${seanceProvisoire() ? 'provisoires ' : ''}du ${formatDate(joursReels[nbReelles - 1])}`;
  {
    const z = valeursTaux[valeursTaux.length - 1],
      p = {};
    for (const t in r.h) {
      const m = societes[indexSociete[t]].m;
      p[m] = (p[m] || 0) + r.h[t].q * coursDe(t);
    }
    const a = ((p.ma || 0) / (r.v || 1)) * 100;
    $('rtx').innerHTML =
      (marchePortefeuille === 'all' && r.v
        ? `<div class="pm"><i style="flex:${a || 0.01};background:#2962ff"></i><i style="flex:${100 - a || 0.01};background:#22ab94"></i></div>Casablanca ${formatEntier(p.ma || 0)} ${symboleDevise} (${formatEntier(a)} %) · USA ${formatEntier(p.us || 0)} ${symboleDevise} (${formatEntier(100 - a)} %)<br>`
        : '') +
      (z && (marchePortefeuille !== 'ma' || deviseAffichee !== 'MAD')
        ? `Taux du ${formatDate(joursTaux[joursTaux.length - 1])} : 1 $ = ${formatDecimal(z.MAD)} DH · 1 € = ${formatDecimal(z.MAD / z.EUR)} DH`
        : '');
  }
  $('rsum').innerHTML = [
    [
      'Encore en cours',
      montantSigne(r.lat),
      r.lat,
      `Sur tes positions actuelles, ${formatPourcent(r.pct)} par rapport au prix d’achat.`,
    ],
    ['Déjà encaissé', montantSigne(r.rea), r.rea, 'Sur tes ventes, frais compris.'],
    [
      'Dividendes nets',
      montantSigne(r.div),
      r.div,
      marchePortefeuille === 'ma'
        ? 'Calculés d’après les dates où tu avais les actions.'
        : 'Ceux des actions américaines ne sont pas encore comptés.',
    ],
    [
      marchePortefeuille === 'all'
        ? 'Face aux indices'
        : marchePortefeuille === 'us'
          ? 'Face au S&amp;P 500'
          : 'Face au MASI',
      montantSigne(df),
      df,
      marchePortefeuille === 'all'
        ? `Le même argent, placé dans le MASI et le S&amp;P 500 aux mêmes moments, aurait donné ${montantSigne(m)}.`
        : `Le même argent, placé et retiré du ${echapper(nomReference().slice(3))} aux mêmes moments, aurait donné ${montantSigne(m)}.`,
    ],
  ]
    .map(
      ([t, v, x, d]) =>
        `<div><span class="s">${t}</span><b class="num ${classeSigne(x)}">${v}</b><small>${d}</small></div>`,
    )
    .join('');
  dessinerSemaine(r);
  dessinerJournal(r);
  $('rwarn').hidden = !r.W.length;
  $('rwarn').innerHTML = '<b>À vérifier</b>' + r.W.map((w) => `<br>${echapper(w)}`).join('');
  dessinerDonut();
  $('trade').hidden = true;
  $('rhold').hidden = !n0;
  $('ryr').innerHTML =
    '<div class="yr s"><span>Année</span><span>Gain</span><span>Ventes</span><span>Dividendes</span></div>' +
    Object.entries(r.yr)
      .reverse()
      .map(
        ([y, z]) =>
          `<div class="yr num"><b>${y}</b><span class="${classeSigne(z.g)}">${montantSigne(z.g)}</span><span class="${z.r ? classeSigne(z.r) : 's'}">${z.r ? montantSigne(z.r) : '—'}</span><span>${z.d ? formatEntier(z.d) + ' ' + symboleDevise : '—'}</span></div>`,
      )
      .join('');
  const tax = Object.values(r.yr).reduce((a, z) => a + Math.max(0, z.r) * 0.15, 0),
    K = [
      ['Total acheté', formatEntier(r.buy) + ' ' + symboleDevise],
      ['Total vendu', formatEntier(r.sale) + ' ' + symboleDevise],
      [r.est ? 'Frais (en partie estimés)' : 'Frais', formatEntier(r.fee) + ' ' + symboleDevise],
      ...(marchePortefeuille === 'ma'
        ? [['Impôt estimé sur les ventes', formatEntier(tax) + ' ' + symboleDevise]]
        : []),
      [
        'Rendement annualisé',
        r.tri === null || Math.abs(r.tri) > 2 ? 'non significatif' : formatPourcent(r.tri),
      ],
    ];
  if (!k.ko)
    K.push(
      ['Volatilité 1 an', formatDecimal(k.vol * 100) + ' %'],
      ...(marchePortefeuille === 'all'
        ? []
        : [
            [
              'Bêta face au ' + echapper(nomReference().slice(3)),
              formatDecimal(k.be).replace('-', '−'),
            ],
          ]),
      ['VaR 95 % sur 1 jour', formatEntier(k.va) + ' ' + symboleDevise],
      ['Expected shortfall 95 % sur 1 jour', formatEntier(k.es) + ' ' + symboleDevise],
    );
  K.push(['Pire baisse', formatDecimal(Math.abs(k.dd) * 100) + ' %']);
  const ch0 = valeursTaux.length ? effetDuChange(r) : null;
  if (ch0 !== null)
    K.push([
      'Dont effet du change',
      `<span class="${classeSigne(ch0)}">${montantSigne(ch0)}</span>`,
    ]);
  $('rdet').innerHTML = K.map(([a, b]) => `<dt>${a}</dt><dd class="num">${b}</dd>`).join('');
  {
    const n = r.T.length;
    $('ropm').hidden = n <= 6;
    $('ropm').textContent = toutesOperations ? 'Voir moins' : `Voir les ${n} opérations`;
  }
  $('rops').innerHTML = [...r.T]
    .reverse()
    .slice(0, toutesOperations || r.T.length <= 6 ? 1e9 : 5)
    .map(
      (o) =>
        `<div class="op"><div><b>${o.s === 'A' ? 'Achat' : 'Vente'} ${echapper(societes[indexSociete[o.t]].n)}</b><small>${marchePortefeuille === 'all' ? (o.m === 'us' ? 'USA · ' : 'Casablanca · ') : ''}${formatDateCourte(o.d)} · ${o.q0.toLocaleString('fr-FR')} × ${formatDecimal(o.p0)} ${SYMBOLES[DEVISE_DU_MARCHE[o.m]]}${o.sp ? ` (${o.q.toLocaleString('fr-FR')} actions après division)` : ''} · frais ${DEVISE_DU_MARCHE[o.m] === deviseAffichee ? formatEntier(o.fr) : formatDecimal(o.fr)} ${symboleDevise}${o.est ? ' estimés' : ''}</small>${o.n ? `<small>« ${echapper(o.n)} »</small>` : ''}</div><span class="num">${formatEntier(o.q * o.p)} ${symboleDevise}</span><button data-ed="${o.i}">Modifier</button></div>`,
    )
    .join('');
}
function actualiserPortefeuille() {
  chargerSiBesoin();
  activerPortefeuille(false);
  activerPortefeuille(true);
  afficherPortefeuille();
  if (portefeuille) dessinerGraphique();
}
function garderOperations() {
  operationsModifieesLe = Date.now();
  const j = JSON.stringify(operations);
  try {
    localStorage.setItem('bvc-reel', JSON.stringify({ ts: operationsModifieesLe, json: j }));
  } catch {}
  if (operationsCompte)
    operationsCompte.set({ ts: operationsModifieesLe, json: j }).catch(() => {
      $('rmsg').textContent =
        'Sauvegarde en ligne impossible pour le moment. Tes opérations restent dans ce navigateur.';
    });
  actualiserPortefeuille();
}
const operationsValides = (a) =>
  Array.isArray(a)
    ? a
        .filter(
          (o) =>
            o &&
            (marcheDe(o) === 'us'
              ? marchesCharges.us
                ? marchesCharges.us.ix[o.t] !== undefined
                : /^[A-Z.\-]{1,7}$/.test(o.t)
              : marchesCharges.ma.ix[o.t] !== undefined) &&
            (o.s === 'A' || o.s === 'V') &&
            /^\d{4}-\d\d-\d\d$/.test(o.d) &&
            o.q > 0 &&
            o.p > 0,
        )
        .map((o) => ({
          d: o.d,
          s: o.s,
          t: o.t,
          q: +o.q,
          p: +o.p,
          f: o.f == null || !(o.f >= 0) ? null : +o.f,
          ...(marcheDe(o) === 'us' ? { m: 'us' } : {}),
          ...(typeof o.n === 'string' && o.n.trim() ? { n: o.n.trim().slice(0, 300) } : {}),
        }))
    : [];
async function chargerOperations(db, id) {
  try {
    const g = JSON.parse(localStorage.getItem('bvc-reel'));
    if (g) {
      operations = operationsValides(JSON.parse(g.json));
      operationsModifieesLe = +g.ts || 0;
    }
  } catch {}
  if (!db) return;
  try {
    const d = db.doc('data/users/' + id + '/reel'),
      s = await d.get();
    if (!s.exists && s.metadata?.fromCache) return;
    if (s.exists) {
      const g = s.data();
      if (+g.ts > operationsModifieesLe) {
        operations = operationsValides(JSON.parse(g.json));
        operationsModifieesLe = +g.ts;
      }
    }
    operationsCompte = d;
  } catch {}
}

// ===== 09-operations.js =====
// Saisie des opérations et lecture d’un tableau

// Saisie d'une opération
async function choisirBourseOperation(t) {
  const m = $('o-m').value,
    u = m === 'us' ? '$' : 'DH';
  $('o-pl').textContent = 'Prix par action, en ' + u;
  $('o-fl').textContent = `Frais, en ${u} (vide : estimés à ${m === 'us' ? '0,25' : '0,99'} %)`;
  if (!marchesCharges[m]) {
    $('o-t').innerHTML = '<option value="">Chargement…</option>';
    try {
      await chargerUSA();
    } catch {
      $('o-t').innerHTML = '<option value="">Chargement impossible</option>';
      return;
    }
    if ($('o-m').value !== m) return;
  }
  $('o-t').innerHTML = [...marchesCharges[m].S]
    .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
    .map(
      (x) =>
        `<option value="${echapper(x.t)}">${echapper(x.n)}${m === 'us' ? ` (${echapper(x.t)})` : ''}</option>`,
    )
    .join('');
  $('o-t').value = marchesCharges[m].ix[t] !== undefined ? t : m === 'us' ? 'NOVA' : 'ARG';
}
$('o-m').onchange = () => choisirBourseOperation('');
// Efface le message d'erreur et la demande de confirmation
function oublierAvis() {
  $('o-e').textContent = '';
  suppressionDemandee = false;
  $('o-del').textContent = 'Supprimer cette opération';
}
let suppressionDemandee = false;
$('opf').oninput = oublierAvis;
function ouvrirOperation(i) {
  operationModifiee = i;
  const o = i === null ? { d: '', s: 'A', t: 'ARG', q: '', p: '', f: null } : operations[i];
  $('opt').textContent = i === null ? 'Nouvelle opération' : 'Modifier l’opération';
  $('o-m').value = i === null ? (marchePortefeuille === 'us' ? 'us' : 'ma') : marcheDe(o);
  choisirBourseOperation(o.t);
  $('o-s').value = o.s;
  $('o-d').max = aujourdhui();
  $('o-d').value = o.d;
  $('o-q').value = o.q;
  $('o-p').value = o.p;
  $('o-f').value = o.f ?? '';
  $('o-n').value = o.n || '';
  $('o-del').hidden = i === null;
  oublierAvis();
  $('opd').showModal();
}
$('opf').onsubmit = (e) => {
  e.preventDefault();
  const f = $('o-f').value,
    o = {
      d: $('o-d').value,
      s: $('o-s').value,
      t: $('o-t').value,
      q: +$('o-q').value,
      p: +$('o-p').value,
      f: f === '' ? null : +f,
      m: $('o-m').value,
      n: $('o-n').value,
    };
  oublierAvis();
  const o1 = operationsValides([o])[0],
    erreur = erreurOperation(o) || (o1 ? '' : 'Cette opération est incomplète. Vérifie chaque case.');
  if (erreur) {
    $('o-e').textContent = erreur;
    return;
  }
  operationModifiee === null ? operations.push(o1) : (operations[operationModifiee] = o1);
  if (marchePortefeuille !== 'all' && marchePortefeuille !== marcheDe(o1)) {
    marchePortefeuille = marcheDe(o1);
    afficherChoixMarche();
  }
  $('opd').close();
  garderOperations();
};
$('o-no').onclick = () => $('opd').close();
// Deux clics pour supprimer : le premier demande confirmation. Un double-clic rapide ne compte pas
$('o-del').onclick = (e) => {
  if (e.detail > 1) return;
  if (!suppressionDemandee) {
    suppressionDemandee = true;
    $('o-del').textContent = 'Oui, supprimer définitivement';
    $('o-e').textContent = 'Supprimer cette opération ? Tu ne pourras pas revenir en arrière.';
    return;
  }
  operations.splice(operationModifiee, 1);
  $('opd').close();
  garderOperations();
};
let toutesOperations = false;
$('ropm').onclick = () => {
  toutesOperations = !toutesOperations;
  afficherPortefeuille();
};
$('rops').onclick = (e) => {
  const b = e.target.closest('[data-ed]');
  if (b) ouvrirOperation(+b.dataset.ed);
};
for (const b of document.querySelectorAll('[data-op]'))
  b.onclick = () => (b.dataset.op === 'photo' ? ouvrirLecture() : ouvrirOperation(null));
$('rg-g').onclick = () => {
  vueReelle = 'g';
  dessinerGraphique();
};
$('rg-v').onclick = () => {
  vueReelle = 'v';
  dessinerGraphique();
};
// Lecture d'un tableau (Excel, CSV) sans IA
const simplifier = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const AUTRES_NOMS = [
  ['argane', 'ARG'],
  ['telecomatlas', 'TEL'],
  ['ciments', 'CIM'],
];
// Retrouve une société à partir d'un nom écrit à la main
function reconnaitreSociete(x, d) {
  const z = simplifier(x);
  if (!z) return null;
  if (estUSA) {
    const e = societes.find((s) => simplifier(s.t) === z || simplifier(s.n) === z);
    if (e) return e.t;
    if (z.length < 4) return null;
    const c = societes.filter(
      (s) =>
        simplifier(s.n).startsWith(z) ||
        (z.startsWith(simplifier(s.n)) && simplifier(s.n).length > 3),
    );
    if (c.length) return c.sort((a, b) => a.n.length - b.n.length)[0].t;
    return null;
  }

  const e = societes.find((s) => simplifier(s.t) === z || simplifier(s.n) === z);
  if (e) return e.t;
  const a = AUTRES_NOMS.find(([k]) => (k.length < 4 ? z === k : z.includes(k)));
  if (a) return a[1];
  const c = societes.filter(
    (s) => z.length > 3 && (simplifier(s.n).includes(z) || z.includes(simplifier(s.n))),
  );
  if (c.length === 1) return c[0].t;
  // Tolère une ou deux fautes de frappe, s'il n'y a qu'une société proche
  if (z.length < 6) return null;
  const D = societes
    .map((s) => [s.t, distanceLevenshtein(z, simplifier(s.n))])
    .sort((a, b) => a[1] - b[1]);
  return D[0][1] <= 2 && D[1][1] > D[0][1] + 1 ? D[0][0] : null;
}
// Nombre de lettres à changer pour passer d'un mot à l'autre
function distanceLevenshtein(a, b) {
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++)
      q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = q;
  }
  return p[b.length];
}
// « 1.234 » et « 1,234,567 » : des groupes de trois chiffres sont des milliers.
// « 1,234 » vaut 1,234 en français ; avec anglais = true, le point est la virgule des décimales et « 1,234 » vaut 1 234
const lireNombre = (x, anglais = false) => {
  let s = String(x ?? '').replace(/[^\d,.\-]/g, '');
  const points = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.split('.').length - 1 : 0,
    virgules = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.split(',').length - 1 : 0;
  if (points > 1 || virgules > 1 || (anglais ? virgules : points)) return +s.replace(/[.,]/g, '');
  if (s.includes(',') && s.includes('.'))
    s =
      s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return s === '' ? NaN : +s;
};
// Dans Excel, 322.125 est toujours un nombre à virgule : le zéro ajouté évite de le lire comme 322 125
const nombreExcel = (v) => String(v).replace(/\.\d{3}$/, (d) => d + '0');
function lireDate(x) {
  let m = String(x)
    .trim()
    .match(/^(\d{4})-(\d\d?)-(\d\d?)/);
  if (!m) {
    const z = String(x)
      .trim()
      .match(/^(\d\d?)[\/.\-](\d\d?)[\/.\-](\d{2,4})/);
    if (!z) return null;
    m = [0, z[3].length === 2 ? '20' + z[3] : z[3], z[2], z[1]];
  }
  const r = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`,
    d = new Date(r);
  return isNaN(d) || d.toISOString().slice(0, 10) !== r || r > aujourdhui() || r < '1990'
    ? null
    : r;
}
// Dit en clair ce qui empêche d'enregistrer une opération, ou renvoie '' si tout va bien
function erreurOperation(o) {
  if (!o.t)
    return 'Aucune société choisie : la liste n’est pas encore chargée. Attends un instant, ou choisis de nouveau la bourse.';
  if (!lireDate(o.d)) return 'Cette date n’existe pas, ou elle est dans le futur.';
  if (!(o.q > 0)) return 'La quantité doit être plus grande que zéro.';
  if (!(o.p > 0)) return 'Le prix doit être plus grand que zéro.';
  if (o.f !== null && !(o.f >= 0)) return 'Les frais ne peuvent pas être négatifs.';
  return '';
}
const COLONNES = {
  d: /^date/,
  s: /^(sens|type|operation|achatvente|nature|ordre)/,
  t: /^(societe|valeur$|titre$|action$|ticker|libelle|nom|instrument|code|symbole|entreprise)/,
  q: /^(quantite|qte|nombre|nb|qt)/,
  p: /^(prix|cours|pu|px|pru|cmp)/,
  f: /^(frais|commission)/,
};
// Coupe une ligne de CSV. Un séparateur placé entre guillemets fait partie du texte
function couperLigne(l, separateur) {
  const cases = [''];
  let guillemets = false;
  for (const x of l)
    if (x === '"') guillemets = !guillemets;
    else if (x === separateur && !guillemets) cases.push('');
    else cases[cases.length - 1] += x;
  return cases;
}
// Trouve quelle colonne contient la date, la société… Renvoie null si la ligne n'est pas un titre de tableau
function lireTitres(cases) {
  const m = {};
  cases.map(simplifier).forEach((x, j) => {
    for (const k in COLONNES)
      if (m[k] === undefined && COLONNES[k].test(x)) {
        m[k] = j;
        break;
      }
  });
  return m.t !== undefined && (m.q !== undefined || m.p !== undefined) ? m : null;
}
function lireTableau(txt) {
  const lignes = txt.split(/\r?\n/).filter((l) => l.trim()),
    // La virgule ne sépare les colonnes que si la ligne de titres le montre
    parVirgules =
      !/[\t;]/.test(txt) && lignes.some((l) => l.includes(',') && lireTitres(couperLigne(l, ','))),
    R = lignes.map((l) =>
      l.includes('\t') ? l.split('\t') : couperLigne(l, parVirgules ? ',' : ';'),
    ),
    // Un nombre comme « 420.85 » montre que le point sert aux décimales dans tout le fichier
    anglais = R.some((c) => c.some((x) => /^\s*\d+\.(\d{1,2}|\d{4,})\s*$/.test(x))) || parVirgules;
  let map = { d: 0, s: 1, t: 2, q: 3, p: 4, f: 5 },
    largeur = Infinity,
    out = [];
  R.forEach((c, i) => {
    const titres = lireTitres(c);
    if (titres) {
      map = titres;
      if (parVirgules) largeur = c.length;
      return;
    }
    // Trop de colonnes : une virgule de décimales a coupé un nombre. On laisse les chiffres à compléter
    const decale = c.slice(largeur).some((x) => x.trim()),
      g = (k) =>
        map[k] === undefined || (decale && 'qpf'.includes(k)) ? '' : (c[map[k]] ?? '').trim(),
      d = lireDate(g('d')),
      t = reconnaitreSociete(g('t'), d || ''),
      q = lireNombre(g('q'), anglais),
      p = lireNombre(g('p'), anglais),
      f = lireNombre(g('f'), anglais),
      er = [];
    if (!d) er.push('date');
    if (!t) er.push('société');
    if (!(Math.abs(q) > 0)) er.push('quantité');
    if (!(p > 0)) er.push('prix');
    out.push({
      l: i + 1,
      raw: c.join(' · '),
      er,
      o: {
        d,
        // « Souscription » commence par s, mais c'est un achat
        s: /^(v|s$|sel|sold|sortie|cession)/.test(simplifier(g('s'))) || q < 0 ? 'V' : 'A',
        t,
        q: Math.abs(q),
        p,
        f: f >= 0 ? f : null,
      },
    });
  });
  return out;
}

// ===== 10-marches-devises.js =====
// Deux bourses, taux de change et portefeuille combiné

// Chaque marché garde ses données et sa partie dans CX ; SETC les met en place, les autres fonctions n'ont pas à le savoir
const marchesCharges = {},
  SYMBOLES = { MAD: 'DH', USD: '$', EUR: '€' },
  DEVISE_DU_MARCHE = { ma: 'MAD', us: 'USD' },
  FENETRES_MAROC = new Set(['nouv', 'chif', 'pub', 'soc', 'act', 'div']);
// Photo de toutes les données du marché actif. À gauche les clés courtes, à droite les variables
const photoMarche = () => ({
  S: societes,
  ix: indexSociete,
  DAYS: joursReels,
  P: cours,
  M: indiceMarche,
  L: nbReelles,
  DEAD: titreRadie,
  GAP: trousDeDonnees,
  DV: dividendesReels,
  REP: dividendesFuturs,
  SM: volMarche,
  N2: indice2Brut,
  XP: indice1,
  X2: indice2,
  HL: extremesIndices,
  I0: debutIndices,
  B2: betaIndice2,
  V2: volIndice2,
  YD: rendementDividendes,
  OH: bougiesReelles,
  LR: nbSeancesFichier,
  XS: seancesRecues,
  SPLIT: divisions,
  FEE: tauxFrais,
  KEY: cleSauvegarde,
  IDX: INDICES,
  BN: nomsIndices,
  SL: reglagesGraphiques,
  CU: symboleDevise,
  US: estUSA,
  store: sauvegardeCompte,
  sel: titreChoisi,
  st: partie,
  B: bilanPartie,
  rnd: alea,
  rn2: aleaIndice2,
});
// L'inverse : remet en place les données d'un marché
function activerMarche(o) {
  ({
    S: societes,
    ix: indexSociete,
    DAYS: joursReels,
    P: cours,
    M: indiceMarche,
    L: nbReelles,
    DEAD: titreRadie,
    GAP: trousDeDonnees,
    DV: dividendesReels,
    REP: dividendesFuturs,
    SM: volMarche,
    N2: indice2Brut,
    XP: indice1,
    X2: indice2,
    HL: extremesIndices,
    I0: debutIndices,
    B2: betaIndice2,
    V2: volIndice2,
    YD: rendementDividendes,
    OH: bougiesReelles,
    LR: nbSeancesFichier,
    XS: seancesRecues,
    SPLIT: divisions,
    FEE: tauxFrais,
    KEY: cleSauvegarde,
    IDX: INDICES,
    BN: nomsIndices,
    SL: reglagesGraphiques,
    CU: symboleDevise,
    US: estUSA,
    store: sauvegardeCompte,
    sel: titreChoisi,
    st: partie,
    B: bilanPartie,
    rnd: alea,
    rn2: aleaIndice2,
  } = o);
}
// Exécute f avec les données du marché m, puis revient au marché d'avant
const dansMarche = (m, f) => {
  const c = photoMarche();
  activerMarche(marchesCharges[m]);
  try {
    return f();
  } finally {
    activerMarche(c);
  }
};
const marcheDe = (o) => (o.m === 'us' ? 'us' : 'ma'),
  cleTitre = (m, t) => (m === 'us' ? 'US:' : '') + t,
  titreCourt = (t) => String(t).replace(/^US:/, ''),
  texteFrais = () => formatDecimal(tauxFrais * 100) + ' %';
let marcheActif = 'ma',
  marchePortefeuille = 'ma',
  deviseAffichee = 'MAD',
  baseCompte = null,
  chargementUSA = null,
  seancesUSA = [],
  nbSeancesFichierUSA = 0,
  ajustementsUSA = {},
  joursTaux = [],
  valeursTaux = [],
  chargementTaux = null,
  attentePortefeuille = '';
try {
  const a = localStorage.getItem('bvc-rm'),
    b = localStorage.getItem('bvc-cu');
  if (['ma', 'us', 'all'].includes(a)) marchePortefeuille = a;
  if (SYMBOLES[b]) deviseAffichee = b;
} catch {}
const lireFichier = async (u) => {
    const r = await fetch(u);
    if (!r.ok) throw 0;
    return r.text();
  },
  lireDocuments = async (c) => {
    if (!baseCompte) return [];
    try {
      const s = await avecDelai(baseCompte.db.collection(c).get(), 8000);
      return s.docs.map((x) => JSON.parse(JSON.stringify(x.data())));
    } catch {
      return [];
    }
  };
// Taux de change : combien vaut 1 dollar, jour par jour
const chargerTaux = () =>
  (chargementTaux ??= (async () => {
    const t = await lireFichier('taux.csv');
    for (const l of t.trim().split('\n').slice(1)) {
      const [d, m, e] = l.split(',');
      joursTaux.push(d);
      valeursTaux.push({ USD: 1, MAD: +m, EUR: +e });
    }
    for (const x of (await lireDocuments('taux'))
      .filter((x) => /^\d{4}-\d\d-\d\d$/.test(x?.d))
      .sort((a, b) => (a.d < b.d ? -1 : 1))) {
      const z = valeursTaux[valeursTaux.length - 1];
      if (
        x.d > joursTaux[joursTaux.length - 1] &&
        x.d <= aujourdhui() &&
        Math.abs(x.mad / z.MAD - 1) < 0.1 &&
        Math.abs(x.eur / z.EUR - 1) < 0.1
      ) {
        joursTaux.push(x.d);
        valeursTaux.push({ USD: 1, MAD: +x.mad, EUR: +x.eur });
      }
    }
  })().catch((e) => {
    chargementTaux = null;
    joursTaux = [];
    valeursTaux = [];
    throw e;
  }));
// Dernier taux connu à cette date, trouvé par recherche dichotomique
function tauxDuJour(d) {
  let a = 0,
    b = joursTaux.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    joursTaux[m] <= d ? (a = m) : (b = m - 1);
  }
  return valeursTaux[a];
}
const tauxDeChange = (a, b, d) => {
  if (a === b) return 1;
  const r = tauxDuJour(d);
  return r[b] / r[a];
};
const equivalents = (p, a) =>
  valeursTaux.length
    ? Object.keys(SYMBOLES)
        .filter((k) => k !== a)
        .map((k) => formatDecimal(p * tauxDeChange(a, k, '9999')) + ' ' + SYMBOLES[k])
        .join(' · ')
    : '';
// Données américaines, chargées la première fois qu'on en a besoin
const chargerUSA = () =>
  (chargementUSA ??= (async () => {
    const [a, b, c] = await Promise.all(
      ['us_cours.csv', 'us_societes.csv', 'us_indices.csv'].map(lireFichier),
    );
    const X = await lireDocuments('us');
    let g = null,
      sto = null;
    const K = 'bvc-sim-us';
    const keep = photoMarche();
    activerMarche({
      S: [],
      ix: {},
      DAYS: [],
      P: [],
      M: [],
      L: 0,
      DEAD: null,
      GAP: new Set(),
      DV: {},
      REP: {},
      SM: 0,
      N2: [],
      XP: [],
      X2: [],
      HL: [],
      I0: 0,
      B2: 1,
      V2: 0,
      YD: [0, 0],
      OH: {},
      LR: Infinity,
      XS: [],
      SPLIT: {},
      FEE: 0.0025,
      KEY: K,
      IDX: { '#': 'S&P 500 (fonds SPY)', '%': 'Nasdaq 100 (fonds QQQ)' },
      BN: ['S&P 500', 'Nasdaq 100'],
      SL: { p: { sym: '@', tf: 'D', kd: 'c' }, e: { sym: 'NOVA', tf: 'D', kd: 'c' } },
      CU: '$',
      US: true,
      store: null,
      sel: 'NOVA',
      st: null,
      B: null,
      rnd: null,
      rn2: null,
    });
    let C;
    try {
      chargerDonnees(a, b, 'x\n', c);
      nbSeancesFichierUSA = nbReelles;
      ajouterSeancesUSA(X);
      const z = lireLocal('bvc-graph-us');
      for (const k of ['p', 'e']) {
        if ('DWMY'.includes(z[k]?.tf || '-')) reglagesGraphiques[k].tf = z[k].tf;
        if ('cl'.includes(z[k]?.kd || '-')) reglagesGraphiques[k].kd = z[k].kd;
      }
      if (indexSociete[z.e?.sym] !== undefined || INDICES[z.e?.sym])
        reglagesGraphiques.e.sym = z.e.sym;
      C = photoMarche();
    } finally {
      activerMarche(keep);
    }
    marchesCharges.us = C;
    const lire = (o) =>
      dansMarche('us', () => {
        const z = recalerPartie(o);
        return partieValide(z) ? z : null;
      });
    try {
      g = lire(JSON.parse(localStorage.getItem(K)));
    } catch {}
    if (baseCompte)
      try {
        const d = baseCompte.db.doc('data/users/' + baseCompte.id + '/portefeuille-us'),
          s = await avecDelai(d.get(), 8000);
        if (!(!s.exists && s.metadata?.fromCache)) {
          sto = d;
          if (s.exists) g = lire(JSON.parse(JSON.stringify(s.data()))) || g;
        }
      } catch {}
    const c2 = photoMarche();
    activerMarche(marchesCharges.us);
    try {
      partie = g || nouvellePartie(seanceApres('2024-01-02'), 10000);
      construireFutur();
      bilanPartie = rejouerOrdres();
      sauvegardeCompte = sto;
      marchesCharges.us = photoMarche();
    } finally {
      activerMarche(c2);
    }
  })().catch((e) => {
    chargementUSA = null;
    delete marchesCharges.us;
    throw e;
  }));
// Séances reçues : « ouverture,haut,bas,clôture,volume,clôture précédente ». Une clôture précédente différente de la nôtre révèle une division d'actions
function ajouterSeancesUSA(X) {
  for (const x of X.filter(
    (x) => /^\d{4}-\d\d-\d\d$/.test(x?.d) && x.c && typeof x.c === 'object',
  ).sort((a, b) => (a.d < b.d ? -1 : 1))) {
    if (
      x.d <= joursReels[nbReelles - 1] ||
      x.d > aujourdhui() ||
      Object.keys(x.c).length < societes.length * 0.8
    )
      continue;
    const last = cours[nbReelles - 1],
      row = [...last],
      E = {};
    for (const t in x.c) {
      const i = indexSociete[t];
      if (i === undefined) continue;
      const [o, h, l, c, v, q] = String(x.c[t]).split(',').map(Number);
      if (!(c > 0 && q > 0) || c / q > 2.5 || c / q < 0.4) continue;
      if (last[i]) {
        const r = q / last[i];
        if (Math.abs(r - 1) > 0.02) {
          for (let d = 0; d < nbReelles; d++) if (cours[d][i]) cours[d][i] *= r;
          ajustementsUSA[t] = (ajustementsUSA[t] || 1) * r;
          for (const y of seancesUSA)
            if (y.E[t]) y.E[t] = y.E[t].map((z, j) => (j < 3 ? z * r : z));
          divisions[t] = [x.d, 1 / r];
        }
      }
      row[i] = c;
      E[t] = [o || c, h || c, l || c, v || 0];
    }
    const nb = (a, z) =>
        Array.isArray(a) && a.every((y) => y > 0) && Math.abs(a[0] / z - 1) < 0.25 ? a : [z, z, z],
      a = nb(x.spy, indice1[nbReelles - 1]),
      b = nb(x.qqq, indice2[nbReelles - 1]);
    joursReels.push(x.d);
    cours.push(row);
    indiceMarche.push(a[0]);
    indice1.push(a[0]);
    indice2.push(b[0]);
    indice2Brut.push(b[0]);
    extremesIndices.push([...a, ...b, b[0]]);
    seancesUSA.push({ E });
    nbReelles = joursReels.length;
  }
}
const chargementBougiesUSA = {};
function chargerBougiesUSA(t) {
  const n = Math.floor(indexSociete[t] / 10),
    C = bougiesReelles;
  chargementBougiesUSA[n] ??= lireFichier(`us/b${n}.txt`)
    .then((z) => {
      for (const l of z.split('\n')) {
        const [k, s, v] = l.split('|'),
          r = v.split(';'),
          a = ajustementsUSA[k];
        if (a)
          for (let i = 0; i < r.length; i++)
            r[i] = r[i]
              .split(',')
              .map((y, j) => (j < 3 && y ? String(y * a) : y))
              .join(',');
        seancesUSA.forEach((x, i) => {
          if (x.E[k]) r[nbSeancesFichierUSA + i - s] = x.E[k].join(',');
        });
        C[k] = { s: +s, r };
      }
      if ((estUSA && estMarche()) || (estUSA && ongletActif !== 'real')) dessinerGraphique();
    })
    .catch(() => {
      delete chargementBougiesUSA[n];
    });
}
// Bouton Casablanca / USA
function afficherChoixMarche() {
  const r = ongletActif === 'real',
    v = r ? marchePortefeuille : marcheActif;
  for (const b of $('mks').children) {
    b.setAttribute('aria-pressed', b.dataset.mk === v);
    b.hidden = b.dataset.mk === 'all' && !r;
  }
  $('mks').hidden = ongletActif === 'info';
  for (const b of $('cus').children)
    b.setAttribute('aria-pressed', b.dataset.cu === deviseAffichee);
}
function remplirMenus() {
  $('sec').innerHTML =
    '<option value="">Tous les secteurs</option>' +
    [...new Set(societes.map((s) => s.s))]
      .sort((a, b) => a.localeCompare(b, 'fr'))
      .map((s) => `<option>${echapper(s)}</option>`)
      .join('');
  $('sym').innerHTML =
    `<option value="@">Ma simulation</option><option value="#">${echapper(INDICES['#'])}</option><option value="%">${echapper(INDICES['%'])}</option><optgroup label="Sociétés">` +
    [...societes]
      .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
      .map((x) => `<option value="${echapper(x.t)}">${echapper(x.n)}</option>`)
      .join('') +
    '</optgroup>';
  $('start').min = joursReels[0];
  $('start').max = joursReels[nbReelles - 1];
  $('now').textContent = 'Aller au ' + formatDate(joursReels[nbReelles - 1]);
  $('c1').textContent = nomsIndices[0];
  $('c2').textContent = nomsIndices[1];
  $('c1').title = 'Comparer au ' + nomsIndices[0];
  $('c2').title = 'Comparer au ' + nomsIndices[1];
  $('capl').textContent = 'Montant de départ, en ' + (estUSA ? 'dollars' : 'dirhams');
  $('simt').textContent = estUSA
    ? 'Simulation USA avec de l’argent fictif'
    : 'Simulation avec de l’argent fictif';
}
async function changerMarche(k) {
  if (k === marcheActif || !pret || ongletActif === 'real') return;
  if (k === 'us' && !marchesCharges.us) {
    dire('Chargement de la bourse américaine…');
    for (const b of $('mks').children) b.disabled = true;
    try {
      await chargerUSA();
      chargerTaux()
        .then(() => estUSA && dessinerFenetres())
        .catch(() => {});
    } catch {
      dire('Impossible de charger la bourse américaine. Vérifie ta connexion et réessaie.');
      return;
    } finally {
      for (const b of $('mks').children) b.disabled = false;
    }
    if (ongletActif === 'real') return;
  }
  const s = estMarche() ? 'e' : 'p';
  Object.assign(reglagesGraphiques[s], { sym: symbole, tf: periode, kd: typeGraphique });
  marchesCharges[marcheActif] = photoMarche();
  marcheActif = k;
  activerMarche(marchesCharges[k]);
  ({ sym: symbole, tf: periode, kd: typeGraphique } = reglagesGraphiques[s]);
  dessinChoisi = null;
  brouillon = null;
  partChoisie = null;
  cleGraphique = '';
  $('q').value = $('wq').value = '';
  remplirMenus();
  bilanPartie = rejouerOrdres();
  placerFenetres();
  afficherChoixMarche();
  afficherSimulation();
  dessinerBarreOutils();
  dire(
    estMarche()
      ? ''
      : estUSA
        ? 'Partie américaine, en dollars. Ta partie de Casablanca t’attend, inchangée.'
        : '',
  );
  try {
    localStorage.setItem('bvc-mk', k);
  } catch {}
  setTimeout(() => {
    cleGraphique = '';
    dessinerGraphique();
  }, 60);
}
$('mks').onclick = (e) => {
  const k = e.target.closest('[data-mk]')?.dataset.mk;
  if (!k) return;
  if (ongletActif === 'real') {
    marchePortefeuille = k;
    try {
      localStorage.setItem('bvc-rm', k);
    } catch {}
    partChoisie = null;
    afficherChoixMarche();
    if (pret) actualiserPortefeuille();
  } else changerMarche(k);
};
$('cus').onclick = (e) => {
  const k = e.target.closest('[data-cu]')?.dataset.cu;
  if (!k) return;
  deviseAffichee = k;
  try {
    localStorage.setItem('bvc-cu', k);
  } catch {}
  afficherChoixMarche();
  if (pret) actualiserPortefeuille();
};

// ---------- Vue du vrai portefeuille : un marché ou les deux, dans la devise choisie ----------
// Chaque achat est converti au taux de son jour, chaque valeur au taux du jour : le gain contient donc l'effet du change
function vuePortefeuille(r, q) {
  const ms = r === 'all' ? ['ma', 'us'] : [r],
    T = [];
  for (const m of ms) {
    const C = marchesCharges[m];
    if (!C) continue;
    const a = operations
      .map((o, i) => ({ ...o, i }))
      .filter((o) => marcheDe(o) === m && C.ix[o.t] !== undefined);
    if (a.length)
      dansMarche(m, () => {
        for (const o of a)
          T.push({
            ...convertirOperation(o),
            m,
            p0: o.p,
            q0: o.q,
            day: joursReels[seanceApres(o.d)],
          });
      });
  }
  if (!T.length) return null;
  const um = ms.filter((m) => T.some((o) => o.m === m)),
    D =
      um.length > 1
        ? [
            ...new Set(um.flatMap((m) => marchesCharges[m].DAYS.slice(0, marchesCharges[m].L))),
          ].sort()
        : marchesCharges[um[0]].DAYS.slice(0, marchesCharges[um[0]].L),
    at = new Map(D.map((d, i) => [d, i])),
    n = D.length;
  const S2 = [],
    x2 = {},
    src = [];
  for (const o of T) {
    const k = cleTitre(o.m, o.t);
    if (x2[k] === undefined) {
      const s = marchesCharges[o.m].S[marchesCharges[o.m].ix[o.t]];
      x2[k] = S2.length;
      S2.push({ ...s, t: k, m: o.m });
      src.push([o.m, marchesCharges[o.m].ix[o.t]]);
    }
  }
  const pt = {},
    MM = {},
    DV2 = {},
    P2 = [],
    G2 = new Set();
  for (const m of um) {
    pt[m] = -1;
    MM[m] = [];
  }
  for (let j = 0; j < n; j++) {
    const f = {},
      qd = j === n - 1 ? '9999' : D[j];
    for (const m of um) {
      const C = marchesCharges[m];
      while (pt[m] + 1 < C.L && C.DAYS[pt[m] + 1] <= D[j]) pt[m]++;
      f[m] = tauxDeChange(DEVISE_DU_MARCHE[m], q, qd);
      const z = pt[m] < 0 ? null : (m === 'ma' ? C.M : C.XP)[pt[m]];
      MM[m][j] = z === null ? null : z * f[m];
      if (m === 'ma' && pt[m] >= 0 && C.DAYS[pt[m]] === D[j]) {
        for (const [t, a, tx] of C.DV[pt[m]] || [])
          if (x2[t] !== undefined) (DV2[j] ??= []).push([t, a * f[m], tx]);
        if (C.GAP.has(pt[m])) G2.add(j);
      }
    }
    P2.push(
      src.map(([m, i]) => {
        const p = pt[m] < 0 ? null : marchesCharges[m].P[pt[m]][i];
        return p ? p * f[m] : null;
      }),
    );
  }
  for (const o of T) {
    const f = tauxDeChange(DEVISE_DU_MARCHE[o.m], q, o.d);
    o.t = cleTitre(o.m, o.t);
    o.p *= f;
    o.fr *= f;
    o.k = at.get(o.day);
  }
  const c = photoMarche(),
    xl = um.includes('ma') ? marchesCharges.ma.XS[marchesCharges.ma.XS.length - 1] : null;
  const V = {
    ...c,
    S: S2,
    ix: x2,
    DAYS: D,
    P: P2,
    M: MM[um[0]],
    L: n,
    DEAD: null,
    GAP: G2,
    DV: DV2,
    REP: {},
    XS: xl && xl.p && xl.d === D[n - 1] ? [xl] : [],
    SPLIT: {},
    CU: SYMBOLES[q],
    US: false,
    FEE: 0,
  };
  activerMarche(V);
  let R;
  try {
    R = calculerPortefeuille(T, MM, um);
  } finally {
    activerMarche(c);
  }
  R.um = um;
  R.q = q;
  return { V, R };
}
// Part du gain qui vient seulement des taux de change
function effetDuChange(R) {
  let z = 0,
    any = false;
  for (const m of R.um)
    if (DEVISE_DU_MARCHE[m] !== R.q) {
      any = true;
      const a = vuePortefeuille(m, DEVISE_DU_MARCHE[m]);
      z += a.R.g * tauxDeChange(DEVISE_DU_MARCHE[m], R.q, '9999');
    } else z += vuePortefeuille(m, DEVISE_DU_MARCHE[m]).R.g;
  return any ? R.g - z : null;
}

// ===== 11-lecture-documents.js =====
// Lecture d’une photo, d’un PDF ou d’un fichier Excel, puis contrôle des prix

let fichiersAjoutes = [],
  lignesLues = [],
  lectureEnCours = null,
  adressesVignettes = [];
const messageLecture = (t) => ($('phs').textContent = t),
  etapeLecture = (v) => {
    for (const x of ['info', 'pick', 'wait', 'rev']) $('ph-' + x).hidden = x !== v;
  };
// Plus bas et plus haut d'une séance
function extremesSeance(t, d) {
  const c = cours[d]?.[indexSociete[t]];
  if (!c || d >= nbSeancesFichier || (estUSA && !bougiesReelles[t])) return null;
  const b = bougiesReelles[t],
    e = b && b.r[d - b.s] ? b.r[d - b.s].split(',') : [],
    o = e[0] ? +e[0] : c;
  return { h: e[1] ? +e[1] : Math.max(o, c), l: e[2] ? +e[2] : Math.min(o, c), v: +e[3] || 0 };
}
// Le prix lu est-il entre le plus bas et le plus haut du jour, avec ou sans les frais ?
const prixCompatible = (t, s, p, d) => {
  const x = extremesSeance(t, d);
  if (!x) return null;
  const n = s === 'A' ? p / (1 + tauxFrais) : p / (1 - tauxFrais),
    e = 0.0005,
    ok = (v) => v >= x.l * (1 - e) && v <= x.h * (1 + e);
  return {
    raw: ok(p),
    net: ok(n),
    v: x.v,
    gap: Math.min(Math.abs(p - x.l), Math.abs(p - x.h)) / p,
  };
};
const premiereSeance = (t) => joursReels.findIndex((_, d) => cours[d][indexSociete[t]]);
// Complète la date, juge si le prix inclut les frais, repère les doublons
function verifierLigne(o, m) {
  const r = { ...o, on: true, n: [], bad: [] };
  if (!o.t) r.bad.push('société');
  if (!(o.q > 0)) r.bad.push('quantité');
  if (!(o.p > 0)) r.bad.push('prix');
  if (o.t && o.p > 0) {
    const f0d = premiereSeance(o.t),
      adj = (d) => convertirOperation({ ...o, q: 1, d: joursReels[d], f: 0 }).p;
    if (!o.d && m) {
      const D = joursReels.map((x, i) => i).filter((i) => joursReels[i].startsWith(m)),
        C = D.map((i) => ({ i, f: prixCompatible(o.t, o.s, adj(i), i) })).filter((x) => x.f),
        Gr = C.filter((x) => x.f.raw),
        G = Gr.length ? Gr : C.filter((x) => x.f.net);
      if (G.length > 1) r.many = Gr.length ? 'raw' : 'net';
      if (G.length) {
        const b = G.reduce((a, x) => (x.f.v > a.f.v ? x : a));
        r.d = joursReels[b.i];
        r.n.push(
          G.length > 1
            ? `Jour estimé d’après le prix : ${G.length} séances possibles ce mois-là.`
            : 'Jour retrouvé d’après le prix.',
        );
      } else if (o.s === 'A' && f0d > 4 && joursReels[f0d].slice(0, 7) >= m) {
        r.d = joursReels[f0d].startsWith(m) ? joursReels[f0d] : m + '-15';
        r.n.push('Achat à l’introduction en bourse, daté de la première cotation.');
        r.ipo = true;
      } else if (C.length) {
        r.d = joursReels[C.reduce((a, x) => (x.f.gap < a.f.gap ? x : a)).i];
        r.n.push(
          'Aucun cours du mois ne correspond à ce prix : jour le plus proche choisi, à vérifier.',
        );
      }
    }
    if (!r.d) r.bad.push('date');
    if (r.d && o.f == null) {
      const k = seanceApres(r.d);
      if (
        o.s === 'A' &&
        (r.ipo ||
          r.d < joursReels[f0d] ||
          (f0d > 4 && k === f0d && !prixCompatible(o.t, o.s, o.p, k)?.raw))
      ) {
        r.f = 0;
        if (!r.ipo) r.n.push('Achat à l’introduction en bourse : aucun frais ajouté.');
      } else {
        const f = prixCompatible(o.t, o.s, convertirOperation({ ...o, q: 1, d: r.d, f: 0 }).p, k);
        if (f && f.net && !f.raw && r.many !== 'raw') {
          r.f = 0;
          r.n.push('Ce prix semble déjà inclure les frais.');
        } else if (f && f.raw && !f.net && !r.many)
          r.n.push(`Ce prix semble sans frais : estimés à ${texteFrais()}.`);
        else if (f && !f.raw && !f.net) {
          if (!r.n.some((x) => x.startsWith('Aucun cours')))
            r.n.push('Prix hors des cours de cette séance : vérifie la date ou le prix.');
        } else
          r.n.push(
            `Frais inconnus : estimés à ${texteFrais()}. Mets 0 s’ils sont déjà dans le prix.`,
          );
      }
    }
    if (
      r.d &&
      operations.some(
        (x) =>
          x.t === o.t &&
          marcheDe(x) === marcheLecture &&
          x.s === o.s &&
          Math.abs(x.q - o.q) < 1e-9 &&
          Math.abs(x.p / o.p - 1) < 0.005 &&
          (x.d === r.d || (!o.d && x.d.slice(0, 7) === m)),
      )
    ) {
      r.on = false;
      r.n.push('Déjà dans tes opérations.');
    }
  } else if (!o.d) r.bad.push('date');
  return r;
}
async function reduireImage(f) {
  const b = await createImageBitmap(f),
    k = Math.min(1, 2200 / Math.max(b.width, b.height)),
    c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k));
  c.height = Math.max(1, Math.round(b.height * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((z) => (z ? ok(z) : no(Error())), 'image/png'));
}
// Bibliothèques chargées seulement quand un fichier en a besoin
const BIBLIOTHEQUES = {
    pdf: ['pdfjs-dist@3.11.174/build/pdf.min.js', 'pdfjs-dist@3.11.174/build/pdf.worker.min.js'],
    xls: ['xlsx@0.18.5/dist/xlsx.full.min.js'],
    doc: ['mammoth@1.6.0/mammoth.browser.min.js'],
    photo: ['tesseract.js@5.1.1/dist/tesseract.min.js'],
  },
  bibliothequesChargees = {};
const chargerBibliotheque = (k) =>
  (bibliothequesChargees[k] ??= (async () => {
    for (const u of BIBLIOTHEQUES[k])
      await new Promise((ok, no) => {
        const e = document.createElement('script');
        e.src = 'https://cdn.jsdelivr.net/npm/' + u;
        e.onload = ok;
        e.onerror = () => {
          delete bibliothequesChargees[k];
          no(Error('lib'));
        };
        document.head.append(e);
      });
  })());
const placesRestantes = () => 4 - fichiersAjoutes.reduce((a, x) => a + x.im.length, 0);
// PDF : le texte de toutes les pages, et l'image des premières
async function lirePdf(f) {
  await chargerBibliotheque('pdf');
  const d = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false })
      .promise,
    im = [];
  let tx = '';
  for (let i = 1; i <= Math.min(d.numPages, 30); i++) {
    const p = await d.getPage(i),
      c = await p.getTextContent();
    let y = null,
      l = '';
    for (const t of c.items) {
      if (t.str === undefined) continue;
      if (y !== null && Math.abs(t.transform[5] - y) > 3) {
        tx += l + '\n';
        l = '';
      }
      y = t.transform[5];
      l += (l && t.str.trim() ? '\t' : '') + t.str;
    }
    tx += l + '\n';
    // Sans texte dans le PDF, c'est un document scanné : on garde l'image pour la lire comme une photo
    if (c.items.length < 5 && im.length < placesRestantes()) {
      const b = p.getViewport({ scale: 1 }),
        v = p.getViewport({ scale: Math.min(2.5, 2000 / Math.max(b.width, b.height)) }),
        k = document.createElement('canvas');
      k.width = v.width;
      k.height = v.height;
      await p.render({ canvasContext: k.getContext('2d'), viewport: v }).promise;
      im.push(
        await new Promise((ok, no) => k.toBlob((z) => (z ? ok(z) : no(Error())), 'image/png')),
      );
    }
  }
  const o = {
    im,
    tx: tx.trim(),
    n: `${d.numPages} page${d.numPages > 1 ? 's' : ''}`,
    cut: d.numPages > 30 || (tx.trim().length < 40 && d.numPages > im.length),
  };
  d.destroy();
  return o;
}
// Excel : chaque cellule en texte, avec des dates sans ambiguïté
async function lireExcel(f) {
  await chargerBibliotheque('xls');
  const w = XLSX.read(await f.arrayBuffer(), { type: 'array', cellNF: true });
  let tx = '';
  for (const n of w.SheetNames.slice(0, 8)) {
    const h = w.Sheets[n];
    if (!h['!ref']) continue;
    const g = XLSX.utils.decode_range(h['!ref']);
    if (w.SheetNames.length > 1) tx += `Feuille ${n}\n`;
    for (let y = g.s.r; y <= Math.min(g.e.r, g.s.r + 600); y++) {
      const l = [];
      for (let x = g.s.c; x <= Math.min(g.e.c, g.s.c + 30); x++) {
        const c = h[XLSX.utils.encode_cell({ r: y, c: x })];
        let v = '';
        if (c && c.v !== undefined) {
          if (c.t === 'n' && c.z && XLSX.SSF.is_date(c.z)) {
            const q = XLSX.SSF.parse_date_code(c.v);
            v = q
              ? `${q.y}-${String(q.m).padStart(2, '0')}${/d/i.test(c.z) ? '-' + String(q.d).padStart(2, '0') : ''}`
              : '';
          } else v = c.t === 'n' ? nombreExcel(c.v) : c.t === 'e' ? '' : String(c.w ?? c.v);
        }
        l.push(v.replace(/\s+/g, ' '));
      }
      if (l.some((z) => z)) tx += l.join('\t').trimEnd() + '\n';
    }
  }
  return { im: [], tx, n: 'Tableau', tab: true };
}
async function ajouterFichiers(fs) {
  messageLecture('');
  $('phgo').disabled = true;
  for (const f of fs) {
    const x = (f.name || '').toLowerCase().split('.').pop();
    if (f.size > 2e7) {
      messageLecture('Ce fichier dépasse 20 Mo.');
      continue;
    }
    try {
      let o;
      if (f.type.startsWith('image/')) {
        if (placesRestantes() < 1) {
          messageLecture('Quatre photos ou pages au maximum. Lis le reste ensuite.');
          continue;
        }
        o = { im: [await reduireImage(f)], tx: '', n: 'Photo' };
      } else if (x === 'pdf') {
        messageLecture('Ouverture du PDF…');
        o = await lirePdf(f);
        messageLecture(o.cut ? 'Ce PDF est long : seule une partie sera lue.' : '');
      } else if (x === 'xlsx' || x === 'xls') {
        messageLecture('Ouverture du tableau…');
        o = await lireExcel(f);
        messageLecture('');
      } else if (x === 'csv' || x === 'txt') {
        const b = await f.arrayBuffer();
        let t = new TextDecoder().decode(b);
        if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(b);
        o = { im: [], tx: t, n: 'Texte', tab: true };
      } else if (x === 'docx') {
        await chargerBibliotheque('doc');
        o = {
          im: [],
          tx: (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value,
          n: 'Document',
        };
      } else {
        messageLecture(
          'Format non reconnu. Choisis une photo, un PDF, un fichier Excel, CSV ou Word.',
        );
        continue;
      }
      if (!o.im.length && !o.tx.trim()) {
        messageLecture('Ce fichier semble vide.');
        continue;
      }
      fichiersAjoutes.push({ ...o, f: f.name || 'Image collée' });
    } catch (e) {
      messageLecture(
        e?.name === 'PasswordException'
          ? 'Ce PDF est protégé par un mot de passe. Fais une capture d’écran à la place.'
          : e?.message === 'lib'
            ? 'Impossible de charger le lecteur de ce format. Vérifie ta connexion et réessaie.'
            : 'Ce fichier ne peut pas être ouvert. Essaie une capture d’écran.',
      );
    }
  }
  afficherVignettes();
}
function afficherVignettes() {
  for (const u of adressesVignettes) URL.revokeObjectURL(u);
  adressesVignettes = [];
  $('pht').innerHTML = fichiersAjoutes
    .map((x, i) => {
      let h;
      if (x.n === 'Photo') {
        const u = URL.createObjectURL(x.im[0]);
        adressesVignettes.push(u);
        h = `<img src="${u}" alt="Photo ${i + 1}">`;
      } else
        h = `<div class="doc"><b>${echapper(x.f.slice(0, 60))}</b><small>${echapper(x.n)}</small></div>`;
      return `<div>${h}<button type="button" data-xi="${i}" aria-label="Retirer ${echapper(x.f.slice(0, 60))}">×</button></div>`;
    })
    .join('');
  $('phgo').disabled = !fichiersAjoutes.length;
}
let marcheLecture = 'ma';
$('ph-m').onchange = () => {
  marcheLecture = $('ph-m').value;
  if (marcheLecture === 'us')
    chargerUSA().catch(() =>
      messageLecture('Impossible de charger la bourse américaine. Réessaie.'),
    );
};
async function ouvrirLecture() {
  marcheLecture = marchePortefeuille === 'us' ? 'us' : 'ma';
  $('ph-m').value = marcheLecture;
  fichiersAjoutes = [];
  lignesLues = [];
  afficherVignettes();
  messageLecture('');
  let v = false;
  try {
    v = localStorage.getItem('bvc-avis') === '1';
  } catch {}
  $('phno').checked = v;
  etapeLecture(v ? 'pick' : 'info');
  $('phd').showModal();
}
$('phin').onclick = () => {
  try {
    $('phno').checked ? localStorage.setItem('bvc-avis', '1') : localStorage.removeItem('bvc-avis');
  } catch {}
  etapeLecture('pick');
};
$('phq').onclick = () => {
  messageLecture('');
  etapeLecture('info');
};
async function lancerLecture() {
  if (!fichiersAjoutes.length) return;
  if (marcheLecture === 'us')
    try {
      await chargerUSA();
    } catch {
      messageLecture('Impossible de charger la bourse américaine. Réessaie.');
      return;
    }
  etapeLecture('wait');
  messageLecture('');
  const barre = $('ph-wait').querySelector('progress');
  barre.removeAttribute('value');
  lectureEnCours = new AbortController();
  const a = lectureEnCours,
    images = fichiersAjoutes.flatMap((x) => x.im);
  let lu = { operations: [], positions: [], remarques: [] };
  try {
    // Un tableau bien rangé se lit colonne par colonne ; le reste passe par le lecteur de texte
    for (const x of fichiersAjoutes.filter((x) => x.tx)) {
      const r = dansMarche(
        marcheLecture,
        () => (x.tab && lireTableauComplet(x.tx)) || lireTexteOperations(x.tx),
      );
      for (const k in lu) lu[k].push(...r[k]);
    }
    if (images.length) {
      const texte = await lireImages(images, a.signal, (v) => (barre.value = v));
      if (a.signal.aborted) return;
      const r = dansMarche(marcheLecture, () => lireTexteOperations(texte));
      for (const k in lu) lu[k].push(...r[k]);
    }
  } catch {
    if (a.signal.aborted) return;
    etapeLecture('pick');
    messageLecture('La lecture a échoué. Vérifie ta connexion, ou utilise une image plus nette.');
    return;
  }
  if (marcheLecture === 'us') {
    dansMarche('us', () => lu.operations.forEach((x) => chargerBougiesUSA(x.societe)));
    await Promise.all(Object.values(chargementBougiesUSA));
  }
  dansMarche(marcheLecture, () => afficherVerification(lu));
}
// Renvoie null si aucune ligne du tableau n'est complète
function lireTableauComplet(tx) {
  const lignes = lireTableau(tx);
  if (!lignes.some((x) => !x.er.length)) return null;
  return {
    operations: lignes.map((x) => ({
      sens: x.o.s === 'V' ? 'vente' : 'achat',
      societe:
        x.o.t ||
        x.raw.split(' · ').find((z) => /[a-z]{3}/i.test(z) && !/achat|vente/i.test(z)) ||
        '',
      quantite: x.o.q,
      prix: x.o.p,
      date: x.o.d,
      frais: x.o.f,
    })),
    positions: [],
    remarques: [],
  };
}
function afficherVerification(j) {
  const nm2 = (v) => (typeof v === 'number' ? v : lireNombre(v)),
    O = Array.isArray(j?.operations) ? j.operations.slice(0, 80) : [],
    Q = Array.isArray(j?.positions) ? j.positions.slice(0, 80) : [];
  lignesLues = O.filter((x) => x && typeof x === 'object')
    .map((x) => {
      const d = lireDate(x.date ?? ''),
        m = /^\d{4}-\d\d$/.test(x.mois ?? '') ? x.mois : null,
        q = Math.abs(nm2(x.quantite)),
        p = nm2(x.prix),
        s = /^v/i.test(x.sens ?? '') ? 'V' : 'A';
      let f = x.frais == null ? null : Math.abs(nm2(x.frais));
      const T = x.total == null ? NaN : Math.abs(nm2(x.total));
      if (f === null && T > 0 && q > 0 && p > 0) {
        const z = s === 'A' ? T - q * p : q * p - T;
        // Un total égal à quantité × prix est un montant brut : il ne dit rien des frais
        if (z > 0.005 * p && z > 0.02 && z < q * p * 0.04) f = +z.toFixed(2);
      }
      const r = verifierLigne(
        {
          d,
          s,
          t: reconnaitreSociete(x.societe ?? '', d || m || ''),
          q,
          p,
          f: Number.isFinite(f) ? f : null,
        },
        m,
      );
      if (x.doute)
        r.n.unshift(
          String(x.doute)
            .trim()
            .slice(0, 200)
            .replace(/([^.!?])$/, '$1.'),
        );
      r.src = String(x.societe ?? '').slice(0, 60);
      return r;
    })
    .sort((a, b) => ((a.d || '9') < (b.d || '9') ? -1 : 1));
  const h = portefeuille?.h || {},
    cmp = Q.filter((x) => x && typeof x === 'object').map((x) => {
      const t = reconnaitreSociete(x.societe ?? '', aujourdhui()),
        q = nm2(x.quantite),
        c = nm2(x.prixRevient),
        o = t && h[cleTitre(marcheLecture, t)];
      if (!t)
        return `<div class="l">${echapper(String(x.societe ?? '').slice(0, 60))} : société non reconnue.</div>`;
      if (!o)
        return `<div class="l">${echapper(societes[indexSociete[t]].n)} : ${formatEntier(q)} dans le fichier, aucune dans l’app. Ajoute l’achat qui manque.</div>`;
      const e = Math.abs(o.q - q) < 1e-6,
        w = o.c / o.q;
      return `<div class="${e ? '' : 'l'}">${echapper(societes[indexSociete[t]].n)} : ${formatEntier(q)} dans le fichier, ${o.q.toLocaleString('fr-FR')} dans l’app${e ? '.' : ' : il manque une opération.'}${c > 0 ? ` Prix de revient ${formatDecimal(c)}, contre ${formatDecimal(w)} dans l’app${Math.abs(c / w - 1) > 0.004 ? ' : l’écart vient sans doute des frais.' : '.'}` : ''}</div>`;
    });
  $('phn').innerHTML = [
    ...(Array.isArray(j?.remarques) ? j.remarques : [])
      .filter((x) => x)
      .slice(0, 8)
      .map((x) => `<div>${echapper(String(x).slice(0, 260))}</div>`),
    ...cmp,
  ].join('');
  $('phn').hidden = !$('phn').innerHTML;
  if (!lignesLues.length && !cmp.length) {
    etapeLecture('pick');
    messageLecture(
      'Je n’ai trouvé aucune opération dans ce fichier. Vérifie qu’on voit bien la société, la quantité et le prix.',
    );
    return;
  }
  etapeLecture('rev');
  dessinerLignes();
}
function dessinerLignes() {
  const opt = (t) =>
    `<option value="">Société ?</option>` +
    [...societes]
      .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
      .map(
        (x) =>
          `<option value="${echapper(x.t)}" ${x.t === t ? 'selected' : ''}>${echapper(x.n)}</option>`,
      )
      .join('');
  $('phl').innerHTML = lignesLues
    .map(
      (r, i) =>
        `<div class="pr${r.bad.length ? ' ko' : ''}"><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''} aria-label="Garder la ligne ${i + 1}"><select data-i="${i}" data-f="s" aria-label="Achat ou vente"><option value="A" ${r.s === 'A' ? 'selected' : ''}>Achat</option><option value="V" ${r.s === 'V' ? 'selected' : ''}>Vente</option></select><select data-i="${i}" data-f="t" aria-label="Société">${opt(r.t)}</select><input type="date" data-i="${i}" data-f="d" value="${r.d || ''}" max="${aujourdhui()}" aria-label="Date"><label>Qté<input type="number" step="any" min="0" data-i="${i}" data-f="q" value="${r.q > 0 ? r.q : ''}"></label><label>Prix<input type="number" step="any" min="0" data-i="${i}" data-f="p" value="${r.p > 0 ? r.p : ''}"></label><label>Frais<input type="number" step="any" min="0" data-i="${i}" data-f="f" value="${r.f ?? ''}" placeholder="${texteFrais()}"></label><small id="pn-${i}"></small></div>`,
    )
    .join('');
  lignesLues.forEach((_, i) => noterLigne(i));
  compterLignes();
}
const ligneComplete = (r) => r.t && r.d && r.q > 0 && r.p > 0;
function noterLigne(i) {
  const r = lignesLues[i],
    b = [];
  if (!r.t) b.push(`société${r.src ? ` (« ${r.src} »)` : ''}`);
  if (!r.d) b.push('date');
  if (!(r.q > 0)) b.push('quantité');
  if (!(r.p > 0)) b.push('prix');
  $('pn-' + i).textContent = (b.length ? `À compléter : ${b.join(', ')}. ` : '') + r.n.join(' ');
  $('pn-' + i).parentNode.classList.toggle('ko', !!b.length);
}
function compterLignes() {
  const n = lignesLues.filter((r) => r.on && ligneComplete(r)).length,
    k = lignesLues.filter((r) => r.on && !ligneComplete(r)).length;
  $('phok').disabled = !n;
  $('phok').textContent = n ? `Ajouter ${n} opération${n > 1 ? 's' : ''}` : 'Ajouter';
  $('phc').textContent = k
    ? `${k} ligne${k > 1 ? 's' : ''} à compléter ${k > 1 ? 'ne seront' : 'ne sera'} pas ajoutée${k > 1 ? 's' : ''}.`
    : '';
}
$('phl').oninput = (e) => {
  const { i, f } = e.target.dataset;
  if (i === undefined) return;
  const r = lignesLues[i],
    v = e.target.value;
  if (f === 'on') r.on = e.target.checked;
  else if (f === 'q' || f === 'p') r[f] = +v;
  else if (f === 'f') r.f = v === '' ? null : +v;
  else r[f] = v || null;
  noterLigne(+i);
  compterLignes();
};
$('phi').onchange = (e) => {
  ajouterFichiers([...e.target.files]);
  e.target.value = '';
};
$('pht').onclick = (e) => {
  const b = e.target.closest('[data-xi]');
  if (b) {
    fichiersAjoutes.splice(+b.dataset.xi, 1);
    afficherVignettes();
  }
};
$('phd').addEventListener('paste', (e) => {
  const f = [...e.clipboardData.files];
  if (f.length && !$('ph-pick').hidden) {
    e.preventDefault();
    ajouterFichiers(f);
  }
});
$('phd').addEventListener('dragover', (e) => e.preventDefault());
$('phd').addEventListener('drop', (e) => {
  e.preventDefault();
  if (!$('ph-pick').hidden) ajouterFichiers([...e.dataTransfer.files]);
});
$('phgo').onclick = lancerLecture;
for (const b of document.querySelectorAll('[data-phx]')) b.onclick = () => $('phd').close();
$('phd').onclose = () => {
  lectureEnCours?.abort();
  fichiersAjoutes = [];
  afficherVignettes();
};
$('phok').onclick = () => {
  const n = lignesLues
    .filter((r) => r.on && ligneComplete(r))
    .map((r) => ({ d: r.d, s: r.s, t: r.t, q: r.q, p: r.p, f: r.f ?? null, m: marcheLecture }));
  if ($('phrep').checked) {
    for (const x of n) {
      const y = operations.find(
        (o) => marcheDe(o) === marcheLecture && o.n && o.t === x.t && o.s === x.s && o.d === x.d,
      );
      if (y) x.n = y.n;
    }
    operations = operations.filter((o) => marcheDe(o) !== marcheLecture);
  }
  operations.push(...operationsValides(n));
  if (marchePortefeuille !== 'all' && marchePortefeuille !== marcheLecture) {
    marchePortefeuille = marcheLecture;
    afficherChoixMarche();
  }
  $('phrep').checked = false;
  $('phd').close();
  garderOperations();
};

// ===== 12-ecran-simulation.js =====
// Écran de la simulation : liste, ordre, répartition, sauvegarde

const variationSeance = (i) => {
  const p = cours[partie.day][i],
    q = partie.day ? cours[partie.day - 1][i] : null;
  return p && q ? p / q - 1 : null;
};
function dessinerListeActions() {
  const q = $('q').value.trim().toLowerCase(),
    s = $('sec').value,
    r = societes
      .map((x, i) => [x, i])
      .filter(([x]) => (!s || x.s === s) && (x.n + ' ' + x.t).toLowerCase().includes(q))
      .sort((a, b) => !cours[partie.day][a[1]] - !cours[partie.day][b[1]]);
  $('list').innerHTML =
    r
      .map(([x, i]) => {
        const p = cours[partie.day][i],
          c = variationSeance(i);
        return `<button class="row${p ? '' : ' off'}" data-t="${echapper(x.t)}" aria-pressed="${x.t === titreChoisi}"><span><b>${echapper(x.n)}</b><small>${echapper(x.t)} · ${p ? echapper(x.s) : 'cours dès le ' + formatDate(x.d)}</small></span><span class="num">${p ? formatDecimal(p) : '—'}</span><span class="num ${c === null ? 's' : classeSigne(c)}">${c === null ? '—' : formatPourcent(c)}</span></button>`;
      })
      .join('') || '<p style="padding:16px 0">Aucune société trouvée.</p>';
}
function dessinerOrdre() {
  const i = indexSociete[titreChoisi],
    x = societes[i],
    p = cours[partie.day][i],
    n = Math.floor(+$('n').value) || 0,
    own = bilanPartie.h[titreChoisi]?.q || 0,
    z = cours[partie.s0][i],
    off = estRadie(titreChoisi, partie.day);
  $('tn').textContent = x.n;
  if (!p) {
    $('ti').textContent = `Cours disponibles à partir du ${formatDate(x.d)}.`;
    $('cost').innerHTML = '';
    $('why').textContent = '';
    $('buy').disabled = $('sell').disabled = $('max').disabled = true;
    return;
  }
  let ld = null;
  for (
    let d = Math.min(
        partie.day,
        nbReelles - 1 + (partie.day >= nbReelles ? partie.day - nbReelles + 1 : 0),
      ),
      e = Math.max(0, d - SEANCES_PAR_AN);
    d > e && !ld;
    d--
  )
    for (const [t, m] of dividendesDuJour(d)) if (t === titreChoisi) ld = [d, m];
  const a = n * p,
    f = a * tauxFrais;
  $('max').disabled = !pret || off;
  $('ti').textContent =
    `${formatDecimal(p)} ${symboleDevise} · ${z && partie.day > partie.s0 ? formatPourcent(p / z - 1) + ' depuis ton départ · ' : ''}tu en as ${own}${own ? ` (achat moyen ${formatDecimal(bilanPartie.h[titreChoisi].c / own)})` : ''}${off ? '. Cotation arrêtée le 4 décembre 2026 : vente possible au dernier cours seulement.' : ''}${ld ? `. Dernier dividende : ${formatDecimal(ld[1])} ${symboleDevise}, soit ${formatDecimal((ld[1] / p) * 100)} % du cours (${nomSeance(ld[0])})` : ''}`;
  $('cost').innerHTML = [
    ['Montant', a],
    ['Frais', f],
    ['Total à l’achat', a + f],
    ['Argent disponible', bilanPartie.cash],
  ]
    .map(([k, v]) => `<dt>${k}</dt><dd class="num">${formatDecimal(v)} ${symboleDevise}</dd>`)
    .join('');
  const mx = Math.max(0, Math.floor((bilanPartie.cash + 1e-6) / (p * (1 + tauxFrais))));
  $('why').textContent =
    off || n < 1 || a + f <= bilanPartie.cash
      ? ''
      : `Budget dépassé : il te manque ${formatDecimal(a + f - bilanPartie.cash)} ${symboleDevise}. Tu peux en acheter ${mx} au maximum.`;
  $('buy').disabled = !pret || off || n < 1 || a + f > bilanPartie.cash;
  $('sell').disabled = !pret || n < 1 || n > own;
}
// Répartition : une part par société ou par secteur, plus les liquidités
const COULEURS_PARTS = [
  '#ffb224',
  '#4ccf8a',
  '#fb7268',
  '#7fb2ff',
  '#d59bff',
  '#4fd1d9',
  '#ff9ed2',
  '#c6d957',
  '#ff8f4a',
  '#9aa5ff',
  '#e8c9a0',
  '#6fae9a',
];
let repartitionPar = 't',
  partChoisie = null;
try {
  if (localStorage.getItem('bvc-rep') === 's') repartitionPar = 's';
} catch {}
function calculerParts() {
  const g = {};
  for (const t in bilanPartie.h) {
    const s = societes[indexSociete[t]],
      k = repartitionPar === 't' ? t : s.s,
      z =
        g[k] ||
        (g[k] = { k, n: repartitionPar === 't' ? s.n : s.s, l: titreCourt(k), v: 0, c: 0, q: 0 });
    z.v += bilanPartie.h[t].q * coursDe(t);
    z.c += bilanPartie.h[t].c;
    z.q++;
  }
  const a = Object.values(g).sort((x, y) => y.v - x.v);
  a.forEach((z, i) => (z.f = COULEURS_PARTS[i % COULEURS_PARTS.length]));
  if (bilanPartie.cash >= 1)
    a.push({
      k: 'cash',
      n: 'Liquidités',
      l: 'Liquidités',
      v: bilanPartie.cash,
      c: null,
      f: '#787b86',
    });
  return a;
}
let donutPret = false;
function dessinerDonut() {
  if (!bilanPartie) return;
  const el = $('donut'),
    W = el.clientWidth || 360,
    H = el.clientHeight || 310;
  donutPret = W < 480;
  const a = calculerParts(),
    cx = W / 2,
    cy = H / 2,
    R = Math.min(W * (donutPret ? 0.29 : 0.33), H / 2 - 50),
    r = R * 0.69,
    z = a.find((x) => x.k === partChoisie);
  if (!z) partChoisie = null;
  const at = (t, q) =>
    [(cx + q * Math.sin(t)).toFixed(2), (cy - q * Math.cos(t)).toFixed(2)].join(' ');
  let t0 = 0,
    o = '';
  for (const x of a) {
    const w = x.v / bilanPartie.v,
      t1 = t0 + w * 2 * Math.PI,
      m = (t0 + t1) / 2,
      dim = partChoisie && partChoisie !== x.k ? 0.3 : 1;
    if (w > 0.995)
      o += `<circle data-k="${echapper(x.k)}" cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${x.f}" stroke-width="${R - r}"/>`;
    else {
      const c = Math.min(R * 0.055, (t1 - t0) * r * 0.22),
        p = (q) => Math.min((c + 2.5) / q, (t1 - t0) / 2),
        O = R - c,
        I = r + c,
        big = t1 - t0 - 2 * p(O) > Math.PI ? 1 : 0,
        bi = t1 - t0 - 2 * p(I) > Math.PI ? 1 : 0;
      o += `<path data-k="${echapper(x.k)}" opacity="${dim}" d="M${at(t0 + p(O), O)}A${O} ${O} 0 ${big} 1 ${at(t1 - p(O), O)}L${at(t1 - p(I), I)}A${I} ${I} 0 ${bi} 0 ${at(t0 + p(I), I)}Z" fill="${x.f}" stroke="${x.f}" stroke-width="${2 * c}" stroke-linejoin="round"/>`;
    }
    if (w >= 0.05 && w <= 0.995) {
      const X = cx + (R + 14) * Math.sin(m),
        Yy = cy - (R + 22) * Math.cos(m),
        an = Math.abs(Math.sin(m)) < 0.25 ? 'middle' : Math.sin(m) > 0 ? 'start' : 'end';
      o += `<g opacity="${dim}" text-anchor="${an}"><text x="${X}" y="${Yy - 2}" fill="#fff" font-size="${donutPret ? 14 : 17}" font-weight="600">${formatDecimal(w * 100)} %</text><text x="${X}" y="${Yy + 16}" fill="#a3a8b5" font-size="${donutPret ? 13 : 14}">${echapper(donutPret && x.l.length > 7 ? x.l.slice(0, 6) + '.' : x.l)}</text></g>`;
    }
    t0 = t1;
  }
  const v = z ? z.v : bilanPartie.v,
    g = z ? (z.c ? z.v / z.c - 1 : null) : (bilanPartie.pct ?? bilanPartie.v / partie.cap - 1),
    nm = z ? (repartitionPar === 't' && z.k !== 'cash' ? titreCourt(z.k) : z.n) : 'Total',
    fs = Math.min(30, r * 0.27);
  o += `<g text-anchor="middle"><text x="${cx}" y="${cy - fs * 0.95}" fill="#fff" font-size="${Math.min(22, r * 0.2)}">${echapper(nm)}</text><text x="${cx}" y="${cy + fs * 0.35}" fill="#fff" font-size="${fs}" font-weight="600">${formatEntier(v)} ${symboleDevise}</text>${g === null ? '' : `<text x="${cx}" y="${cy + fs * 1.35}" fill="${g >= 0 ? '#22ab94' : '#f7525f'}" font-size="${Math.min(18, r * 0.17)}">${formatPourcent(g)}</text>`}</g>`;
  el.innerHTML = o;
  $('byT').setAttribute('aria-pressed', repartitionPar === 't');
  $('byS').setAttribute('aria-pressed', repartitionPar === 's');
  $('alloc').innerHTML = a
    .map((x) => {
      const h = repartitionPar === 't' && bilanPartie.h[x.k],
        g = x.c ? x.v / x.c - 1 : null;
      return `<button data-k="${echapper(x.k)}" aria-pressed="${partChoisie === x.k}"><i style="background:${x.f}"></i><span>${echapper(x.n)}<small>${formatDecimal((x.v / bilanPartie.v) * 100)} %${h ? ` · ${h.q} × ${formatDecimal(coursDe(x.k))}` : x.q ? ` · ${x.q} société${x.q > 1 ? 's' : ''}` : ''}</small></span><span class="num">${formatEntier(x.v)} ${symboleDevise}<small class="${g === null ? '' : classeSigne(g)}">${g === null ? 'disponible' : formatPourcent(g)}</small></span></button>`;
    })
    .join('');
  $('trade').hidden =
    estPortefeuille() || !(repartitionPar === 't' && partChoisie && partChoisie !== 'cash');
  // Alerte de concentration : une seule ligne au-dessus de 30 %
  const top = a.find((x) => x.k !== 'cash'),
    big = top && top.v / bilanPartie.v > 0.3;
  $('warn').hidden = !big;
  if (big)
    $('warn').textContent =
      `${top.n} pèse ${formatEntier((top.v / bilanPartie.v) * 100)} % de ton portefeuille. Une baisse de 10 % te coûterait environ ${formatEntier(top.v * 0.1)} ${symboleDevise}.`;
}
function afficherSimulation() {
  bilanPartie = rejouerOrdres();
  const g = bilanPartie.v - partie.cap,
    k = mesurerRisque(bilanPartie),
    inv = Object.keys(bilanPartie.h).length,
    no =
      'Il faut au moins 60 séances de cours passés pour toutes tes actions. Avance dans le temps ou choisis des sociétés avec plus d’historique.';
  $('val').textContent = formatEntier(bilanPartie.v) + ' ' + symboleDevise;
  $('perf').innerHTML =
    `<b style="color:#fff">${nomSeance(partie.day)}</b> · <span class="${classeSigne(g)}">${montantSigne(g)} (${formatPourcent(g / partie.cap)})</span> · ${partie.s0 < debutIndices ? 'marché' : echapper(nomsIndices[0])} ${formatPourcent(indiceMarche[partie.day] / indiceMarche[partie.s0] - 1)}${partie.s0 < debutIndices ? '' : ` · ${echapper(nomsIndices[1])} ${formatPourcent(indice2Brut[partie.day] / indice2Brut[partie.s0] - 1)}`}`;
  dessinerGraphique();
  dessinerFenetres();
  dessinerListeActions();
  dessinerOrdre();
  $('empty').hidden = !!inv;
  $('full').hidden = !inv;
  dessinerDonut();
  $('risk').innerHTML = [
    [
      'Volatilité annuelle',
      k.ko ? '—' : formatDecimal(k.vol * 100) + ' %',
      k.ko
        ? no
        : `L’ampleur habituelle des variations sur un an, mesurée sur les ${k.n} dernières séances avec tes positions actuelles.`,
    ],
    [
      'VaR 95 % sur 1 jour',
      k.ko ? '—' : formatEntier(k.va) + ' ' + symboleDevise,
      k.ko
        ? no
        : 'Sur ces mêmes séances, ton portefeuille actuel aurait perdu au moins ce montant environ 1 jour sur 20.',
    ],
    [
      'Expected shortfall 95 %',
      k.ko ? '—' : formatEntier(k.es) + ' ' + symboleDevise,
      k.ko
        ? no
        : 'Ta perte moyenne pendant ces pires jours, ceux où la VaR est atteinte ou dépassée.',
    ],
    [
      'Bêta',
      k.ko ? '—' : formatDecimal(k.be).replace('-', '−'),
      k.ko
        ? no
        : `Ta sensibilité au ${echapper(nomsIndices[0])}. À 0,50, si le ${echapper(nomsIndices[0])} perd 2 %, tu perds environ 1 %.`,
    ],
    [
      'Pire baisse',
      formatDecimal(Math.abs(k.dd) * 100) + ' %',
      'La plus forte chute de ta partie depuis un sommet, frais compris.',
    ],
    [
      'Ratio de Sharpe',
      k.sh === null ? '—' : formatDecimal(k.sh).replace('-', '−'),
      k.sh === null
        ? 'Il compare le gain au risque pris. Il s’affiche après 60 séances de jeu.'
        : 'Le gain de ta partie au-dessus du taux sans risque, divisé par son risque.',
    ],
    [
      'Gains réalisés',
      montantSigne(bilanPartie.real),
      `Sur tes ventes. Frais payés : ${formatEntier(bilanPartie.fees)} ${symboleDevise}.${estUSA ? '' : ` Impôt estimé : ${formatEntier(Math.max(0, bilanPartie.real) * 0.15)} ${symboleDevise}.`}`,
    ],
    [
      'Dividendes reçus',
      formatEntier(bilanPartie.div) + ' ' + symboleDevise,
      bilanPartie.dl.length
        ? `Nets d’impôt, en ${bilanPartie.dl.length} versement${bilanPartie.dl.length > 1 ? 's' : ''}. Ils sont ajoutés à ton argent disponible.`
        : estUSA
          ? 'Les dividendes américains ne sont pas encore pris en compte.'
          : 'La plupart des sociétés versent leur dividende entre mai et septembre.',
    ],
  ]
    .map(([t, v, d]) => `<div><h3>${t}</h3><div class="big num">${v}</div><p>${d}</p></div>`)
    .join('');
  $('log').innerHTML =
    [...partie.tx.map((o, i) => ({ ...o, i })), ...bilanPartie.dl.map((o) => ({ ...o, i: -1 }))]
      .sort((a, b) => b.d - a.d || b.i - a.i)
      .slice(0, 80)
      .map((o) =>
        o.s
          ? `<div class="h"><div><b>${o.s === 'A' ? 'Achat' : 'Vente'} ${echapper(societes[indexSociete[o.t]].n)}</b><small>${nomSeance(o.d)}</small></div><div class="num">${o.q} actions</div><div class="num">${formatDecimal(o.p)} ${symboleDevise}</div></div>`
          : `<div class="h"><div><b>Dividende ${echapper(societes[indexSociete[o.t]].n)}</b><small>${nomSeance(o.d)}</small></div><div class="num">${o.q} × ${formatDecimal(o.a)}</div><div class="num g">+${formatDecimal(o.n)} ${symboleDevise}<small>net</small></div></div>`,
      )
      .join('') || '<p class="s">Aucun ordre pour l’instant.</p>';
  $('undo').disabled =
    !pret || !partie.tx.length || partie.tx[partie.tx.length - 1].d !== partie.day;
  $('demo').disabled = $('reset').disabled = !pret;
  $('now').disabled = !pret || partie.day >= nbReelles - 1;
  document
    .querySelectorAll('[data-adv]')
    .forEach((b) => (b.disabled = !pret || partie.day >= nbReelles + MAX_SEANCES_SIMULEES - 1));
}

const dire = (t) => ($('msg').textContent = t);
let sauvegardeEnCours = false,
  aSauvegarder = false;
async function sauvegarderPartie() {
  partie.L = nbReelles;
  try {
    localStorage.setItem(cleSauvegarde, JSON.stringify(partie));
  } catch {}
  if (!sauvegardeCompte) return;
  aSauvegarder = true;
  if (sauvegardeEnCours) return;
  sauvegardeEnCours = true;
  while (aSauvegarder) {
    aSauvegarder = false;
    try {
      await sauvegardeCompte.set(JSON.parse(JSON.stringify(partie)));
    } catch {
      dire('Sauvegarde en ligne impossible pour le moment. Ta partie reste dans ce navigateur.');
    }
  }
  sauvegardeEnCours = false;
}
const terminerAction = (t) => {
  afficherSimulation();
  dire(t);
  sauvegarderPartie();
};
// Aucun ordre ne passe s'il dépasse l'argent disponible ou le nombre d'actions détenues
function passerOrdre(s, t, q) {
  const p = coursDe(t),
    b = rejouerOrdres();
  if (
    !p ||
    !Number.isInteger(q) ||
    q < 1 ||
    (s === 'A' ? estRadie(t, partie.day) || q * p * (1 + tauxFrais) > b.cash : q > (b.h[t]?.q || 0))
  )
    return false;
  partie.tx.push({ d: partie.day, s, t, q, p });
  return true;
}
// Avance de n séances et résume ce qui s'est passé
function avancer(n) {
  n = Math.min(n, nbReelles + MAX_SEANCES_SIMULEES - 1 - partie.day);
  const o = bilanPartie.v,
    from = partie.day,
    d0 = bilanPartie.div;
  partie.day += n;
  while (cours.length <= partie.day) simulerSeance();
  bilanPartie = rejouerOrdres();
  const g = [...trousDeDonnees].filter((d) => d > from && d <= partie.day);
  terminerAction(
    `${n} séance${n > 1 ? 's' : ''} passée${n > 1 ? 's' : ''} : ${montantSigne(bilanPartie.v - o)}${bilanPartie.div - d0 >= 1 ? `, dont ${formatEntier(bilanPartie.div - d0)} ${symboleDevise} de dividendes` : ''}.` +
      (g.length
        ? ` Attention : données absentes entre ${g.map((d) => 'le ' + formatDate(joursReels[d - 1]) + ' et le ' + formatDate(joursReels[d])).join(', puis ')}.`
        : '') +
      (from < nbReelles && partie.day >= nbReelles
        ? ' Tu es maintenant dans le futur simulé.'
        : ''),
  );
}
document.addEventListener('click', (e) => {
  const r = e.target.closest('[data-t]'),
    v = e.target.closest('[data-adv]');
  if (r) {
    titreChoisi = r.dataset.t;
    if (cours[partie.day][indexSociete[titreChoisi]]) {
      symbole = titreChoisi;
      dessinerGraphique();
    }
    document
      .querySelectorAll('.row')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === titreChoisi));
    dessinerOrdre();
    if (innerWidth <= 760) $('tk').scrollIntoView({ block: 'center' });
  }
  const k = e.target.closest('[data-k]');
  if (k) {
    const c = k.dataset.k,
      inList = k.tagName === 'BUTTON';
    partChoisie = partChoisie === c ? null : c;
    dessinerDonut();
    if (inList)
      [...$('alloc').children].find((b) => b.dataset.k === c)?.focus({ preventScroll: true });
  }
  if (v) avancer(+v.dataset.adv);
});
for (const [id, m] of [
  ['byT', 't'],
  ['byS', 's'],
])
  $(id).onclick = () => {
    repartitionPar = m;
    partChoisie = null;
    dessinerDonut();
    try {
      localStorage.setItem('bvc-rep', m);
    } catch {}
  };
$('now').onclick = () => avancer(nbReelles - 1 - partie.day);
$('buy').onclick = () => {
  const q = Math.floor(+$('n').value);
  terminerAction(
    passerOrdre('A', titreChoisi, q)
      ? `Achat de ${q} ${societes[indexSociete[titreChoisi]].n}.`
      : 'Achat refusé : budget insuffisant.',
  );
};
$('sell').onclick = () => {
  const q = Math.floor(+$('n').value);
  terminerAction(
    passerOrdre('V', titreChoisi, q)
      ? `Vente de ${q} ${societes[indexSociete[titreChoisi]].n}.`
      : 'Vente refusée : tu n’as pas assez d’actions.',
  );
};
$('max').onclick = () => {
  $('n').value = Math.max(
    0,
    Math.floor((bilanPartie.cash + 1e-6) / (coursDe(titreChoisi) * (1 + tauxFrais))),
  );
  dessinerOrdre();
};
$('undo').onclick = () => {
  partie.tx.pop();
  terminerAction('Dernier ordre annulé.');
};
$('demo').onclick = () => {
  const c0 = bilanPartie.cash;
  for (const [t, w] of estUSA
    ? [
        ['NOVA', 0.16],
        ['ORBT', 0.16],
        ['LBTY', 0.14],
        ['MEDX', 0.12],
        ['PLNS', 0.12],
        ['HOME', 0.12],
        ['IRON', 0.12],
      ]
    : [
        ['ARG', 0.16],
        ['TEL', 0.14],
        ['SUC', 0.12],
        ['PRT', 0.14],
        ['CLN', 0.12],
        ['CIM', 0.12],
        ['FON', 0.12],
      ])
    passerOrdre('A', t, Math.floor((c0 * w) / coursDe(t)));
  terminerAction('Exemple chargé, dans la limite de ton budget. Ce n’est pas une recommandation.');
};
const dialogueNouveau = $('dlg');
$('reset').onclick = () => {
  $('cap').value = partie.cap;
  $('start').value = joursReels[partie.s0];
  $('lose').hidden = !partie.tx.length;
  dialogueNouveau.showModal();
};
$('cancel').onclick = () => dialogueNouveau.close();
document
  .querySelectorAll('[data-cap]')
  .forEach((b) => (b.onclick = () => ($('cap').value = b.dataset.cap)));
$('new').onsubmit = (e) => {
  e.preventDefault();
  const c = Math.floor(+$('cap').value),
    d = $('start').value;
  if (!pret || !(c >= 1000 && c <= 1e8) || !d) return;
  const i = seanceApres(d);
  partie = nouvellePartie(i, c);
  partChoisie = null;
  symbole = '@';
  dessinChoisi = null;
  construireFutur();
  dialogueNouveau.close();
  ouvrirOnglet('act');
  terminerAction(
    `Nouveau départ le ${formatDate(joursReels[i])} avec ${formatEntier(c)} ${symboleDevise}.` +
      (joursReels[i] !== d ? ' C’est la première séance disponible à partir de ta date.' : ''),
  );
};

// ===== 13-onglets.js =====
// Navigation entre les sections

// Onglets
let fenetresPretes = false;
const ONGLETS = ['real', 'etude', 'port', 'act', 'risk', 'log', 'info'];
let ongletActif = 'port';
const ONGLETS_SIMULATION = new Set(['port', 'act', 'risk', 'log']);
function ouvrirOnglet(t, f) {
  if (t !== ongletActif && !(ONGLETS_SIMULATION.has(t) && ONGLETS_SIMULATION.has(ongletActif)))
    scrollTo(0, 0);
  const wr = ongletActif === 'real' && partieEnAttente;
  if (wr && t !== 'real') {
    activerPortefeuille(false);
    partChoisie = null;
  }
  ongletActif = t;
  for (const x of ONGLETS) {
    const b = $('t-' + x),
      on = x === t;
    b.setAttribute(x === 'info' ? 'aria-pressed' : 'aria-selected', on);
    if (x !== 'info')
      b.tabIndex =
        on || (x === 'real' && t === 'info') || (x === 'port' && !ONGLETS_SIMULATION.has(t))
          ? 0
          : -1;
    $('p-' + x).hidden = !on;
    if (on && f) b.focus();
  }
  {
    const m = ONGLETS_SIMULATION.has(t);
    $('t-sim').setAttribute('aria-selected', m);
    $('t-sim').tabIndex = m ? 0 : -1;
    $('sub').hidden = !m;
  }
  try {
    localStorage.setItem('bvc-tab', t);
  } catch {}
  const S0 = document.documentElement.classList,
    w = S0.contains('study');
  S0.toggle('study', t === 'etude');
  if (fenetresPretes) {
    placerFenetres();
    afficherChoixMarche();
  }
  if (w !== (t === 'etude')) {
    Object.assign(reglagesGraphiques[w ? 'e' : 'p'], {
      sym: symbole,
      tf: periode,
      kd: typeGraphique,
    });
    ({ sym: symbole, tf: periode, kd: typeGraphique } = reglagesGraphiques[w ? 'p' : 'e']);
    dessinChoisi = null;
    brouillon = null;
    cleGraphique = '';
    if (graphique) choisirOutil('cur');
    if (pret) {
      dire('');
      dessinerGraphique();
      dessinerFenetres();
      setTimeout(() => {
        cleGraphique = '';
        dessinerGraphique();
      }, 120);
    }
  }
  S0.toggle('real', t === 'real');
  if (pret) {
    if (t === 'real') {
      if (!partieEnAttente) {
        partChoisie = null;
        actualiserPortefeuille();
        setTimeout(dessinerGraphique, 120);
      }
    } else if (wr) {
      cleGraphique = '';
      afficherSimulation();
      setTimeout(() => {
        cleGraphique = '';
        dessinerGraphique();
      }, 120);
    }
  }
}
for (const x of ONGLETS)
  $('t-' + x).onclick = () => {
    ouvrirOnglet(x);
    if (x === 'port' && pret && symbole !== '@') montrerSociete('@');
  };
$('t-sim').onclick = () => $('t-port').click();
for (const m of document.querySelectorAll('[role=tablist]'))
  m.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      const a = [...m.children],
        b = a[(a.indexOf(e.target.closest('[role=tab]')) + d + a.length) % a.length];
      b.click();
      b.focus();
    }
  };
$('tomk').onclick = () => ouvrirOnglet('act');
$('trade').onclick = () => {
  const k = partChoisie;
  ouvrirOnglet('act');
  montrerSociete(k);
};
try {
  const t = localStorage.getItem('bvc-tab');
  ouvrirOnglet(ONGLETS.includes(t) ? t : 'real');
} catch {
  ouvrirOnglet('real');
}
$('q').oninput = $('sec').onchange = () => pret && dessinerListeActions();
$('n').oninput = () => pret && dessinerOrdre();

// ===== 14-tableau-de-bord.js =====
// Fenêtres de la section Marché et fiches des sociétés

const FENETRES = [
  ['graph', 'Graphique', 9, 23],
  ['val', 'Valeurs', 3, 23],
  ['cours', 'Cours', 3, 18],
  ['chif', 'Chiffres clés', 3, 18],
  ['pub', 'Publications', 6, 14],
  ['soc', 'Société', 3, 14],
  ['act', 'Actionnaires', 3, 14],
  ['div', 'Dividendes', 4, 13],
  ['pair', 'Même secteur', 4, 13],
  ['mar', 'Vue du marché', 4, 13],
];
const FENETRE_PAR_CLE = Object.fromEntries(FENETRES.map((w) => [w[0], w])),
  dispositionParDefaut = () => ({ o: FENETRES.map((w) => w[0]), h: {}, s: {} });
let disposition = dispositionParDefaut(),
  fiches = {},
  filtrePublications = 't';
const lireLocal = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k)) || {};
    } catch {
      return {};
    }
  },
  ecrireLocal = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  };
{
  const g = lireLocal('bvc-fen');
  if (Array.isArray(g.o)) {
    disposition.o = [...new Set([...g.o.filter((x) => FENETRE_PAR_CLE[x]), ...disposition.o])];
    for (const [k] of FENETRES) {
      if (g.h?.[k]) disposition.h[k] = 1;
      const z = g.s?.[k];
      if (Array.isArray(z) && z.every(Number.isInteger))
        disposition.s[k] = [Math.max(3, Math.min(12, z[0])), Math.max(8, Math.min(40, z[1]))];
    }
  }
}
// Vue simple : le graphique, la liste et un seul groupe d'informations à la fois. Vue complète : toutes les fenêtres, déplaçables
const GROUPES = [
  ['res', 'Résumé', ['cours', 'chif']],
  ['act', 'Publications', ['pub']],
  ['soc', 'Société', ['soc', 'act', 'div']],
  ['cmp', 'Comparer', ['pair', 'mar']],
];
let vueSimple = true,
  groupeActif = 'res';
try {
  vueSimple = localStorage.getItem('bvc-simple') !== '0';
} catch {}
const groupesUtiles = () =>
    GROUPES.map(([k, n, w]) => [k, n, estUSA ? w.filter((x) => !FENETRES_MAROC.has(x)) : w]).filter(
      (x) => x[2].length,
    ),
  fenetresDuGroupe = () =>
    (groupesUtiles().find((x) => x[0] === groupeActif) || groupesUtiles()[0])[2],
  fenetreVisible = (k) =>
    vueSimple
      ? k === 'graph' || k === 'val' || fenetresDuGroupe().includes(k)
      : !disposition.h[k] && !(estUSA && FENETRES_MAROC.has(k));
function appliquerVueSimple() {
  document.documentElement.classList.toggle('simple', vueSimple);
  $('simb').textContent = vueSimple ? 'Vue complète' : 'Vue simple';
  $('simb').title = vueSimple
    ? 'Afficher toutes les fenêtres, à placer comme tu veux'
    : 'Revenir à la vue simple';
}
$('simb').onclick = () => {
  vueSimple = !vueSimple;
  try {
    localStorage.setItem('bvc-simple', vueSimple ? '1' : '0');
  } catch {}
  appliquerVueSimple();
  placerFenetres();
  dessinerFenetres();
  setTimeout(() => {
    cleGraphique = '';
    dessinerGraphique();
  }, 120);
};
$('desb').onclick = () => {
  const o = document.documentElement.classList.toggle('dess');
  $('desb').setAttribute('aria-pressed', o);
  if (!o) choisirOutil('cur');
};
$('wtab').onclick = (e) => {
  const k = e.target.closest('[data-gp]')?.dataset.gp;
  if (!k) return;
  groupeActif = k;
  placerFenetres();
  dessinerFenetres();
  $('wtab').querySelector(`[data-gp="${k}"]`).focus();
};
const elementFenetre = (k) => $('w-' + k),
  tailleFenetre = (k) =>
    vueSimple
      ? [k === 'graph' ? 9 : k === 'val' ? 3 : Math.floor(12 / fenetresDuGroupe().length), 20]
      : disposition.s[k] ||
        (estUSA && ['cours', 'pair', 'mar'].includes(k)
          ? [4, 17]
          : [FENETRE_PAR_CLE[k][2], FENETRE_PAR_CLE[k][3]]);
function placerFenetres() {
  if (vueSimple) {
    const a = fenetresDuGroupe();
    $('wtab').innerHTML = groupesUtiles()
      .map(
        ([k, n, w]) =>
          `<button type="button" data-gp="${k}" aria-pressed="${w === a || w.join() === a.join()}">${n}</button>`,
      )
      .join('');
  }
  for (const k of disposition.o) {
    const e = elementFenetre(k),
      [w, h] = tailleFenetre(k);
    e.hidden = !fenetreVisible(k) && estMarche();
    e.style.setProperty('--w', w);
    e.style.setProperty('--m', w <= 4 ? 6 : 12);
    e.style.setProperty('--h', h);
  }
  $('winm').innerHTML =
    FENETRES.filter((w) => !(estUSA && FENETRES_MAROC.has(w[0])))
      .map(
        ([k, n]) =>
          `<label><input type="checkbox" data-wk="${k}" ${disposition.h[k] ? '' : 'checked'}>${n}</label>`,
      )
      .join('') + '<button type="button" id="wreset">Remettre par défaut</button>';
}
// L'ordre dans la page suit l'ordre choisi ; le graphique n'est déplacé que si c'est nécessaire
function rangerFenetres() {
  const ws = $('ws');
  disposition.o.forEach((k, i) => {
    const e = elementFenetre(k);
    if (ws.children[i] !== e) ws.insertBefore(e, ws.children[i] || null);
  });
}
const garderDisposition = () => ecrireLocal('bvc-fen', disposition);
function cacherFenetre(k, on) {
  on ? (disposition.h[k] = 1) : delete disposition.h[k];
  placerFenetres();
  garderDisposition();
  dessinerFenetres();
  if (k === 'graph' && !on)
    setTimeout(() => {
      cleGraphique = '';
      dessinerGraphique();
    }, 120);
}
function deplacerFenetre(k, to) {
  const o = disposition.o.filter((x) => x !== k);
  o.splice(to, 0, k);
  disposition.o = o;
  rangerFenetres();
  garderDisposition();
}
function agrandirFenetre(k, w, h) {
  disposition.s[k] = [Math.max(3, Math.min(12, w)), Math.max(8, Math.min(40, h))];
  placerFenetres();
}
$('winb').onclick = () => {
  const o = $('winm').hidden;
  $('winm').hidden = !o;
  $('winb').setAttribute('aria-expanded', o);
};
$('winm').onclick = (e) => {
  if (e.target.id === 'wreset') {
    disposition = dispositionParDefaut();
    rangerFenetres();
    placerFenetres();
    garderDisposition();
    dessinerFenetres();
    setTimeout(() => {
      cleGraphique = '';
      dessinerGraphique();
    }, 120);
    dire('Fenêtres remises par défaut.');
  }
};
$('winm').onchange = (e) => {
  const k = e.target.dataset.wk;
  if (k) {
    cacherFenetre(k, !e.target.checked);
    $('winm').querySelector(`[data-wk="${k}"]`).focus();
  }
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#winm,#winb')) {
    $('winm').hidden = true;
    $('winb').setAttribute('aria-expanded', false);
  }
  if (!e.target.closest('.wm,.wt button'))
    document.querySelectorAll('.wm').forEach((x) => x.remove());
});
$('ws').addEventListener('click', (e) => {
  const b = e.target.closest('[data-wa]');
  if (!b) return;
  const k = b.closest('.win').id.slice(2),
    a = b.dataset.wa,
    [w, h] = tailleFenetre(k);
  if (a === 'x') {
    cacherFenetre(k, true);
    dire(`Fenêtre « ${FENETRE_PAR_CLE[k][1]} » cachée. Le bouton « Fenêtres » la fait revenir.`);
    $('winb').focus();
    return;
  }
  if (a === 'm') {
    const old = elementFenetre(k).querySelector('.wm');
    document.querySelectorAll('.wm').forEach((x) => x.remove());
    if (old) return;
    const m = document.createElement('div');
    m.className = 'wm';
    m.innerHTML = [
      ['w+', 'Plus large'],
      ['w-', 'Moins large'],
      ['h+', 'Plus haute'],
      ['h-', 'Moins haute'],
      ['<', 'Avancer'],
      ['>', 'Reculer'],
    ]
      .map(([q, n]) => `<button type="button" data-wa="${q}">${n}</button>`)
      .join('');
    elementFenetre(k).append(m);
    m.firstChild.focus();
    return;
  }
  if (a === '<' || a === '>') {
    const v = disposition.o.filter((x) => !disposition.h[x]),
      i = v.indexOf(k) + (a === '<' ? -1 : 1);
    if (v[i]) deplacerFenetre(k, disposition.o.indexOf(v[i]));
    b.focus();
    return;
  }
  agrandirFenetre(
    k,
    w + (a === 'w+' ? 1 : a === 'w-' ? -1 : 0),
    h + (a === 'h+' ? 3 : a === 'h-' ? -3 : 0),
  );
  garderDisposition();
});
// Souris : tirer le titre pour déplacer, le coin pour agrandir
$('ws').addEventListener('pointerdown', (e) => {
  if (vueSimple) return;
  const t = e.target.closest('.wt'),
    z = e.target.closest('.wz');
  if (e.button || (t && (e.target.closest('button') || e.pointerType === 'touch')) || (!t && !z))
    return;
  e.preventDefault();
  const el = e.target.closest('.win'),
    k = el.id.slice(2),
    x0 = e.clientX,
    y0 = e.clientY,
    [w0, h0] = tailleFenetre(k),
    cw = $('ws').clientWidth / 12,
    med = innerWidth <= 1100;
  let last = null;
  document.documentElement.classList.add('wdrag');
  el.classList.add('on');
  const mv = (v) => {
    if (z) {
      agrandirFenetre(
        k,
        med ? w0 : w0 + Math.round((v.clientX - x0) / cw),
        h0 + Math.round((v.clientY - y0) / 28),
      );
      return;
    }
    const q = document.elementFromPoint(v.clientX, v.clientY)?.closest('.win');
    if (!q || q === el) {
      last = null;
      return;
    }
    if (q === last) return;
    last = q;
    deplacerFenetre(k, disposition.o.indexOf(q.id.slice(2)));
  };
  const up = () => {
    removeEventListener('pointermove', mv);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    document.documentElement.classList.remove('wdrag');
    el.classList.remove('on');
    garderDisposition();
  };
  addEventListener('pointermove', mv);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
});

// Crée un lien seulement si l'adresse est bien en http(s) ; sinon, renvoie le texte seul
const lienSur = (u, t, https) => {
  let ok = false;
  try {
    ok = (https ? /^https:/ : /^https?:/).test(new URL(u).protocol);
  } catch {}
  return ok ? `<a href="${echapper(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : t;
};
const SITE_AMMC = 'https://www.ammc.ma/',
  SITE_BOURSE = 'https://www.casablanca-bourse.com/',
  derniereSeance = () => joursReels[nbReelles - 1],
  seanceProvisoire = () => {
    const x = seancesRecues[seancesRecues.length - 1];
    return x && x.p ? x : null;
  },
  texteCloture = () => {
    const x = seanceProvisoire();
    return x
      ? `Séance du ${formatDate(x.d)} en cours${x.h ? ', relevée à ' + x.h : ''} : cours provisoires`
      : `Clôture du ${formatDate(derniereSeance())}`;
  },
  afficherJour = (d) => (/^\d{4}-\d\d-\d\d$/.test(d) ? formatDate(d) : echapper(d || '')),
  dernierCours = (t) => cours[nbReelles - 1]?.[indexSociete[t]] ?? null;
function dessinerFenetres() {
  if (!estMarche() || !bilanPartie || !cours.length) return;
  for (const k of disposition.o) if (fenetreVisible(k) && DESSIN_FENETRES[k]) DESSIN_FENETRES[k]();
  document
    .querySelectorAll('#ws .wt em')
    .forEach((e) => (e.textContent = INDICES[symbole] || symbole));
}
const remplirFiche = (id, f) => {
  const e = $(id);
  if (INDICES[symbole]) {
    e.innerHTML = '<p class="s">Choisis une société pour voir ses informations.</p>';
    return;
  }
  const d = fiches[symbole];
  if (!d) {
    e.innerHTML = '<p class="s">Chargement de la fiche…</p>';
    return;
  }
  e.innerHTML = f(d, societes[indexSociete[symbole]]);
};
const performance = (k, n) => {
    const p = cours[nbReelles - 1][indexSociete[k]],
      q = cours[nbReelles - 1 - n]?.[indexSociete[k]];
    return p && q ? p / q - 1 : null;
  },
  dividendesVerses = (t) => {
    const o = [];
    for (let d = 1; d < nbReelles; d++)
      for (const [k, m] of dividendesReels[d] || [])
        if (k === t) o.push([joursReels[d], m, cours[d - 1][indexSociete[t]]]);
    return o;
  };
const dividendesUnAn = (t) => {
  let s = 0;
  for (let d = Math.max(1, nbReelles - 250); d < nbReelles; d++)
    for (const [k, m] of dividendesReels[d] || []) if (k === t) s += m;
  return s;
};
// Une fonction de dessin par fenêtre du tableau de bord
const DESSIN_FENETRES = {
  val: () => dessinerListeCours(),
  cours: () => dessinerCours(),
  mar: () => dessinerMarche(),
  chif() {
    remplirFiche('b-chif', (d, s) => {
      const p = dernierCours(symbole),
        capitalisation = s.q && p ? (s.q * p) / 1e6 : null,
        dividende = dividendesUnAn(symbole),
        T = [];
      if (dividende && p)
        T.push([
          'Rendement',
          formatDecimal((dividende / p) * 100) + ' %',
          'dividendes bruts sur 1 an',
        ]);
      if (capitalisation)
        T.push([
          'Capitalisation',
          capitalisation >= 1e3
            ? formatDecimal(capitalisation / 1e3) + ' Md DH'
            : formatEntier(capitalisation) + ' M DH',
          'prix × nombre d’actions',
        ]);
      return `<div class="kt">${T.map(([a, b, x]) => `<div><small>${a}</small><b class="num">${b}</b><small>${x}</small></div>`).join('')}</div>`;
    });
  },
  pub() {
    remplirFiche('b-pub', (d) => {
      const A = [
        ...d.pub.map((x) => [
          x[0],
          x[1],
          SITE_AMMC + 'sites/default/files/' + x[2],
          /r[ée]sultat|indicateurs|RFA|rapport financier/i.test(x[1]) ? 'r' : 'c',
        ]),
        ...d.av.map((x) => [
          x[0],
          x[2],
          SITE_BOURSE + 'sites/default/files/avis/' + x[3],
          'a',
          x[1],
        ]),
      ]
        .filter((x) => filtrePublications === 't' || x[3] === filtrePublications)
        .sort((a, b) => (a[0] < b[0] ? 1 : -1));
      return (
        `<div class="seg">${[
          ['t', 'Tout'],
          ['r', 'Résultats'],
          ['c', 'Communiqués'],
          ['a', 'Avis'],
        ]
          .map(
            ([k, n]) =>
              `<button data-pf="${k}" aria-pressed="${filtrePublications === k}">${n}</button>`,
          )
          .join('')}</div>` +
        (A.map(
          (x) =>
            `<div class="pb"><small class="num">${afficherJour(x[0])}</small><span>${lienSur(x[2], echapper(x[1]))}<small>${x[3] === 'a' ? 'Avis de la Bourse n° ' + echapper(x[4]) : 'AMMC'}</small></span></div>`,
        ).join('') || '<p class="s">Aucun document.</p>') +
        `<p class="s">Société inventée : aucune publication réelle.</p>`
      );
    });
  },
  soc() {
    remplirFiche('b-soc', (d, s) => {
      const R = [
          ['Activité', echapper(d.ac)],
          ['Secteur', echapper(s.s)],
        ],
        nw = s.d > '2024-01-01';
      if (nw || d.int) R.push(['En bourse depuis', nw ? formatDate(s.d) : d.int]);
      if (s.q) R.push(['Nombre d’actions', formatEntier(s.q)]);
      if (d.cmp) R.push(['Compartiment', echapper(d.cmp)]);
      if (d.adr) R.push(['Siège', echapper(d.adr)]);
      if (d.cac) R.push(['Commissaires aux comptes', echapper(d.cac)]);
      return `<dl>${R.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><h3>Dirigeants</h3>${d.dir.map((x) => `<div class="ln2"><span>${echapper(x[0])}</span><small>${echapper(x[1])}</small></div>`).join('') || '<p class="s">Non indiqués.</p>'}`;
    });
  },
  act() {
    remplirFiche('b-act', (d) => {
      const y = [...new Set(d.act.map((x) => x[1]).filter(Boolean))];
      return (
        d.act
          .slice(0, 10)
          .map(
            (x) =>
              `<div class="ab"><span>${echapper(x[0])}</span><b class="num">${formatDecimal(x[2])} %</b><i style="width:${Math.min(100, x[2])}%"></i></div>`,
          )
          .join('') +
        (d.act.length
          ? `<p class="s">Le flottant est la part échangée librement en bourse. Source : AMMC, au ${echapper(y[0] || '')}${y.length > 1 ? ' et autres dates' : ''}.</p>`
          : '<p class="s">Non indiqués.</p>')
      );
    });
  },
  div() {
    remplirFiche('b-div', () => {
      const A = dividendesVerses(symbole);
      if (!A.length)
        return '<p class="s">Aucun dividende versé depuis septembre 2023 dans nos données.</p>';
      const G = {};
      for (const [d, m] of A) G[d.slice(0, 4)] = (G[d.slice(0, 4)] || 0) + m;
      const mx = Math.max(...Object.values(G)),
        p = dernierCours(symbole),
        o = dividendesUnAn(symbole);
      return `<p><b class="num">${formatDecimal(o)} ${symboleDevise}</b> par action sur 1 an${p && o ? `, soit <b class="num">${formatDecimal((o / p) * 100)} %</b> du prix actuel` : ''}</p>${Object.entries(
        G,
      )
        .map(
          ([y, m]) =>
            `<div class="ab"><span>${y}${y === '2023' ? ' (dès sept.)' : ''}</span><b class="num">${formatDecimal(m)} ${symboleDevise}</b><i style="width:${(m / mx) * 100}%"></i></div>`,
        )
        .join('')}<h3>Détachements</h3>${A.reverse()
        .map(
          ([d, m, q]) =>
            `<div class="ln2"><span>${formatDate(d)}</span><b class="num">${formatDecimal(m)} ${symboleDevise}${q ? ` <small>${formatDecimal((m / q) * 100)} %</small>` : ''}</b></div>`,
        )
        .join('')}<p class="s">Montants bruts, avant impôt.</p>`;
    });
  },
  pair() {
    const e = $('b-pair');
    if (INDICES[symbole]) {
      e.innerHTML = '<p class="s">Choisis une société pour voir ses concurrentes.</p>';
      return;
    }
    const s = societes[indexSociete[symbole]],
      R = societes
        .filter((x) => x.s === s.s && !estRadie(x.t, nbReelles - 1))
        .sort(
          estUSA
            ? (a, b) => (performance(b.t, 250) ?? -9) - (performance(a.t, 250) ?? -9)
            : (a, b) => b.q * (dernierCours(b.t) || 0) - a.q * (dernierCours(a.t) || 0),
        );
    e.innerHTML = `<p class="s">${echapper(s.s)}, ${estUSA ? 'de la meilleure à la moins bonne sur 1 an' : 'de la plus grande à la plus petite'}</p><div class="tw"><table><thead><tr><th>Société</th><th>Cours</th><th>1 an</th>${estUSA ? '' : '<th>Rdt</th><th>Md DH</th>'}</tr></thead><tbody>${R.map((x) => `<tr class="${x.t === symbole ? 'me' : ''}"><th><button data-w="${echapper(x.t)}">${echapper(x.n)}</button></th><td class="num">${formatDecimal(dernierCours(x.t))}</td><td>${htmlPourcent(performance(x.t, 250))}</td>${estUSA ? '' : `<td class="num">${dividendesUnAn(x.t) ? formatDecimal((dividendesUnAn(x.t) / dernierCours(x.t)) * 100) + ' %' : '—'}</td><td class="num">${formatDecimal((x.q * dernierCours(x.t)) / 1e9)}</td>`}</tr>`).join('')}</tbody></table></div>${estUSA ? '' : '<p class="s">Rdt : dividendes bruts sur 1 an ÷ cours.</p>'}`;
  },
};
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-pf]');
  if (q && q.closest('#b-pub')) {
    filtrePublications = q.dataset.pf;
    DESSIN_FENETRES.pub();
    $('b-pub').querySelector(`[data-pf="${filtrePublications}"]`).focus();
    return;
  }
});

// Mise en place de la section au démarrage
fetch('fiches.json')
  .then((r) => {
    if (!r.ok) throw 0;
    return r.json();
  })
  .then((j) => {
    fiches = j;
    dessinerFenetres();
  })
  .catch(() => {
    for (const k of ['chif', 'pub', 'soc', 'act'])
      $('b-' + k).innerHTML = '<p class="s">La fiche n’a pas pu se charger. Recharge la page.</p>';
  });
appliquerVueSimple();
rangerFenetres();
placerFenetres();
fenetresPretes = true;

// ===== 15-lecture-photo.js =====
// Lecture d’une photo sans serveur : Tesseract lit le texte, la base de l’app retrouve les opérations

// ---------- 1. L'image devient du texte ----------
let lecteurPhoto = null;
// Agrandit, passe en gris et inverse les écrans sombres : Tesseract préfère du texte noir sur fond clair
async function preparerImage(blob) {
  const image = await createImageBitmap(blob),
    echelle = Math.min(3, Math.max(1, 2000 / image.width)),
    toile = document.createElement('canvas');
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  const dessin = toile.getContext('2d', { willReadFrequently: true });
  dessin.imageSmoothingQuality = 'high';
  dessin.drawImage(image, 0, 0, toile.width, toile.height);
  const pixels = dessin.getImageData(0, 0, toile.width, toile.height),
    p = pixels.data;
  let somme = 0;
  for (let i = 0; i < p.length; i += 4) {
    p[i] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    somme += p[i];
  }
  const sombre = somme / (p.length / 4) < 110;
  for (let i = 0; i < p.length; i += 4) {
    const gris = sombre ? 255 - p[i] : p[i];
    p[i] = p[i + 1] = p[i + 2] = gris;
  }
  dessin.putImageData(pixels, 0, 0);
  return toile;
}
async function lireImages(images, signal, avancer) {
  await chargerBibliotheque('photo');
  let numero = 0;
  lecteurPhoto ??= Tesseract.createWorker('fra', 1, {
    logger: (m) => m.status === 'recognizing text' && lecteurPhoto?.suivi?.(m.progress),
  });
  const attente = lecteurPhoto;
  let ouvrier;
  try {
    ouvrier = await attente;
  } catch {
    lecteurPhoto = null;
    throw Error('lib');
  }
  attente.suivi = (x) => avancer((numero + x) / images.length);
  // Mode 6 : un seul bloc de texte, lu ligne par ligne. C'est le plus sûr pour un tableau
  await ouvrier.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  const textes = [];
  for (const image of images) {
    if (signal.aborted) return '';
    const { data } = await ouvrier.recognize(await preparerImage(image));
    textes.push(data.text);
    numero++;
  }
  return textes.join('\n');
}

// ---------- 2. Le texte devient des opérations ----------
const MOIS = 'janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre';
const sansAccents = (x) =>
  String(x)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const MOTIF_DATE = /\b(\d{4}-\d\d?-\d\d?|\d\d?[\/.\-]\d\d?[\/.\-]\d{2,4})\b/;
const MOTIF_DATE_LETTRES =
  /\b(\d{1,2})(?:er)?\s+(janv?|fevr?|mars|avr|mai|juin|juil|aout|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{4})\b/;
function trouverDate(ligne) {
  const z = sansAccents(ligne),
    a = z.match(MOTIF_DATE);
  if (a && lireDate(a[1])) return { d: lireDate(a[1]), texte: a[0] };
  const b = z.match(MOTIF_DATE_LETTRES);
  if (!b) return null;
  const m = MOIS.split(' ').findIndex((x) => x.startsWith(b[2].slice(0, b[2] === 'juil' ? 4 : 3)));
  // « juin » et « juillet » commencent pareil : on départage sur quatre lettres
  const mois = b[2] === 'juin' ? 5 : m;
  const d = lireDate(`${b[3]}-${mois + 1}-${b[1]}`);
  return d ? { d, texte: b[0] } : null;
}
const trouverSens = (ligne) => {
  const z = sansAccents(ligne);
  return /\b(vente|vendu|vendue|sell|sold)\b/.test(z)
    ? 'V'
    : /\b(achat|achete|achetee|buy|bought|souscription)\b/.test(z)
      ? 'A'
      : null;
};
// Essaie chaque suite de 1 à 5 mots, des plus longues aux plus courtes. Tolère les fautes de lecture
function trouverSocieteDans(ligne) {
  const mots = ligne.split(/[^\p{L}\p{N}’'&.]+/u).filter(Boolean),
    parCode = new Map(societes.map((s) => [s.t, s.t]));
  let meilleur = null;
  for (let n = Math.min(5, mots.length); n > 0; n--)
    for (let i = 0; i + n <= mots.length; i++) {
      const texte = mots.slice(i, i + n).join(' '),
        z = simplifier(texte);
      if (!/[a-z]/.test(z)) continue;
      if (n === 1 && parCode.has(texte)) return { t: texte, texte };
      if (z.length < 4) continue;
      for (const s of societes) {
        const nom = simplifier(s.n),
          ecart = distanceLevenshtein(z, nom),
          permis = nom.length < 6 ? 0 : nom.length < 10 ? 1 : 2;
        if (ecart <= permis && (!meilleur || ecart < meilleur.ecart))
          meilleur = { t: s.t, texte, ecart };
      }
    }
  return meilleur;
}
// Toutes les façons de lire les chiffres d'une ligne : « 10 420,85 » peut être 10 420,85 ou bien 10 et 420,85
function lecturesPossibles(ligne) {
  const jetons = ligne.match(/\d+(?:[.,]\d+)*/g) || [];
  let resultats = [[]];
  for (let i = 0; i < Math.min(jetons.length, 9); i++) {
    const suite = [];
    for (const r of resultats) {
      suite.push([...r, { v: jetons[i], j: i }]);
      // Tesseract perd parfois la virgule : « 523857 » peut être 5 238,57. Le cours du jour tranchera
      if (/^\d{4,}$/.test(jetons[i]))
        suite.push([...r, { v: jetons[i].slice(0, -2) + ',' + jetons[i].slice(-2), j: i }]);
      // « 1.234 » : des milliers, ou un prix à trois décimales
      if (/^\d{1,3}\.\d{3}$/.test(jetons[i]))
        suite.push([...r, { v: jetons[i].replace('.', ','), j: i }]);
      const avant = r[r.length - 1];
      if (
        avant &&
        avant.j === i - 1 &&
        /^\d{1,3}(?: \d{3})*$/.test(avant.v) &&
        /^\d{3}(?:[.,]\d{1,2})?$/.test(jetons[i])
      )
        suite.push([...r.slice(0, -1), { v: avant.v + ' ' + jetons[i], j: i }]);
    }
    resultats = suite.slice(0, 512);
  }
  return resultats.map((r) => r.map((x) => lireNombre(x.v)).filter((x) => x > 0));
}
// Choisit quantité et prix : le prix doit être proche du cours du jour, et quantité × prix proche du total écrit
function choisirChiffres(ligne, t, d) {
  const reference = coursDe(t, d ? seanceApres(d) : nbReelles - 1),
    ajuste = (p) => (d ? convertirOperation({ d, s: 'A', t, q: 1, p, f: 0 }).p : p);
  let meilleur = null;
  for (const nombres of lecturesPossibles(ligne))
    for (let i = 0; i < nombres.length; i++)
      for (let j = 0; j < nombres.length; j++) {
        if (i === j) continue;
        const q = nombres[i],
          p = nombres[j];
        if (q > 1e6 || (q < 1 && q !== nombres[0])) continue;
        const ecart = reference ? Math.abs(Math.log(ajuste(p) / reference)) : 0.3,
          total = nombres.find(
            (x, k) => k !== i && k !== j && Math.abs(x / (q * p) - 1) < 0.03 && x > p,
          ),
          note =
            ecart * 4 + (total ? 0 : 0.5) + (Number.isInteger(q) ? 0 : 0.6) + (i < j ? 0 : 0.15);
        if (!meilleur || note < meilleur.note) meilleur = { note, q, p, total, ecart };
      }
  return meilleur;
}
const ETIQUETTES = {
  q: /(quantite|qte|nombre de titres|nb titres|titres|parts)\s*[:=x]?\s*/,
  p: /(prix unitaire|prix moyen|cours d.?execution|cours|prix)\s*[:=]?\s*/,
  f: /(frais|commissions?|courtage)[a-z ]*[:=]?\s*/,
  total: /(montant net|montant total|montant|total|net debite|net credite)\s*[:=]?\s*/,
};
const nombreApres = (texte, motif) => {
  const m = sansAccents(texte).match(
    new RegExp(motif.source + '(\\d{1,3}(?:[ .]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)'),
  );
  return m ? lireNombre(m[m.length - 1]) : null;
};
// Deux présentations : un tableau (une opération par ligne) ou des fiches (une opération sur plusieurs lignes)
function lireTexteOperations(texte) {
  const lignes = texte
      .split(/\r?\n/)
      .map((l) =>
        l
          .replace(/[|_—]+/g, ' ')
          .replace(/[\t ]+/g, ' ')
          .trim(),
      )
      .filter((l) => /[\p{L}\p{N}]/u.test(l)),
    infos = lignes.map((l) => ({
      l,
      soc: trouverSocieteDans(l),
      date: trouverDate(l),
      sens: trouverSens(l),
    })),
    ancres = infos.map((x, i) => (x.soc ? i : -1)).filter((i) => i >= 0),
    operations = [],
    positions = [];
  if (!ancres.length) return { operations, positions, remarques: [] };
  // Dans des fiches, la date ou le sens peut être écrit au-dessus du nom : on mesure ce décalage sur la première
  const nettoyer = (l, x) =>
    [x.soc?.texte, trouverDate(l)?.texte].filter(Boolean).reduce((a, y) => {
      const i = sansAccents(a).indexOf(sansAccents(y));
      return i < 0 ? a : a.slice(0, i) + ' ' + a.slice(i + y.length);
    }, l);
  const estTableau = (i) => (nettoyer(infos[i].l, infos[i]).match(/\d+/g) || []).length >= 2;
  let decalage = 0;
  for (let i = ancres[0] - 1; i >= 0 && decalage < 2; i--) {
    if (
      (infos[i].date || infos[i].sens) &&
      !/date.*(quantite|prix|sens)/.test(sansAccents(infos[i].l))
    )
      decalage++;
    else break;
  }
  let dateSection = null,
    sensSection = null;
  ancres.forEach((i, k) => {
    const x = infos[i];
    let bloc = x.l,
      date = x.date,
      sens = x.sens;
    if (estTableau(i)) {
      // Une date ou un sens seul sur la ligne du dessus vaut pour les lignes qui suivent
      for (let j = (ancres[k - 1] ?? -1) + 1; j < i; j++) {
        if (infos[j].date) dateSection = infos[j].date;
        if (infos[j].sens) sensSection = infos[j].sens;
      }
      date ??= dateSection;
      sens ??= sensSection;
    } else {
      const debut = Math.max(0, i - decalage),
        fin = k + 1 < ancres.length ? ancres[k + 1] - decalage : lignes.length,
        partie = infos.slice(debut, Math.max(fin, i + 1));
      bloc = partie.map((y) => nettoyer(y.l, k === 0 || y === x ? { soc: x.soc } : y)).join('\n');
      date ??= partie.find((y) => y.date)?.date;
      sens ??= partie.find((y) => y.sens)?.sens;
    }
    const net = estTableau(i) ? nettoyer(bloc, x) : bloc,
      d = date?.d || null;
    let q = nombreApres(net, ETIQUETTES.q),
      p = nombreApres(net, ETIQUETTES.p),
      total = nombreApres(net, ETIQUETTES.total);
    const f = nombreApres(net, ETIQUETTES.f),
      c = q > 0 && p > 0 ? null : choisirChiffres(net.replace(/\n/g, ' ; '), x.soc.t, d);
    if (c) ({ q, p } = c);
    total ||= c?.total;
    if (!(q > 0 && p > 0)) return;
    const ligne = { societe: x.soc.t, quantite: q, prix: p };
    // Sans date ni sens, c'est la liste des actions détenues, pas une opération
    if (!d && !sens) positions.push({ ...ligne, prixRevient: p });
    else
      operations.push({
        ...ligne,
        sens: sens === 'V' ? 'vente' : 'achat',
        date: d,
        frais: f,
        total: total || null,
        doute: sens ? '' : 'Achat ou vente ? Le mot n’a pas été lu.',
      });
  });
  return { operations, positions, remarques: [] };
}

// ===== 16-alertes-journal.js =====
// Alertes de prix, journal et résumé de la semaine

// Une alerte se déclenche une fois. L'app la vérifie sur les clôtures ; la tâche automatique ajoute ce qu'elle a vu à midi (etat/alertes)
let alertes = [],
  alertesModifieesLe = 0,
  alertesCompte = null,
  alertesVuesParTache = {};
const TYPES_ALERTES = {
  b: 'passe sous',
  h: 'passe au-dessus de',
  j: 'bouge en un jour d’au moins',
};
const MAX_ALERTES = 60;
const alertesValides = (a) =>
  Array.isArray(a)
    ? a
        .filter(
          (x) =>
            x &&
            typeof x.i === 'string' &&
            /^[A-Z0-9.\-]{1,7}$/.test(x.t) &&
            (x.m === 'ma' || x.m === 'us') &&
            TYPES_ALERTES[x.k] &&
            x.v > 0 &&
            /^\d{4}-\d\d-\d\d$/.test(x.f),
        )
        .slice(0, MAX_ALERTES)
        .map((x) => ({
          i: x.i.slice(0, 20),
          t: x.t,
          m: x.m,
          k: x.k,
          v: +x.v,
          f: x.f,
          ...(x.vu ? { vu: 1 } : {}),
        }))
    : [];
async function chargerAlertes(db, id) {
  try {
    const g = lireLocal('bvc-alertes');
    if (g.json) {
      alertes = alertesValides(JSON.parse(g.json));
      alertesModifieesLe = +g.ts || 0;
    }
  } catch {}
  if (!db) return;
  try {
    const d = db.doc('data/users/' + id + '/alertes'),
      s = await d.get();
    if (!s.exists && s.metadata?.fromCache) return;
    if (s.exists) {
      const g = s.data();
      if (+g.ts > alertesModifieesLe) {
        alertes = alertesValides(JSON.parse(g.json));
        alertesModifieesLe = +g.ts;
      }
    }
    alertesCompte = d;
  } catch {}
  try {
    const s = await db.doc('etat/alertes').get(),
      h = s.exists ? s.data().h : null;
    if (h && typeof h === 'object') alertesVuesParTache = JSON.parse(JSON.stringify(h));
  } catch {}
}
function garderAlertes() {
  alertesModifieesLe = Date.now();
  const j = JSON.stringify(alertes);
  ecrireLocal('bvc-alertes', { ts: alertesModifieesLe, json: j });
  if (alertesCompte)
    alertesCompte.set({ ts: alertesModifieesLe, json: j }).catch(() => {
      $('rmsg').textContent =
        'Sauvegarde en ligne impossible : tes alertes restent dans ce navigateur, et la tâche automatique ne les verra pas.';
    });
  dessinerAlertes();
}
// Données d'une bourse, où qu'on soit dans l'app
const avecMarche = (m, f) =>
  !marchesCharges[m] ? null : m === marcheActif && !partieEnAttente ? f() : dansMarche(m, f);
const nomAlerte = (a) => avecMarche(a.m, () => societes[indexSociete[a.t]]?.n) || a.t,
  uniteAlerte = (a) => (a.k === 'j' ? '%' : SYMBOLES[DEVISE_DU_MARCHE[a.m]]),
  valeurAlerte = (a, v) =>
    (a.k === 'j' ? formatDecimal(v).replace(/,00$/, '') : formatDecimal(v)) + ' ' + uniteAlerte(a);
// Cherche la première séance, après la création de l'alerte, où sa condition est remplie
function verifierAlerte(a) {
  const z = alertesVuesParTache[a.i],
    r = avecMarche(a.m, () => {
      const i = indexSociete[a.t];
      if (i === undefined) return null;
      for (let d = 1; d < nbReelles; d++) {
        if (joursReels[d] <= a.f) continue;
        const p = cours[d][i],
          q = cours[d - 1][i];
        if (!p || !q) continue;
        const j = (p / q - 1) * 100;
        if (a.k === 'b' ? p <= a.v : a.k === 'h' ? p >= a.v : Math.abs(j) >= a.v)
          return { d: joursReels[d], p, j };
      }
      return null;
    });
  if (z && /^\d{4}-/.test(z.d) && z.p > 0 && (!r || z.d <= r.d))
    return { d: z.d, p: +z.p, j: +z.j || 0 };
  return r;
}
function dessinerAlertes() {
  const L1 = alertes.map((a) => ({ a, z: verifierAlerte(a) })).sort((x, y) => !!y.z - !!x.z),
    nv = L1.filter((x) => x.z && !x.a.vu);
  $('t-real').dataset.n = nv.length || '';
  $('rban').hidden = !nv.length;
  $('rban').innerHTML = nv.length
    ? nv
        .map(
          ({ a, z }) =>
            `<p><b>${echapper(nomAlerte(a))} : ${a.k === 'b' ? 'sous ta limite de' : a.k === 'h' ? 'au-dessus de ta limite de' : 'variation d’un jour d’au moins'} ${valeurAlerte(a, a.v)}</b><br>${a.k === 'j' ? `${formatPourcent(z.j / 100)}, à ` : ''}${formatDecimal(z.p)} ${SYMBOLES[DEVISE_DU_MARCHE[a.m]]} le ${formatDate(z.d)}</p>`,
        )
        .join('') + '<button type="button" id="alvu">J’ai vu</button>'
    : '';
  $('alist').innerHTML =
    L1.map(({ a, z }) => {
      const p = avecMarche(a.m, () => cours[nbReelles - 1][indexSociete[a.t]]),
        u = SYMBOLES[DEVISE_DU_MARCHE[a.m]];
      return `<div class="op"><div><b>${echapper(nomAlerte(a))} ${TYPES_ALERTES[a.k]} ${valeurAlerte(a, a.v)}</b><small>${z ? `<span class="al">Déclenchée le ${formatDate(z.d)}</span>, à ${formatDecimal(z.p)} ${u}` : p ? `Dernier cours : ${formatDecimal(p)} ${u}${a.k === 'j' ? '' : `, à ${formatDecimal(Math.abs(a.v / p - 1) * 100)} % de ta limite`}` : 'En attente'}</small></div><span>${z ? `<button type="button" data-are="${echapper(a.i)}">Relancer</button>` : ''}</span><button type="button" data-asu="${echapper(a.i)}" aria-label="Supprimer l’alerte ${echapper(nomAlerte(a))}">Supprimer</button></div>`;
    }).join('') ||
    '<p class="s">Aucune alerte. Choisis une limite, et l’app te prévient quand le cours la dépasse.</p>';
}
const derniereCloture = (m) =>
  avecMarche(m, () => {
    const x = seancesRecues[seancesRecues.length - 1];
    return x && x.p && x.d === joursReels[nbReelles - 1]
      ? joursReels[nbReelles - 2]
      : joursReels[nbReelles - 1];
  });
async function remplirSocietes(sel, m, t) {
  if (!marchesCharges[m]) {
    sel.innerHTML = '<option value="">Chargement…</option>';
    try {
      await chargerUSA();
    } catch {
      sel.innerHTML = '<option value="">Chargement impossible</option>';
      return;
    }
  }
  sel.innerHTML = [...marchesCharges[m].S]
    .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
    .map(
      (x) =>
        `<option value="${echapper(x.t)}">${echapper(x.n)}${m === 'us' ? ` (${echapper(x.t)})` : ''}</option>`,
    )
    .join('');
  sel.value = marchesCharges[m].ix[t] !== undefined ? t : m === 'us' ? 'NOVA' : 'ARG';
}
function aiderAlerte() {
  const m = $('a-m').value,
    t = $('a-t').value,
    k = $('a-k').value,
    p = marchesCharges[m] && t ? avecMarche(m, () => cours[nbReelles - 1][indexSociete[t]]) : null;
  $('a-vl').textContent =
    k === 'j' ? 'Variation, en %' : 'Limite, en ' + SYMBOLES[DEVISE_DU_MARCHE[m]];
  $('a-s').textContent = p
    ? `Dernier cours : ${formatDecimal(p)} ${SYMBOLES[DEVISE_DU_MARCHE[m]]}`
    : '';
}
async function ouvrirAlerte(m, t) {
  $('a-m').value = m;
  $('a-k').value = 'b';
  $('a-v').value = '';
  $('ald').showModal();
  await remplirSocietes($('a-t'), m, t);
  aiderAlerte();
}
$('a-m').onchange = async () => {
  const m = $('a-m').value;
  await remplirSocietes($('a-t'), m, '');
  aiderAlerte();
};
$('a-t').onchange = $('a-k').onchange = aiderAlerte;
$('a-no').onclick = () => $('ald').close();
$('alf').onsubmit = (e) => {
  e.preventDefault();
  const m = $('a-m').value,
    t = $('a-t').value,
    k = $('a-k').value,
    v = +$('a-v').value;
  if (!marchesCharges[m] || !t || !(v > 0)) {
    $('a-s').textContent =
      v > 0
        ? 'Aucune société choisie : la liste n’est pas encore chargée. Attends un instant, ou choisis de nouveau la bourse.'
        : 'Écris un nombre plus grand que zéro.';
    return;
  }
  if (alertes.length >= MAX_ALERTES) {
    $('a-s').textContent =
      `Tu as déjà ${MAX_ALERTES} alertes, le maximum. Supprimes-en une avant d’en créer une autre.`;
    return;
  }
  const p = avecMarche(m, () => cours[nbReelles - 1][indexSociete[t]]);
  if ((k === 'b' && p <= v) || (k === 'h' && p >= v)) {
    $('a-s').textContent =
      `C’est déjà le cas : dernier cours ${formatDecimal(p)} ${SYMBOLES[DEVISE_DU_MARCHE[m]]}. Choisis une autre limite.`;
    return;
  }
  alertes.push({
    i: Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    t,
    m,
    k,
    v,
    f: derniereCloture(m),
  });
  alertes = alertesValides(alertes);
  $('ald').close();
  garderAlertes();
  if (ongletActif !== 'real') dire('Alerte créée. Tu la retrouves dans Portefeuille.');
};
document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-anew]'),
    r = e.target.closest('[data-are]'),
    x = e.target.closest('[data-asu]');
  if (n) {
    const us = ongletActif === 'etude' ? estUSA : marchePortefeuille === 'us';
    ouvrirAlerte(us ? 'us' : 'ma', ongletActif === 'etude' && !INDICES[symbole] ? symbole : '');
  }
  if (r) {
    const a = alertes.find((a) => a.i === r.dataset.are);
    if (a) {
      const p = avecMarche(a.m, () => cours[nbReelles - 1][indexSociete[a.t]]);
      if ((a.k === 'b' && p <= a.v) || (a.k === 'h' && p >= a.v)) {
        $('rmsg').textContent =
          `${nomAlerte(a)} est encore ${a.k === 'b' ? 'sous' : 'au-dessus de'} ta limite. Crée une nouvelle alerte avec une autre limite.`;
        return;
      }
      a.i = Date.now().toString(36) + 'r';
      a.f = derniereCloture(a.m);
      delete a.vu;
      garderAlertes();
    }
  }
  if (x) {
    alertes = alertes.filter((a) => a.i !== x.dataset.asu);
    garderAlertes();
  }
  if (e.target.id === 'alvu') {
    for (const a of alertes) if (verifierAlerte(a)) a.vu = 1;
    garderAlertes();
  }
  if (e.target.id === 'jask') {
    sujetAssistant = 'reel';
    ouvrirAssistant().then(() => poserQuestion('Relis mon journal avec moi', 'm:journal'));
  }
});
// Semaine : gain hors argent ajouté ou retiré, et part de chaque action. À appeler dans la vue du portefeuille
function gainSemaine(r) {
  const D = nbReelles - 1,
    z = new Date(joursReels[D] + 'T12:00Z');
  z.setUTCDate(z.getUTCDate() - 7);
  const x = z.toISOString().slice(0, 10);
  let a = D;
  while (a > 0 && joursReels[a] > x) a--;
  const g = r.ga[D - r.s0] - (a >= r.s0 ? r.ga[a - r.s0] : 0),
    mg = r.mg[D - r.s0] - (a >= r.s0 ? r.mg[a - r.s0] : 0),
    C = {};
  for (const o of r.T) {
    const c = (C[o.t] ??= { q0: 0, q1: 0, f: 0, l: 0 });
    if (o.k <= a) c.q0 += o.s === 'A' ? o.q : -o.q;
    else c.f += o.s === 'A' ? -(o.q * o.p + o.fr) : o.q * o.p - o.fr;
    c.q1 += o.s === 'A' ? o.q : -o.q;
    c.l = o.p;
  }
  const l = Object.entries(C)
    .filter(([, c]) => c.q0 > 1e-9 || c.f)
    .map(([t, c]) => [
      t,
      Math.max(0, c.q1) * (cours[D][indexSociete[t]] ?? c.l) -
        Math.max(0, c.q0) * (cours[a][indexSociete[t]] ?? c.l) +
        c.f,
    ])
    .sort((x, y) => y[1] - x[1]);
  return { a: joursReels[a], g, mg, l, n: r.T.filter((o) => o.k > a).length };
}
function dessinerSemaine(r) {
  const w = gainSemaine(r),
    b = w.l[0],
    c = w.l[w.l.length - 1],
    nm = (t) => echapper(societes[indexSociete[t]].n);
  $('rsem').innerHTML =
    `<b>Depuis le ${formatDate(w.a, { day: 'numeric', month: 'short' })}</b> <span class="${classeSigne(w.g)}">${montantSigne(w.g)}</span>` +
    (b && b[1] > 0.5
      ? ` · Meilleure : ${nm(b[0])} <span class="g">${montantSigne(b[1])}</span>`
      : '') +
    (c && c[1] < -0.5
      ? ` · Moins bonne : ${nm(c[0])} <span class="l">${montantSigne(c[1])}</span>`
      : '') +
    ` · Le même argent dans ${echapper(nomReference())} : ${montantSigne(w.mg)}`;
}
// Journal : ce qui s'est passé depuis chaque raison écrite
function dessinerJournal(r) {
  const J = r.T.filter((o) => o.n),
    D = nbReelles - 1;
  $('jsum').textContent =
    `Mon journal (${J.length} raison${J.length > 1 ? 's' : ''} pour ${r.T.length} opérations)`;
  $('rjl').innerHTML =
    (J.length
      ? [...J]
          .reverse()
          .map((o) => {
            const p = cours[D][indexSociete[o.t]],
              m = unSeulMarche(r) ? indiceMarche[D] / indiceMarche[o.k] - 1 : null,
              e = p ? p / o.p - 1 : null;
            return `<div class="jr"><b>${o.s === 'A' ? 'Achat' : 'Vente'} ${echapper(societes[indexSociete[o.t]].n)}, ${formatDate(o.d)}</b><p>« ${echapper(o.n)} »</p><small>${e === null ? '' : `Depuis, le cours a fait <span class="${classeSigne(e)}">${formatPourcent(e)}</span>`}${m === null || e === null ? '' : ` et ${echapper(nomReference())} <span class="${classeSigne(m)}">${formatPourcent(m)}</span>`}</small></div>`;
          })
          .join('') + `<button type="button" id="jask">Relire mon journal avec l’assistant</button>`
      : '<p>Écris en une phrase pourquoi tu achètes ou tu vends. Dans quelques mois, tu verras si tes raisons étaient bonnes, pas seulement si tu as eu de la chance.</p>') +
    (J.length < r.T.length
      ? '<p class="s">Pour ajouter une raison, clique sur « Modifier » à côté d’une opération.</p>'
      : '');
}
const unSeulMarche = (r) => r.um.length === 1;

// ===== 17-assistant.js =====
// Assistant : les chiffres du portefeuille, les calculs d’essai et la fenêtre de discussion

let sujetAssistant = 'reel',
  messagesAssistant = { reel: [], simu: [] },
  reponseEnCours = false;
{
  const g = lireLocal('bvc-chat');
  for (const k in messagesAssistant)
    if (Array.isArray(g[k]))
      messagesAssistant[k] = g[k]
        .filter((x) => x && (x.r === 'u' || x.r === 'a') && typeof x.t === 'string')
        .slice(-30);
}
const arrondi2 = (x) =>
    x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100,
  enPourcent = (x) => (x === null || x === undefined ? null : arrondi2(x * 100));
const marchesDetenus = () => {
  const a = operations.some((o) => marcheDe(o) === 'ma'),
    b = operations.some((o) => marcheDe(o) === 'us');
  return a && b ? 'all' : b ? 'us' : 'ma';
};
// Met en place le portefeuille demandé (avec des ordres d'essai en plus), exécute f, puis remet tout comme avant
function avecOrdresEssai(w, plus, f) {
  if (w === 'reel') {
    const k = operations;
    let x;
    operations = [...operations, ...plus];
    try {
      x = vuePortefeuille(marchesDetenus(), deviseAffichee);
    } finally {
      operations = k;
    }
    if (!x) return null;
    const c = photoMarche();
    activerMarche(x.V);
    partie = { v: 3, cap: 1e5, seed: 0, s0: x.R.s0, day: nbReelles - 1, tx: [] };
    try {
      return f(x.R);
    } finally {
      activerMarche(c);
    }
  }
  const c = photoMarche();
  try {
    if (partieEnAttente) activerMarche(marchesCharges[marcheActif]);
    partie = { ...partie, tx: [...partie.tx, ...plus] };
    return f(rejouerOrdres());
  } finally {
    activerMarche(c);
  }
}
// Risque mesuré seulement sur les actions qui ont au moins 60 séances de cours
function risquePositions(h, v) {
  const D = partie.day,
    ok = Object.keys(h).filter((t) => D >= 60 && cours[D - 60][indexSociete[t]]),
    pv = (t) => h[t].q * (cours[D][indexSociete[t]] || 0),
    part = ok.reduce((a, t) => a + pv(t), 0),
    r = [];
  if (!part) return null;
  for (let d = Math.max(1, D - 249); d <= D; d++) {
    if (trousDeDonnees.has(d) || ok.some((t) => !cours[d - 1][indexSociete[t]])) continue;
    r.push(
      ok.reduce(
        (a, t) =>
          a + (pv(t) / part) * (cours[d][indexSociete[t]] / cours[d - 1][indexSociete[t]] - 1),
        0,
      ),
    );
  }
  if (r.length < 30) return null;
  const a = moyenne(r),
    pertes = pertesExtremes(r);
  return {
    vol: Math.sqrt((r.reduce((x, q) => x + (q - a) ** 2, 0) / (r.length - 1)) * SEANCES_PAR_AN),
    va: pertes.va * part,
    es: pertes.es * part,
    part: part / v,
    n: r.length,
  };
}
// Rassemble en un seul objet les chiffres déjà calculés, que l'assistant n'a plus qu'à expliquer
function faitsPortefeuille(w, plus = []) {
  return avecOrdresEssai(w, plus, (R) => {
    const D = partie.day,
      rl = w === 'reel',
      h = R.h,
      v = R.v,
      sec = {},
      pf = (t, n) => {
        const a = cours[D][indexSociete[t]],
          b = cours[D - n]?.[indexSociete[t]];
        return a && b ? a / b - 1 : null;
      };
    const pos = Object.keys(h)
      .map((t) => {
        const s = societes[indexSociete[t]],
          p = cours[D][indexSociete[t]] ?? 0,
          z = h[t].q * p;
        sec[s.s] = (sec[s.s] || 0) + z;
        const q = risquePositions({ [t]: h[t] }, v);
        return {
          t,
          nom: s.n,
          code: titreCourt(t),
          bourse: s.m === 'us' || (!rl && estUSA) ? 'USA' : 'Casablanca',
          secteur: s.s,
          quantite: arrondi2(h[t].q),
          prix_achat_moyen_frais_compris: arrondi2(h[t].c / h[t].q),
          cours: arrondi2(p),
          valeur: Math.round(z),
          poids_pct: enPourcent(z / v),
          gain: Math.round(z - h[t].c),
          gain_pct: enPourcent(z / h[t].c - 1),
          un_mois_pct: enPourcent(pf(t, 21)),
          un_an_pct: enPourcent(pf(t, 250)),
          volatilite_annuelle_pct: q ? enPourcent(q.vol) : null,
        };
      })
      .sort((a, b) => b.valeur - a.valeur);
    const k = risquePositions(h, v),
      o = {
        portefeuille: rl ? 'vrai portefeuille' : 'simulation, argent fictif',
        devise: symboleDevise,
        date_des_cours: nomSeance(D),
        valeur: Math.round(v),
        nombre_de_societes: pos.length,
        positions: pos,
        secteurs_pct: Object.fromEntries(
          Object.entries(sec)
            .sort((a, b) => b[1] - a[1])
            .map(([a, b]) => [a, enPourcent(b / v)]),
        ),
        risque: k
          ? {
              volatilite_annuelle_pct: enPourcent(k.vol),
              var_95_un_jour: Math.round(k.va),
              expected_shortfall_95_un_jour: Math.round(k.es),
              part_du_portefeuille_mesuree_pct: enPourcent(k.part),
              seances: k.n,
            }
          : 'pas assez d’historique de cours',
      };
    if (rl) {
      const mg = R.mg[R.mg.length - 1];
      Object.assign(o, {
        gain_total: Math.round(R.g),
        gain_en_cours: Math.round(R.lat),
        gain_deja_encaisse: Math.round(R.rea),
        dividendes_nets: Math.round(R.div),
        frais: Math.round(R.fee),
        frais_en_partie_estimes: R.est,
        total_achete: Math.round(R.buy),
        total_vendu: Math.round(R.sale),
        premier_achat: R.T[0].d,
        meme_argent_dans_l_indice: {
          indice: R.um.map((m) => (m === 'ma' ? 'MASI' : 'S&P 500')).join(' + '),
          gain: Math.round(mg),
        },
        pire_baisse_pct: enPourcent(mesurerRisque(R).dd),
        lignes_a_verifier: R.W,
        operations: R.T.slice(-50).map(
          (x) =>
            `${x.d} ${x.s === 'A' ? 'achat' : 'vente'} ${arrondi2(x.q)} ${societes[indexSociete[x.t]].n} à ${arrondi2(x.p)}${x.fr ? `, frais ${arrondi2(x.fr)}` : ''}${x.n ? ` ; raison écrite : « ${x.n} »` : ''}`,
        ),
      });
    } else
      Object.assign(o, {
        argent_disponible: Math.round(R.cash),
        budget_de_depart: partie.cap,
        gain_total: Math.round(v - partie.cap),
        gain_deja_encaisse: Math.round(R.real),
        dividendes_nets: Math.round(R.div),
        frais: Math.round(R.fees),
        indice_meme_periode_pct: {
          [nomsIndices[0]]: enPourcent(indiceMarche[D] / indiceMarche[partie.s0] - 1),
        },
        partie_dans_le_futur_simule: D >= nbReelles,
        operations: partie.tx
          .slice(-50)
          .map(
            (x) =>
              `${nomSeance(x.d)} ${x.s === 'A' ? 'achat' : 'vente'} ${x.q} ${societes[indexSociete[x.t]].n} à ${arrondi2(x.p)}`,
          ),
      });
    return o;
  });
}
// Points à regarder : [couleur, titre, détail, question du bouton, sujet]
function pointsARegarder(f) {
  const c = [],
    p = f.positions,
    a = p[0],
    s = Object.entries(f.secteurs_pct)[0],
    U = ' ' + f.devise;
  if (!a) return c;
  c.push([
    a.poids_pct > 35 ? 'r' : a.poids_pct > 20 ? 'o' : 'v',
    `${a.nom} pèse ${formatEntier(a.poids_pct)} %`,
    a.poids_pct > 20
      ? `Une baisse de 10 % de cette action coûterait ${formatEntier(a.valeur * 0.1)}${U}.`
      : 'Aucune action ne domine ton portefeuille.',
    `${a.nom} pèse ${formatEntier(a.poids_pct)} % de mon portefeuille. Qu’est-ce que ça change pour moi ?`,
    'm:diversification',
  ]);
  c.push([
    p.length < 5 ? 'r' : p.length < 10 ? 'o' : 'v',
    `${p.length} société${p.length > 1 ? 's' : ''}, ${formatEntier(s[1])} % en ${s[0]}`,
    p.length < 10
      ? 'Avec peu de sociétés, une seule mauvaise nouvelle compte beaucoup.'
      : 'Tes sociétés sont assez nombreuses pour amortir un accident.',
    'Est-ce que mon portefeuille est assez diversifié ?',
    'm:diversification',
  ]);
  if (f.meme_argent_dans_l_indice) {
    const d = f.gain_total - f.meme_argent_dans_l_indice.gain;
    c.push([
      d >= 0 ? 'v' : 'o',
      `${signe(d)}${U} face à l’indice`,
      `Toi : ${signe(f.gain_total)}${U}. Le même argent dans l’indice : ${signe(f.meme_argent_dans_l_indice.gain)}${U}.`,
      'D’où vient mon écart avec l’indice ? Quelles opérations ont le plus compté ?',
      'm:indice',
    ]);
  }
  const z = [...p].sort((x, y) => x.gain - y.gain)[0];
  if (z.gain < 0)
    c.push([
      z.gain_pct < -15 ? 'r' : 'o',
      `${z.nom} : ${signe(z.gain)}${U}`,
      `${formatDecimal(z.gain_pct).replace('-', '−')} % par rapport à ton prix d’achat.`,
      `Je perds sur ${z.nom}. Comment réfléchir à la suite, sans me précipiter ?`,
      'm:vendre',
    ]);
  else if (f.risque.var_95_un_jour)
    c.push([
      'v',
      `Risque d’un jour : ${formatEntier(f.risque.var_95_un_jour)}${U}`,
      'Environ 1 jour sur 20, la perte dépasse ce montant.',
      'Explique-moi la VaR avec mes chiffres.',
      'var',
    ]);
  return c;
}
const signe = (x) => (x >= 0.5 ? '+' : x <= -0.5 ? '−' : '') + formatEntier(Math.abs(x));
// Les calculs que l'assistant peut demander. Aucun ne modifie le portefeuille
const CALCULS = {
  societe([m, t]) {
    return dansMarche(m, () => {
      const j = nbReelles - 1,
        k = indexSociete[t],
        s = societes[k],
        p = cours[j][k],
        g = (n) => (cours[j - n]?.[k] ? enPourcent(p / cours[j - n][k] - 1) : null),
        A = cours
          .slice(Math.max(0, nbReelles - 250), nbReelles)
          .map((r) => r[k])
          .filter(Boolean),
        r = A.slice(1).map((x, i) => x / A[i] - 1),
        a = r.length > 30 ? moyenne(r) : 0,
        f = m === 'ma' ? fiches[t] : null;
      return {
        nom: s.n,
        code: t,
        bourse: m === 'us' ? 'USA' : 'Casablanca',
        secteur: s.s,
        activite: f?.ac || null,
        date: joursReels[j],
        cours: arrondi2(p),
        devise: symboleDevise,
        un_mois_pct: g(21),
        six_mois_pct: g(125),
        un_an_pct: g(250),
        plus_haut_1an: arrondi2(Math.max(...A)),
        plus_bas_1an: arrondi2(Math.min(...A)),
        volatilite_annuelle_pct:
          r.length > 30
            ? enPourcent(
                Math.sqrt(
                  (r.reduce((x, q) => x + (q - a) ** 2, 0) / (r.length - 1)) * SEANCES_PAR_AN,
                ),
              )
            : null,
        dividendes_bruts_1an:
          m === 'ma' ? arrondi2(dividendesUnAn(t)) : 'non disponibles dans l’app',
        rendement_dividende_pct: m === 'ma' ? enPourcent(dividendesUnAn(t) / p) : null,
        publications: (f?.pub || []).slice(0, 6).map((x) => x[0] + ' ' + x[1]),
      };
    });
  },
  // Combien le portefeuille gagnerait ou perdrait si ses actions variaient d'un pourcentage donné
  scenario(w, i) {
    const f = faitsPortefeuille(w),
      X = {};
    for (const a of (Array.isArray(i.actions) ? i.actions : []).slice(0, 20)) {
      const k = f.positions.find((p) => p.nom === a.societe)?.t;
      if (!k) throw Error(a.societe + ' n’est pas dans le portefeuille');
      X[k] = Math.max(-100, +a.pct || 0);
    }
    const d = f.positions.map((p) => ({
        nom: p.nom,
        variation_pct: X[p.t] ?? (+i.toutes_pct || 0),
        effet: Math.round((p.valeur * (X[p.t] ?? (+i.toutes_pct || 0))) / 100),
      })),
      e = d.reduce((a, x) => a + x.effet, 0);
    return {
      effet_total: e,
      effet_pct: enPourcent(e / f.valeur),
      nouvelle_valeur: f.valeur + e,
      devise: f.devise,
      detail: d.filter((x) => x.effet),
    };
  },
  // À quoi ressemblerait le portefeuille après des ordres imaginés, au dernier cours, frais compris
  essai(w, ordres) {
    const O = ordres.slice(0, 15),
      plus = [],
      av = faitsPortefeuille(w),
      tenu = Object.fromEntries(av.positions.map((p) => [p.t, p.quantite]));
    let flux = 0,
      fr = 0;
    if (!O.length) throw Error('Aucun ordre donné');
    for (const o of O) {
      const m = o.marche,
        t = o.code,
        nom = dansMarche(m, () => societes[indexSociete[t]].n),
        q = +o.quantite,
        s = o.sens === 'vente' ? 'V' : 'A',
        k = w === 'reel' ? cleTitre(m, t) : t;
      if (!(q > 0)) throw Error('Quantité invalide');
      if (s === 'V' && q > (tenu[k] || 0) + 1e-9)
        throw Error(`Tu as seulement ${tenu[k] || 0} actions ${nom} en portefeuille.`);
      tenu[k] = (tenu[k] || 0) + (s === 'A' ? q : -q);
      const [p, d, fe] =
          w === 'reel'
            ? dansMarche(m, () => [
                cours[nbReelles - 1][indexSociete[t]],
                joursReels[nbReelles - 1],
                tauxFrais,
              ])
            : avecOrdresEssai(w, [], () => [
                cours[partie.day][indexSociete[t]],
                partie.day,
                tauxFrais,
              ]),
        c = w === 'reel' ? tauxDeChange(DEVISE_DU_MARCHE[m], deviseAffichee, '9999') : 1;
      if (!p) throw Error(nom + ' n’a pas de cours.');
      plus.push(w === 'reel' ? { d, s, t, q, p, f: null, m } : { t, s, q, p, d });
      fr += q * p * fe * c;
      flux += (s === 'A' ? -1 : 1) * q * p * c;
    }
    if (w === 'simu' && av.argent_disponible + flux - fr < 0)
      throw Error('Il n’y a pas assez d’argent disponible dans la simulation.');
    const ap = faitsPortefeuille(w, plus),
      v = (f) => ({
        valeur: f.valeur,
        nombre_de_societes: f.nombre_de_societes,
        poids_pct: Object.fromEntries(f.positions.map((p) => [p.nom, p.poids_pct])),
        secteurs_pct: f.secteurs_pct,
        risque: f.risque,
      });
    return {
      devise: av.devise,
      argent_recu_ou_depense: Math.round(flux - fr),
      frais_estimes: arrondi2(fr),
      avant: v(av),
      apres: v(ap),
    };
  },
};
// Mise en forme limitée : gras, listes, paragraphes. Tout le reste est affiché comme du texte
function miseEnForme(t) {
  let h = '',
    l = '';
  for (const x of echapper(t).replace(/&#42;/g, '*').split('\n')) {
    const b = x.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/),
      k = b ? (b[1] ? 'ul' : 'ol') : '',
      y = (b ? b[3] : x.replace(/^#+\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (l && k !== l && (k || y.trim())) {
      h += `</${l}>`;
      l = '';
    }
    if (k) {
      if (!l) {
        h += `<${k}>`;
        l = k;
      }
      h += `<li>${y}</li>`;
    } else if (y.trim()) h += `<p>${y}</p>`;
  }
  return h + (l ? `</${l}>` : '');
}
const QUESTIONS_EXEMPLES = ['m:bilan', 'm:ameliorer', 'm:scenario', 'm:apprendre'];
const boutonsQuestions = (l) =>
  l
    .map(
      ([t, k]) =>
        `<button type="button" data-aq="${echapper(t)}" data-as="${echapper(k)}">${echapper(t)}</button>`,
    )
    .join('');
function afficherDiscussion(bas) {
  const m = messagesAssistant[sujetAssistant];
  for (const b of $('asw').children)
    b.setAttribute('aria-pressed', b.dataset.aw === sujetAssistant);
  $('asl').innerHTML =
    m
      .map(
        (x) =>
          `<div class="am ${x.r}">${x.r === 'u' ? `<p>${echapper(x.t)}</p>` : miseEnForme(x.t)}</div>`,
      )
      .join('') +
    (reponseEnCours ? '<div class="am a"><p class="s">Je regarde tes chiffres…</p></div>' : '');
  $('asx').hidden = !m.length || reponseEnCours;
  $('asg').disabled = reponseEnCours;
  $('asq').innerHTML = reponseEnCours
    ? ''
    : boutonsQuestions(
        m.length
          ? (m.at(-1).s || []).filter((x) => LIENS[x?.[1]] || LECON_PAR_CLE[x?.[1]])
          : suite(...QUESTIONS_EXEMPLES),
      );
  if (bas) {
    // On montre le début de la réponse, pas la fin
    const derniere = $('asl').lastElementChild?.previousElementSibling;
    $('asd').scrollTop = derniere ? derniere.offsetTop - $('asd').offsetTop - 8 : 1e9;
  }
}
let faitsEnvoyes = null;
async function ouvrirAssistant() {
  $('as').hidden = false;
  $('asb').innerHTML = '<p class="s">Calcul du bilan…</p>';
  afficherDiscussion();
  if (!pret) {
    $('asb').innerHTML = '<p class="s">L’app charge encore. Réessaie dans un instant.</p>';
    return;
  }
  const w = sujetAssistant;
  try {
    if (w === 'reel' && operations.length) {
      const m = marchesDetenus();
      await Promise.all([
        m !== 'ma' && !marchesCharges.us && chargerUSA(),
        (m === 'all' || DEVISE_DU_MARCHE[m] !== deviseAffichee) &&
          !joursTaux.length &&
          chargerTaux(),
      ]);
    }
  } catch {
    $('asb').innerHTML = '<p class="s">Certaines données n’ont pas pu se charger. Réessaie.</p>';
    return;
  }
  if (w !== sujetAssistant) return;
  faitsEnvoyes = faitsPortefeuille(w);
  if (faitsEnvoyes && !faitsEnvoyes.positions.length && !faitsEnvoyes.operations.length)
    faitsEnvoyes = null;
  $('asb').innerHTML = faitsEnvoyes
    ? `<p class="s">${w === 'reel' ? 'Ton vrai portefeuille' : 'Ta simulation'} : ${formatEntier(faitsEnvoyes.valeur)} ${faitsEnvoyes.devise}, cours du ${echapper(faitsEnvoyes.date_des_cours)}</p>` +
      pointsARegarder(faitsEnvoyes)
        .map(
          ([c, t, d, q, k]) =>
            `<button type="button" class="ac ${c}" data-aq="${echapper(q)}" data-as="${k}"><b>${echapper(t)}</b><small>${echapper(d)}</small></button>`,
        )
        .join('')
    : `<p>${w === 'reel' ? 'Ajoute d’abord tes achats et tes ventes dans Portefeuille. Ensuite, je pourrai les regarder avec toi.' : 'Ta simulation est vide. Achète quelques actions, puis reviens.'}</p><button type="button" class="pri" data-ago="${w === 'reel' ? 'real' : 'act'}">${w === 'reel' ? 'Aller à Portefeuille' : 'Choisir des actions'}</button>`;
  $('asi').disabled = false;
  $('asp').textContent =
    'Petit modèle entraîné pour cette app : il peut mal comprendre. La décision est toujours à toi.';
  afficherDiscussion(messagesAssistant[w].length > 0);
  if (innerWidth > 760) $('asi').focus();
}
// « sujet » est connu quand la question vient d'un bouton : pas besoin du modèle
async function poserQuestion(q, sujet) {
  q = q.trim().slice(0, 1500);
  if (!q || reponseEnCours) return;
  const w = sujetAssistant,
    m = messagesAssistant[w];
  m.push({ r: 'u', t: q });
  reponseEnCours = true;
  afficherDiscussion(true);
  let r;
  try {
    faitsEnvoyes = faitsPortefeuille(w);
    r = await repondre(q, w, faitsEnvoyes, sujet);
  } catch {
    r = { t: 'Je n’ai pas pu répondre. Vérifie ta connexion et réessaie.', s: [] };
  }
  reponseEnCours = false;
  m.push({ r: 'a', t: r.t, s: r.s });
  messagesAssistant[w] = m.slice(-30);
  ecrireLocal('bvc-chat', messagesAssistant);
  if (sujetAssistant === w) afficherDiscussion(true);
}
$('asbt').onclick = () => {
  if ($('as').hidden) {
    if (ongletActif === 'real') sujetAssistant = 'reel';
    else if (ongletActif !== 'etude' && ongletActif !== 'info') sujetAssistant = 'simu';
    ouvrirAssistant();
  } else fermerAssistant();
};
const fermerAssistant = () => {
  $('as').hidden = true;
  $('asbt').focus();
};
$('asz').onclick = fermerAssistant;
$('asw').onclick = (e) => {
  const k = e.target.closest('[data-aw]')?.dataset.aw;
  if (k && k !== sujetAssistant && !reponseEnCours) {
    sujetAssistant = k;
    ouvrirAssistant();
  }
};
$('asx').onclick = () => {
  messagesAssistant[sujetAssistant] = [];
  ecrireLocal('bvc-chat', messagesAssistant);
  afficherDiscussion();
  $('asd').scrollTop = 0;
  if (!$('asi').disabled) $('asi').focus();
};
$('asf').onsubmit = (e) => {
  e.preventDefault();
  if (reponseEnCours) return;
  const v = $('asi').value;
  $('asi').value = '';
  poserQuestion(v);
};
$('asi').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!reponseEnCours) $('asf').requestSubmit();
  }
};
$('as').addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') fermerAssistant();
});
$('as').addEventListener('click', (e) => {
  const q = e.target.closest('[data-aq]'),
    g = e.target.closest('[data-ago]');
  if (q) poserQuestion(q.dataset.aq, q.dataset.as);
  if (g) {
    fermerAssistant();
    ouvrirOnglet(g.dataset.ago, true);
  }
});

// ===== 18-demarrage.js =====
// Sauvegardes, nouvelles séances et démarrage

const entierEntre = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
// Refuse une sauvegarde abîmée ou modifiée à la main
const partieValide = (o) =>
  o &&
  o.v === 3 &&
  (o.cap === undefined || (o.cap >= 1000 && o.cap <= 1e8)) &&
  Number.isInteger(o.seed) &&
  entierEntre(o.s0, 0, nbReelles - 1) &&
  entierEntre(o.day, o.s0, nbReelles + MAX_SEANCES_SIMULEES - 1) &&
  Array.isArray(o.tx) &&
  o.tx.every(
    (t) =>
      indexSociete[t.t] !== undefined &&
      entierEntre(t.q, 1, 1e9) &&
      t.p > 0 &&
      entierEntre(t.d, o.s0, o.day),
  );
// Abandonne une promesse trop lente
const avecDelai = (p, ms) =>
  Promise.race([p, new Promise((_, r) => setTimeout(() => r(Error('délai')), ms))]);
// ---------- Séances ajoutées chaque soir par la tâche automatique ----------
// Chaque document « seances/AAAA-MM-JJ » contient les lignes recopiées du site de la Bourse ; l'app les relit et les contrôle

const lireNombreFr = (x) => +x.replace(/ /g, '').replace(',', '.'),
  MOTIF_NOMBRE = '\\d{1,3}(?: \\d{3})*,\\d\\d',
  MOTIF_LIGNE = new RegExp(
    `^([A-Z0-9]{3}) (T|NT|S) .*?(${MOTIF_NOMBRE}) (${MOTIF_NOMBRE}|-) ([+-]?\\d+,\\d+%|-%) (${MOTIF_NOMBRE}|-)$`,
  );
function lireLigneCours(x, pv) {
  const m = String(x).replace(/\s+/g, ' ').replace(/−/g, '-').trim().match(MOTIF_LIGNE);
  if (!m) return null;
  let p = pv[m[1]];
  if (!p) return null;
  // « 31 663,00 » peut être 31 titres puis 663,00 DH : on garde la lecture la plus proche du cours précédent
  const g = m[3].split(' '),
    c = g.map((_, i) => lireNombreFr(g.slice(i).join(' '))).filter((v) => v > 0),
    v = c.sort((a, b) => Math.abs(Math.log(a / p)) - Math.abs(Math.log(b / p)))[0];
  return {
    t: m[1],
    c: v,
    o: m[4] === '-' ? null : lireNombreFr(m[4]),
    vol: m[6] === '-' ? 0 : lireNombreFr(m[6]),
  };
}
function ajouterSeances(docs, T) {
  const C = T[0].trim().split('\n'),
    I = T[3].trim().split('\n'),
    H = C[0].split(',').slice(2);
  let c = C[C.length - 1].split(','),
    q = I[I.length - 1].split(',');
  seancesRecues = [];
  const bd = (a, b) => {
    let n = 0;
    const z = new Date(a + 'T12:00Z'),
      f = new Date(b + 'T12:00Z');
    while (z < f && n < 30) {
      z.setUTCDate(z.getUTCDate() + 1);
      if (z.getUTCDay() % 6) n++;
    }
    return n;
  };
  for (const x of [...docs]
    .filter((x) => /^\d{4}-\d\d-\d\d$/.test(x?.d) && Array.isArray(x.r) && Array.isArray(x.i))
    .sort((a, b) => (a.d < b.d ? -1 : 1))) {
    if (x.d <= c[0] || x.d > aujourdhui() || !(new Date(x.d + 'T12:00Z').getUTCDay() % 6)) continue;
    const pv = Object.fromEntries(H.map((t, i) => [t, +c[i + 2] || 0])),
      lim = 1.105 ** Math.max(1, bd(c[0], x.d)),
      good = (a, b) => typeof a === 'number' && a > 0 && a <= b * lim && a >= b / lim,
      E = {},
      no = [];
    for (const l of x.r) {
      const z = lireLigneCours(l, pv);
      if (!z) continue;
      good(z.c, pv[z.t]) ? (E[z.t] = z) : no.push(z.t);
    }
    const J = [+q[1], +q[4], +c[1], +q[7]];
    if (Object.keys(E).length < H.length * 0.7 || !x.i.slice(0, 4).every((v, i) => good(v, J[i])))
      continue;
    const [a, b, g, k] = x.i;
    c = [x.d, g, ...H.map((t, i) => (E[t] ? E[t].c : c[i + 2]))];
    C.push(c.join(','));
    const mx = Math.max,
      mn = Math.min;
    q = [x.d, a, mx(a, +q[1]), mn(a, +q[1]), b, mx(b, +q[4]), mn(b, +q[4]), k];
    I.push(q.join(','));
    seancesRecues.push({
      d: x.d,
      E,
      no,
      p: x.p === true,
      h: /^\d\d:\d\d$/.test(x.h || '') ? x.h : '',
    });
  }
  T[0] = C.join('\n') + '\n';
  T[3] = I.join('\n') + '\n';
}
async function chargerSeances() {
  let S0 = [];
  try {
    const g = JSON.parse(localStorage.getItem('bvc-seances'));
    if (Array.isArray(g)) S0 = g;
  } catch {}
  let late = false;
  const net = (async () => {
    const db = await window.claude?.use?.('db');
    if (!db) return null;
    const s = await db.collection('seances').get(),
      a = s.docs.map((x) => JSON.parse(JSON.stringify(x.data())));
    if (!a.length) return null;
    try {
      localStorage.setItem('bvc-seances', JSON.stringify(a.slice(-400)));
    } catch {}
    if (late && JSON.stringify(a) !== JSON.stringify(S0))
      setTimeout(() => dire('Nouveaux cours disponibles : recharge la page pour les voir.'), 1500);
    return a;
  })().catch(() => null);
  const a = await Promise.race([
    net,
    new Promise((k) =>
      setTimeout(() => {
        late = true;
        k(null);
      }, 5000),
    ),
  ]);
  return a || S0;
}
// La partie garde sa place : son futur simulé recommence après les nouvelles séances réelles
function recalerPartie(o) {
  if (!o || o.v !== 3) return o;
  const b = o.L ?? nbReelles;
  if (b === nbReelles) return { ...o, L: nbReelles };
  const f = (i) => (i >= b ? i + nbReelles - b : Math.min(i, nbReelles - 1));
  return {
    ...o,
    L: nbReelles,
    s0: f(o.s0),
    day: f(o.day),
    tx: (o.tx || []).map((t) => ({ ...t, d: f(t.d) })),
  };
}
// Point d'entrée : charge les données, puis la partie, le portefeuille et les alertes
async function demarrer() {
  let got = null,
    on = false;
  try {
    const t = await Promise.all(
      ['cours.csv', 'societes.csv', 'dividendes.csv', 'indices.csv'].map(async (u) => {
        const r = await fetch(u);
        if (!r.ok) throw 0;
        return r.text();
      }),
    );
    nbSeancesFichier = t[0].trim().split('\n').length - 1;
    try {
      const k = [...t];
      ajouterSeances(await chargerSeances(), k);
      chargerDonnees(...k);
    } catch (e) {
      if (cours.length) throw e;
      seancesRecues = [];
      chargerDonnees(...t);
    }
    for (const e of document.querySelectorAll('.ld'))
      e.textContent = formatDate(joursReels[nbReelles - 1], {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    $('now').textContent = 'Aller au ' + formatDate(joursReels[nbReelles - 1]);
  } catch {
    $('perf').textContent = 'Impossible de charger les cours. Recharge la page.';
    return;
  }
  marchesCharges.ma = photoMarche();
  remplirMenus();
  fetch('bougies.txt')
    .then((r) => {
      if (!r.ok) throw 0;
      return r.text();
    })
    .then((t) => {
      for (const l of t.split('\n')) {
        const [k, s, v] = l.split('|');
        const z = marchesCharges.ma.OH;
        z[k] = { s: +s, r: v.split(';') };
      }
      marchesCharges.ma.XS.forEach((x, i) => {
        for (const k in x.E) {
          const e = x.E[k],
            b = marchesCharges.ma.OH[k];
          if (!b) continue;
          const o = e.o || e.c;
          b.r[marchesCharges.ma.LR + i - b.s] =
            `${o},${Math.max(o, e.c)},${Math.min(o, e.c)},${Math.round(e.vol / e.c)}`;
        }
      });
      dessinerGraphique();
    })
    .catch(() => {});
  if (!INDICES[reglagesGraphiques.e.sym] && indexSociete[reglagesGraphiques.e.sym] === undefined)
    reglagesGraphiques.e.sym = 'ARG';
  if (estMarche()) symbole = reglagesGraphiques.e.sym;
  partie = nouvellePartie(seanceApres('2024-01-02'));
  afficherSimulation();
  dire(estMarche() ? '' : 'Chargement de ta partie…');
  try {
    const l = recalerPartie(JSON.parse(localStorage.getItem(cleSauvegarde)));
    if (partieValide(l)) got = l;
  } catch {}
  try {
    await avecDelai(
      (async () => {
        const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
        if (!db || !user) throw 0;
        const id = await user.id();
        if (!id) throw 0;
        const d = db.doc('data/users/' + id + '/portefeuille2'),
          s = await d.get();
        if (!s.exists && s.metadata?.fromCache) throw 0;
        const c = s.exists ? recalerPartie(JSON.parse(JSON.stringify(s.data()))) : null;
        if (partieValide(c)) got = c;
        sauvegardeCompte = d;
        on = true;
        baseCompte = { db, id };
        await chargerDessins(db, id);
        await chargerOperations(db, id);
        await chargerAlertes(db, id);
      })(),
      10000,
    );
  } catch {
    sauvegardeCompte = null;
  }
  if (!on) {
    await chargerDessins();
    await chargerOperations();
    await chargerAlertes();
  }
  if (got) {
    partie = got;
    partie.cap ??= 100000;
  }
  construireFutur();
  pret = true;
  afficherSimulation();
  dessinerBarreOutils();
  marchesCharges.ma = photoMarche();
  afficherChoixMarche();
  chargerTaux()
    .then(() => estMarche() && dessinerFenetres())
    .catch(() => {});
  dessinerAlertes();
  if (alertes.some((a) => a.m === 'us'))
    chargerUSA()
      .then(dessinerAlertes)
      .catch(() => {});
  if (estPortefeuille()) {
    actualiserPortefeuille();
    setTimeout(dessinerGraphique, 120);
  } else {
    let z = '';
    try {
      z = localStorage.getItem('bvc-mk');
    } catch {}
    if (z === 'us') changerMarche('us');
  }
  dire(
    estMarche()
      ? ''
      : on
        ? 'Ta partie se sauvegarde sur ton compte.'
        : 'Ta partie se sauvegarde dans ce navigateur seulement.',
  );
}
const observateurDonut = new ResizeObserver(dessinerDonut);
observateurDonut.observe($('donut'));
demarrer();

// ===== 19-exemple.js =====
// Portefeuille d'exemple, pour découvrir l'app sans rien saisir

// Les prix viennent des cours du jour choisi : l'exemple reste juste si l'on refait les données
$('exemple').onclick = () => {
  // L'exemple remplace la liste entière : jamais si des opérations existent, même dans l'autre bourse
  if (operations.length) return;
  const ligne = (d, s, t, q, n = '', prixAvantDivision = 1) => ({
    d,
    s,
    t,
    q,
    p: Math.round(cours[seanceApres(d)][indexSociete[t]] * prixAvantDivision * 100) / 100,
    f: null,
    ...(n && { n }),
  });
  // L'exemple est marocain : on lit les cours de Casablanca, même si la simulation est sur USA
  operations = dansMarche('ma', () => [
    ligne('2024-02-05', 'A', 'ARG', 12, 'Banque solide, dividende régulier'),
    // Achat fait avant la division par 10 : l'app doit le convertir toute seule
    ligne('2024-09-10', 'A', 'OUR', 2, 'Je crois à la hausse des métaux', 10),
    ligne('2025-03-12', 'A', 'PHA', 15),
    ligne('2025-07-08', 'A', 'PRT', 10, 'Diversifier hors de la banque'),
    ligne('2025-11-18', 'V', 'ARG', 4),
    ligne('2026-04-14', 'A', 'SUC', 20),
  ]);
  if (marchePortefeuille === 'us') {
    marchePortefeuille = 'ma';
    try {
      localStorage.setItem('bvc-rm', 'ma');
    } catch {}
    afficherChoixMarche();
  }
  garderOperations();
  $('rmsg').textContent = 'Exemple chargé. Ce n’est pas une recommandation.';
};

// ===== 20-lecons.js =====
// Ce que l’assistant sait : des leçons courtes sur la bourse et la gestion d’un portefeuille

// Chaque leçon : [clé, titre, autres façons de le dire, texte, leçons à lire ensuite]
// Les autres noms servent aussi à entraîner le modèle (voir ia/entrainer.js)
const LECONS = [
  // ---------- Les bases ----------
  [
    'action',
    'Une action',
    ['action', 'une action en bourse', 'titre de propriété'],
    `Une action est une **part d’une société**. Si une société a 1 million d’actions et que tu en as 1 000, tu en possèdes 0,1 %.\n- Tu gagnes de deux façons : le cours monte, ou la société verse un dividende.\n- Tu peux perdre jusqu’à la totalité de ta mise si la société fait faillite.\n**Piège :** le prix d’une action seul ne dit rien. Une action à 50 DH peut être plus chère qu’une action à 5 000 DH, si l’on regarde ses bénéfices.`,
    ['per', 'dividende', 'capitalisation'],
  ],
  [
    'obligation',
    'Une obligation',
    ['obligation', 'obligations', 'bon du trésor'],
    `Une obligation est un **prêt** à un État ou à une entreprise. Tu reçois des intérêts, puis ton argent à une date fixée.\n- En général, elle bouge moins qu’une action.\n- Son prix baisse quand les taux d’intérêt montent.\n**Piège :** elle n’est pas sans risque. L’emprunteur peut ne pas rembourser, et l’inflation peut manger les intérêts.`,
    ['taux', 'allocation', 'inflation'],
  ],
  [
    'indice',
    'Un indice boursier',
    ['indice boursier', 'masi', 'masi 20', 's&p 500', 'nasdaq'],
    `Un indice mesure la **moyenne d’un groupe d’actions**. Le MASI suit les actions cotées à Casablanca, le S&P 500 environ 500 grandes sociétés américaines.\n- Il sert de repère : faire +8 % quand l’indice fait +15 %, c’est moins bien que le marché.\n- Les grandes sociétés y pèsent plus lourd que les petites.\n**Piège :** compare toujours avec un indice **dividendes compris**, sinon la comparaison t’avantage.`,
    ['alpha', 'etf', 'beta'],
  ],
  [
    'etf',
    'Un fonds indiciel (ETF)',
    ['etf', 'tracker', 'fonds indiciel', 'opcvm', 'gestion passive'],
    `Un ETF est un fonds coté qui **copie un indice**. En un seul achat, tu détiens un petit morceau de toutes ses sociétés.\n- **Avantage :** beaucoup de diversification pour peu de frais.\n- **Inconvénient :** tu auras le marché, avec ses baisses, jamais mieux que lui.\n**Piège :** certains ETF sont très spécialisés ou utilisent un levier. Lis toujours ce que le fonds copie, et ses frais annuels.`,
    ['diversification', 'frais', 'indice'],
  ],
  [
    'dividende',
    'Un dividende',
    ['dividende', 'dividendes', 'détachement du dividende', 'coupon'],
    `Un dividende est une **partie du bénéfice versée aux actionnaires**.\n- Le jour du détachement, le cours baisse en théorie du montant versé. Ce n’est donc pas de l’argent gratuit.\n- Pour le toucher, il faut avoir l’action avant ce jour-là.\n**Piège :** un rendement très élevé peut venir d’un cours qui s’est effondré. Regarde si le bénéfice couvre le dividende.`,
    ['rendement', 'payout', 'reinvestir'],
  ],
  [
    'rendement',
    'Le rendement du dividende',
    ['rendement du dividende', 'dividend yield', 'rendement en dividendes'],
    `**Rendement = dividende annuel ÷ cours × 100.**\nExemple : 5 DH de dividende pour une action à 125 DH, cela fait 4 %.\n- Il monte si le dividende monte, ou si le cours baisse.\n**Piège :** il est calculé sur le passé. La société peut réduire son dividende l’an prochain.`,
    ['payout', 'dividende', 'per'],
  ],
  [
    'payout',
    'Le taux de distribution',
    ['taux de distribution', 'payout ratio', 'part du bénéfice distribuée'],
    `**Taux de distribution = dividendes ÷ bénéfice net.**\nExemple : 60 M DH versés pour 100 M DH de bénéfice, soit 60 %.\n- Au-dessus de 100 %, la société verse plus qu’elle ne gagne : ce n’est pas tenable longtemps.\n**Nuance :** une société en forte croissance peut préférer garder ses bénéfices pour investir. Ce n’est pas un défaut.`,
    ['dividende', 'croissance', 'fcf'],
  ],
  [
    'capitalisation',
    'La capitalisation boursière',
    ['capitalisation boursière', 'market cap', 'valeur en bourse d’une société'],
    `**Capitalisation = cours × nombre d’actions.** C’est le prix de toute la société en bourse.\n- Les grandes capitalisations bougent souvent moins et se vendent plus facilement.\n- Les petites peuvent progresser vite, mais sont plus risquées et moins échangées.\n**Piège :** une capitalisation élevée ne veut pas dire que l’action est chère. Compare-la aux bénéfices.`,
    ['per', 'liquidite', 'flottant'],
  ],
  [
    'ipo',
    'Une introduction en bourse',
    ['introduction en bourse', 'ipo', 'entrée en bourse', 'souscrire à une introduction'],
    `Une introduction en bourse, c’est la **première vente d’actions au public**.\n- Avant de souscrire, lis le prospectus : pourquoi la société lève-t-elle de l’argent, et à quel prix par rapport à ses bénéfices ?\n- Si la demande est forte, tu reçois souvent moins d’actions que demandé.\n**Piège :** l’excitation des premiers jours. Le cours peut monter vite, puis retomber. Un historique court rend aussi le risque difficile à mesurer.`,
    ['prospectus', 'fomo', 'per'],
  ],
  [
    'split',
    'Une division d’actions',
    ['division d’actions', 'split', 'stock split', 'division du nominal'],
    `Une division multiplie le nombre d’actions et divise le cours d’autant. **La valeur de ta position ne change pas.**\nExemple : 2 actions à 3 000 DH deviennent 20 actions à 300 DH.\n- Le but est de rendre l’action plus accessible.\n**Piège :** sans correction, un graphique montre une chute de 90 % qui n’a jamais existé. L’app corrige ses cours et tes anciennes opérations.`,
    ['action', 'capitalisation'],
  ],
  [
    'flottant',
    'Le flottant',
    ['flottant', 'free float'],
    `Le flottant est la **part des actions qui s’échange vraiment** en bourse. Le reste est gardé par les grands actionnaires.\n- Flottant faible : quelques ordres suffisent à faire bouger le cours.\n**À retenir :** plus il est petit, plus il peut être difficile de vendre vite au prix voulu.`,
    ['liquidite', 'capitalisation'],
  ],
  [
    'liquidite',
    'La liquidité',
    ['liquidité', 'volume échangé', 'action peu liquide', 'spread', 'fourchette'],
    `Une action est liquide si tu peux **la vendre vite sans faire baisser son prix**.\n- Regarde le volume échangé chaque jour, et l’écart entre le meilleur prix d’achat et le meilleur prix de vente.\n- À Casablanca, certaines actions s’échangent très peu.\n**Piège :** ta position doit rester petite face au volume quotidien. Sinon, sortir peut prendre des jours.`,
    ['ordre', 'flottant', 'taille'],
  ],

  // ---------- Lire une société ----------
  [
    'fondamentale',
    'L’analyse fondamentale',
    [
      'analyse fondamentale',
      'analyser une société',
      'étudier une entreprise',
      'choisir une action',
    ],
    `Elle cherche ce que vaut une société d’après ses comptes et son métier. Un ordre qui marche bien :\n1. **Métier :** comment gagne-t-elle de l’argent ? Si tu ne sais pas l’expliquer en deux phrases, attends.\n2. **Croissance :** ventes et bénéfices sur 5 ans.\n3. **Solidité :** dettes et argent réellement encaissé.\n4. **Prix :** PER comparé à son passé et à ses concurrentes.\n5. **Risques :** qu’est-ce qui te ferait changer d’avis ?\n**Piège :** une bonne société peut être un mauvais placement si on la paie trop cher.`,
    ['per', 'fcf', 'dette'],
  ],
  [
    'per',
    'Le PER',
    ['per', 'price earning ratio', 'p/e', 'ratio cours bénéfice', 'cours sur bénéfices'],
    `**PER = cours ÷ bénéfice par action.** Il dit combien d’années de bénéfices tu paies.\nExemple : cours 300 DH, bénéfice de 20 DH par action, donc PER de 15.\n- Un PER élevé : le marché attend de la croissance, ou l’action est chère.\n- Un PER bas : l’action est bon marché, ou le marché craint une baisse des bénéfices.\n**Piège :** ne compare que des sociétés du même secteur, et vérifie que le bénéfice n’est pas gonflé par une vente exceptionnelle.`,
    ['bpa', 'pbr', 'fondamentale'],
  ],
  [
    'bpa',
    'Le bénéfice par action',
    ['bénéfice par action', 'bpa', 'eps'],
    `**BPA = bénéfice net ÷ nombre d’actions.**\n- C’est lui qui compte pour toi, plus que le bénéfice total : si la société crée beaucoup d’actions, ta part diminue.\n**À regarder :** sa progression sur plusieurs années, pas un seul chiffre.`,
    ['per', 'marge'],
  ],
  [
    'pbr',
    'Le price-to-book',
    ['price to book', 'pbr', 'p/b', 'valeur comptable', 'actif net'],
    `**P/B = cours ÷ capitaux propres par action.** Il compare le prix à la valeur comptable.\n- Il est surtout utile pour les banques, les assurances et l’immobilier.\n- Sous 1, le marché estime que la société vaut moins que ses comptes. C’est une occasion, ou un signal d’alarme.\n**Piège :** il dit peu de choses sur une société de services ou de technologie, qui possède peu de biens.`,
    ['roe', 'per'],
  ],
  [
    'roe',
    'La rentabilité des capitaux (ROE)',
    ['roe', 'rentabilité des capitaux propres', 'return on equity', 'rentabilité financière'],
    `**ROE = bénéfice net ÷ capitaux propres.** Il mesure ce que la société gagne avec l’argent des actionnaires.\nExemple : 15 M DH de bénéfice pour 100 M DH de capitaux, soit 15 %.\n**Piège :** beaucoup de dettes peut faire monter le ROE artificiellement. Regarde toujours l’endettement à côté.`,
    ['dette', 'marge', 'pbr'],
  ],
  [
    'marge',
    'La marge nette',
    ['marge nette', 'marge bénéficiaire', 'marge opérationnelle'],
    `**Marge nette = bénéfice ÷ ventes.** Pour 100 DH de ventes, combien reste-t-il à la fin ?\n- Une marge stable ou en hausse montre souvent que la société peut garder ses prix.\n- Elle dépend beaucoup du métier : faible dans la distribution, plus élevée dans les logiciels.\n**Piège :** des ventes qui montent avec une marge qui fond peuvent donner moins de bénéfices.`,
    ['bpa', 'fondamentale'],
  ],
  [
    'dette',
    'L’endettement',
    ['endettement d’une société', 'dette nette', 'gearing', 'société endettée'],
    `La dette aide à grandir, mais elle doit être remboursée même quand les ventes baissent.\n- **Dette nette ÷ excédent brut (EBITDA)** : combien d’années d’activité pour rembourser. Au-delà de 3 ou 4, on regarde de plus près, selon le métier.\n- Regarde aussi si le bénéfice couvre largement les intérêts.\n**Exception :** pour une banque, la dette fait partie du métier. Ces ratios ne s’appliquent pas.`,
    ['fcf', 'taux', 'roe'],
  ],
  [
    'fcf',
    'L’argent réellement gagné',
    ['free cash flow', 'cash flow', 'flux de trésorerie', 'trésorerie disponible'],
    `Le **flux de trésorerie disponible** est l’argent qui reste après les dépenses courantes et les investissements.\n- C’est lui qui paie les dividendes et rembourse les dettes.\n- Un bénéfice peut exister dans les comptes sans être encore encaissé.\n**Signal à surveiller :** des bénéfices qui montent pendant que l’argent encaissé baisse.`,
    ['dette', 'payout', 'fondamentale'],
  ],
  [
    'croissance',
    'Valeur ou croissance',
    ['action de croissance', 'action value', 'growth ou value', 'investir dans la valeur'],
    `Deux styles courants :\n- **Croissance :** des sociétés qui grandissent vite, souvent chères. Si la croissance déçoit, la chute peut être forte.\n- **Valeur :** des sociétés jugées trop peu chères. Le risque est d’acheter une société bon marché… parce qu’elle va mal.\n**À retenir :** aucun style ne gagne tout le temps. Beaucoup d’investisseurs mélangent les deux.`,
    ['per', 'fondamentale', 'diversification'],
  ],
  [
    'prospectus',
    'Où trouver une information fiable',
    ['informations fiables', 'ammc', 'rapport annuel', 'prospectus', 'où lire les comptes'],
    `Va à la source :\n- le site de l’**AMMC**, l’autorité des marchés au Maroc, pour les publications et prospectus ;\n- le site de la **Bourse de Casablanca** pour les cours et les avis ;\n- la page « investisseurs » de la société.\n**Piège :** une vidéo ou un groupe qui promet un gain rapide. Demande-toi toujours ce que la personne gagne à t’en parler.`,
    ['initie', 'fondamentale', 'arnaque'],
  ],
  [
    'cycle',
    'Les secteurs et l’économie',
    ['secteur cyclique', 'secteur défensif', 'rotation sectorielle', 'cycle économique'],
    `Tous les secteurs ne réagissent pas pareil :\n- **Cycliques** (immobilier, matériaux, automobile) : ils profitent de la croissance et souffrent des crises.\n- **Défensifs** (alimentation, santé, télécoms) : on continue d’en acheter en période difficile, donc ils bougent moins.\n**À retenir :** cinq actions d’un même secteur cyclique, ce n’est presque qu’un seul pari.`,
    ['diversification', 'correlation', 'taux'],
  ],

  // ---------- Le risque ----------
  [
    'volatilite',
    'La volatilité',
    ['volatilité', 'écart type', 'variations du cours'],
    `La volatilité mesure **l’ampleur des variations** d’un cours. C’est l’écart-type des rendements, ramené à l’année.\n- 15 % par an : en gros, deux années sur trois finissent à moins de 15 points de la moyenne.\n- Pour passer du jour à l’année, on multiplie par √250.\n**Piège :** elle compte les hausses comme les baisses, et une action calme peut chuter d’un coup.`,
    ['var', 'beta', 'drawdown'],
  ],
  [
    'beta',
    'Le bêta',
    ['bêta', 'beta d’une action', 'sensibilité au marché'],
    `**Bêta = covariance avec le marché ÷ variance du marché.** Il dit combien une action bouge quand le marché bouge de 1 %.\n- Bêta 1,5 : en moyenne, 1,5 % quand le marché fait 1 %, à la hausse **comme à la baisse**.\n- Bêta 0,5 : deux fois moins.\n**Piège :** il est mesuré sur le passé et ne dit rien des risques propres à la société.`,
    ['volatilite', 'alpha', 'diversification'],
  ],
  [
    'var',
    'La VaR',
    ['var', 'value at risk', 'valeur à risque', 'perte maximale probable'],
    `La VaR à 95 % sur un jour est la **perte dépassée environ 1 séance sur 20**.\n- L’app utilise la méthode historique : elle applique tes positions d’aujourd’hui aux 250 dernières séances, classe les résultats et lit celui à 5 %.\n**Deux limites :** elle ne dit pas de combien tu perds au-delà du seuil, et elle suppose que le futur ressemble au passé récent. Ce n’est donc pas une perte maximale.`,
    ['es', 'volatilite', 'drawdown'],
  ],
  [
    'es',
    'L’expected shortfall',
    ['expected shortfall', 'cvar', 'perte moyenne au-delà de la var'],
    `L’expected shortfall est la **moyenne des pertes quand la VaR est dépassée**.\nExemple : si les 5 % pires séances ont perdu en moyenne 3 %, il vaut 3 %.\n- Il répond à la question que la VaR laisse ouverte : « et quand ça va vraiment mal ? »\n**Limite :** il repose sur peu de séances, donc il est moins précis.`,
    ['var', 'drawdown'],
  ],
  [
    'drawdown',
    'La pire baisse',
    ['drawdown', 'perte depuis le plus haut', 'pire baisse', 'max drawdown'],
    `Le drawdown est la **baisse depuis le plus haut**. C’est souvent la mesure la plus parlante : aurais-tu tenu ?\n- Après −20 %, il faut +25 % pour revenir. Après −50 %, il faut **+100 %**.\n**À faire :** avant d’acheter, décide de la baisse que tu peux supporter sans vendre dans la panique.`,
    ['volatilite', 'stop', 'biais'],
  ],
  [
    'sharpe',
    'Le ratio de Sharpe',
    ['ratio de sharpe', 'sharpe', 'rendement ajusté du risque'],
    `**Sharpe = (rendement − taux sans risque) ÷ volatilité.** Il dit ce que tu gagnes pour chaque unité de risque.\nExemple : 10 % de rendement, 2,5 % sans risque, 15 % de volatilité, soit 0,5.\n- Il permet de comparer deux portefeuilles qui ne prennent pas le même risque.\n**Piège :** sur quelques mois, il ne veut presque rien dire.`,
    ['volatilite', 'alpha'],
  ],
  [
    'alpha',
    'L’alpha',
    ['alpha', 'battre le marché', 'surperformance'],
    `L’alpha est la part de ton résultat **qui ne vient pas du marché**.\n- Si le marché fait +10 % et que ton bêta est de 1,2, on attend environ +12 %. Tu fais +14 % ? Il reste environ 2 points d’alpha.\n**À garder en tête :** sur une courte période, la chance suffit à en créer. La plupart des gérants professionnels ne battent pas leur indice sur longue durée, une fois les frais payés.`,
    ['beta', 'indice', 'sharpe'],
  ],
  [
    'correlation',
    'La corrélation',
    ['corrélation', 'actions qui bougent ensemble', 'décorrélé'],
    `La corrélation dit si deux actions **bougent ensemble**. Elle va de −1 (sens contraire) à +1 (même sens).\n- Associer des actions peu corrélées réduit le risque sans forcément réduire le rendement attendu.\n**Piège :** en période de crise, presque toutes les actions baissent ensemble. La diversification protège moins au moment où on en a le plus besoin.`,
    ['diversification', 'cycle', 'allocation'],
  ],
  [
    'diversification',
    'La diversification',
    [
      'diversification',
      'diversifier',
      'ne pas mettre tous ses œufs dans le même panier',
      'combien d’actions avoir',
    ],
    `Diversifier, c’est faire en sorte **qu’une seule mauvaise nouvelle ne te coûte pas trop**.\n- Le risque propre à une société diminue vite entre 1 et 10 actions, puis de moins en moins vite. Beaucoup de manuels citent 15 à 30 actions.\n- Compte aussi les secteurs et les pays : six banques, c’est un seul pari.\n**Limite :** le risque du marché, lui, ne disparaît pas. Et trop de lignes, c’est difficile à suivre.`,
    ['correlation', 'taille', 'etf'],
  ],
  [
    'taille',
    'La taille d’une position',
    [
      'taille de position',
      'combien mettre sur une action',
      'money management',
      'poids maximum par action',
    ],
    `La taille compte autant que le choix de l’action. Deux repères courants :\n- **Un poids maximum** par action, par exemple 5 à 10 % du portefeuille.\n- **La règle du 1 % :** ne pas risquer plus de 1 % du capital sur une idée. Avec 50 000 DH, tu risques 500 DH. Si tu sors 10 % sous ton prix d’achat, ta position est de 500 ÷ 10 % = 5 000 DH.\n**À retenir :** ce sont des garde-fous, pas des lois. L’important est de les fixer **avant** d’acheter.`,
    ['stop', 'diversification', 'plan'],
  ],
  [
    'stop',
    'Le stop-loss',
    ['stop loss', 'ordre stop', 'couper ses pertes', 'seuil de vente'],
    `Un stop est un **prix de sortie décidé à l’avance**.\n- **Avantage :** il limite la perte et t’évite de décider sous le coup de l’émotion.\n- **Inconvénient :** une baisse passagère peut te faire vendre juste avant la remontée.\n**Pièges :** trop près du cours, il se déclenche tout le temps. Et si l’action ouvre beaucoup plus bas, tu vends sous ton seuil.\nPour un placement de long terme, certains préfèrent une condition sur la société (« je vends si les bénéfices baissent deux ans de suite »).`,
    ['taille', 'gainrisque', 'ordre'],
  ],
  [
    'gainrisque',
    'Le ratio gain/risque',
    ['ratio gain risque', 'risk reward', 'espérance de gain', 'espérance mathématique'],
    `Avant d’acheter, compare ce que tu espères gagner à ce que tu acceptes de perdre.\nExemple : achat 100, objectif 130, sortie à 90. Tu risques 10 pour gagner 30, soit un ratio de 3.\n- **Espérance = (taux de réussite × gain moyen) − (taux d’échec × perte moyenne).** Avec un ratio de 3, tu peux te tromper plus d’une fois sur deux et rester gagnant.\n**Piège :** l’objectif est une hypothèse. En choisissant un chiffre optimiste, on se ment à soi-même.`,
    ['stop', 'taille', 'plan'],
  ],
  [
    'levier',
    'L’effet de levier',
    ['effet de levier', 'crédit pour investir', 'margin trading', 'emprunter pour investir', 'cfd'],
    `Le levier consiste à investir **plus que son argent**. Il multiplie les gains et les pertes.\nExemple : avec un levier de 5, une baisse de 20 % efface toute ta mise.\n- Tu paies en plus des intérêts, et ta position peut être fermée de force au pire moment.\n**À savoir :** les autorités de plusieurs pays rappellent que la majorité des particuliers perdent de l’argent avec les CFD. Mieux vaut bien connaître la bourse sans levier d’abord.`,
    ['drawdown', 'arnaque', 'taille'],
  ],
  [
    'short',
    'La vente à découvert',
    ['vente à découvert', 'short selling', 'shorter une action', 'parier à la baisse'],
    `Vendre à découvert, c’est **parier sur une baisse** : on emprunte une action, on la vend, puis on la rachète plus tard.\n- Le gain est limité (le cours ne descend pas sous 0), mais la perte ne l’est pas.\n**À retenir :** c’est une technique de professionnels, avec des coûts et des règles propres à chaque marché.`,
    ['levier', 'gainrisque'],
  ],
  [
    'devise',
    'Le risque de change',
    ['risque de change', 'effet du change', 'risque de devise', 'investir en dollars'],
    `Quand tu achètes une action en dollars, tu détiens **aussi du dollar**.\nExemple : l’action gagne 10 % mais le dollar perd 6 % face au dirham. Ton gain en dirhams : 1,10 × 0,94 − 1 = **3,4 %**.\n- Cela joue dans les deux sens et peut diversifier un portefeuille.\n**À vérifier :** au Maroc, investir à l’étranger est encadré par l’Office des Changes. Renseigne-toi auprès de ta banque.`,
    ['diversification', 'taux'],
  ],

  // ---------- Gérer un portefeuille ----------
  [
    'allocation',
    'La répartition de l’épargne',
    [
      'allocation d’actifs',
      'répartir son épargne',
      'actions ou obligations',
      'répartition d’un portefeuille',
    ],
    `L’allocation, c’est le **partage entre actions, obligations, liquidités et autres**. Elle explique une grande partie des variations d’un portefeuille.\nElle dépend de trois questions :\n1. Quand auras-tu besoin de cet argent ?\n2. Quelle baisse peux-tu supporter sans vendre ?\n3. Tes revenus sont-ils stables ?\n**Repère courant :** l’argent nécessaire dans les 3 à 5 ans n’a pas sa place en actions.`,
    ['horizon', 'reequilibrer', 'securite'],
  ],
  [
    'horizon',
    'L’horizon de placement',
    ['horizon de placement', 'long terme ou court terme', 'combien de temps garder une action'],
    `L’horizon est le **temps pendant lequel tu peux laisser ton argent**.\n- Sur un an, une action peut faire n’importe quoi. Sur dix ans ou plus, les résultats des sociétés comptent davantage que l’humeur du marché.\n- Un horizon court oblige à vendre au mauvais moment, si une baisse arrive.\n**À faire :** écris la durée prévue à côté de chaque achat. L’app a un journal pour ça.`,
    ['allocation', 'dca', 'journal'],
  ],
  [
    'securite',
    'L’épargne de précaution',
    [
      'épargne de précaution',
      'fonds d’urgence',
      'argent de côté avant d’investir',
      'avec combien commencer',
    ],
    `Avant d’investir, garde de côté l’équivalent de **3 à 6 mois de dépenses**, disponible tout de suite.\n- Sinon, une panne ou un imprévu te force à vendre tes actions, peut-être en pleine baisse.\n- N’investis jamais l’argent des études, du loyer ou d’une dette.\n**Pour débuter :** une petite somme suffit pour apprendre. La simulation de l’app permet aussi de s’entraîner sans risque.`,
    ['allocation', 'horizon', 'dca'],
  ],
  [
    'dca',
    'L’investissement programmé',
    [
      'investissement programmé',
      'dca',
      'dollar cost averaging',
      'investir chaque mois',
      'lisser ses achats',
    ],
    `Investir **la même somme à dates régulières**, quel que soit le cours.\n- Tu achètes plus d’actions quand c’est bas, moins quand c’est haut.\n- **Avantage :** tu n’as pas à deviner le bon moment.\n- **Inconvénient :** si le marché monte sans arrêt, tout investir au début aurait rapporté plus.\n**Attention aux frais :** de très petits ordres coûtent cher si un minimum est facturé.`,
    ['frais', 'moment', 'horizon'],
  ],
  [
    'moment',
    'Trouver le bon moment',
    [
      'market timing',
      'bon moment pour acheter',
      'attendre une baisse pour investir',
      'acheter au plus bas',
    ],
    `Personne n’achète régulièrement au plus bas. Les meilleures séances arrivent souvent tout près des pires, donc **sortir du marché coûte cher** quand on les rate.\nCe que tu peux contrôler :\n- le prix que tu acceptes de payer par rapport aux bénéfices ;\n- la taille de ta position ;\n- un achat en plusieurs fois.\n**Question utile :** si le cours baisse de 20 % demain, est-ce que ta raison d’acheter tient toujours ?`,
    ['dca', 'per', 'biais'],
  ],
  [
    'moyenne',
    'Renforcer à la baisse',
    ['moyenner à la baisse', 'renforcer une position perdante', 'racheter quand ça baisse'],
    `Racheter une action qui baisse fait descendre ton prix moyen, mais **augmente ton pari**.\nExemple : 10 à 100 DH, puis 10 à 60 DH, soit un prix moyen de 80 DH. La valeur investie est passée de 1 000 à 1 600 DH.\n- **Pour :** si la société va bien, tu paies moins cher.\n- **Contre :** si elle va mal, tu mets de plus en plus d’argent dans une perte.\n**Test simple :** l’achèterais-tu aujourd’hui si tu n’en avais pas ?`,
    ['biais', 'taille', 'coutmoyen'],
  ],
  [
    'reequilibrer',
    'Le rééquilibrage',
    ['rééquilibrer', 'rééquilibrage', 'rebalancing'],
    `Rééquilibrer, c’est **revenir aux poids que tu avais choisis**. Une action qui a doublé peut devenir trop lourde sans que tu aies rien décidé.\n- Méthodes courantes : une ou deux fois par an, ou dès qu’un poids s’écarte trop de l’objectif.\n- **Avantage :** le risque reste sous contrôle.\n- **Inconvénient :** des frais, parfois de l’impôt, et tu réduis tes gagnantes.\n**Astuce :** tes nouveaux versements peuvent rééquilibrer sans rien vendre.`,
    ['taille', 'allocation', 'frais'],
  ],
  [
    'frais',
    'Le poids des frais',
    ['frais de courtage', 'impact des frais', 'commission de bourse', 'frais de transaction'],
    `Les frais sont la seule perte **certaine**.\nExemple : avec 1 % à l’achat et 1 % à la vente, l’action doit monter d’environ 2 % avant que tu gagnes un dirham.\n- Dix allers-retours par an sur la même somme, cela coûte près de 20 % de cette somme.\n**À faire :** moins d’ordres, mais mieux réfléchis, et comparer les tarifs des intermédiaires.`,
    ['dca', 'horizon', 'etf'],
  ],
  [
    'impot',
    'Les impôts',
    [
      'impôt sur les plus-values',
      'fiscalité des actions',
      'taxe sur les dividendes',
      'impôts en bourse',
    ],
    `Deux choses sont imposées : les **dividendes** et les **gains de vente**.\n- L’app retire déjà un impôt sur les dividendes, et affiche une estimation pour les gains réalisés.\n- Tant que tu n’as pas vendu, ton gain n’est pas réalisé.\n**Important :** les taux changent et dépendent de ta situation. Vérifie auprès de ta banque ou de la Direction générale des impôts.`,
    ['dividende', 'frais', 'realise'],
  ],
  [
    'realise',
    'Gain en cours ou réalisé',
    ['plus-value latente', 'gain réalisé', 'gain latent', 'moins-value latente'],
    `- **Gain en cours (latent) :** ce que tu gagnerais en vendant maintenant. Il change chaque jour.\n- **Gain réalisé :** celui d’une vente faite. Il est définitif.\n**Piège :** « je n’ai pas perdu tant que je n’ai pas vendu » est faux. Ton argent vaut bien ce que le marché en donne aujourd’hui.`,
    ['impot', 'coutmoyen', 'biais'],
  ],
  [
    'coutmoyen',
    'Le prix de revient moyen',
    ['coût moyen pondéré', 'prix de revient', 'pru', 'prix moyen d’achat'],
    `**Prix de revient = argent dépensé, frais compris ÷ nombre d’actions.**\nExemple : 10 à 100 DH avec 10 DH de frais, puis 30 à 104 DH avec 20 DH de frais. (1 010 + 3 140) ÷ 40 = **103,75 DH**.\n- Une vente ne change pas ce prix pour les actions qui restent.\n**À retenir :** le marché ne connaît pas ton prix d’achat. Il ne doit pas décider seul de ta vente.`,
    ['realise', 'moyenne', 'biais'],
  ],
  [
    'tri',
    'Le rendement annualisé',
    ['taux de rendement interne', 'tri', 'rendement annualisé', 'rendement par an'],
    `Il ramène ton résultat à **un taux par an**, en tenant compte de la date de chaque versement.\n- +20 % en 4 ans, c’est environ 4,7 % par an, pas 5 %, à cause des intérêts composés.\n**Piège :** ne multiplie pas un mois exceptionnel par douze. Sur moins de six mois, un taux annualisé trompe plus qu’il n’aide.`,
    ['composes', 'sharpe'],
  ],
  [
    'composes',
    'Les intérêts composés',
    ['intérêts composés', 'effet boule de neige', 'capitalisation des gains'],
    `Quand les gains restent investis, ils **produisent à leur tour des gains**.\nExemple avec un taux constant de 7 % par an : 10 000 DH deviennent environ 19 700 DH en 10 ans et 38 700 DH en 20 ans.\n- Les dernières années comptent le plus : le temps est ton meilleur allié.\n**Attention :** 7 % est une hypothèse de calcul. En bourse, le rendement change chaque année et peut être négatif. Les frais aussi se composent.`,
    ['horizon', 'reinvestir', 'frais'],
  ],
  [
    'reinvestir',
    'Réinvestir ses dividendes',
    ['réinvestir les dividendes', 'que faire de ses dividendes'],
    `Réinvestir, c’est utiliser les dividendes pour **racheter des actions**.\n- **Pour :** l’effet des intérêts composés.\n- **Contre :** de petits montants coûtent cher en frais. Mieux vaut parfois attendre d’en réunir assez.\n**Idée :** tu n’es pas obligé de racheter la même action. C’est une occasion de renforcer ce qui pèse trop peu.`,
    ['composes', 'reequilibrer', 'dividende'],
  ],
  [
    'plan',
    'Un plan d’investissement',
    [
      'plan d’investissement',
      'plan de trading',
      'stratégie d’investissement',
      'règles avant d’acheter',
      'checklist avant achat',
    ],
    `Un plan s’écrit **quand on est calme**, pour s’en servir quand on ne l’est plus. Avant chaque achat :\n1. **Pourquoi** cette société, en une phrase ?\n2. **Combien**, et quel poids cela fera-t-il ?\n3. **Combien de temps** je compte la garder ?\n4. **Qu’est-ce qui me ferait vendre**, en gain comme en perte ?\n5. **Qu’est-ce qui prouverait que j’ai tort ?**\nSi une réponse manque, rien ne presse : l’action sera encore là demain.`,
    ['taille', 'journal', 'biais'],
  ],
  [
    'journal',
    'Le journal d’investissement',
    ['journal d’investissement', 'noter ses achats', 'apprendre de ses erreurs'],
    `Noter pourquoi tu achètes est l’une des habitudes les plus utiles.\n- Après coup, on se souvient mal de ses vraies raisons.\n- Tu peux séparer **bonne décision** et **bon résultat** : une bonne raison peut mal finir, et un coup de chance peut cacher une erreur.\n**Dans l’app :** remplis « Pourquoi ? » à chaque opération, puis ouvre « Mon journal » pour comparer.`,
    ['plan', 'biais'],
  ],

  // ---------- Le comportement ----------
  [
    'biais',
    'Les pièges psychologiques',
    [
      'biais psychologiques',
      'biais cognitifs',
      'émotions en bourse',
      'psychologie de l’investisseur',
      'aversion à la perte',
    ],
    `Les plus courants :\n- **Aversion à la perte :** une perte fait plus mal qu’un gain égal ne fait plaisir. On garde donc trop longtemps ses perdantes.\n- **Ancrage :** rester fixé sur son prix d’achat.\n- **Excès de confiance** après quelques réussites.\n- **Confirmation :** ne lire que ce qui nous donne raison.\n**Remède :** des règles écrites avant l’achat, et chercher volontairement l’avis contraire.`,
    ['plan', 'fomo', 'journal'],
  ],
  [
    'fomo',
    'La peur de rater une occasion',
    ['fomo', 'peur de rater', 'tout le monde achète', 'effet de foule'],
    `Le FOMO, c’est acheter **parce que ça monte** et que tout le monde en parle.\n- Quand une action est dans toutes les conversations, une bonne partie de la hausse a souvent déjà eu lieu.\n**Trois questions avant d’agir :** est-ce que je connaissais cette société il y a un mois ? À quel prix deviendrait-elle trop chère ? Est-ce que j’achèterais si personne n’en parlait ?\nUn délai de 48 heures avant tout achat imprévu suffit souvent.`,
    ['biais', 'plan', 'moment'],
  ],
  [
    'krach',
    'Que faire quand tout baisse',
    ['krach boursier', 'marché baissier', 'que faire si la bourse chute', 'crise boursière'],
    `Les fortes baisses font partie de la bourse. Des reculs de 20 % ou plus se produisent régulièrement.\n1. **N’agis pas dans l’heure.** Rien n’oblige à décider le jour même.\n2. Relis tes raisons d’achat : c’est la **société** qui a changé, ou seulement son **cours** ?\n3. Vérifie que tu n’as pas besoin de cet argent bientôt.\n**Deux erreurs opposées :** tout vendre dans la panique, ou tout miser parce que « ça va forcément remonter ». Certaines sociétés ne remontent jamais.`,
    ['drawdown', 'biais', 'allocation'],
  ],
  [
    'arnaque',
    'Reconnaître une arnaque',
    [
      'arnaque',
      'signaux payants',
      'gains garantis',
      'formation trading miracle',
      'robot de trading',
    ],
    `Les signes qui doivent t’arrêter :\n- un **gain garanti** ou « sans risque » ;\n- l’urgence : « seulement aujourd’hui » ;\n- des signaux payants, un robot miracle, un groupe privé ;\n- l’impossibilité de retirer ton argent, ou des frais pour le débloquer.\n**Réflexe :** vérifie que l’intermédiaire est agréé auprès de l’AMMC avant de verser quoi que ce soit. Un rendement élevé va toujours avec un risque élevé.`,
    ['prospectus', 'levier', 'fomo'],
  ],
  [
    'initie',
    'Le délit d’initié',
    ['délit d’initié', 'information privilégiée', 'information confidentielle'],
    `Utiliser une information **importante et non publique** pour acheter ou vendre est interdit, au Maroc comme ailleurs.\n- Cela vaut aussi si un ami ou un parent te l’a donnée, et si tu la transmets.\n**Règle simple :** si l’information n’est pas publiée et qu’elle ferait bouger le cours, n’agis pas et ne la partage pas.`,
    ['prospectus'],
  ],

  // ---------- Les graphiques et les ordres ----------
  [
    'technique',
    'L’analyse technique',
    ['analyse technique', 'lire un graphique', 'chartisme'],
    `Elle étudie les **cours passés** pour repérer des tendances et des niveaux importants.\n- Elle peut aider à choisir un niveau d’entrée ou de sortie, et à fixer un stop.\n**À savoir :** les études ne montrent pas de façon convaincante qu’elle permet, seule, de battre le marché après frais. On voit facilement des figures dans des cours tirés au hasard. Fais le test dans la partie Simulation, avec le futur simulé.`,
    ['support', 'mm', 'rsi'],
  ],
  [
    'bougie',
    'Une bougie japonaise',
    ['bougie japonaise', 'chandelier japonais', 'lire une bougie', 'mèche'],
    `Une bougie résume une séance avec **quatre prix** : ouverture, clôture, plus haut et plus bas.\n- Le corps va de l’ouverture à la clôture : vert si le cours a monté, rouge s’il a baissé.\n- Les mèches montrent les extrêmes de la séance.\n**Piège :** une seule bougie ne dit presque rien. Regarde aussi le volume et la tendance.`,
    ['technique', 'support'],
  ],
  [
    'support',
    'Support et résistance',
    ['support et résistance', 'niveau de support', 'résistance', 'cassure'],
    `- **Support :** un niveau où le cours a souvent cessé de baisser.\n- **Résistance :** un niveau où il a souvent cessé de monter.\nCe sont des **zones**, pas des lignes exactes, et elles finissent par céder.\n**Piège :** les fausses cassures. Le cours passe le niveau, puis revient aussitôt.\nDans Marché, « Dessiner » permet de les tracer.`,
    ['technique', 'stop', 'bougie'],
  ],
  [
    'mm',
    'La moyenne mobile',
    ['moyenne mobile', 'mm50', 'mm200', 'moyenne mobile 200 jours'],
    `Elle fait la **moyenne des derniers cours**, par exemple sur 20, 50 ou 200 séances, pour lisser le bruit.\n- Un cours au-dessus de sa moyenne longue est souvent considéré en tendance haussière.\n**Limite :** elle regarde en arrière. Elle réagit toujours en retard, et donne beaucoup de faux signaux quand le cours n’a pas de tendance.`,
    ['technique', 'rsi'],
  ],
  [
    'rsi',
    'Le RSI',
    ['rsi', 'surachat', 'survente', 'indice de force relative'],
    `Le RSI va de **0 à 100** et compare la force des hausses et des baisses récentes, souvent sur 14 séances.\n- Au-dessus de 70, on parle de surachat. En dessous de 30, de survente.\n**Piège :** ce n’est pas un signal automatique. Dans une forte tendance, il peut rester au-dessus de 70 pendant des semaines.`,
    ['technique', 'mm'],
  ],
  [
    'fibonacci',
    'Les niveaux de Fibonacci',
    ['fibonacci', 'retracement de fibonacci'],
    `On trace des niveaux à **23,6 %, 38,2 %, 50 %, 61,8 %** d’un mouvement, pour estimer où une correction pourrait s’arrêter.\n**Regard honnête :** rien ne prouve que ces pourcentages aient un pouvoir particulier. Ils comptent surtout parce que d’autres les regardent. Utilise-les comme un repère parmi d’autres.`,
    ['support', 'technique'],
  ],
  [
    'ordre',
    'Les types d’ordres',
    ['ordre à cours limité', 'ordre au marché', 'types d’ordres', 'passer un ordre'],
    `- **À cours limité :** tu fixes ton prix maximum d’achat ou minimum de vente. Tu maîtrises le prix, mais l’ordre peut ne pas être exécuté.\n- **Au marché :** exécuté tout de suite, sans garantie de prix.\n- **Stop :** se déclenche quand un seuil est atteint.\n**Repère :** sur une action peu échangée, un ordre au marché peut passer à un très mauvais prix. L’ordre limité est plus prudent.`,
    ['liquidite', 'stop', 'frais'],
  ],

  // ---------- L'économie ----------
  [
    'inflation',
    'L’inflation',
    ['inflation', 'hausse des prix', 'pouvoir d’achat de l’épargne'],
    `L’inflation fait **baisser ce que ton argent peut acheter**.\nExemple : 5 % de gain avec 3 % d’inflation, il reste environ 2 % de gain réel.\n- L’argent qui dort perd de la valeur sans bruit.\n- Sur le long terme, les actions peuvent aider à suivre l’inflation, sans garantie, car les sociétés peuvent augmenter leurs prix.`,
    ['taux', 'composes', 'obligation'],
  ],
  [
    'taux',
    'Les taux d’intérêt',
    ['taux d’intérêt', 'taux directeur', 'bank al-maghrib', 'hausse des taux'],
    `Quand les taux **montent** :\n- emprunter coûte plus cher, ce qui pèse sur les sociétés endettées et l’immobilier ;\n- les placements sans risque deviennent plus attirants, donc les actions valent souvent un peu moins ;\n- le prix des obligations existantes baisse.\nQuand ils baissent, c’est plutôt l’inverse.\n**Nuance :** le marché anticipe. Une baisse attendue est souvent déjà dans les cours.`,
    ['obligation', 'dette', 'cycle'],
  ],
];
const LECON_PAR_CLE = Object.fromEntries(LECONS.map((l) => [l[0], l]));
// Un ordre de lecture pour débuter
const PARCOURS = [
  ['Avant de commencer', ['securite', 'horizon', 'action']],
  ['Construire un portefeuille', ['diversification', 'taille', 'allocation']],
  ['Choisir une société', ['fondamentale', 'per', 'dette']],
  ['Maîtriser le risque', ['volatilite', 'var', 'drawdown']],
  ['Garder la tête froide', ['plan', 'biais', 'journal']],
];

// ===== 21-modele.js =====
// Le petit modèle entraîné : il reconnaît le sujet d’une question

// Il classe une phrase parmi une centaine de sujets. C'est une régression logistique à plusieurs classes :
// chaque sujet a une liste de poids, et le sujet qui obtient le meilleur total gagne.
// L'entraînement se fait à part (npm run entrainer). Ici, on ne fait qu'utiliser les poids.

const TAILLE_MODELE = 4096;
// Écritures rapides, telles qu'on les tape sur un téléphone
const ABREVIATIONS = {
  c: 'c est',
  g: 'j ai',
  j: 'je',
  t: 'tu',
  cb: 'combien',
  koi: 'quoi',
  koi2: 'quoi',
  pk: 'pourquoi',
  pq: 'pourquoi',
  stp: '',
  svp: '',
  slt: 'salut',
  bjr: 'bonjour',
  cmt: 'comment',
  pr: 'pour',
  ds: 'dans',
  qd: 'quand',
  qqch: 'quelque chose',
  bcp: 'beaucoup',
  tt: 'tout',
  jai: 'j ai',
  cest: 'c est',
  ptf: 'portefeuille',
  portfeuille: 'portefeuille',
  perf: 'performance',
  benef: 'benefice',
  dh: 'dirhams',
  mad: 'dirhams',
};
// Des mots de sens voisin : en apprenant avec « baisse », le modèle comprend aussi « dégringole »
const FAMILLES = `
position positions ligne lignes placement placements investissement investissements titre titres action actions
societe societes entreprise entreprises boite boites compagnie groupe
gain gains benefice benefices profit profits plusvalue rapporte rapporter gagne gagner gagnante gagnantes gagnant
perte pertes perds perd perdu perdre perdante perdantes perdant moinsvalue
baisse baisser baissait baissent chute chuter chutait effondre ecroule effondrer ecrouler plonge degringole recule crash crashe krach tombe
monte monter montent hausse grimpe grimper augmente augmenter progresse remonte remonter explose exploser
frais commission commissions courtage courtier
marche bourse masi indice sp nasdaq
acheter achete achetais achat achats prendre prends souscrire renforcer racheter
vendre vends vendais vendu vente ventes liquider liquide solder sortir couper
risque risques risquee risques danger dangereux dangereuse
diversifie diversifier diversification concentre concentration
secteur secteurs domaine domaines sectorielle
conseil conseils recommandation recommandations conseilles recommandes conseiller
ameliorer optimiser corriger progresser ameliore
meilleur meilleure meilleurs meilleures top
pire pires mauvais mauvaise mauvaises
pret credit emprunt emprunter emprunte endetter
peur stresse stress panique flippe angoisse angoisse inquiet inquiete
nouvelles news infos actualite actualites
apprendre apprends formation cours lecon lecons enseigne programme debuter debutant debute commencer
explique expliquer definition signifie quoi
raison raisons journal notes
raconte ecris traduis redige recette film blague poeme
`
  .trim()
  .split('\n')
  .flatMap((l) => l.split(' ').map((m) => [m, 'f' + l.split(' ')[0]]));
const FAMILLE_DE = new Map(FAMILLES);
// Remplace le nom d'une société par un mot unique : la question « que vaut X ? » est la même pour toutes
function masquerSocietes(texte, noms) {
  let t = ` ${motsDe(texte).join(' ')} `;
  for (const n of noms) {
    const z = motsDe(n).join(' ');
    if (z.length > 2) t = t.replaceAll(` ${z} `, ' societex ');
  }
  return t.trim();
}
function motsDe(texte) {
  return String(texte)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/s&p/g, 'sp')
    .replace(/%/g, ' pourcent ')
    .replace(/\d+(?:[.,]\d+)?/g, ' nombre ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(' ')
    .flatMap((m) => (Object.hasOwn(ABREVIATIONS, m) ? ABREVIATIONS[m].split(' ') : [m]))
    .filter(Boolean);
}
// Range chaque morceau de texte dans l'une des 4 096 cases (« hachage »)
function caseDe(x) {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) & (TAILLE_MODELE - 1);
}
// Une phrase devient une liste de cases : les mots, les paires de mots, et des bouts de 3 à 5 lettres
// Les bouts de lettres permettent de comprendre un mot mal écrit
function traitsDe(texte) {
  const mots = motsDe(texte),
    poids = new Map(),
    ajouter = (x, v) => {
      const k = caseDe(x);
      poids.set(k, (poids.get(k) || 0) + v);
    };
  mots.forEach((m, i) => {
    ajouter('m' + m, 1);
    ajouter('p' + (mots[i - 1] || '^') + ' ' + m, 0.7);
    if (FAMILLE_DE.has(m)) ajouter(FAMILLE_DE.get(m), 1);
    // « mon », « ma », « mes » : la question porte sur ses chiffres, pas sur une notion
    if (/^(mon|ma|mes|moi)$/.test(m)) ajouter('possessif', 1);
    const z = `<${m}>`;
    for (let n = 3; n <= 5; n++)
      for (let k = 0; k + n <= z.length; k++) ajouter(n + z.slice(k, k + n), 0.35);
  });
  ajouter('p' + (mots.at(-1) || '^') + ' $', 0.7);
  const norme = Math.sqrt([...poids.values()].reduce((a, v) => a + v * v, 0)) || 1;
  return [...poids].map(([k, v]) => [k, v / norme]);
}
// Donne les sujets du plus probable au moins probable
function classer(texte, modele) {
  const traits = traitsDe(texte),
    n = modele.classes.length,
    totaux = modele.biais.map(
      (b, c) => b + traits.reduce((a, [k, v]) => a + v * modele.poids[k * n + c], 0),
    ),
    max = Math.max(...totaux),
    e = totaux.map((x) => Math.exp(x - max)),
    somme = e.reduce((a, b) => a + b, 0);
  return modele.classes.map((c, i) => ({ sujet: c, p: e[i] / somme })).sort((a, b) => b.p - a.p);
}
// Les poids sont enregistrés sur un octet chacun, pour un fichier léger
function lireModele(j) {
  const octets = Uint8Array.from(atob(j.poids), (c) => c.charCodeAt(0));
  return {
    classes: j.classes,
    biais: j.biais,
    poids: Float32Array.from(new Int8Array(octets.buffer), (x) => x * j.echelle),
  };
}

// ===== 22-reponses.js =====
// Les réponses de l’assistant : pour chaque sujet, l’app calcule puis explique

// Une réponse est { t: texte, s: questions à proposer ensuite }. Une suite est [texte du bouton, sujet]
const LIENS = {
  'm:bilan': 'Fais le bilan de mon portefeuille',
  'm:gain': 'Combien j’ai gagné ?',
  'm:valeur': 'Combien vaut mon portefeuille ?',
  'm:meilleure': 'Quelle est ma meilleure action ?',
  'm:pire': 'Où est-ce que je perds le plus ?',
  'm:risque': 'Quel est mon risque ?',
  'm:diversification': 'Suis-je assez diversifié ?',
  'm:secteurs': 'Quelle est ma répartition par secteur ?',
  'm:dividendes': 'Combien j’ai reçu de dividendes ?',
  'm:frais': 'Combien j’ai payé de frais ?',
  'm:indice': 'Est-ce que je fais mieux que l’indice ?',
  'm:semaine': 'Comment s’est passée ma semaine ?',
  'm:mois': 'Comment ont évolué mes actions ?',
  'm:scenario': 'Et si tout perdait 20 % ?',
  'm:essai': 'Et si j’achetais 10 actions ?',
  'm:societe': 'Parle-moi d’une société',
  'm:operations': 'Quelles sont mes dernières opérations ?',
  'm:prix': 'Quel est mon prix de revient ?',
  'm:journal': 'Relis mon journal',
  'm:ameliorer': 'Que puis-je améliorer ?',
  'm:acheter': 'Comment choisir une action ?',
  'm:vendre': 'Vendre ou garder ?',
  'm:prevision': 'Est-ce que ça va monter ?',
  'm:actualite': 'Quelles sont les nouvelles ?',
  'm:stress': 'La bourse m’inquiète',
  'm:emprunt': 'Puis-je investir de l’argent emprunté ?',
  'm:apprendre': 'Par où commencer pour apprendre ?',
  'm:aide': 'Que sais-tu faire ?',
  'm:qui': 'Qui es-tu ?',
};
const suite = (...cles) =>
  cles.map((k) => [LIENS[k] || LECON_PAR_CLE[k][1], k]).filter((x) => x[0]);

const virgule = (x, n = 1) =>
  Number(x).toLocaleString('fr-FR', { maximumFractionDigits: n }).replace('-', '−');
const pourcent = (x, n = 1) => (x === null || x === undefined ? 'inconnu' : virgule(x, n) + ' %');
const pourcentSigne = (x) =>
  x === null || x === undefined ? '—' : (x > 0 ? '+' : '') + pourcent(x);
const aLaLigne = (l) => l.filter(Boolean).join('\n');
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ---------- Ce qu'on lit dans la question ----------
const lirePourcent = (q) => {
  const z = sansAccents(q),
    m = z.match(/(\d+(?:[.,]\d+)?)\s*(?:%|pour ?cents?\b)/);
  if (m) return Math.min(100, lireNombre(m[1]));
  if (/moitie|divise par (?:deux|2)/.test(z)) return 50;
  const n = z.match(/\b(?:de|perd\w*|baiss\w*|mont\w*)\s+(\d{1,2})\b(?!\s*(?:action|titre))/);
  return n ? +n[1] : null;
};
// Un nombre d'actions : « 1 000 », « 1.000 » et « 1,000 » valent tous mille
const lireQuantite = (q) => {
  const m = q.match(/[1-9]\d{0,2}(?:[\s.,]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/);
  if (!m) return null;
  return /^[1-9]\d{0,2}([\s.,]\d{3})+$/.test(m[0]) ? +m[0].replace(/\D/g, '') : lireNombre(m[0]);
};
const estHausse = (q) => {
  const z = sansAccents(q);
  return (
    !/baiss|chut|perd|recul|effondr|ecroul|plong|degringol|krach|crash|crise|tomb|divise/.test(z) &&
    /mont|hauss|grimp|augment|gagn|pren|progress|double/.test(z)
  );
};
// Cherche une société citée : nom complet d'abord, puis le mot qui la distingue (« Argane », « Nova »)
function societeCiteeIci(q) {
  const complet = trouverSocieteDans(q);
  if (complet) return complet.t;
  const mots = new Set(sansAccents(q).split(/[^a-z]+/));
  return (
    societes.find((s) => {
      const m = sansAccents(s.n).split(/[^a-z]+/),
        cle = estUSA ? m[0] : m.at(-1);
      return cle.length > (estUSA ? 3 : 2) && mots.has(cle);
    })?.t || null
  );
}
async function societeCitee(q) {
  const t = dansMarche('ma', () => societeCiteeIci(q));
  if (t) return ['ma', t];
  if (!marchesCharges.us)
    try {
      await Promise.all([chargerUSA(), chargerTaux()]);
    } catch {
      return null;
    }
  const u = dansMarche('us', () => societeCiteeIci(q));
  return u ? ['us', u] : null;
}
const nomsConnus = () =>
  ['ma', 'us']
    .filter((m) => marchesCharges[m])
    .flatMap((m) =>
      dansMarche(m, () =>
        societes.flatMap((s) => [s.n, m === 'us' ? s.n.split(' ')[0] : s.n.split(' ').at(-1)]),
      ),
    )
    .filter((n) => n.length > 2)
    .sort((a, b) => b.length - a.length);
const positionDe = (f, c, w) =>
  c && f?.positions.find((p) => p.t === (w === 'reel' ? cleTitre(c[0], c[1]) : c[1]));

// ---------- Les réponses sur ses chiffres ----------
// f : faits calculés, w : 'reel' ou 'simu', q : la question, c : [marché, code] de la société citée
const REPONSES = {
  'm:bilan'(f) {
    const a = conseilsPour(f),
      r = f.risque.var_95_un_jour ? f.risque : null,
      i = f.meme_argent_dans_l_indice;
    return {
      t: aLaLigne([
        `Ton portefeuille vaut **${formatEntier(f.valeur)} ${f.devise}**, avec ${pluriel(f.nombre_de_societes, 'société')}. Gain total : **${signe(f.gain_total)} ${f.devise}**.`,
        i &&
          `- **Face à l’indice :** le même argent aurait donné ${signe(i.gain)} ${f.devise}, donc tu es ${f.gain_total >= i.gain ? 'devant' : 'derrière'} de ${formatEntier(Math.abs(f.gain_total - i.gain))} ${f.devise}.`,
        r &&
          `- **Risque :** environ 1 séance sur 20, tu perdrais plus de ${formatEntier(r.var_95_un_jour)} ${f.devise}. Volatilité : ${pourcent(r.volatilite_annuelle_pct)} par an.`,
        `- **Plus grosse position :** ${f.positions[0].nom}, ${pourcent(f.positions[0].poids_pct)}.`,
        a.length
          ? `**À regarder en premier :** ${a[0].constat}`
          : '**Rien d’inquiétant** dans la répartition, les frais ou les pertes. Garde tes règles et ton journal.',
      ]),
      s: suite('m:ameliorer', 'm:risque', 'm:indice'),
    };
  },
  'm:gain'(f, w) {
    return {
      t: aLaLigne([
        `Au total : **${signe(f.gain_total)} ${f.devise}**${f.total_achete ? `, soit ${pourcentSigne((f.gain_total / f.total_achete) * 100)} de tout ce que tu as acheté` : ''}.`,
        f.gain_en_cours !== undefined &&
          `- Encore en cours : ${signe(f.gain_en_cours)} ${f.devise}. Ce chiffre change chaque jour.`,
        `- Déjà encaissé sur tes ventes : ${signe(f.gain_deja_encaisse)} ${f.devise}.`,
        `- Dividendes nets : ${signe(f.dividendes_nets)} ${f.devise}.`,
        f.meme_argent_dans_l_indice &&
          `Pour juger ce résultat, compare-le : le même argent dans l’indice aurait donné ${signe(f.meme_argent_dans_l_indice.gain)} ${f.devise}.`,
      ]),
      s: suite(...(w === 'reel' ? ['m:indice'] : []), 'm:meilleure', 'm:pire', 'realise'),
    };
  },
  'm:valeur'(f, w) {
    return {
      t: aLaLigne([
        `Tes actions valent **${formatEntier(f.valeur - (f.argent_disponible || 0))} ${f.devise}** (${f.date_des_cours}).`,
        w === 'reel'
          ? `Tu as acheté pour ${formatEntier(f.total_achete)} ${f.devise} et vendu pour ${formatEntier(f.total_vendu)} ${f.devise} depuis le début, frais compris.\nSi tu vendais tout, il faudrait encore retirer les frais de vente et l’impôt éventuel.`
          : `Il te reste ${formatEntier(f.argent_disponible)} ${f.devise} à investir dans la simulation.`,
      ]),
      s: suite('m:gain', 'm:diversification', 'm:scenario'),
    };
  },
  'm:meilleure': (f) => classement(f, 1),
  'm:pire': (f) => classement(f, -1),
  'm:risque'(f) {
    const r = f.risque;
    if (!r.var_95_un_jour)
      return {
        t: 'Tes actions n’ont pas encore assez d’historique pour mesurer le risque.',
        s: suite('var', 'volatilite'),
      };
    const p = [...f.positions]
      .filter((x) => x.volatilite_annuelle_pct)
      .sort((a, b) => b.volatilite_annuelle_pct - a.volatilite_annuelle_pct)[0];
    return {
      t: aLaLigne([
        `Sur les ${r.seances} dernières séances :`,
        `- **VaR à 95 % sur un jour : ${formatEntier(r.var_95_un_jour)} ${f.devise}** (${pourcent((r.var_95_un_jour / f.valeur) * 100)} du portefeuille). Environ 1 séance sur 20, la perte dépasse ce montant.`,
        `- **Expected shortfall : ${formatEntier(r.expected_shortfall_95_un_jour)} ${f.devise}** (${pourcent((r.expected_shortfall_95_un_jour / f.valeur) * 100)} du portefeuille). C’est ta perte moyenne pendant ces pires séances.`,
        `- **Volatilité : ${pourcent(r.volatilite_annuelle_pct)} par an.**`,
        f.pire_baisse_pct !== undefined &&
          `- **Pire baisse depuis un plus haut :** ${pourcent(f.pire_baisse_pct)}.`,
        p &&
          `- **Action la plus agitée :** ${p.nom}, ${pourcent(p.volatilite_annuelle_pct)} par an, pour ${pourcent(p.poids_pct)} de ton portefeuille.`,
        r.part_du_portefeuille_mesuree_pct < 99 &&
          `Mesuré sur ${pourcent(r.part_du_portefeuille_mesuree_pct)} du portefeuille : le reste est coté depuis trop peu de temps.`,
        '**Question à te poser :** si tu perdais 20 % d’ici un mois, est-ce que tu garderais tes actions ? Si non, ton portefeuille est trop risqué pour toi.',
      ]),
      s: suite('m:scenario', 'var', 'm:ameliorer'),
    };
  },
  'm:diversification'(f) {
    const p = f.positions,
      trois = p.slice(0, 3).reduce((a, x) => a + x.poids_pct, 0),
      // Nombre de lignes de même taille qui donnerait la même concentration (inverse de l'indice Herfindahl)
      // On compare les actions entre elles : l'argent pas encore investi ne diversifie pas
      investi = p.reduce((a, x) => a + x.valeur, 0),
      equivalent = investi ? 1 / p.reduce((a, x) => a + (x.valeur / investi) ** 2, 0) : p.length;
    return {
      t: aLaLigne([
        `Tu as **${pluriel(p.length, 'société')}**.${p.length > 1 ? ` Selon leurs poids, cela équivaut à environ **${virgule(equivalent)} positions de même taille**.` : ''}`,
        ...p.slice(0, 6).map((x) => `- ${x.nom} : ${pourcent(x.poids_pct)}`),
        p.length > 3 && `Les trois premières pèsent ${pourcent(trois)}.`,
        f.argent_disponible > 0 &&
          `Ces poids comptent aussi ton argent pas encore investi : ${formatEntier(f.argent_disponible)} ${f.devise}.`,
        equivalent < 5
          ? 'C’est **concentré** : une mauvaise nouvelle sur une seule société se verrait beaucoup.'
          : equivalent < 12
            ? 'C’est une répartition **moyenne**. Un accident sur une société ferait mal, sans tout casser.'
            : 'C’est **bien réparti** entre les sociétés. Vérifie aussi les secteurs.',
      ]),
      s: suite('m:secteurs', 'taille', 'diversification'),
    };
  },
  'm:secteurs'(f) {
    const s = Object.entries(f.secteurs_pct);
    return {
      t: aLaLigne([
        `Ton argent est réparti dans **${pluriel(s.length, 'secteur')}** :`,
        ...s.map(([n, x]) => `- ${n} : ${pourcent(x)}`),
        s[0][1] > 40
          ? `**${s[0][0]}** pèse beaucoup. Les sociétés d’un même secteur baissent souvent ensemble.`
          : 'Aucun secteur ne domine vraiment.',
      ]),
      s: suite('cycle', 'correlation', 'm:diversification'),
    };
  },
  'm:dividendes'(f, w) {
    const l =
      w === 'reel'
        ? f.positions
            .filter((p) => p.bourse === 'Casablanca')
            .map((p) => [p, dansMarche('ma', () => dividendesUnAn(p.code) / dernierCours(p.code))])
            .filter(([, r]) => r > 0)
            .sort((a, b) => b[1] - a[1])
        : [];
    return {
      t: aLaLigne([
        `Tu as reçu **${formatEntier(f.dividendes_nets)} ${f.devise}** de dividendes, impôt déjà retiré.`,
        l.length && 'Rendement brut sur un an de tes actions :',
        ...l.slice(0, 6).map(([p, r]) => `- ${p.nom} : ${pourcent(r * 100, 2)}`),
        f.positions.some((p) => p.bourse === 'USA') &&
          'Les dividendes américains ne sont pas comptés par l’app.',
        'Un dividende passé n’est pas une promesse : la société peut le réduire.',
      ]),
      s: suite('rendement', 'reinvestir', 'payout'),
    };
  },
  'm:frais'(f) {
    const total = f.total_achete ? f.total_achete + f.total_vendu : 0,
      part = total ? (f.frais / total) * 100 : null;
    return {
      t: aLaLigne([
        `Tu as payé **${formatEntier(f.frais)} ${f.devise}** de frais${part ? `, soit ${pourcent(part, 2)} des sommes échangées` : ''}${f.frais_en_partie_estimes ? ' (en partie estimés)' : ''}.`,
        f.gain_total > 0 &&
          f.frais > 0 &&
          `Cela représente ${pourcent((f.frais / (f.gain_total + f.frais)) * 100)} de ce que tu aurais gagné sans frais.`,
        '**Pour les réduire :** regroupe tes petits ordres, évite les allers-retours rapides, et compare les tarifs des intermédiaires.',
      ]),
      s: suite('frais', 'dca', 'm:operations'),
    };
  },
  'm:indice'(f) {
    const i = f.meme_argent_dans_l_indice;
    if (!i)
      return {
        t: `Sur la même période, l’indice a fait ${Object.entries(f.indice_meme_periode_pct)
          .map(([n, x]) => `${pourcentSigne(x)} (${n})`)
          .join(
            ', ',
          )}. Ta simulation : ${pourcentSigne((f.gain_total / f.budget_de_depart) * 100)}.\nAttention : l’argent que tu n’as pas investi ne travaille pas, ce qui réduit ton résultat quand le marché monte.`,
        s: suite('indice', 'alpha'),
      };
    const d = f.gain_total - i.gain,
      p = [...f.positions].sort((a, b) => b.gain - a.gain);
    return {
      t: aLaLigne([
        `Tu es **${d >= 0 ? 'devant' : 'derrière'}** l’indice de **${formatEntier(Math.abs(d))} ${f.devise}**.`,
        `- Toi : ${signe(f.gain_total)} ${f.devise}`,
        `- Le même argent, aux mêmes dates, dans ${i.indice} : ${signe(i.gain)} ${f.devise}`,
        p.length > 1 &&
          `Ce qui a le plus compté parmi tes positions : ${p[0].nom} (${signe(p[0].gain)}) et ${p.at(-1).nom} (${signe(p.at(-1).gain)}).`,
        d >= 0
          ? '**Reste prudent :** sur une courte période, la chance et le talent se ressemblent beaucoup.'
          : '**Pas de panique :** regarde si l’écart vient d’une seule erreur ou d’une méthode. Un fonds indiciel est aussi une option honnête pour une partie de l’argent.',
      ]),
      s: suite('alpha', 'etf', 'm:pire'),
    };
  },
  'm:semaine'(f, w) {
    if (w !== 'reel')
      return {
        t: 'Le résumé de la semaine existe seulement pour ton vrai portefeuille.',
        s: suite('m:mois', 'm:gain'),
      };
    const r = avecOrdresEssai('reel', [], (R) => {
      const x = gainSemaine(R);
      return { ...x, l: x.l.map(([t, v]) => [societes[indexSociete[t]].n, v]) };
    });
    return {
      t: aLaLigne([
        `Depuis le ${formatDate(r.a, { day: 'numeric', month: 'long' })} : **${signe(r.g)} ${f.devise}**. Le même argent dans l’indice : ${signe(r.mg)} ${f.devise}.`,
        ...r.l.slice(0, 6).map(([n, v]) => `- ${n} : ${signe(v)} ${f.devise}`),
        'Une semaine ne dit presque rien sur la qualité de tes choix. Sers-t’en pour suivre, pas pour décider.',
      ]),
      s: suite('m:mois', 'm:indice', 'horizon'),
    };
  },
  'm:mois': (f) => ({
    t: aLaLigne([
      'Évolution du cours de tes actions :',
      ...f.positions
        .slice(0, 10)
        .map(
          (p) =>
            `- **${p.nom}** : ${pourcentSigne(p.un_mois_pct)} sur un mois, ${pourcentSigne(p.un_an_pct)} sur un an`,
        ),
      'Une action qui a beaucoup monté peut continuer ou retomber : le passé ne suffit pas pour choisir.',
    ]),
    s: suite('m:meilleure', 'm:pire', 'moment'),
  }),
  async 'm:scenario'(f, w, q, c) {
    const lu = lirePourcent(q),
      x = (lu ?? 20) * (estHausse(q) ? 1 : -1),
      p = positionDe(f, c, w);
    if (c && !p)
      return {
        t: `${dansMarche(c[0], () => societes[indexSociete[c[1]]].n)} n’est pas dans ce portefeuille : son cours ne changerait rien.`,
        s: suite('m:essai', 'm:scenario'),
      };
    const r = await CALCULS.scenario(
      w,
      p ? { actions: [{ societe: p.nom, pct: x }] } : { toutes_pct: x },
    );
    return {
      t: aLaLigne([
        `Si ${p ? `**${p.nom}**` : '**toutes tes actions**'} ${x < 0 ? 'perdai' : 'gagnai'}${p ? '' : 'en'}t ${pourcent(Math.abs(x))} : **${signe(r.effet_total)} ${r.devise}** (${pourcentSigne(r.effet_pct)}).`,
        `Ton portefeuille vaudrait ${formatEntier(r.nouvelle_valeur)} ${r.devise}.`,
        x < 0 &&
          !p &&
          x > -100 &&
          `Pour revenir au départ, il faudrait ensuite une hausse de ${pourcent((1 / (1 + x / 100) - 1) * 100)}.`,
        lu === null &&
          'Tu n’as pas donné de chiffre, j’ai pris 20 %. Tu peux écrire « et si tout perdait 35 % ? ».',
        'C’est un calcul, pas une prévision.',
      ]),
      s: suite('drawdown', 'krach', 'm:risque'),
    };
  },
  async 'm:essai'(f, w, q, c) {
    if (c && w === 'simu' && c[0] !== marcheActif)
      return {
        t: 'Ta simulation est sur l’autre bourse. Change de bourse en haut de l’écran, puis repose ta question.',
        s: suite('m:aide'),
      };
    const lu = lireQuantite(q),
      // La simulation n'accepte que des actions entières
      n = w === 'simu' ? Math.floor(lu) : lu;
    if (!c || !n)
      return {
        t: 'Je peux montrer l’effet d’un achat ou d’une vente, sans rien enregistrer. Écris le nombre et la société, par exemple :\n- « Et si j’achetais 10 Pharma Oasis ? »\n- « Et si je vendais 3 Banque Argane ? »',
        s: suite('taille', 'm:diversification'),
      };
    const nom = dansMarche(c[0], () => societes[indexSociete[c[1]]].n),
      vente = /vend|vente/.test(sansAccents(q)),
      r = await CALCULS.essai(w, [
        { sens: vente ? 'vente' : 'achat', marche: c[0], code: c[1], quantite: n },
      ]),
      a = r.avant,
      b = r.apres,
      v = (z) =>
        z.risque.var_95_un_jour
          ? `${formatEntier(z.risque.var_95_un_jour)} ${r.devise}`
          : 'non mesurée';
    return {
      t: aLaLigne([
        `**${vente ? 'Vendre' : 'Acheter'} ${virgule(n, 4)} ${nom}** (essai, rien n’est enregistré) :`,
        `- ${vente ? 'Tu recevrais' : 'Tu dépenserais'} environ ${formatEntier(Math.abs(r.argent_recu_ou_depense))} ${r.devise}, dont ${formatEntier(r.frais_estimes)} de frais.`,
        `- Poids de ${nom} : ${pourcent(a.poids_pct[nom] || 0)} → **${pourcent(b.poids_pct[nom] || 0)}**`,
        `- VaR sur un jour : ${v(a)} → **${v(b)}**`,
        a.risque.volatilite_annuelle_pct &&
          b.risque.volatilite_annuelle_pct &&
          `- Volatilité : ${pourcent(a.risque.volatilite_annuelle_pct)} → **${pourcent(b.risque.volatilite_annuelle_pct)}**`,
        (b.poids_pct[nom] || 0) > 20 &&
          `**Attention :** ${nom} dépasserait 20 % de ton portefeuille.`,
      ]),
      s: suite('taille', 'plan', 'm:diversification'),
    };
  },
  async 'm:societe'(f, w, q, c) {
    if (!c)
      return {
        t: 'De quelle société veux-tu parler ? Écris son nom, par exemple « Parle-moi de Pharma Oasis ».',
        s: suite('fondamentale', 'm:mois'),
      };
    const x = CALCULS.societe(c),
      p = positionDe(f, c, w),
      place = ((x.cours - x.plus_bas_1an) / (x.plus_haut_1an - x.plus_bas_1an)) * 100;
    return {
      t: aLaLigne([
        `**${x.nom}** (${x.secteur}, ${x.bourse}) : **${formatDecimal(x.cours)} ${x.devise}** au ${formatDate(x.date)}`,
        `- Un mois : ${pourcentSigne(x.un_mois_pct)} · six mois : ${pourcentSigne(x.six_mois_pct)} · un an : ${pourcentSigne(x.un_an_pct)}`,
        `- Sur un an, entre ${formatDecimal(x.plus_bas_1an)} et ${formatDecimal(x.plus_haut_1an)}. Le cours est ${place > 80 ? 'proche du plus haut' : place < 20 ? 'proche du plus bas' : 'entre les deux'}.`,
        x.volatilite_annuelle_pct && `- Volatilité : ${pourcent(x.volatilite_annuelle_pct)} par an`,
        x.rendement_dividende_pct > 0 &&
          `- Rendement du dividende : ${pourcent(x.rendement_dividende_pct, 2)}`,
        p
          ? `**Chez toi :** ${virgule(p.quantite, 2)} actions, ${pourcent(p.poids_pct)} du portefeuille, ${signe(p.gain)} ${f.devise} (${pourcentSigne(p.gain_pct)}).`
          : 'Tu n’en as pas dans ce portefeuille.',
        'Il manque les bénéfices et les dettes : l’app ne les a pas. Lis les comptes officiels avant de décider.',
      ]),
      s: suite('fondamentale', 'per', p ? 'm:vendre' : 'm:acheter'),
    };
  },
  'm:operations': (f) => ({
    t: aLaLigne([
      `Tu as ${pluriel(f.operations.length, 'opération')}${f.operations.length === 50 ? ' ou plus' : ''}. Les dernières :`,
      ...f.operations
        .slice(-6)
        .reverse()
        .map(
          (x) =>
            '- ' +
            x
              .replace(/^(\d{4}-\d\d-\d\d)/, (d) => formatDate(d))
              .replace(/(\d)\.(\d)/g, '$1,$2')
              .replace(/ ; raison écrite : /, ', '),
        ),
    ]),
    s: suite('m:journal', 'm:frais', 'm:gain'),
  }),
  'm:prix'(f, w, q, c) {
    const p = positionDe(f, c, w),
      l = p ? [p] : f.positions.slice(0, 8);
    return {
      t: aLaLigne([
        'Ton prix de revient moyen, frais d’achat compris :',
        ...l.map((x) => {
          const taux = x.bourse === 'USA' ? 0.0025 : 0.0099,
            d =
              f.positions.some((y) => y.bourse !== l[0].bourse) || f.devise !== 'DH'
                ? ' ' + f.devise
                : '';
          return `- **${x.nom}** : ${formatDecimal(x.prix_achat_moyen_frais_compris)}${d}, cours ${formatDecimal(x.cours)}. Pour ne rien perdre en vendant, il faut environ ${formatDecimal(x.prix_achat_moyen_frais_compris / (1 - taux))}.`;
        }),
        'Ce prix est utile pour mesurer ton gain, mais le marché ne le connaît pas : il ne doit pas décider seul d’une vente.',
      ]),
      s: suite('coutmoyen', 'moyenne', 'biais'),
    };
  },
  'm:journal'(f, w) {
    const n = w === 'reel' ? operations.filter((o) => o.n) : [];
    if (!n.length)
      return {
        t: 'Ton journal est vide. Quand tu ajoutes une opération, réponds à « Pourquoi ? » en une phrase. Dans six mois, tu sauras si tu as eu raison **pour les bonnes raisons**.',
        s: suite('journal', 'plan'),
      };
    return {
      t: aLaLigne([
        `Tu as écrit ${pluriel(n.length, 'raison')} pour ${pluriel(operations.length, 'opération')} :`,
        ...n.slice(-6).map((o) => {
          const m = marcheDe(o),
            p = f.positions.find((x) => x.t === cleTitre(m, o.t));
          return `- **${dansMarche(m, () => societes[indexSociete[o.t]]?.n || o.t)}** (${formatDate(o.d)}) : « ${o.n} » ${p ? `Depuis, ta position est à ${pourcentSigne(p.gain_pct)}.` : 'Tu n’en as plus.'}`;
        }),
        '**Pour chaque ligne, deux questions :** est-ce que cette raison est toujours vraie ? Et aurais-tu pu la vérifier avant d’acheter ?',
        'Une bonne raison peut mal finir, et une mauvaise raison bien finir par chance.',
      ]),
      s: suite('biais', 'plan', 'm:ameliorer'),
    };
  },
  'm:ameliorer'(f) {
    const a = conseilsPour(f);
    if (!a.length)
      return {
        t: 'Je ne vois pas de fragilité évidente dans tes chiffres. Le plus utile maintenant : écrire tes règles (poids maximum, condition de vente) et t’y tenir.',
        s: suite('plan', 'reequilibrer', 'm:risque'),
      };
    return {
      t: aLaLigne([
        a.length > 1
          ? `Voici ce qui fragilise le plus ton portefeuille, dans l’ordre :`
          : 'Un point ressort :',
        ...a.slice(0, 3).map((x, i) => `${i + 1}. **${x.constat}** ${x.pourquoi} ${x.pistes}`),
        'Commence par un seul point. Ce sont des pistes de méthode : la décision est à toi.',
      ]),
      s: a.slice(0, 3).map((x) => suite(x.lecon)[0]),
    };
  },
  async 'm:acheter'(f, w, q, c) {
    const regles =
      '**Avant d’acheter, vérifie cinq choses :**\n1. Tu sais expliquer comment la société gagne de l’argent.\n2. Son prix est raisonnable face à ses bénéfices (PER).\n3. Ses dettes sont supportables.\n4. Tu as fixé le montant et ce qui te ferait vendre.\n5. Tu n’as pas besoin de cet argent avant plusieurs années.';
    if (!c) {
      const s = f ? Object.keys(f.secteurs_pct) : [];
      return {
        t: aLaLigne([
          'Je ne choisis pas d’action à ta place : personne ne sait laquelle va monter, et je ne connais pas ta situation.',
          s.length &&
            `Ce que je vois chez toi : tu es présent dans ${s.slice(0, 4).join(', ')}. Un secteur absent diversifie plus qu’une action de plus dans le même.`,
          regles,
          'Donne-moi un nom et je te montre ce qui plaide pour et contre.',
        ]),
        s: suite('fondamentale', 'per', 'etf'),
      };
    }
    const x = CALCULS.societe(c),
      p = positionDe(f, c, w),
      secteur = f?.secteurs_pct[x.secteur] || 0,
      pour = [],
      contre = [],
      vol = f?.risque.volatilite_annuelle_pct;
    if (f && !secteur) pour.push(`Tu n’as rien en ${x.secteur} : cela diversifierait.`);
    if (x.rendement_dividende_pct > 3)
      pour.push(
        `Son dividende rapporte ${pourcent(x.rendement_dividende_pct)} brut, s’il est maintenu.`,
      );
    if (vol && x.volatilite_annuelle_pct < vol + 5)
      pour.push(
        `Elle ne bouge pas beaucoup plus que ton portefeuille (${pourcent(x.volatilite_annuelle_pct)} par an).`,
      );
    if (x.un_an_pct < -10) {
      pour.push(`Elle a perdu ${pourcent(-x.un_an_pct)} en un an : peut-être une occasion…`);
      contre.push('… ou le signe que ses affaires vont mal. Il faut savoir pourquoi.');
    }
    if (x.un_an_pct > 25)
      contre.push(
        `Elle a déjà pris ${pourcent(x.un_an_pct)} en un an : vérifie que tu n’achètes pas seulement parce que ça monte.`,
      );
    if (secteur > 25) contre.push(`Tu as déjà ${pourcent(secteur)} en ${x.secteur}.`);
    if (p?.poids_pct > 15)
      contre.push(`Elle pèse déjà ${pourcent(p.poids_pct)} de ton portefeuille.`);
    if (x.volatilite_annuelle_pct > 30)
      contre.push(`Elle est agitée : ${pourcent(x.volatilite_annuelle_pct)} de volatilité.`);
    contre.push('L’app ne connaît ni ses bénéfices, ni ses dettes, ni l’actualité.');
    return {
      t: aLaLigne([
        `Je ne tranche pas pour toi, mais voici les faits sur **${x.nom}** (${formatDecimal(x.cours)} ${x.devise} au ${formatDate(x.date)}).`,
        pour.length && '**Ce qui peut plaider pour :**',
        ...pour.map((y) => '- ' + y),
        '**Ce qui doit te freiner :**',
        ...contre.map((y) => '- ' + y),
        regles,
      ]),
      s: suite('taille', 'per', 'plan'),
    };
  },
  'm:vendre'(f, w, q, c) {
    const p =
      positionDe(f, c, w) ||
      (c ? null : f.positions.find((x) => sansAccents(q).includes(sansAccents(x.nom))));
    if (c && !p)
      return {
        t: 'Tu n’as pas cette action dans ce portefeuille.',
        s: suite('m:societe', 'm:operations'),
      };
    const note =
        p &&
        w === 'reel' &&
        operations.filter((o) => o.n && cleTitre(marcheDe(o), o.t) === p.t).at(-1)?.n,
      garder = [],
      vendre = [];
    if (p) {
      if (p.poids_pct > 20)
        vendre.push(
          `Elle pèse ${pourcent(p.poids_pct)} : en vendre une partie réduirait ta dépendance.`,
        );
      if (p.gain_pct < -15)
        vendre.push(
          `Elle est à ${pourcent(p.gain_pct)}. Si ta raison d’achat n’est plus vraie, attendre ne la rendra pas vraie.`,
        );
      if (p.gain_pct > 30)
        vendre.push(`Tu gagnes ${pourcent(p.gain_pct)} : en vendre une partie sécurise un gain.`);
      if (p.gain_pct < 0)
        garder.push(
          'Si la société va bien et que seul le cours a baissé, vendre figerait la perte.',
        );
      if (p.gain_pct > 0) garder.push('Vendre trop tôt ses gagnantes est une erreur fréquente.');
      garder.push('Vendre coûte des frais, et parfois un impôt.');
    }
    return {
      t: aLaLigne([
        p
          ? `**${p.nom}** : ${signe(p.gain)} ${f.devise} (${pourcentSigne(p.gain_pct)}), ${pourcent(p.poids_pct)} de ton portefeuille.`
          : 'Je ne décide pas à ta place, mais je peux t’aider à réfléchir. Donne-moi un nom pour voir les chiffres.',
        note && `Ta raison d’achat : « ${note} ». Est-elle toujours vraie ?`,
        vendre.length && '**Pour vendre, au moins en partie :**',
        ...vendre.map((y) => '- ' + y),
        garder.length && '**Pour garder :**',
        ...garder.map((y) => '- ' + y),
        '**Trois bonnes raisons de vendre :** ta raison d’achat a disparu, la position est devenue trop lourde, ou tu as besoin de l’argent. « Le cours a baissé » seul n’en est pas une, « il a monté » non plus.',
        '**Le test :** si tu n’avais pas cette action, l’achèterais-tu aujourd’hui à ce prix ?',
      ]),
      s: suite('stop', 'biais', p?.gain_pct < 0 ? 'moyenne' : 'reequilibrer'),
    };
  },
  'm:prevision'(f, w, q, c) {
    const x = c && CALCULS.societe(c),
      vol = x ? x.volatilite_annuelle_pct : f?.risque.volatilite_annuelle_pct;
    return {
      t: aLaLigne([
        'Personne ne le sait, et je préfère te le dire : ni moi, ni les experts, ni les graphiques.',
        vol &&
          `Ce que l’historique permet de dire : ${x ? x.nom : 'ton portefeuille'} a une volatilité de ${pourcent(vol)} par an. Un écart de cette taille sur un an, **vers le haut comme vers le bas**, n’aurait donc rien d’étonnant.`,
        '**Plus utile que prévoir :** décider maintenant de ce que tu feras si ça baisse de 20 %, et si ça monte de 20 %.',
      ]),
      s: suite('m:scenario', 'moment', 'plan'),
    };
  },
  'm:actualite': () => ({
    t: 'Je n’ai pas accès à l’actualité : je fonctionne sans internet, avec les cours enregistrés dans l’app.\nPour savoir pourquoi une action a bougé, regarde d’abord les sources officielles : le site de l’AMMC, celui de la Bourse et celui de la société. Souvent, il n’y a pas de raison claire, et la presse en invente une après coup.',
    s: suite('prospectus', 'm:mois', 'volatilite'),
  }),
  'm:stress': () => ({
    t: 'Je suis désolé, voir son argent baisser est vraiment dur. Respire : **rien ne t’oblige à décider aujourd’hui**.\n- Évite d’acheter ou de vendre tant que tu es sous le coup de l’émotion. Attends au moins une nuit.\n- N’essaie pas de te « refaire » avec une mise plus grosse.\n- Si tu as besoin de cet argent pour vivre, ou si c’est de l’argent emprunté, parles-en vite à quelqu’un de confiance ou à ta banque.\nSi ça pèse sur ton sommeil ou ton moral, ne reste pas seul avec ça : un proche ou un médecin peut t’aider. Aucun placement ne vaut ta santé.',
    s: suite('krach', 'securite', 'biais'),
  }),
  'm:emprunt': () => ({
    t: '**C’est très risqué, et je te le déconseille.**\n- Le crédit se rembourse à date fixe, même si tes actions ont perdu 40 %.\n- Un besoin d’argent t’obligerait à vendre au pire moment.\n- L’argent du loyer, des études ou d’un proche n’est pas fait pour la bourse.\n**Règle simple :** n’investis que l’argent dont tu n’auras pas besoin avant plusieurs années, après avoir mis de côté 3 à 6 mois de dépenses.\nSi tu as déjà des dettes difficiles à rembourser, parles-en à ta banque avant d’investir.',
    s: suite('securite', 'levier', 'horizon'),
  }),
  'm:apprendre': () => ({
    t: `Je connais **${LECONS.length} leçons**. Voici un bon ordre pour débuter :\n${PARCOURS.map(([n, l], i) => `${i + 1}. **${n} :** ${l.map((k) => LECON_PAR_CLE[k][1].replace(/^(L’|Le |La |Les |Un |Une )/, (x) => x.toLowerCase())).join(', ')}`).join('\n')}\nClique sur une leçon, ou pose ta question. Pour t’entraîner sans risque, utilise la **Simulation**.`,
    s: suite('securite', 'action', 'diversification', 'fondamentale'),
  }),
  'm:aide': () => ({
    t: 'Je peux :\n- **analyser ton portefeuille :** gain, risque, secteurs, frais, comparaison avec l’indice ;\n- **calculer :** « et si tout perdait 20 % ? », « et si j’achetais 10 Pharma Oasis ? » ;\n- **t’expliquer** la bourse : PER, VaR, stop-loss, diversification… ;\n- **t’aider à réfléchir** avant un achat ou une vente, sans décider à ta place.\nJe ne connais pas l’actualité et je ne prédis pas les cours.',
    s: suite('m:bilan', 'm:ameliorer', 'm:apprendre'),
  }),
  'm:qui': () => ({
    t: `Je suis un **petit modèle entraîné pour cette app**, pas une personne ni une grande IA.\n- Je reconnais le sujet de ta question parmi une centaine, puis l’app répond avec tes chiffres et des leçons écrites à l’avance.\n- Je peux donc mal te comprendre, mais je n’invente pas de chiffres.\n- **Tes données restent sur ton appareil :** rien n’est envoyé.`,
    s: suite('m:aide', 'm:apprendre'),
  }),
  'm:salut': () => ({
    t: 'Salut ! Je peux regarder ton portefeuille avec toi, ou t’expliquer une notion de bourse. Par quoi on commence ?',
    s: suite('m:bilan', 'm:ameliorer', 'm:apprendre'),
  }),
  'm:merci': () => ({ t: 'Avec plaisir ! On continue ?', s: suite('m:ameliorer', 'm:apprendre') }),
  'm:hors': () => ({
    t: 'Là, je ne peux pas t’aider : je ne connais que la bourse et ton portefeuille. Je n’analyse pas non plus les cryptomonnaies ni l’immobilier.',
    s: suite('m:aide', 'm:bilan', 'm:apprendre'),
  }),
};
const SANS_CHIFFRES = new Set([
  'm:actualite',
  'm:stress',
  'm:emprunt',
  'm:apprendre',
  'm:aide',
  'm:qui',
  'm:salut',
  'm:merci',
  'm:hors',
  'm:acheter',
  'm:prevision',
]);

function classement(f, sens) {
  const p = [...f.positions]
    .filter((x) => x.gain * sens > 0)
    .sort((a, b) => (b.gain - a.gain) * sens);
  if (!p.length)
    return sens > 0
      ? {
          t: 'Aucune de tes positions n’est en gain pour le moment.',
          s: suite('m:pire', 'horizon', 'm:ameliorer'),
        }
      : {
          t: 'Bonne nouvelle : aucune de tes positions n’est en perte.',
          s: suite('m:meilleure', 'reequilibrer'),
        };
  return {
    t: aLaLigne([
      `${sens > 0 ? 'Ta meilleure position' : 'Ta plus grosse perte'} : **${p[0].nom}**, ${signe(p[0].gain)} ${f.devise} (${pourcentSigne(p[0].gain_pct)}).`,
      ...p
        .slice(1, 5)
        .map((x) => `- ${x.nom} : ${signe(x.gain)} ${f.devise} (${pourcentSigne(x.gain_pct)})`),
      sens > 0
        ? `Elle pèse ${pourcent(p[0].poids_pct)} de ton portefeuille. Une gagnante peut devenir trop lourde sans qu’on s’en rende compte.`
        : '**La bonne question** n’est pas « quand vais-je revenir à zéro ? », mais « est-ce que je l’achèterais aujourd’hui ? ».',
    ]),
    s:
      sens > 0
        ? suite('reequilibrer', 'm:pire', 'm:vendre')
        : suite('biais', 'moyenne', 'm:vendre'),
  };
}
// Compare les chiffres à quelques repères courants, du plus fragile au moins fragile
function conseilsPour(f) {
  const l = [],
    p = f.positions,
    a = p[0],
    s = Object.entries(f.secteurs_pct)[0],
    ajouter = (gravite, lecon, constat, pourquoi, pistes) =>
      l.push({ gravite, lecon, constat, pourquoi, pistes });
  if (!a) return l;
  if (a.poids_pct > 20)
    ajouter(
      a.poids_pct / 20,
      'taille',
      `${a.nom} pèse ${pourcent(a.poids_pct)}.`,
      `Une chute de 30 % de cette seule action te coûterait ${formatEntier(a.valeur * 0.3)} ${f.devise}.`,
      'Pistes : ne plus en racheter et mettre tes prochains versements ailleurs (gratuit, mais lent), ou en vendre une partie (rapide, mais avec des frais). Tu peux aussi l’assumer, si c’est un choix.',
    );
  if (p.length < 8)
    ajouter(
      1 + (8 - p.length) / 6,
      'diversification',
      `Tu n’as que ${pluriel(p.length, 'société')}.`,
      'Une seule mauvaise nouvelle peut effacer plusieurs mois de gains.',
      'Piste : ajouter peu à peu des sociétés de secteurs différents, ou un fonds indiciel. Le prix à payer : plus de lignes à suivre.',
    );
  if (s && s[1] > 40 && p.length > 2)
    ajouter(
      s[1] / 40,
      'cycle',
      `${s[0]} représente ${pourcent(s[1])} de ton argent.`,
      'Les sociétés d’un même secteur baissent souvent en même temps.',
      'Piste : choisir ta prochaine société dans un autre secteur.',
    );
  const perdantes = p.filter((x) => x.gain_pct < -20);
  if (perdantes.length)
    ajouter(
      1.2 + -perdantes[0].gain_pct / 100,
      'biais',
      `${perdantes
        .map((x) => `${x.nom} est à ${pourcent(x.gain_pct)}`)
        .slice(0, 2)
        .join(', ')}.`,
      'On garde souvent une perte par espoir plutôt que par conviction.',
      'Piste : relis ta raison d’achat. Si elle ne tient plus, le prix payé ne doit pas te retenir. Si elle tient, la baisse seule n’est pas une raison de vendre.',
    );
  if (f.total_achete && f.frais / (f.total_achete + f.total_vendu) > 0.012)
    ajouter(
      1.1,
      'frais',
      `Tes frais prennent ${pourcent((f.frais / (f.total_achete + f.total_vendu)) * 100, 2)} de chaque somme échangée.`,
      'C’est la seule perte certaine.',
      'Piste : moins d’ordres, plus gros, et comparer les tarifs.',
    );
  if (f.risque.volatilite_annuelle_pct > 25)
    ajouter(
      f.risque.volatilite_annuelle_pct / 25,
      'volatilite',
      `Ton portefeuille est agité : ${pourcent(f.risque.volatilite_annuelle_pct)} de volatilité.`,
      'De fortes variations poussent à vendre au mauvais moment.',
      'Piste : donner plus de place à des actions calmes ou à des liquidités, quitte à monter moins vite.',
    );
  if (
    f.meme_argent_dans_l_indice &&
    f.gain_total < f.meme_argent_dans_l_indice.gain &&
    f.total_achete
  )
    ajouter(
      0.8 + Math.min(1, (f.meme_argent_dans_l_indice.gain - f.gain_total) / f.total_achete),
      'etf',
      `Tu es derrière l’indice de ${formatEntier(f.meme_argent_dans_l_indice.gain - f.gain_total)} ${f.devise}.`,
      'Sur une courte période, cela peut être de la malchance.',
      'Piste : placer une partie de l’argent dans un fonds indiciel, et garder tes choix pour le reste.',
    );
  if (f.operations?.length > 2 && f.gain_en_cours !== undefined) {
    const notes = operations.filter((o) => o.n).length;
    if (notes < operations.length / 2)
      ajouter(
        0.7,
        'journal',
        `Seulement ${notes} de tes ${operations.length} opérations ont une raison écrite.`,
        'Sans trace, impossible de savoir si tu as eu raison ou de la chance.',
        'Piste : complète « Pourquoi ? » pour tes prochains achats.',
      );
  }
  return l.sort((x, y) => y.gravite - x.gravite);
}

// ---------- Les leçons, avec un exemple tiré de ses chiffres ----------
const CHEZ_TOI = {
  volatilite: (f) =>
    f.risque.volatilite_annuelle_pct &&
    `ta volatilité est de ${pourcent(f.risque.volatilite_annuelle_pct)} par an.`,
  var: (f) =>
    f.risque.var_95_un_jour &&
    `ta VaR à 95 % sur un jour est de ${formatEntier(f.risque.var_95_un_jour)} ${f.devise}, soit ${pourcent((f.risque.var_95_un_jour / f.valeur) * 100)} du portefeuille.`,
  es: (f) =>
    f.risque.expected_shortfall_95_un_jour &&
    `pendant les 5 % pires séances, ta perte moyenne est de ${formatEntier(f.risque.expected_shortfall_95_un_jour)} ${f.devise}, contre une VaR de ${formatEntier(f.risque.var_95_un_jour)} ${f.devise}.`,
  drawdown: (f) =>
    f.pire_baisse_pct !== undefined && `ta pire baisse a été de ${pourcent(f.pire_baisse_pct)}.`,
  diversification: (f) =>
    `tu as ${pluriel(f.nombre_de_societes, 'société')}, et la première pèse ${pourcent(f.positions[0].poids_pct)}.`,
  taille: (f) =>
    `ta plus grosse position est ${f.positions[0].nom}, avec ${pourcent(f.positions[0].poids_pct)}.`,
  cycle: (f) => {
    const s = Object.entries(f.secteurs_pct)[0];
    return `ton premier secteur est ${s[0]}, avec ${pourcent(s[1])}.`;
  },
  frais: (f) => `tu as payé ${formatEntier(f.frais)} ${f.devise} de frais jusqu’ici.`,
  dividende: (f) => `tu as reçu ${formatEntier(f.dividendes_nets)} ${f.devise} de dividendes nets.`,
  indice: (f) =>
    f.meme_argent_dans_l_indice &&
    `tu as gagné ${signe(f.gain_total)} ${f.devise}, contre ${signe(f.meme_argent_dans_l_indice.gain)} pour le même argent dans l’indice.`,
  alpha: (f) =>
    f.meme_argent_dans_l_indice &&
    `ton écart avec l’indice est de ${signe(f.gain_total - f.meme_argent_dans_l_indice.gain)} ${f.devise}. Une partie peut venir de la chance.`,
  realise: (f) =>
    f.gain_en_cours !== undefined &&
    `${signe(f.gain_en_cours)} ${f.devise} en cours et ${signe(f.gain_deja_encaisse)} ${f.devise} réalisés.`,
  coutmoyen: (f) =>
    `${f.positions[0].nom} te revient à ${formatDecimal(f.positions[0].prix_achat_moyen_frais_compris)}, et cote ${formatDecimal(f.positions[0].cours)}.`,
  journal: () =>
    operations.length &&
    `${operations.filter((o) => o.n).length} de tes ${operations.length} opérations ont une raison écrite.`,
};
function repondreLecon(cle, f) {
  const [, titre, , texte, liens] = LECON_PAR_CLE[cle],
    moi = f?.positions.length && CHEZ_TOI[cle]?.(f);
  return {
    t: aLaLigne([`**${titre}**`, texte, moi && `**Chez toi :** ${moi}`]),
    s: suite(...liens),
  };
}

// ---------- De la question à la réponse ----------
let modeleAssistant = null;
const chargerModele = () =>
  (modeleAssistant ??= lireFichier('modele.json')
    .then((t) => lireModele(JSON.parse(t)))
    .catch((e) => {
      modeleAssistant = null;
      throw e;
    }));
const SEUIL_SUR = 0.4,
  SEUIL_REPONSE = 0.15;
// Une personne en détresse passe avant tout le reste, et sans passer par le modèle
// Mieux vaut répondre une fois de trop que d'ignorer quelqu'un : les tournures sont volontairement larges
const DETRESSE = new RegExp(
  [
    'suicid|me tuer|en finir|me faire du mal',
    // « je veux mourir », « jveux mourir », « envie de mourir »
    '(?:veu[xt]?|voudrais|aimerais|envie?|vais|prefere|pense a) (?:\\S+ ){0,2}mourir',
    // « je veux plus vivre », « plus envie de vivre », mais pas « vivre de mes dividendes »
    '(?:veu[xt]?|envie?) (?:plus|pas) (?:de )?vivre(?! de )',
    '(?:plus|pas|aucune) (?:la |le |de |d.)?(?:envie?|force|gout|raison) de vivre(?! de )',
    'marre de (?:la vie|vivre)|(?:mieux|etre|serais) morte?s?\\b',
    'me pendre\\b|me noyer|me supprimer|me jeter (?:sous|d)|me foutre en l.air|les veines',
    'fin a (?:mes jours|ma vie)',
  ].join('|'),
);
// « C'est quoi le PER ? » : si la question se résume au nom d'une notion, pas besoin du modèle
const MOTS_VIDES = new Set(
  'c est quoi qu ce que veut dire explique expliquer moi definition definir le la les l un une d de du des en bourse svp a sert comment calculer calcule on ca'.split(
    ' ',
  ),
);
const noyau = (x) =>
  motsDe(x)
    .filter((m) => !MOTS_VIDES.has(m))
    .join(' ');
const leconDemandee = (q) => {
  const z = noyau(q);
  return z && LECONS.find(([, titre, noms]) => [titre, ...noms].some((n) => noyau(n) === z))?.[0];
};
async function repondre(q, w, f, sujetConnu) {
  if (DETRESSE.test(sansAccents(q)))
    return {
      t: 'Ce que tu écris compte bien plus que la bourse. Je suis un petit programme et je ne peux pas t’aider comme une personne.\n**Si tu penses à te faire du mal, appelle les secours maintenant** (le 15 au Maroc) ou va voir quelqu’un près de toi, tout de suite. Ne reste pas seul.\nL’argent perdu peut se rattraper. Toi, tu es irremplaçable.',
      s: [],
    };
  let sujet = sujetConnu,
    avis = '',
    autres = [];
  const c = await societeCitee(q);
  if (!sujet) {
    const lecon = leconDemandee(q),
      r = lecon
        ? [{ sujet: lecon, p: 1 }]
        : classer(masquerSocietes(q, nomsConnus()), await chargerModele());
    sujet = r[0].sujet;
    autres = r.slice(1, 3).map((x) => x.sujet);
    if (r[0].p < SEUIL_REPONSE)
      return {
        t: 'Je ne suis pas sûr de comprendre. Est-ce que tu voulais parler de ça ? Sinon, écris-le autrement, avec des mots simples.',
        s: suite(
          ...new Set(
            [sujet, ...autres, 'm:aide', 'm:bilan'].filter((x) => LIENS[x] || LECON_PAR_CLE[x]),
          ),
        ).slice(0, 4),
      };
    if (r[0].p < SEUIL_SUR)
      avis = '\nSi ce n’est pas ta question, regarde les propositions en dessous.';
    else autres = [];
  }
  let x;
  if (!sujet.startsWith('m:')) x = repondreLecon(sujet, f);
  else if (!f?.positions.length && !SANS_CHIFFRES.has(sujet))
    x = {
      t: f
        ? 'Tu n’as plus d’action dans ce portefeuille, donc je n’ai rien à calculer ici. Je peux quand même t’expliquer une notion.'
        : `Je n’ai pas encore de chiffres à regarder. ${w === 'reel' ? 'Ajoute tes achats dans Portefeuille, ou clique sur « Voir un exemple ».' : 'Achète quelques actions dans la Simulation.'} En attendant, je peux t’apprendre les bases.`,
      s: suite('m:apprendre', 'm:aide'),
    };
  else
    try {
      x = await REPONSES[sujet](f?.positions.length ? f : null, w, q, c);
    } catch (e) {
      x = { t: e.message || 'Je n’ai pas réussi à faire ce calcul.', s: suite('m:aide') };
    }
  const s = [...suite(...autres.filter((y) => LIENS[y] || LECON_PAR_CLE[y])), ...x.s];
  return {
    t: x.t + avis,
    s: s.filter((y, i) => s.findIndex((z) => z[1] === y[1]) === i && y[1] !== sujet).slice(0, 4),
  };
}
})();
