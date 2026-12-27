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
