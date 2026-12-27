// Saisie des opérations et lecture d’un tableau

// Saisie d'une opération
async function choisirBourseOperation(t) {
  const m = $('o-m').value,
    u = m === 'us' ? '$' : 'DH';
  $('o-pl').textContent = 'Prix par action, en ' + u;
  $('o-fl').textContent = `Frais, en ${u} (vide : estimés à ${m === 'us' ? '0,25' : '0,99'} %)`;
  if (!marchesCharges[m]) {
    $('o-t').innerHTML = '<option value="">Chargement…</option>';
    try {
      await chargerUSA();
    } catch {
      $('o-t').innerHTML = '<option value="">Chargement impossible</option>';
      return;
    }
    if ($('o-m').value !== m) return;
  }
  $('o-t').innerHTML = [...marchesCharges[m].S]
    .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
    .map(
      (x) =>
        `<option value="${echapper(x.t)}">${echapper(x.n)}${m === 'us' ? ` (${echapper(x.t)})` : ''}</option>`,
    )
    .join('');
  $('o-t').value = marchesCharges[m].ix[t] !== undefined ? t : m === 'us' ? 'NOVA' : 'ARG';
}
$('o-m').onchange = () => choisirBourseOperation('');
// Efface le message d'erreur et la demande de confirmation
function oublierAvis() {
  $('o-e').textContent = '';
  suppressionDemandee = false;
  $('o-del').textContent = 'Supprimer cette opération';
}
let suppressionDemandee = false;
$('opf').oninput = oublierAvis;
function ouvrirOperation(i) {
  operationModifiee = i;
  const o = i === null ? { d: '', s: 'A', t: 'ARG', q: '', p: '', f: null } : operations[i];
  $('opt').textContent = i === null ? 'Nouvelle opération' : 'Modifier l’opération';
  $('o-m').value = i === null ? (marchePortefeuille === 'us' ? 'us' : 'ma') : marcheDe(o);
  choisirBourseOperation(o.t);
  $('o-s').value = o.s;
  $('o-d').max = aujourdhui();
  $('o-d').value = o.d;
  $('o-q').value = o.q;
  $('o-p').value = o.p;
  $('o-f').value = o.f ?? '';
  $('o-n').value = o.n || '';
  $('o-del').hidden = i === null;
  oublierAvis();
  $('opd').showModal();
}
$('opf').onsubmit = (e) => {
  e.preventDefault();
  const f = $('o-f').value,
    o = {
      d: $('o-d').value,
      s: $('o-s').value,
      t: $('o-t').value,
      q: +$('o-q').value,
      p: +$('o-p').value,
      f: f === '' ? null : +f,
      m: $('o-m').value,
      n: $('o-n').value,
    };
  oublierAvis();
  const o1 = operationsValides([o])[0],
    erreur = erreurOperation(o) || (o1 ? '' : 'Cette opération est incomplète. Vérifie chaque case.');
  if (erreur) {
    $('o-e').textContent = erreur;
    return;
  }
  operationModifiee === null ? operations.push(o1) : (operations[operationModifiee] = o1);
  if (marchePortefeuille !== 'all' && marchePortefeuille !== marcheDe(o1)) {
    marchePortefeuille = marcheDe(o1);
    afficherChoixMarche();
  }
  $('opd').close();
  garderOperations();
};
$('o-no').onclick = () => $('opd').close();
// Deux clics pour supprimer : le premier demande confirmation. Un double-clic rapide ne compte pas
$('o-del').onclick = (e) => {
  if (e.detail > 1) return;
  if (!suppressionDemandee) {
    suppressionDemandee = true;
    $('o-del').textContent = 'Oui, supprimer définitivement';
    $('o-e').textContent = 'Supprimer cette opération ? Tu ne pourras pas revenir en arrière.';
    return;
  }
  operations.splice(operationModifiee, 1);
  $('opd').close();
  garderOperations();
};
let toutesOperations = false;
$('ropm').onclick = () => {
  toutesOperations = !toutesOperations;
  afficherPortefeuille();
};
$('rops').onclick = (e) => {
  const b = e.target.closest('[data-ed]');
  if (b) ouvrirOperation(+b.dataset.ed);
};
for (const b of document.querySelectorAll('[data-op]'))
  b.onclick = () => (b.dataset.op === 'photo' ? ouvrirLecture() : ouvrirOperation(null));
$('rg-g').onclick = () => {
  vueReelle = 'g';
  dessinerGraphique();
};
$('rg-v').onclick = () => {
  vueReelle = 'v';
  dessinerGraphique();
};
// Lecture d'un tableau (Excel, CSV) sans IA
const simplifier = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const AUTRES_NOMS = [
  ['argane', 'ARG'],
  ['telecomatlas', 'TEL'],
  ['ciments', 'CIM'],
];
// Retrouve une société à partir d'un nom écrit à la main
function reconnaitreSociete(x, d) {
  const z = simplifier(x);
  if (!z) return null;
  if (estUSA) {
    const e = societes.find((s) => simplifier(s.t) === z || simplifier(s.n) === z);
    if (e) return e.t;
    if (z.length < 4) return null;
    const c = societes.filter(
      (s) =>
        simplifier(s.n).startsWith(z) ||
        (z.startsWith(simplifier(s.n)) && simplifier(s.n).length > 3),
    );
    if (c.length) return c.sort((a, b) => a.n.length - b.n.length)[0].t;
    return null;
  }

  const e = societes.find((s) => simplifier(s.t) === z || simplifier(s.n) === z);
  if (e) return e.t;
  const a = AUTRES_NOMS.find(([k]) => (k.length < 4 ? z === k : z.includes(k)));
  if (a) return a[1];
  const c = societes.filter(
    (s) => z.length > 3 && (simplifier(s.n).includes(z) || z.includes(simplifier(s.n))),
  );
  if (c.length === 1) return c[0].t;
  // Tolère une ou deux fautes de frappe, s'il n'y a qu'une société proche
  if (z.length < 6) return null;
  const D = societes
    .map((s) => [s.t, distanceLevenshtein(z, simplifier(s.n))])
    .sort((a, b) => a[1] - b[1]);
  return D[0][1] <= 2 && D[1][1] > D[0][1] + 1 ? D[0][0] : null;
}
// Nombre de lettres à changer pour passer d'un mot à l'autre
function distanceLevenshtein(a, b) {
  let p = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const q = [i];
    for (let j = 1; j <= b.length; j++)
      q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
    p = q;
  }
  return p[b.length];
}
// « 1.234 » et « 1,234,567 » : des groupes de trois chiffres sont des milliers.
// « 1,234 » vaut 1,234 en français ; avec anglais = true, le point est la virgule des décimales et « 1,234 » vaut 1 234
const lireNombre = (x, anglais = false) => {
  let s = String(x ?? '').replace(/[^\d,.\-]/g, '');
  const points = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.split('.').length - 1 : 0,
    virgules = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.split(',').length - 1 : 0;
  if (points > 1 || virgules > 1 || (anglais ? virgules : points)) return +s.replace(/[.,]/g, '');
  if (s.includes(',') && s.includes('.'))
    s =
      s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return s === '' ? NaN : +s;
};
// Dans Excel, 322.125 est toujours un nombre à virgule : le zéro ajouté évite de le lire comme 322 125
const nombreExcel = (v) => String(v).replace(/\.\d{3}$/, (d) => d + '0');
function lireDate(x) {
  let m = String(x)
    .trim()
    .match(/^(\d{4})-(\d\d?)-(\d\d?)/);
  if (!m) {
    const z = String(x)
      .trim()
      .match(/^(\d\d?)[\/.\-](\d\d?)[\/.\-](\d{2,4})/);
    if (!z) return null;
    m = [0, z[3].length === 2 ? '20' + z[3] : z[3], z[2], z[1]];
  }
  const r = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`,
    d = new Date(r);
  return isNaN(d) || d.toISOString().slice(0, 10) !== r || r > aujourdhui() || r < '1990'
    ? null
    : r;
}
// Dit en clair ce qui empêche d'enregistrer une opération, ou renvoie '' si tout va bien
function erreurOperation(o) {
  if (!o.t)
    return 'Aucune société choisie : la liste n’est pas encore chargée. Attends un instant, ou choisis de nouveau la bourse.';
  if (!lireDate(o.d)) return 'Cette date n’existe pas, ou elle est dans le futur.';
  if (!(o.q > 0)) return 'La quantité doit être plus grande que zéro.';
  if (!(o.p > 0)) return 'Le prix doit être plus grand que zéro.';
  if (o.f !== null && !(o.f >= 0)) return 'Les frais ne peuvent pas être négatifs.';
  return '';
}
const COLONNES = {
  d: /^date/,
  s: /^(sens|type|operation|achatvente|nature|ordre)/,
  t: /^(societe|valeur$|titre$|action$|ticker|libelle|nom|instrument|code|symbole|entreprise)/,
  q: /^(quantite|qte|nombre|nb|qt)/,
  p: /^(prix|cours|pu|px|pru|cmp)/,
  f: /^(frais|commission)/,
};
// Coupe une ligne de CSV. Un séparateur placé entre guillemets fait partie du texte
function couperLigne(l, separateur) {
  const cases = [''];
  let guillemets = false;
  for (const x of l)
    if (x === '"') guillemets = !guillemets;
    else if (x === separateur && !guillemets) cases.push('');
    else cases[cases.length - 1] += x;
  return cases;
}
// Trouve quelle colonne contient la date, la société… Renvoie null si la ligne n'est pas un titre de tableau
function lireTitres(cases) {
  const m = {};
  cases.map(simplifier).forEach((x, j) => {
    for (const k in COLONNES)
      if (m[k] === undefined && COLONNES[k].test(x)) {
        m[k] = j;
        break;
      }
  });
  return m.t !== undefined && (m.q !== undefined || m.p !== undefined) ? m : null;
}
function lireTableau(txt) {
  const lignes = txt.split(/\r?\n/).filter((l) => l.trim()),
    // La virgule ne sépare les colonnes que si la ligne de titres le montre
    parVirgules =
      !/[\t;]/.test(txt) && lignes.some((l) => l.includes(',') && lireTitres(couperLigne(l, ','))),
    R = lignes.map((l) =>
      l.includes('\t') ? l.split('\t') : couperLigne(l, parVirgules ? ',' : ';'),
    ),
    // Un nombre comme « 420.85 » montre que le point sert aux décimales dans tout le fichier
    anglais = R.some((c) => c.some((x) => /^\s*\d+\.(\d{1,2}|\d{4,})\s*$/.test(x))) || parVirgules;
  let map = { d: 0, s: 1, t: 2, q: 3, p: 4, f: 5 },
    largeur = Infinity,
    out = [];
  R.forEach((c, i) => {
    const titres = lireTitres(c);
    if (titres) {
      map = titres;
      if (parVirgules) largeur = c.length;
      return;
    }
    // Trop de colonnes : une virgule de décimales a coupé un nombre. On laisse les chiffres à compléter
    const decale = c.slice(largeur).some((x) => x.trim()),
      g = (k) =>
        map[k] === undefined || (decale && 'qpf'.includes(k)) ? '' : (c[map[k]] ?? '').trim(),
      d = lireDate(g('d')),
      t = reconnaitreSociete(g('t'), d || ''),
      q = lireNombre(g('q'), anglais),
      p = lireNombre(g('p'), anglais),
      f = lireNombre(g('f'), anglais),
      er = [];
    if (!d) er.push('date');
    if (!t) er.push('société');
    if (!(Math.abs(q) > 0)) er.push('quantité');
    if (!(p > 0)) er.push('prix');
    out.push({
      l: i + 1,
      raw: c.join(' · '),
      er,
      o: {
        d,
        // « Souscription » commence par s, mais c'est un achat
        s: /^(v|s$|sel|sold|sortie|cession)/.test(simplifier(g('s'))) || q < 0 ? 'V' : 'A',
        t,
        q: Math.abs(q),
        p,
        f: f >= 0 ? f : null,
      },
    });
  });
  return out;
}
