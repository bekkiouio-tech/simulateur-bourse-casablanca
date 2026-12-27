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
