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
