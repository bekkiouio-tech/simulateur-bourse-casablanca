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
