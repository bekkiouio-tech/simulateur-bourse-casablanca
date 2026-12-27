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
