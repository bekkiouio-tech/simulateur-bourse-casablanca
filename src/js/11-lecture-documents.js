// Lecture d’une photo, d’un PDF ou d’un fichier Excel, puis contrôle des prix

let fichiersAjoutes = [],
  lignesLues = [],
  lectureEnCours = null,
  adressesVignettes = [];
const messageLecture = (t) => ($('phs').textContent = t),
  etapeLecture = (v) => {
    for (const x of ['info', 'pick', 'wait', 'rev']) $('ph-' + x).hidden = x !== v;
  };
// Plus bas et plus haut d'une séance
function extremesSeance(t, d) {
  const c = cours[d]?.[indexSociete[t]];
  if (!c || d >= nbSeancesFichier || (estUSA && !bougiesReelles[t])) return null;
  const b = bougiesReelles[t],
    e = b && b.r[d - b.s] ? b.r[d - b.s].split(',') : [],
    o = e[0] ? +e[0] : c;
  return { h: e[1] ? +e[1] : Math.max(o, c), l: e[2] ? +e[2] : Math.min(o, c), v: +e[3] || 0 };
}
// Le prix lu est-il entre le plus bas et le plus haut du jour, avec ou sans les frais ?
const prixCompatible = (t, s, p, d) => {
  const x = extremesSeance(t, d);
  if (!x) return null;
  const n = s === 'A' ? p / (1 + tauxFrais) : p / (1 - tauxFrais),
    e = 0.0005,
    ok = (v) => v >= x.l * (1 - e) && v <= x.h * (1 + e);
  return {
    raw: ok(p),
    net: ok(n),
    v: x.v,
    gap: Math.min(Math.abs(p - x.l), Math.abs(p - x.h)) / p,
  };
};
const premiereSeance = (t) => joursReels.findIndex((_, d) => cours[d][indexSociete[t]]);
// Complète la date, juge si le prix inclut les frais, repère les doublons
function verifierLigne(o, m) {
  const r = { ...o, on: true, n: [], bad: [] };
  if (!o.t) r.bad.push('société');
  if (!(o.q > 0)) r.bad.push('quantité');
  if (!(o.p > 0)) r.bad.push('prix');
  if (o.t && o.p > 0) {
    const f0d = premiereSeance(o.t),
      adj = (d) => convertirOperation({ ...o, q: 1, d: joursReels[d], f: 0 }).p;
    if (!o.d && m) {
      const D = joursReels.map((x, i) => i).filter((i) => joursReels[i].startsWith(m)),
        C = D.map((i) => ({ i, f: prixCompatible(o.t, o.s, adj(i), i) })).filter((x) => x.f),
        Gr = C.filter((x) => x.f.raw),
        G = Gr.length ? Gr : C.filter((x) => x.f.net);
      if (G.length > 1) r.many = Gr.length ? 'raw' : 'net';
      if (G.length) {
        const b = G.reduce((a, x) => (x.f.v > a.f.v ? x : a));
        r.d = joursReels[b.i];
        r.n.push(
          G.length > 1
            ? `Jour estimé d’après le prix : ${G.length} séances possibles ce mois-là.`
            : 'Jour retrouvé d’après le prix.',
        );
      } else if (o.s === 'A' && f0d > 4 && joursReels[f0d].slice(0, 7) >= m) {
        r.d = joursReels[f0d].startsWith(m) ? joursReels[f0d] : m + '-15';
        r.n.push('Achat à l’introduction en bourse, daté de la première cotation.');
        r.ipo = true;
      } else if (C.length) {
        r.d = joursReels[C.reduce((a, x) => (x.f.gap < a.f.gap ? x : a)).i];
        r.n.push(
          'Aucun cours du mois ne correspond à ce prix : jour le plus proche choisi, à vérifier.',
        );
      }
    }
    if (!r.d) r.bad.push('date');
    if (r.d && o.f == null) {
      const k = seanceApres(r.d);
      if (
        o.s === 'A' &&
        (r.ipo ||
          r.d < joursReels[f0d] ||
          (f0d > 4 && k === f0d && !prixCompatible(o.t, o.s, o.p, k)?.raw))
      ) {
        r.f = 0;
        if (!r.ipo) r.n.push('Achat à l’introduction en bourse : aucun frais ajouté.');
      } else {
        const f = prixCompatible(o.t, o.s, convertirOperation({ ...o, q: 1, d: r.d, f: 0 }).p, k);
        if (f && f.net && !f.raw && r.many !== 'raw') {
          r.f = 0;
          r.n.push('Ce prix semble déjà inclure les frais.');
        } else if (f && f.raw && !f.net && !r.many)
          r.n.push(`Ce prix semble sans frais : estimés à ${texteFrais()}.`);
        else if (f && !f.raw && !f.net) {
          if (!r.n.some((x) => x.startsWith('Aucun cours')))
            r.n.push('Prix hors des cours de cette séance : vérifie la date ou le prix.');
        } else
          r.n.push(
            `Frais inconnus : estimés à ${texteFrais()}. Mets 0 s’ils sont déjà dans le prix.`,
          );
      }
    }
    if (
      r.d &&
      operations.some(
        (x) =>
          x.t === o.t &&
          marcheDe(x) === marcheLecture &&
          x.s === o.s &&
          Math.abs(x.q - o.q) < 1e-9 &&
          Math.abs(x.p / o.p - 1) < 0.005 &&
          (x.d === r.d || (!o.d && x.d.slice(0, 7) === m)),
      )
    ) {
      r.on = false;
      r.n.push('Déjà dans tes opérations.');
    }
  } else if (!o.d) r.bad.push('date');
  return r;
}
async function reduireImage(f) {
  const b = await createImageBitmap(f),
    k = Math.min(1, 2200 / Math.max(b.width, b.height)),
    c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(b.width * k));
  c.height = Math.max(1, Math.round(b.height * k));
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((z) => (z ? ok(z) : no(Error())), 'image/png'));
}
// Bibliothèques chargées seulement quand un fichier en a besoin
const BIBLIOTHEQUES = {
    pdf: ['pdfjs-dist@3.11.174/build/pdf.min.js', 'pdfjs-dist@3.11.174/build/pdf.worker.min.js'],
    xls: ['xlsx@0.18.5/dist/xlsx.full.min.js'],
    doc: ['mammoth@1.6.0/mammoth.browser.min.js'],
    photo: ['tesseract.js@5.1.1/dist/tesseract.min.js'],
  },
  bibliothequesChargees = {};
const chargerBibliotheque = (k) =>
  (bibliothequesChargees[k] ??= (async () => {
    for (const u of BIBLIOTHEQUES[k])
      await new Promise((ok, no) => {
        const e = document.createElement('script');
        e.src = 'https://cdn.jsdelivr.net/npm/' + u;
        e.onload = ok;
        e.onerror = () => {
          delete bibliothequesChargees[k];
          no(Error('lib'));
        };
        document.head.append(e);
      });
  })());
const placesRestantes = () => 4 - fichiersAjoutes.reduce((a, x) => a + x.im.length, 0);
// PDF : le texte de toutes les pages, et l'image des premières
async function lirePdf(f) {
  await chargerBibliotheque('pdf');
  const d = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false })
      .promise,
    im = [];
  let tx = '';
  for (let i = 1; i <= Math.min(d.numPages, 30); i++) {
    const p = await d.getPage(i),
      c = await p.getTextContent();
    let y = null,
      l = '';
    for (const t of c.items) {
      if (t.str === undefined) continue;
      if (y !== null && Math.abs(t.transform[5] - y) > 3) {
        tx += l + '\n';
        l = '';
      }
      y = t.transform[5];
      l += (l && t.str.trim() ? '\t' : '') + t.str;
    }
    tx += l + '\n';
    // Sans texte dans le PDF, c'est un document scanné : on garde l'image pour la lire comme une photo
    if (c.items.length < 5 && im.length < placesRestantes()) {
      const b = p.getViewport({ scale: 1 }),
        v = p.getViewport({ scale: Math.min(2.5, 2000 / Math.max(b.width, b.height)) }),
        k = document.createElement('canvas');
      k.width = v.width;
      k.height = v.height;
      await p.render({ canvasContext: k.getContext('2d'), viewport: v }).promise;
      im.push(
        await new Promise((ok, no) => k.toBlob((z) => (z ? ok(z) : no(Error())), 'image/png')),
      );
    }
  }
  const o = {
    im,
    tx: tx.trim(),
    n: `${d.numPages} page${d.numPages > 1 ? 's' : ''}`,
    cut: d.numPages > 30 || (tx.trim().length < 40 && d.numPages > im.length),
  };
  d.destroy();
  return o;
}
// Excel : chaque cellule en texte, avec des dates sans ambiguïté
async function lireExcel(f) {
  await chargerBibliotheque('xls');
  const w = XLSX.read(await f.arrayBuffer(), { type: 'array', cellNF: true });
  let tx = '';
  for (const n of w.SheetNames.slice(0, 8)) {
    const h = w.Sheets[n];
    if (!h['!ref']) continue;
    const g = XLSX.utils.decode_range(h['!ref']);
    if (w.SheetNames.length > 1) tx += `Feuille ${n}\n`;
    for (let y = g.s.r; y <= Math.min(g.e.r, g.s.r + 600); y++) {
      const l = [];
      for (let x = g.s.c; x <= Math.min(g.e.c, g.s.c + 30); x++) {
        const c = h[XLSX.utils.encode_cell({ r: y, c: x })];
        let v = '';
        if (c && c.v !== undefined) {
          if (c.t === 'n' && c.z && XLSX.SSF.is_date(c.z)) {
            const q = XLSX.SSF.parse_date_code(c.v);
            v = q
              ? `${q.y}-${String(q.m).padStart(2, '0')}${/d/i.test(c.z) ? '-' + String(q.d).padStart(2, '0') : ''}`
              : '';
          } else v = c.t === 'n' ? nombreExcel(c.v) : c.t === 'e' ? '' : String(c.w ?? c.v);
        }
        l.push(v.replace(/\s+/g, ' '));
      }
      if (l.some((z) => z)) tx += l.join('\t').trimEnd() + '\n';
    }
  }
  return { im: [], tx, n: 'Tableau', tab: true };
}
async function ajouterFichiers(fs) {
  messageLecture('');
  $('phgo').disabled = true;
  for (const f of fs) {
    const x = (f.name || '').toLowerCase().split('.').pop();
    if (f.size > 2e7) {
      messageLecture('Ce fichier dépasse 20 Mo.');
      continue;
    }
    try {
      let o;
      if (f.type.startsWith('image/')) {
        if (placesRestantes() < 1) {
          messageLecture('Quatre photos ou pages au maximum. Lis le reste ensuite.');
          continue;
        }
        o = { im: [await reduireImage(f)], tx: '', n: 'Photo' };
      } else if (x === 'pdf') {
        messageLecture('Ouverture du PDF…');
        o = await lirePdf(f);
        messageLecture(o.cut ? 'Ce PDF est long : seule une partie sera lue.' : '');
      } else if (x === 'xlsx' || x === 'xls') {
        messageLecture('Ouverture du tableau…');
        o = await lireExcel(f);
        messageLecture('');
      } else if (x === 'csv' || x === 'txt') {
        const b = await f.arrayBuffer();
        let t = new TextDecoder().decode(b);
        if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(b);
        o = { im: [], tx: t, n: 'Texte', tab: true };
      } else if (x === 'docx') {
        await chargerBibliotheque('doc');
        o = {
          im: [],
          tx: (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value,
          n: 'Document',
        };
      } else {
        messageLecture(
          'Format non reconnu. Choisis une photo, un PDF, un fichier Excel, CSV ou Word.',
        );
        continue;
      }
      if (!o.im.length && !o.tx.trim()) {
        messageLecture('Ce fichier semble vide.');
        continue;
      }
      fichiersAjoutes.push({ ...o, f: f.name || 'Image collée' });
    } catch (e) {
      messageLecture(
        e?.name === 'PasswordException'
          ? 'Ce PDF est protégé par un mot de passe. Fais une capture d’écran à la place.'
          : e?.message === 'lib'
            ? 'Impossible de charger le lecteur de ce format. Vérifie ta connexion et réessaie.'
            : 'Ce fichier ne peut pas être ouvert. Essaie une capture d’écran.',
      );
    }
  }
  afficherVignettes();
}
function afficherVignettes() {
  for (const u of adressesVignettes) URL.revokeObjectURL(u);
  adressesVignettes = [];
  $('pht').innerHTML = fichiersAjoutes
    .map((x, i) => {
      let h;
      if (x.n === 'Photo') {
        const u = URL.createObjectURL(x.im[0]);
        adressesVignettes.push(u);
        h = `<img src="${u}" alt="Photo ${i + 1}">`;
      } else
        h = `<div class="doc"><b>${echapper(x.f.slice(0, 60))}</b><small>${echapper(x.n)}</small></div>`;
      return `<div>${h}<button type="button" data-xi="${i}" aria-label="Retirer ${echapper(x.f.slice(0, 60))}">×</button></div>`;
    })
    .join('');
  $('phgo').disabled = !fichiersAjoutes.length;
}
let marcheLecture = 'ma';
$('ph-m').onchange = () => {
  marcheLecture = $('ph-m').value;
  if (marcheLecture === 'us')
    chargerUSA().catch(() =>
      messageLecture('Impossible de charger la bourse américaine. Réessaie.'),
    );
};
async function ouvrirLecture() {
  marcheLecture = marchePortefeuille === 'us' ? 'us' : 'ma';
  $('ph-m').value = marcheLecture;
  fichiersAjoutes = [];
  lignesLues = [];
  afficherVignettes();
  messageLecture('');
  let v = false;
  try {
    v = localStorage.getItem('bvc-avis') === '1';
  } catch {}
  $('phno').checked = v;
  etapeLecture(v ? 'pick' : 'info');
  $('phd').showModal();
}
$('phin').onclick = () => {
  try {
    $('phno').checked ? localStorage.setItem('bvc-avis', '1') : localStorage.removeItem('bvc-avis');
  } catch {}
  etapeLecture('pick');
};
$('phq').onclick = () => {
  messageLecture('');
  etapeLecture('info');
};
async function lancerLecture() {
  if (!fichiersAjoutes.length) return;
  if (marcheLecture === 'us')
    try {
      await chargerUSA();
    } catch {
      messageLecture('Impossible de charger la bourse américaine. Réessaie.');
      return;
    }
  etapeLecture('wait');
  messageLecture('');
  const barre = $('ph-wait').querySelector('progress');
  barre.removeAttribute('value');
  lectureEnCours = new AbortController();
  const a = lectureEnCours,
    images = fichiersAjoutes.flatMap((x) => x.im);
  let lu = { operations: [], positions: [], remarques: [] };
  try {
    // Un tableau bien rangé se lit colonne par colonne ; le reste passe par le lecteur de texte
    for (const x of fichiersAjoutes.filter((x) => x.tx)) {
      const r = dansMarche(
        marcheLecture,
        () => (x.tab && lireTableauComplet(x.tx)) || lireTexteOperations(x.tx),
      );
      for (const k in lu) lu[k].push(...r[k]);
    }
    if (images.length) {
      const texte = await lireImages(images, a.signal, (v) => (barre.value = v));
      if (a.signal.aborted) return;
      const r = dansMarche(marcheLecture, () => lireTexteOperations(texte));
      for (const k in lu) lu[k].push(...r[k]);
    }
  } catch {
    if (a.signal.aborted) return;
    etapeLecture('pick');
    messageLecture('La lecture a échoué. Vérifie ta connexion, ou utilise une image plus nette.');
    return;
  }
  if (marcheLecture === 'us') {
    dansMarche('us', () => lu.operations.forEach((x) => chargerBougiesUSA(x.societe)));
    await Promise.all(Object.values(chargementBougiesUSA));
  }
  dansMarche(marcheLecture, () => afficherVerification(lu));
}
// Renvoie null si aucune ligne du tableau n'est complète
function lireTableauComplet(tx) {
  const lignes = lireTableau(tx);
  if (!lignes.some((x) => !x.er.length)) return null;
  return {
    operations: lignes.map((x) => ({
      sens: x.o.s === 'V' ? 'vente' : 'achat',
      societe:
        x.o.t ||
        x.raw.split(' · ').find((z) => /[a-z]{3}/i.test(z) && !/achat|vente/i.test(z)) ||
        '',
      quantite: x.o.q,
      prix: x.o.p,
      date: x.o.d,
      frais: x.o.f,
    })),
    positions: [],
    remarques: [],
  };
}
function afficherVerification(j) {
  const nm2 = (v) => (typeof v === 'number' ? v : lireNombre(v)),
    O = Array.isArray(j?.operations) ? j.operations.slice(0, 80) : [],
    Q = Array.isArray(j?.positions) ? j.positions.slice(0, 80) : [];
  lignesLues = O.filter((x) => x && typeof x === 'object')
    .map((x) => {
      const d = lireDate(x.date ?? ''),
        m = /^\d{4}-\d\d$/.test(x.mois ?? '') ? x.mois : null,
        q = Math.abs(nm2(x.quantite)),
        p = nm2(x.prix),
        s = /^v/i.test(x.sens ?? '') ? 'V' : 'A';
      let f = x.frais == null ? null : Math.abs(nm2(x.frais));
      const T = x.total == null ? NaN : Math.abs(nm2(x.total));
      if (f === null && T > 0 && q > 0 && p > 0) {
        const z = s === 'A' ? T - q * p : q * p - T;
        // Un total égal à quantité × prix est un montant brut : il ne dit rien des frais
        if (z > 0.005 * p && z > 0.02 && z < q * p * 0.04) f = +z.toFixed(2);
      }
      const r = verifierLigne(
        {
          d,
          s,
          t: reconnaitreSociete(x.societe ?? '', d || m || ''),
          q,
          p,
          f: Number.isFinite(f) ? f : null,
        },
        m,
      );
      if (x.doute)
        r.n.unshift(
          String(x.doute)
            .trim()
            .slice(0, 200)
            .replace(/([^.!?])$/, '$1.'),
        );
      r.src = String(x.societe ?? '').slice(0, 60);
      return r;
    })
    .sort((a, b) => ((a.d || '9') < (b.d || '9') ? -1 : 1));
  const h = portefeuille?.h || {},
    cmp = Q.filter((x) => x && typeof x === 'object').map((x) => {
      const t = reconnaitreSociete(x.societe ?? '', aujourdhui()),
        q = nm2(x.quantite),
        c = nm2(x.prixRevient),
        o = t && h[cleTitre(marcheLecture, t)];
      if (!t)
        return `<div class="l">${echapper(String(x.societe ?? '').slice(0, 60))} : société non reconnue.</div>`;
      if (!o)
        return `<div class="l">${echapper(societes[indexSociete[t]].n)} : ${formatEntier(q)} dans le fichier, aucune dans l’app. Ajoute l’achat qui manque.</div>`;
      const e = Math.abs(o.q - q) < 1e-6,
        w = o.c / o.q;
      return `<div class="${e ? '' : 'l'}">${echapper(societes[indexSociete[t]].n)} : ${formatEntier(q)} dans le fichier, ${o.q.toLocaleString('fr-FR')} dans l’app${e ? '.' : ' : il manque une opération.'}${c > 0 ? ` Prix de revient ${formatDecimal(c)}, contre ${formatDecimal(w)} dans l’app${Math.abs(c / w - 1) > 0.004 ? ' : l’écart vient sans doute des frais.' : '.'}` : ''}</div>`;
    });
  $('phn').innerHTML = [
    ...(Array.isArray(j?.remarques) ? j.remarques : [])
      .filter((x) => x)
      .slice(0, 8)
      .map((x) => `<div>${echapper(String(x).slice(0, 260))}</div>`),
    ...cmp,
  ].join('');
  $('phn').hidden = !$('phn').innerHTML;
  if (!lignesLues.length && !cmp.length) {
    etapeLecture('pick');
    messageLecture(
      'Je n’ai trouvé aucune opération dans ce fichier. Vérifie qu’on voit bien la société, la quantité et le prix.',
    );
    return;
  }
  etapeLecture('rev');
  dessinerLignes();
}
function dessinerLignes() {
  const opt = (t) =>
    `<option value="">Société ?</option>` +
    [...societes]
      .sort((a, b) => a.n.localeCompare(b.n, 'fr'))
      .map(
        (x) =>
          `<option value="${echapper(x.t)}" ${x.t === t ? 'selected' : ''}>${echapper(x.n)}</option>`,
      )
      .join('');
  $('phl').innerHTML = lignesLues
    .map(
      (r, i) =>
        `<div class="pr${r.bad.length ? ' ko' : ''}"><input type="checkbox" data-i="${i}" data-f="on" ${r.on ? 'checked' : ''} aria-label="Garder la ligne ${i + 1}"><select data-i="${i}" data-f="s" aria-label="Achat ou vente"><option value="A" ${r.s === 'A' ? 'selected' : ''}>Achat</option><option value="V" ${r.s === 'V' ? 'selected' : ''}>Vente</option></select><select data-i="${i}" data-f="t" aria-label="Société">${opt(r.t)}</select><input type="date" data-i="${i}" data-f="d" value="${r.d || ''}" max="${aujourdhui()}" aria-label="Date"><label>Qté<input type="number" step="any" min="0" data-i="${i}" data-f="q" value="${r.q > 0 ? r.q : ''}"></label><label>Prix<input type="number" step="any" min="0" data-i="${i}" data-f="p" value="${r.p > 0 ? r.p : ''}"></label><label>Frais<input type="number" step="any" min="0" data-i="${i}" data-f="f" value="${r.f ?? ''}" placeholder="${texteFrais()}"></label><small id="pn-${i}"></small></div>`,
    )
    .join('');
  lignesLues.forEach((_, i) => noterLigne(i));
  compterLignes();
}
const ligneComplete = (r) => r.t && r.d && r.q > 0 && r.p > 0;
function noterLigne(i) {
  const r = lignesLues[i],
    b = [];
  if (!r.t) b.push(`société${r.src ? ` (« ${r.src} »)` : ''}`);
  if (!r.d) b.push('date');
  if (!(r.q > 0)) b.push('quantité');
  if (!(r.p > 0)) b.push('prix');
  $('pn-' + i).textContent = (b.length ? `À compléter : ${b.join(', ')}. ` : '') + r.n.join(' ');
  $('pn-' + i).parentNode.classList.toggle('ko', !!b.length);
}
function compterLignes() {
  const n = lignesLues.filter((r) => r.on && ligneComplete(r)).length,
    k = lignesLues.filter((r) => r.on && !ligneComplete(r)).length;
  $('phok').disabled = !n;
  $('phok').textContent = n ? `Ajouter ${n} opération${n > 1 ? 's' : ''}` : 'Ajouter';
  $('phc').textContent = k
    ? `${k} ligne${k > 1 ? 's' : ''} à compléter ${k > 1 ? 'ne seront' : 'ne sera'} pas ajoutée${k > 1 ? 's' : ''}.`
    : '';
}
$('phl').oninput = (e) => {
  const { i, f } = e.target.dataset;
  if (i === undefined) return;
  const r = lignesLues[i],
    v = e.target.value;
  if (f === 'on') r.on = e.target.checked;
  else if (f === 'q' || f === 'p') r[f] = +v;
  else if (f === 'f') r.f = v === '' ? null : +v;
  else r[f] = v || null;
  noterLigne(+i);
  compterLignes();
};
$('phi').onchange = (e) => {
  ajouterFichiers([...e.target.files]);
  e.target.value = '';
};
$('pht').onclick = (e) => {
  const b = e.target.closest('[data-xi]');
  if (b) {
    fichiersAjoutes.splice(+b.dataset.xi, 1);
    afficherVignettes();
  }
};
$('phd').addEventListener('paste', (e) => {
  const f = [...e.clipboardData.files];
  if (f.length && !$('ph-pick').hidden) {
    e.preventDefault();
    ajouterFichiers(f);
  }
});
$('phd').addEventListener('dragover', (e) => e.preventDefault());
$('phd').addEventListener('drop', (e) => {
  e.preventDefault();
  if (!$('ph-pick').hidden) ajouterFichiers([...e.dataTransfer.files]);
});
$('phgo').onclick = lancerLecture;
for (const b of document.querySelectorAll('[data-phx]')) b.onclick = () => $('phd').close();
$('phd').onclose = () => {
  lectureEnCours?.abort();
  fichiersAjoutes = [];
  afficherVignettes();
};
$('phok').onclick = () => {
  const n = lignesLues
    .filter((r) => r.on && ligneComplete(r))
    .map((r) => ({ d: r.d, s: r.s, t: r.t, q: r.q, p: r.p, f: r.f ?? null, m: marcheLecture }));
  if ($('phrep').checked) {
    for (const x of n) {
      const y = operations.find(
        (o) => marcheDe(o) === marcheLecture && o.n && o.t === x.t && o.s === x.s && o.d === x.d,
      );
      if (y) x.n = y.n;
    }
    operations = operations.filter((o) => marcheDe(o) !== marcheLecture);
  }
  operations.push(...operationsValides(n));
  if (marchePortefeuille !== 'all' && marchePortefeuille !== marcheLecture) {
    marchePortefeuille = marcheLecture;
    afficherChoixMarche();
  }
  $('phrep').checked = false;
  $('phd').close();
  garderOperations();
};
