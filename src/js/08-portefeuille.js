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
