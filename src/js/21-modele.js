// Le petit modèle entraîné : il reconnaît le sujet d’une question

// Il classe une phrase parmi une centaine de sujets. C'est une régression logistique à plusieurs classes :
// chaque sujet a une liste de poids, et le sujet qui obtient le meilleur total gagne.
// L'entraînement se fait à part (npm run entrainer). Ici, on ne fait qu'utiliser les poids.

const TAILLE_MODELE = 4096;
// Écritures rapides, telles qu'on les tape sur un téléphone
const ABREVIATIONS = {
  c: 'c est',
  g: 'j ai',
  j: 'je',
  t: 'tu',
  cb: 'combien',
  koi: 'quoi',
  koi2: 'quoi',
  pk: 'pourquoi',
  pq: 'pourquoi',
  stp: '',
  svp: '',
  slt: 'salut',
  bjr: 'bonjour',
  cmt: 'comment',
  pr: 'pour',
  ds: 'dans',
  qd: 'quand',
  qqch: 'quelque chose',
  bcp: 'beaucoup',
  tt: 'tout',
  jai: 'j ai',
  cest: 'c est',
  ptf: 'portefeuille',
  portfeuille: 'portefeuille',
  perf: 'performance',
  benef: 'benefice',
  dh: 'dirhams',
  mad: 'dirhams',
};
// Des mots de sens voisin : en apprenant avec « baisse », le modèle comprend aussi « dégringole »
const FAMILLES = `
position positions ligne lignes placement placements investissement investissements titre titres action actions
societe societes entreprise entreprises boite boites compagnie groupe
gain gains benefice benefices profit profits plusvalue rapporte rapporter gagne gagner gagnante gagnantes gagnant
perte pertes perds perd perdu perdre perdante perdantes perdant moinsvalue
baisse baisser baissait baissent chute chuter chutait effondre ecroule effondrer ecrouler plonge degringole recule crash crashe krach tombe
monte monter montent hausse grimpe grimper augmente augmenter progresse remonte remonter explose exploser
frais commission commissions courtage courtier
marche bourse masi indice sp nasdaq
acheter achete achetais achat achats prendre prends souscrire renforcer racheter
vendre vends vendais vendu vente ventes liquider liquide solder sortir couper
risque risques risquee risques danger dangereux dangereuse
diversifie diversifier diversification concentre concentration
secteur secteurs domaine domaines sectorielle
conseil conseils recommandation recommandations conseilles recommandes conseiller
ameliorer optimiser corriger progresser ameliore
meilleur meilleure meilleurs meilleures top
pire pires mauvais mauvaise mauvaises
pret credit emprunt emprunter emprunte endetter
peur stresse stress panique flippe angoisse angoisse inquiet inquiete
nouvelles news infos actualite actualites
apprendre apprends formation cours lecon lecons enseigne programme debuter debutant debute commencer
explique expliquer definition signifie quoi
raison raisons journal notes
raconte ecris traduis redige recette film blague poeme
`
  .trim()
  .split('\n')
  .flatMap((l) => l.split(' ').map((m) => [m, 'f' + l.split(' ')[0]]));
const FAMILLE_DE = new Map(FAMILLES);
// Remplace le nom d'une société par un mot unique : la question « que vaut X ? » est la même pour toutes
function masquerSocietes(texte, noms) {
  let t = ` ${motsDe(texte).join(' ')} `;
  for (const n of noms) {
    const z = motsDe(n).join(' ');
    if (z.length > 2) t = t.replaceAll(` ${z} `, ' societex ');
  }
  return t.trim();
}
function motsDe(texte) {
  return String(texte)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/s&p/g, 'sp')
    .replace(/%/g, ' pourcent ')
    .replace(/\d+(?:[.,]\d+)?/g, ' nombre ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(' ')
    .flatMap((m) => (Object.hasOwn(ABREVIATIONS, m) ? ABREVIATIONS[m].split(' ') : [m]))
    .filter(Boolean);
}
// Range chaque morceau de texte dans l'une des 4 096 cases (« hachage »)
function caseDe(x) {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 16777619);
  return (h ^ (h >>> 15)) & (TAILLE_MODELE - 1);
}
// Une phrase devient une liste de cases : les mots, les paires de mots, et des bouts de 3 à 5 lettres
// Les bouts de lettres permettent de comprendre un mot mal écrit
function traitsDe(texte) {
  const mots = motsDe(texte),
    poids = new Map(),
    ajouter = (x, v) => {
      const k = caseDe(x);
      poids.set(k, (poids.get(k) || 0) + v);
    };
  mots.forEach((m, i) => {
    ajouter('m' + m, 1);
    ajouter('p' + (mots[i - 1] || '^') + ' ' + m, 0.7);
    if (FAMILLE_DE.has(m)) ajouter(FAMILLE_DE.get(m), 1);
    // « mon », « ma », « mes » : la question porte sur ses chiffres, pas sur une notion
    if (/^(mon|ma|mes|moi)$/.test(m)) ajouter('possessif', 1);
    const z = `<${m}>`;
    for (let n = 3; n <= 5; n++)
      for (let k = 0; k + n <= z.length; k++) ajouter(n + z.slice(k, k + n), 0.35);
  });
  ajouter('p' + (mots.at(-1) || '^') + ' $', 0.7);
  const norme = Math.sqrt([...poids.values()].reduce((a, v) => a + v * v, 0)) || 1;
  return [...poids].map(([k, v]) => [k, v / norme]);
}
// Donne les sujets du plus probable au moins probable
function classer(texte, modele) {
  const traits = traitsDe(texte),
    n = modele.classes.length,
    totaux = modele.biais.map(
      (b, c) => b + traits.reduce((a, [k, v]) => a + v * modele.poids[k * n + c], 0),
    ),
    max = Math.max(...totaux),
    e = totaux.map((x) => Math.exp(x - max)),
    somme = e.reduce((a, b) => a + b, 0);
  return modele.classes.map((c, i) => ({ sujet: c, p: e[i] / somme })).sort((a, b) => b.p - a.p);
}
// Les poids sont enregistrés sur un octet chacun, pour un fichier léger
function lireModele(j) {
  const octets = Uint8Array.from(atob(j.poids), (c) => c.charCodeAt(0));
  return {
    classes: j.classes,
    biais: j.biais,
    poids: Float32Array.from(new Int8Array(octets.buffer), (x) => x * j.echelle),
  };
}
