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
