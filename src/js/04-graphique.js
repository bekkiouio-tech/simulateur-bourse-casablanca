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
