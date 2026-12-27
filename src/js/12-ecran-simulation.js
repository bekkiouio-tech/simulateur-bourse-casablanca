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
