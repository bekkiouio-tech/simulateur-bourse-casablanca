// Lecture d’une photo sans serveur : Tesseract lit le texte, la base de l’app retrouve les opérations

// ---------- 1. L'image devient du texte ----------
let lecteurPhoto = null;
// Agrandit, passe en gris et inverse les écrans sombres : Tesseract préfère du texte noir sur fond clair
async function preparerImage(blob) {
  const image = await createImageBitmap(blob),
    echelle = Math.min(3, Math.max(1, 2000 / image.width)),
    toile = document.createElement('canvas');
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  const dessin = toile.getContext('2d', { willReadFrequently: true });
  dessin.imageSmoothingQuality = 'high';
  dessin.drawImage(image, 0, 0, toile.width, toile.height);
  const pixels = dessin.getImageData(0, 0, toile.width, toile.height),
    p = pixels.data;
  let somme = 0;
  for (let i = 0; i < p.length; i += 4) {
    p[i] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    somme += p[i];
  }
  const sombre = somme / (p.length / 4) < 110;
  for (let i = 0; i < p.length; i += 4) {
    const gris = sombre ? 255 - p[i] : p[i];
    p[i] = p[i + 1] = p[i + 2] = gris;
  }
  dessin.putImageData(pixels, 0, 0);
  return toile;
}
async function lireImages(images, signal, avancer) {
  await chargerBibliotheque('photo');
  let numero = 0;
  lecteurPhoto ??= Tesseract.createWorker('fra', 1, {
    logger: (m) => m.status === 'recognizing text' && lecteurPhoto?.suivi?.(m.progress),
  });
  const attente = lecteurPhoto;
  let ouvrier;
  try {
    ouvrier = await attente;
  } catch {
    lecteurPhoto = null;
    throw Error('lib');
  }
  attente.suivi = (x) => avancer((numero + x) / images.length);
  // Mode 6 : un seul bloc de texte, lu ligne par ligne. C'est le plus sûr pour un tableau
  await ouvrier.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  const textes = [];
  for (const image of images) {
    if (signal.aborted) return '';
    const { data } = await ouvrier.recognize(await preparerImage(image));
    textes.push(data.text);
    numero++;
  }
  return textes.join('\n');
}

// ---------- 2. Le texte devient des opérations ----------
const MOIS = 'janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre';
const sansAccents = (x) =>
  String(x)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const MOTIF_DATE = /\b(\d{4}-\d\d?-\d\d?|\d\d?[\/.\-]\d\d?[\/.\-]\d{2,4})\b/;
const MOTIF_DATE_LETTRES =
  /\b(\d{1,2})(?:er)?\s+(janv?|fevr?|mars|avr|mai|juin|juil|aout|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{4})\b/;
function trouverDate(ligne) {
  const z = sansAccents(ligne),
    a = z.match(MOTIF_DATE);
  if (a && lireDate(a[1])) return { d: lireDate(a[1]), texte: a[0] };
  const b = z.match(MOTIF_DATE_LETTRES);
  if (!b) return null;
  const m = MOIS.split(' ').findIndex((x) => x.startsWith(b[2].slice(0, b[2] === 'juil' ? 4 : 3)));
  // « juin » et « juillet » commencent pareil : on départage sur quatre lettres
  const mois = b[2] === 'juin' ? 5 : m;
  const d = lireDate(`${b[3]}-${mois + 1}-${b[1]}`);
  return d ? { d, texte: b[0] } : null;
}
const trouverSens = (ligne) => {
  const z = sansAccents(ligne);
  return /\b(vente|vendu|vendue|sell|sold)\b/.test(z)
    ? 'V'
    : /\b(achat|achete|achetee|buy|bought|souscription)\b/.test(z)
      ? 'A'
      : null;
};
// Essaie chaque suite de 1 à 5 mots, des plus longues aux plus courtes. Tolère les fautes de lecture
function trouverSocieteDans(ligne) {
  const mots = ligne.split(/[^\p{L}\p{N}’'&.]+/u).filter(Boolean),
    parCode = new Map(societes.map((s) => [s.t, s.t]));
  let meilleur = null;
  for (let n = Math.min(5, mots.length); n > 0; n--)
    for (let i = 0; i + n <= mots.length; i++) {
      const texte = mots.slice(i, i + n).join(' '),
        z = simplifier(texte);
      if (!/[a-z]/.test(z)) continue;
      if (n === 1 && parCode.has(texte)) return { t: texte, texte };
      if (z.length < 4) continue;
      for (const s of societes) {
        const nom = simplifier(s.n),
          ecart = distanceLevenshtein(z, nom),
          permis = nom.length < 6 ? 0 : nom.length < 10 ? 1 : 2;
        if (ecart <= permis && (!meilleur || ecart < meilleur.ecart))
          meilleur = { t: s.t, texte, ecart };
      }
    }
  return meilleur;
}
// Toutes les façons de lire les chiffres d'une ligne : « 10 420,85 » peut être 10 420,85 ou bien 10 et 420,85
function lecturesPossibles(ligne) {
  const jetons = ligne.match(/\d+(?:[.,]\d+)*/g) || [];
  let resultats = [[]];
  for (let i = 0; i < Math.min(jetons.length, 9); i++) {
    const suite = [];
    for (const r of resultats) {
      suite.push([...r, { v: jetons[i], j: i }]);
      // Tesseract perd parfois la virgule : « 523857 » peut être 5 238,57. Le cours du jour tranchera
      if (/^\d{4,}$/.test(jetons[i]))
        suite.push([...r, { v: jetons[i].slice(0, -2) + ',' + jetons[i].slice(-2), j: i }]);
      // « 1.234 » : des milliers, ou un prix à trois décimales
      if (/^\d{1,3}\.\d{3}$/.test(jetons[i]))
        suite.push([...r, { v: jetons[i].replace('.', ','), j: i }]);
      const avant = r[r.length - 1];
      if (
        avant &&
        avant.j === i - 1 &&
        /^\d{1,3}(?: \d{3})*$/.test(avant.v) &&
        /^\d{3}(?:[.,]\d{1,2})?$/.test(jetons[i])
      )
        suite.push([...r.slice(0, -1), { v: avant.v + ' ' + jetons[i], j: i }]);
    }
    resultats = suite.slice(0, 512);
  }
  return resultats.map((r) => r.map((x) => lireNombre(x.v)).filter((x) => x > 0));
}
// Choisit quantité et prix : le prix doit être proche du cours du jour, et quantité × prix proche du total écrit
function choisirChiffres(ligne, t, d) {
  const reference = coursDe(t, d ? seanceApres(d) : nbReelles - 1),
    ajuste = (p) => (d ? convertirOperation({ d, s: 'A', t, q: 1, p, f: 0 }).p : p);
  let meilleur = null;
  for (const nombres of lecturesPossibles(ligne))
    for (let i = 0; i < nombres.length; i++)
      for (let j = 0; j < nombres.length; j++) {
        if (i === j) continue;
        const q = nombres[i],
          p = nombres[j];
        if (q > 1e6 || (q < 1 && q !== nombres[0])) continue;
        const ecart = reference ? Math.abs(Math.log(ajuste(p) / reference)) : 0.3,
          total = nombres.find(
            (x, k) => k !== i && k !== j && Math.abs(x / (q * p) - 1) < 0.03 && x > p,
          ),
          note =
            ecart * 4 + (total ? 0 : 0.5) + (Number.isInteger(q) ? 0 : 0.6) + (i < j ? 0 : 0.15);
        if (!meilleur || note < meilleur.note) meilleur = { note, q, p, total, ecart };
      }
  return meilleur;
}
const ETIQUETTES = {
  q: /(quantite|qte|nombre de titres|nb titres|titres|parts)\s*[:=x]?\s*/,
  p: /(prix unitaire|prix moyen|cours d.?execution|cours|prix)\s*[:=]?\s*/,
  f: /(frais|commissions?|courtage)[a-z ]*[:=]?\s*/,
  total: /(montant net|montant total|montant|total|net debite|net credite)\s*[:=]?\s*/,
};
const nombreApres = (texte, motif) => {
  const m = sansAccents(texte).match(
    new RegExp(motif.source + '(\\d{1,3}(?:[ .]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?)'),
  );
  return m ? lireNombre(m[m.length - 1]) : null;
};
// Deux présentations : un tableau (une opération par ligne) ou des fiches (une opération sur plusieurs lignes)
function lireTexteOperations(texte) {
  const lignes = texte
      .split(/\r?\n/)
      .map((l) =>
        l
          .replace(/[|_—]+/g, ' ')
          .replace(/[\t ]+/g, ' ')
          .trim(),
      )
      .filter((l) => /[\p{L}\p{N}]/u.test(l)),
    infos = lignes.map((l) => ({
      l,
      soc: trouverSocieteDans(l),
      date: trouverDate(l),
      sens: trouverSens(l),
    })),
    ancres = infos.map((x, i) => (x.soc ? i : -1)).filter((i) => i >= 0),
    operations = [],
    positions = [];
  if (!ancres.length) return { operations, positions, remarques: [] };
  // Dans des fiches, la date ou le sens peut être écrit au-dessus du nom : on mesure ce décalage sur la première
  const nettoyer = (l, x) =>
    [x.soc?.texte, trouverDate(l)?.texte].filter(Boolean).reduce((a, y) => {
      const i = sansAccents(a).indexOf(sansAccents(y));
      return i < 0 ? a : a.slice(0, i) + ' ' + a.slice(i + y.length);
    }, l);
  const estTableau = (i) => (nettoyer(infos[i].l, infos[i]).match(/\d+/g) || []).length >= 2;
  let decalage = 0;
  for (let i = ancres[0] - 1; i >= 0 && decalage < 2; i--) {
    if (
      (infos[i].date || infos[i].sens) &&
      !/date.*(quantite|prix|sens)/.test(sansAccents(infos[i].l))
    )
      decalage++;
    else break;
  }
  let dateSection = null,
    sensSection = null;
  ancres.forEach((i, k) => {
    const x = infos[i];
    let bloc = x.l,
      date = x.date,
      sens = x.sens;
    if (estTableau(i)) {
      // Une date ou un sens seul sur la ligne du dessus vaut pour les lignes qui suivent
      for (let j = (ancres[k - 1] ?? -1) + 1; j < i; j++) {
        if (infos[j].date) dateSection = infos[j].date;
        if (infos[j].sens) sensSection = infos[j].sens;
      }
      date ??= dateSection;
      sens ??= sensSection;
    } else {
      const debut = Math.max(0, i - decalage),
        fin = k + 1 < ancres.length ? ancres[k + 1] - decalage : lignes.length,
        partie = infos.slice(debut, Math.max(fin, i + 1));
      bloc = partie.map((y) => nettoyer(y.l, k === 0 || y === x ? { soc: x.soc } : y)).join('\n');
      date ??= partie.find((y) => y.date)?.date;
      sens ??= partie.find((y) => y.sens)?.sens;
    }
    const net = estTableau(i) ? nettoyer(bloc, x) : bloc,
      d = date?.d || null;
    let q = nombreApres(net, ETIQUETTES.q),
      p = nombreApres(net, ETIQUETTES.p),
      total = nombreApres(net, ETIQUETTES.total);
    const f = nombreApres(net, ETIQUETTES.f),
      c = q > 0 && p > 0 ? null : choisirChiffres(net.replace(/\n/g, ' ; '), x.soc.t, d);
    if (c) ({ q, p } = c);
    total ||= c?.total;
    if (!(q > 0 && p > 0)) return;
    const ligne = { societe: x.soc.t, quantite: q, prix: p };
    // Sans date ni sens, c'est la liste des actions détenues, pas une opération
    if (!d && !sens) positions.push({ ...ligne, prixRevient: p });
    else
      operations.push({
        ...ligne,
        sens: sens === 'V' ? 'vente' : 'achat',
        date: d,
        frais: f,
        total: total || null,
        doute: sens ? '' : 'Achat ou vente ? Le mot n’a pas été lu.',
      });
  });
  return { operations, positions, remarques: [] };
}
