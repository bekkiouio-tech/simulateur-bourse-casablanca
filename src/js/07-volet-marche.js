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
