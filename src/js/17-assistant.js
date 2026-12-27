// Assistant : les chiffres du portefeuille, les calculs d’essai et la fenêtre de discussion

let sujetAssistant = 'reel',
  messagesAssistant = { reel: [], simu: [] },
  reponseEnCours = false;
{
  const g = lireLocal('bvc-chat');
  for (const k in messagesAssistant)
    if (Array.isArray(g[k]))
      messagesAssistant[k] = g[k]
        .filter((x) => x && (x.r === 'u' || x.r === 'a') && typeof x.t === 'string')
        .slice(-30);
}
const arrondi2 = (x) =>
    x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 100) / 100,
  enPourcent = (x) => (x === null || x === undefined ? null : arrondi2(x * 100));
const marchesDetenus = () => {
  const a = operations.some((o) => marcheDe(o) === 'ma'),
    b = operations.some((o) => marcheDe(o) === 'us');
  return a && b ? 'all' : b ? 'us' : 'ma';
};
// Met en place le portefeuille demandé (avec des ordres d'essai en plus), exécute f, puis remet tout comme avant
function avecOrdresEssai(w, plus, f) {
  if (w === 'reel') {
    const k = operations;
    let x;
    operations = [...operations, ...plus];
    try {
      x = vuePortefeuille(marchesDetenus(), deviseAffichee);
    } finally {
      operations = k;
    }
    if (!x) return null;
    const c = photoMarche();
    activerMarche(x.V);
    partie = { v: 3, cap: 1e5, seed: 0, s0: x.R.s0, day: nbReelles - 1, tx: [] };
    try {
      return f(x.R);
    } finally {
      activerMarche(c);
    }
  }
  const c = photoMarche();
  try {
    if (partieEnAttente) activerMarche(marchesCharges[marcheActif]);
    partie = { ...partie, tx: [...partie.tx, ...plus] };
    return f(rejouerOrdres());
  } finally {
    activerMarche(c);
  }
}
// Risque mesuré seulement sur les actions qui ont au moins 60 séances de cours
function risquePositions(h, v) {
  const D = partie.day,
    ok = Object.keys(h).filter((t) => D >= 60 && cours[D - 60][indexSociete[t]]),
    pv = (t) => h[t].q * (cours[D][indexSociete[t]] || 0),
    part = ok.reduce((a, t) => a + pv(t), 0),
    r = [];
  if (!part) return null;
  for (let d = Math.max(1, D - 249); d <= D; d++) {
    if (trousDeDonnees.has(d) || ok.some((t) => !cours[d - 1][indexSociete[t]])) continue;
    r.push(
      ok.reduce(
        (a, t) =>
          a + (pv(t) / part) * (cours[d][indexSociete[t]] / cours[d - 1][indexSociete[t]] - 1),
        0,
      ),
    );
  }
  if (r.length < 30) return null;
  const a = moyenne(r),
    pertes = pertesExtremes(r);
  return {
    vol: Math.sqrt((r.reduce((x, q) => x + (q - a) ** 2, 0) / (r.length - 1)) * SEANCES_PAR_AN),
    va: pertes.va * part,
    es: pertes.es * part,
    part: part / v,
    n: r.length,
  };
}
// Rassemble en un seul objet les chiffres déjà calculés, que l'assistant n'a plus qu'à expliquer
function faitsPortefeuille(w, plus = []) {
  return avecOrdresEssai(w, plus, (R) => {
    const D = partie.day,
      rl = w === 'reel',
      h = R.h,
      v = R.v,
      sec = {},
      pf = (t, n) => {
        const a = cours[D][indexSociete[t]],
          b = cours[D - n]?.[indexSociete[t]];
        return a && b ? a / b - 1 : null;
      };
    const pos = Object.keys(h)
      .map((t) => {
        const s = societes[indexSociete[t]],
          p = cours[D][indexSociete[t]] ?? 0,
          z = h[t].q * p;
        sec[s.s] = (sec[s.s] || 0) + z;
        const q = risquePositions({ [t]: h[t] }, v);
        return {
          t,
          nom: s.n,
          code: titreCourt(t),
          bourse: s.m === 'us' || (!rl && estUSA) ? 'USA' : 'Casablanca',
          secteur: s.s,
          quantite: arrondi2(h[t].q),
          prix_achat_moyen_frais_compris: arrondi2(h[t].c / h[t].q),
          cours: arrondi2(p),
          valeur: Math.round(z),
          poids_pct: enPourcent(z / v),
          gain: Math.round(z - h[t].c),
          gain_pct: enPourcent(z / h[t].c - 1),
          un_mois_pct: enPourcent(pf(t, 21)),
          un_an_pct: enPourcent(pf(t, 250)),
          volatilite_annuelle_pct: q ? enPourcent(q.vol) : null,
        };
      })
      .sort((a, b) => b.valeur - a.valeur);
    const k = risquePositions(h, v),
      o = {
        portefeuille: rl ? 'vrai portefeuille' : 'simulation, argent fictif',
        devise: symboleDevise,
        date_des_cours: nomSeance(D),
        valeur: Math.round(v),
        nombre_de_societes: pos.length,
        positions: pos,
        secteurs_pct: Object.fromEntries(
          Object.entries(sec)
            .sort((a, b) => b[1] - a[1])
            .map(([a, b]) => [a, enPourcent(b / v)]),
        ),
        risque: k
          ? {
              volatilite_annuelle_pct: enPourcent(k.vol),
              var_95_un_jour: Math.round(k.va),
              expected_shortfall_95_un_jour: Math.round(k.es),
              part_du_portefeuille_mesuree_pct: enPourcent(k.part),
              seances: k.n,
            }
          : 'pas assez d’historique de cours',
      };
    if (rl) {
      const mg = R.mg[R.mg.length - 1];
      Object.assign(o, {
        gain_total: Math.round(R.g),
        gain_en_cours: Math.round(R.lat),
        gain_deja_encaisse: Math.round(R.rea),
        dividendes_nets: Math.round(R.div),
        frais: Math.round(R.fee),
        frais_en_partie_estimes: R.est,
        total_achete: Math.round(R.buy),
        total_vendu: Math.round(R.sale),
        premier_achat: R.T[0].d,
        meme_argent_dans_l_indice: {
          indice: R.um.map((m) => (m === 'ma' ? 'MASI' : 'S&P 500')).join(' + '),
          gain: Math.round(mg),
        },
        pire_baisse_pct: enPourcent(mesurerRisque(R).dd),
        lignes_a_verifier: R.W,
        operations: R.T.slice(-50).map(
          (x) =>
            `${x.d} ${x.s === 'A' ? 'achat' : 'vente'} ${arrondi2(x.q)} ${societes[indexSociete[x.t]].n} à ${arrondi2(x.p)}${x.fr ? `, frais ${arrondi2(x.fr)}` : ''}${x.n ? ` ; raison écrite : « ${x.n} »` : ''}`,
        ),
      });
    } else
      Object.assign(o, {
        argent_disponible: Math.round(R.cash),
        budget_de_depart: partie.cap,
        gain_total: Math.round(v - partie.cap),
        gain_deja_encaisse: Math.round(R.real),
        dividendes_nets: Math.round(R.div),
        frais: Math.round(R.fees),
        indice_meme_periode_pct: {
          [nomsIndices[0]]: enPourcent(indiceMarche[D] / indiceMarche[partie.s0] - 1),
        },
        partie_dans_le_futur_simule: D >= nbReelles,
        operations: partie.tx
          .slice(-50)
          .map(
            (x) =>
              `${nomSeance(x.d)} ${x.s === 'A' ? 'achat' : 'vente'} ${x.q} ${societes[indexSociete[x.t]].n} à ${arrondi2(x.p)}`,
          ),
      });
    return o;
  });
}
// Points à regarder : [couleur, titre, détail, question du bouton, sujet]
function pointsARegarder(f) {
  const c = [],
    p = f.positions,
    a = p[0],
    s = Object.entries(f.secteurs_pct)[0],
    U = ' ' + f.devise;
  if (!a) return c;
  c.push([
    a.poids_pct > 35 ? 'r' : a.poids_pct > 20 ? 'o' : 'v',
    `${a.nom} pèse ${formatEntier(a.poids_pct)} %`,
    a.poids_pct > 20
      ? `Une baisse de 10 % de cette action coûterait ${formatEntier(a.valeur * 0.1)}${U}.`
      : 'Aucune action ne domine ton portefeuille.',
    `${a.nom} pèse ${formatEntier(a.poids_pct)} % de mon portefeuille. Qu’est-ce que ça change pour moi ?`,
    'm:diversification',
  ]);
  c.push([
    p.length < 5 ? 'r' : p.length < 10 ? 'o' : 'v',
    `${p.length} société${p.length > 1 ? 's' : ''}, ${formatEntier(s[1])} % en ${s[0]}`,
    p.length < 10
      ? 'Avec peu de sociétés, une seule mauvaise nouvelle compte beaucoup.'
      : 'Tes sociétés sont assez nombreuses pour amortir un accident.',
    'Est-ce que mon portefeuille est assez diversifié ?',
    'm:diversification',
  ]);
  if (f.meme_argent_dans_l_indice) {
    const d = f.gain_total - f.meme_argent_dans_l_indice.gain;
    c.push([
      d >= 0 ? 'v' : 'o',
      `${signe(d)}${U} face à l’indice`,
      `Toi : ${signe(f.gain_total)}${U}. Le même argent dans l’indice : ${signe(f.meme_argent_dans_l_indice.gain)}${U}.`,
      'D’où vient mon écart avec l’indice ? Quelles opérations ont le plus compté ?',
      'm:indice',
    ]);
  }
  const z = [...p].sort((x, y) => x.gain - y.gain)[0];
  if (z.gain < 0)
    c.push([
      z.gain_pct < -15 ? 'r' : 'o',
      `${z.nom} : ${signe(z.gain)}${U}`,
      `${formatDecimal(z.gain_pct).replace('-', '−')} % par rapport à ton prix d’achat.`,
      `Je perds sur ${z.nom}. Comment réfléchir à la suite, sans me précipiter ?`,
      'm:vendre',
    ]);
  else if (f.risque.var_95_un_jour)
    c.push([
      'v',
      `Risque d’un jour : ${formatEntier(f.risque.var_95_un_jour)}${U}`,
      'Environ 1 jour sur 20, la perte dépasse ce montant.',
      'Explique-moi la VaR avec mes chiffres.',
      'var',
    ]);
  return c;
}
const signe = (x) => (x >= 0.5 ? '+' : x <= -0.5 ? '−' : '') + formatEntier(Math.abs(x));
// Les calculs que l'assistant peut demander. Aucun ne modifie le portefeuille
const CALCULS = {
  societe([m, t]) {
    return dansMarche(m, () => {
      const j = nbReelles - 1,
        k = indexSociete[t],
        s = societes[k],
        p = cours[j][k],
        g = (n) => (cours[j - n]?.[k] ? enPourcent(p / cours[j - n][k] - 1) : null),
        A = cours
          .slice(Math.max(0, nbReelles - 250), nbReelles)
          .map((r) => r[k])
          .filter(Boolean),
        r = A.slice(1).map((x, i) => x / A[i] - 1),
        a = r.length > 30 ? moyenne(r) : 0,
        f = m === 'ma' ? fiches[t] : null;
      return {
        nom: s.n,
        code: t,
        bourse: m === 'us' ? 'USA' : 'Casablanca',
        secteur: s.s,
        activite: f?.ac || null,
        date: joursReels[j],
        cours: arrondi2(p),
        devise: symboleDevise,
        un_mois_pct: g(21),
        six_mois_pct: g(125),
        un_an_pct: g(250),
        plus_haut_1an: arrondi2(Math.max(...A)),
        plus_bas_1an: arrondi2(Math.min(...A)),
        volatilite_annuelle_pct:
          r.length > 30
            ? enPourcent(
                Math.sqrt(
                  (r.reduce((x, q) => x + (q - a) ** 2, 0) / (r.length - 1)) * SEANCES_PAR_AN,
                ),
              )
            : null,
        dividendes_bruts_1an:
          m === 'ma' ? arrondi2(dividendesUnAn(t)) : 'non disponibles dans l’app',
        rendement_dividende_pct: m === 'ma' ? enPourcent(dividendesUnAn(t) / p) : null,
        publications: (f?.pub || []).slice(0, 6).map((x) => x[0] + ' ' + x[1]),
      };
    });
  },
  // Combien le portefeuille gagnerait ou perdrait si ses actions variaient d'un pourcentage donné
  scenario(w, i) {
    const f = faitsPortefeuille(w),
      X = {};
    for (const a of (Array.isArray(i.actions) ? i.actions : []).slice(0, 20)) {
      const k = f.positions.find((p) => p.nom === a.societe)?.t;
      if (!k) throw Error(a.societe + ' n’est pas dans le portefeuille');
      X[k] = Math.max(-100, +a.pct || 0);
    }
    const d = f.positions.map((p) => ({
        nom: p.nom,
        variation_pct: X[p.t] ?? (+i.toutes_pct || 0),
        effet: Math.round((p.valeur * (X[p.t] ?? (+i.toutes_pct || 0))) / 100),
      })),
      e = d.reduce((a, x) => a + x.effet, 0);
    return {
      effet_total: e,
      effet_pct: enPourcent(e / f.valeur),
      nouvelle_valeur: f.valeur + e,
      devise: f.devise,
      detail: d.filter((x) => x.effet),
    };
  },
  // À quoi ressemblerait le portefeuille après des ordres imaginés, au dernier cours, frais compris
  essai(w, ordres) {
    const O = ordres.slice(0, 15),
      plus = [],
      av = faitsPortefeuille(w),
      tenu = Object.fromEntries(av.positions.map((p) => [p.t, p.quantite]));
    let flux = 0,
      fr = 0;
    if (!O.length) throw Error('Aucun ordre donné');
    for (const o of O) {
      const m = o.marche,
        t = o.code,
        nom = dansMarche(m, () => societes[indexSociete[t]].n),
        q = +o.quantite,
        s = o.sens === 'vente' ? 'V' : 'A',
        k = w === 'reel' ? cleTitre(m, t) : t;
      if (!(q > 0)) throw Error('Quantité invalide');
      if (s === 'V' && q > (tenu[k] || 0) + 1e-9)
        throw Error(`Tu as seulement ${tenu[k] || 0} actions ${nom} en portefeuille.`);
      tenu[k] = (tenu[k] || 0) + (s === 'A' ? q : -q);
      const [p, d, fe] =
          w === 'reel'
            ? dansMarche(m, () => [
                cours[nbReelles - 1][indexSociete[t]],
                joursReels[nbReelles - 1],
                tauxFrais,
              ])
            : avecOrdresEssai(w, [], () => [
                cours[partie.day][indexSociete[t]],
                partie.day,
                tauxFrais,
              ]),
        c = w === 'reel' ? tauxDeChange(DEVISE_DU_MARCHE[m], deviseAffichee, '9999') : 1;
      if (!p) throw Error(nom + ' n’a pas de cours.');
      plus.push(w === 'reel' ? { d, s, t, q, p, f: null, m } : { t, s, q, p, d });
      fr += q * p * fe * c;
      flux += (s === 'A' ? -1 : 1) * q * p * c;
    }
    if (w === 'simu' && av.argent_disponible + flux - fr < 0)
      throw Error('Il n’y a pas assez d’argent disponible dans la simulation.');
    const ap = faitsPortefeuille(w, plus),
      v = (f) => ({
        valeur: f.valeur,
        nombre_de_societes: f.nombre_de_societes,
        poids_pct: Object.fromEntries(f.positions.map((p) => [p.nom, p.poids_pct])),
        secteurs_pct: f.secteurs_pct,
        risque: f.risque,
      });
    return {
      devise: av.devise,
      argent_recu_ou_depense: Math.round(flux - fr),
      frais_estimes: arrondi2(fr),
      avant: v(av),
      apres: v(ap),
    };
  },
};
// Mise en forme limitée : gras, listes, paragraphes. Tout le reste est affiché comme du texte
function miseEnForme(t) {
  let h = '',
    l = '';
  for (const x of echapper(t).replace(/&#42;/g, '*').split('\n')) {
    const b = x.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/),
      k = b ? (b[1] ? 'ul' : 'ol') : '',
      y = (b ? b[3] : x.replace(/^#+\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    if (l && k !== l && (k || y.trim())) {
      h += `</${l}>`;
      l = '';
    }
    if (k) {
      if (!l) {
        h += `<${k}>`;
        l = k;
      }
      h += `<li>${y}</li>`;
    } else if (y.trim()) h += `<p>${y}</p>`;
  }
  return h + (l ? `</${l}>` : '');
}
const QUESTIONS_EXEMPLES = ['m:bilan', 'm:ameliorer', 'm:scenario', 'm:apprendre'];
const boutonsQuestions = (l) =>
  l
    .map(
      ([t, k]) =>
        `<button type="button" data-aq="${echapper(t)}" data-as="${echapper(k)}">${echapper(t)}</button>`,
    )
    .join('');
function afficherDiscussion(bas) {
  const m = messagesAssistant[sujetAssistant];
  for (const b of $('asw').children)
    b.setAttribute('aria-pressed', b.dataset.aw === sujetAssistant);
  $('asl').innerHTML =
    m
      .map(
        (x) =>
          `<div class="am ${x.r}">${x.r === 'u' ? `<p>${echapper(x.t)}</p>` : miseEnForme(x.t)}</div>`,
      )
      .join('') +
    (reponseEnCours ? '<div class="am a"><p class="s">Je regarde tes chiffres…</p></div>' : '');
  $('asx').hidden = !m.length || reponseEnCours;
  $('asg').disabled = reponseEnCours;
  $('asq').innerHTML = reponseEnCours
    ? ''
    : boutonsQuestions(
        m.length
          ? (m.at(-1).s || []).filter((x) => LIENS[x?.[1]] || LECON_PAR_CLE[x?.[1]])
          : suite(...QUESTIONS_EXEMPLES),
      );
  if (bas) {
    // On montre le début de la réponse, pas la fin
    const derniere = $('asl').lastElementChild?.previousElementSibling;
    $('asd').scrollTop = derniere ? derniere.offsetTop - $('asd').offsetTop - 8 : 1e9;
  }
}
let faitsEnvoyes = null;
async function ouvrirAssistant() {
  $('as').hidden = false;
  $('asb').innerHTML = '<p class="s">Calcul du bilan…</p>';
  afficherDiscussion();
  if (!pret) {
    $('asb').innerHTML = '<p class="s">L’app charge encore. Réessaie dans un instant.</p>';
    return;
  }
  const w = sujetAssistant;
  try {
    if (w === 'reel' && operations.length) {
      const m = marchesDetenus();
      await Promise.all([
        m !== 'ma' && !marchesCharges.us && chargerUSA(),
        (m === 'all' || DEVISE_DU_MARCHE[m] !== deviseAffichee) &&
          !joursTaux.length &&
          chargerTaux(),
      ]);
    }
  } catch {
    $('asb').innerHTML = '<p class="s">Certaines données n’ont pas pu se charger. Réessaie.</p>';
    return;
  }
  if (w !== sujetAssistant) return;
  faitsEnvoyes = faitsPortefeuille(w);
  if (faitsEnvoyes && !faitsEnvoyes.positions.length && !faitsEnvoyes.operations.length)
    faitsEnvoyes = null;
  $('asb').innerHTML = faitsEnvoyes
    ? `<p class="s">${w === 'reel' ? 'Ton vrai portefeuille' : 'Ta simulation'} : ${formatEntier(faitsEnvoyes.valeur)} ${faitsEnvoyes.devise}, cours du ${echapper(faitsEnvoyes.date_des_cours)}</p>` +
      pointsARegarder(faitsEnvoyes)
        .map(
          ([c, t, d, q, k]) =>
            `<button type="button" class="ac ${c}" data-aq="${echapper(q)}" data-as="${k}"><b>${echapper(t)}</b><small>${echapper(d)}</small></button>`,
        )
        .join('')
    : `<p>${w === 'reel' ? 'Ajoute d’abord tes achats et tes ventes dans Portefeuille. Ensuite, je pourrai les regarder avec toi.' : 'Ta simulation est vide. Achète quelques actions, puis reviens.'}</p><button type="button" class="pri" data-ago="${w === 'reel' ? 'real' : 'act'}">${w === 'reel' ? 'Aller à Portefeuille' : 'Choisir des actions'}</button>`;
  $('asi').disabled = false;
  $('asp').textContent =
    'Petit modèle entraîné pour cette app : il peut mal comprendre. La décision est toujours à toi.';
  afficherDiscussion(messagesAssistant[w].length > 0);
  if (innerWidth > 760) $('asi').focus();
}
// « sujet » est connu quand la question vient d'un bouton : pas besoin du modèle
async function poserQuestion(q, sujet) {
  q = q.trim().slice(0, 1500);
  if (!q || reponseEnCours) return;
  const w = sujetAssistant,
    m = messagesAssistant[w];
  m.push({ r: 'u', t: q });
  reponseEnCours = true;
  afficherDiscussion(true);
  let r;
  try {
    faitsEnvoyes = faitsPortefeuille(w);
    r = await repondre(q, w, faitsEnvoyes, sujet);
  } catch {
    r = { t: 'Je n’ai pas pu répondre. Vérifie ta connexion et réessaie.', s: [] };
  }
  reponseEnCours = false;
  m.push({ r: 'a', t: r.t, s: r.s });
  messagesAssistant[w] = m.slice(-30);
  ecrireLocal('bvc-chat', messagesAssistant);
  if (sujetAssistant === w) afficherDiscussion(true);
}
$('asbt').onclick = () => {
  if ($('as').hidden) {
    if (ongletActif === 'real') sujetAssistant = 'reel';
    else if (ongletActif !== 'etude' && ongletActif !== 'info') sujetAssistant = 'simu';
    ouvrirAssistant();
  } else fermerAssistant();
};
const fermerAssistant = () => {
  $('as').hidden = true;
  $('asbt').focus();
};
$('asz').onclick = fermerAssistant;
$('asw').onclick = (e) => {
  const k = e.target.closest('[data-aw]')?.dataset.aw;
  if (k && k !== sujetAssistant && !reponseEnCours) {
    sujetAssistant = k;
    ouvrirAssistant();
  }
};
$('asx').onclick = () => {
  messagesAssistant[sujetAssistant] = [];
  ecrireLocal('bvc-chat', messagesAssistant);
  afficherDiscussion();
  $('asd').scrollTop = 0;
  if (!$('asi').disabled) $('asi').focus();
};
$('asf').onsubmit = (e) => {
  e.preventDefault();
  if (reponseEnCours) return;
  const v = $('asi').value;
  $('asi').value = '';
  poserQuestion(v);
};
$('asi').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    if (!reponseEnCours) $('asf').requestSubmit();
  }
};
$('as').addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') fermerAssistant();
});
$('as').addEventListener('click', (e) => {
  const q = e.target.closest('[data-aq]'),
    g = e.target.closest('[data-ago]');
  if (q) poserQuestion(q.dataset.aq, q.dataset.as);
  if (g) {
    fermerAssistant();
    ouvrirOnglet(g.dataset.ago, true);
  }
});
