// Fabrique les données d'exemple du dossier data/ : sociétés, cours, indices, dividendes et taux.
// TOUT est inventé. Le tirage est reproductible : la même graine redonne les mêmes fichiers.
// Utilisation : npm run donnees

const fs = require('fs');
const path = require('path');

const DOSSIER = path.join(__dirname, '..', 'data');
const DEBUT = '2023-09-13';
const FIN = '2026-12-25';
const DEBUT_INDICES = '2023-12-26';

// ---------- Hasard reproductible ----------
function generateur(graine) {
  let a = graine;
  const uniforme = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () =>
    Math.sqrt(-2 * Math.log(1 - uniforme())) * Math.cos(2 * Math.PI * uniforme());
  return { uniforme, normal };
}

// ---------- Calendrier : du lundi au vendredi ----------
function jours(debut, fin, tous = false) {
  const liste = [];
  const d = new Date(debut + 'T12:00Z');
  const f = new Date(fin + 'T12:00Z');
  for (; d <= f; d.setUTCDate(d.getUTCDate() + 1))
    if (tous || d.getUTCDay() % 6) liste.push(d.toISOString().slice(0, 10));
  return liste;
}

// ---------- Sociétés inventées : code, nom, secteur, prix de départ, bêta, dividende annuel, titres ----------
const MAROC = [
  ['ARG', 'Banque Argane', 'Banques', 420, 1.1, 16, 200e6],
  ['SIR', 'Banque Sirocco', 'Banques', 235, 0.9, 9, 90e6],
  ['CRD', 'Crédit Boréal', 'Banques', 610, 0.8, 0, 14e6],
  ['TEL', 'Télécom Atlas', 'Télécommunications', 95, 0.7, 4, 850e6],
  ['CIM', 'Ciments du Rif', 'Matériaux', 1650, 0.9, 60, 23e6],
  ['OUR', 'Mines d’Ourika', 'Mines', 240, 1.4, 3, 100e6],
  ['ZAG', 'Mines de Zagora', 'Mines', 1480, 1.3, 40, 2e6],
  ['PRT', 'Ports du Détroit', 'Transport', 310, 0.9, 8, 73e6],
  ['SUC', 'Sucreries du Gharb', 'Agroalimentaire', 185, 0.6, 7, 94e6],
  ['HUI', 'Huileries Zitoun', 'Agroalimentaire', 520, 0.5, 18, 9e6],
  ['LAI', 'Laiterie des Plaines', 'Agroalimentaire', 1220, 0.4, 45, 5e6],
  ['CLN', 'Cliniques Tafoukt', 'Santé', 680, 1.2, 6, 13e6],
  ['PHA', 'Pharma Oasis', 'Santé', 275, 0.8, 7, 36e6],
  ['LOG', 'Logis Médina', 'Immobilier', 28, 1.5, 0, 400e6],
  ['RIA', 'Riads et Jardins', 'Immobilier', 145, 1.4, 2, 26e6],
  ['FON', 'Foncière Kasbah', 'Immobilier', 410, 0.6, 22, 12e6],
  ['ELE', 'Électricité du Souss', 'Énergie', 1180, 0.8, 40, 23e6],
  ['GAZ', 'Gaz Majorelle', 'Énergie', 3500, 0.5, 140, 3e6],
  ['ASS', 'Assurances Nejma', 'Assurances', 4100, 0.6, 130, 3.5e6],
  ['SEC', 'Mutuelle Safran', 'Assurances', 1350, 0.7, 50, 4e6],
  ['DIG', 'Digital Casbah', 'Technologie', 390, 1.3, 9, 7e6],
  ['MON', 'Monétique Zellige', 'Technologie', 210, 1.1, 5, 8e6],
  ['BTP', 'Travaux du Bouregreg', 'Construction', 320, 1.5, 7, 32e6, '2024-05-20'],
  ['MAG', 'Magasins Tinghir', 'Distribution', 540, 1.0, 10, 29e6, '2025-06-16'],
];
const USA = [
  ['NOVA', 'Nova Devices', 'Technologie', 170, 1.2],
  ['ORBT', 'Orbit Software', 'Technologie', 330, 1.1],
  ['CHIP', 'Chipwell', 'Technologie', 90, 1.8],
  ['CLDY', 'Cloudyard', 'Technologie', 210, 1.4],
  ['LBTY', 'Liberty Oak Bank', 'Finance', 145, 1.1],
  ['CARD', 'Cardinal Pay', 'Finance', 240, 1.0],
  ['MEDX', 'Medixa', 'Santé', 160, 0.6],
  ['GENE', 'Genewell Labs', 'Santé', 95, 1.1],
  ['PLNS', 'Plains Energy', 'Énergie', 112, 0.9],
  ['SOLR', 'Solara Power', 'Énergie', 64, 1.5],
  ['HOME', 'Homestead Goods', 'Consommation', 150, 0.5],
  ['COLA', 'Copper Cola', 'Consommation', 58, 0.5],
  ['BURG', 'Burger Canyon', 'Consommation', 275, 0.7],
  ['SHOP', 'Shoply', 'Consommation', 135, 1.3],
  ['IRON', 'Ironridge Machines', 'Industrie', 280, 1.1],
  ['AERO', 'Aerovale', 'Industrie', 205, 1.2],
  ['RAIL', 'Prairie Rail', 'Industrie', 215, 0.9],
  ['VOLT', 'Voltline Motors', 'Automobile', 250, 2.0],
  ['STRM', 'Streamland', 'Communication', 390, 1.3],
  ['WAVE', 'Wavecom', 'Communication', 130, 0.7],
];

const arrondi = (x, n = 2) => +x.toFixed(n);

// ---------- Un marché : rendement d'une action = bêta × marché + choc propre ----------
function simuler(societes, dates, graine, impactDividende) {
  const h = generateur(graine);
  const dernier = societes.map((s) => s[3]);
  const lignes = [];
  const bougies = societes.map(() => []);
  const dividendes = [];
  const marche = { brut: [], prix: [], prix2: [], brut2: [] };
  let brut = 10000,
    prix = 10000,
    prix2 = 1000,
    brut2 = 1000;

  dates.forEach((date, d) => {
    const m = d ? 0.09 / 250 + (0.13 / Math.sqrt(250)) * h.normal() : 0;
    const m2 = d ? 1.08 * m + (0.03 / Math.sqrt(250)) * h.normal() : 0;
    brut *= 1 + m;
    brut2 *= 1 + m2;
    prix *= (1 + m) / (impactDividende ? 1.00013 : 1);
    prix2 *= (1 + m2) / (impactDividende ? 1.00013 : 1);
    marche.brut.push(brut);
    marche.prix.push(prix);
    marche.prix2.push(prix2);
    marche.brut2.push(brut2);

    lignes.push(
      societes.map((s, i) => {
        const [code, , , , beta, dividende = 0, , entree] = s;
        if (entree && date < entree) return '';
        const veille = dernier[i];
        const r = d ? beta * m + (0.2 / Math.sqrt(250)) * h.normal() : 0;
        let c = veille * (1 + Math.max(-0.1, Math.min(0.1, r)));
        // Un dividende par an, entre mai et juillet : le cours baisse d'autant ce jour-là
        const detachement = jourDividende(dates, date.slice(0, 4), i);
        if (impactDividende && dividende && d && date === detachement) {
          const montant = arrondi(dividende * (1 + 0.05 * (+date.slice(0, 4) - 2023)));
          c -= montant;
          dividendes.push([code, date, montant]);
        }
        c = Math.max(0.5, arrondi(c));
        const o = arrondi(veille + (c - veille) * h.uniforme() * 0.6);
        const haut = arrondi(Math.max(o, c) * (1 + 0.006 * h.uniforme()));
        const bas = arrondi(Math.min(o, c) * (1 - 0.006 * h.uniforme()));
        const volume = Math.round(((impactDividende ? 4e6 : 4e8) * (0.4 + h.uniforme())) / c);
        bougies[i].push([d, `${o},${haut},${bas},${volume}`]);
        dernier[i] = c;
        return c;
      }),
    );
  });
  return { lignes, bougies, dividendes, marche };
}
function jourDividende(dates, annee, i) {
  const cible = `${annee}-0${5 + (i % 3)}-${10 + (i % 18)}`;
  return dates.find((d) => d >= cible);
}

const ecrire = (nom, lignes) => {
  const f = path.join(DOSSIER, nom);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, lignes.join('\n') + (nom.endsWith('.txt') ? '' : '\n'));
};
// Plus haut et plus bas de l'indice, autour de la veille et du jour
const extremes = (serie, d) => {
  const a = serie[d],
    b = serie[d - 1] ?? a;
  return [a, Math.max(a, b) * 1.001, Math.min(a, b) * 0.999].map((x) => x.toFixed(2));
};
const ligneBougies = (code, b) => `${code}|${b[0][0]}|${b.map((x) => x[1]).join(';')}`;
const ficheSociete = (societes, entree) => [
  'ticker,nom,secteur,debut,titres',
  ...societes.map((s) => [s[0], s[1], s[2], s[7] || entree, s[6] || ''].join(',')),
];

// ---------- Casablanca ----------
const dates = jours(DEBUT, FIN);
const ma = simuler(MAROC, dates, 2027, true);
ecrire('societes.csv', ficheSociete(MAROC, DEBUT));
ecrire('cours.csv', [
  'date,INDICE,' + MAROC.map((s) => s[0]).join(','),
  ...dates.map((d, i) => [d, ma.marche.brut[i].toFixed(2), ...ma.lignes[i]].join(',')),
]);
ecrire('indices.csv', [
  'date,masi,h,l,masi20,h,l,masi20r',
  ...dates
    .map((d, i) => [
      d,
      ...extremes(ma.marche.prix, i),
      ...extremes(ma.marche.prix2, i),
      ma.marche.brut2[i].toFixed(3),
    ])
    .filter((l) => l[0] >= DEBUT_INDICES)
    .map((l) => l.join(',')),
]);
ecrire('dividendes.csv', ['ticker,date,montant', ...ma.dividendes.map((l) => l.join(','))]);
ecrire(
  'bougies.txt',
  MAROC.map((s, i) => ligneBougies(s[0], ma.bougies[i])),
);
ecrire('fiches.json', [
  JSON.stringify(
    Object.fromEntries(
      MAROC.map((s) => [
        s[0],
        {
          ac: `Société inventée pour la démonstration (${s[2].toLowerCase()}).`,
          adr: 'Casablanca (adresse fictive)',
          cac: '',
          cmp: '',
          int: '',
          web: '',
          dir: [['Direction d’exemple', 'Direction générale']],
          act: [
            ['Actionnaire principal (exemple)', '31/12/2025', 45],
            ['Investisseurs (exemple)', '31/12/2025', 25],
            ['Flottant', '31/12/2025', 30],
          ],
          pub: [],
          av: [],
        },
      ]),
    ),
    null,
    1,
  ),
]);

// ---------- USA ----------
const us = simuler(USA, dates, 503, false);
ecrire('us_societes.csv', ficheSociete(USA, DEBUT));
ecrire('us_cours.csv', [
  'date,INDICE,' + USA.map((s) => s[0]).join(','),
  ...dates.map((d, i) => [d, (us.marche.prix[i] / 20).toFixed(2), ...us.lignes[i]].join(',')),
]);
ecrire('us_indices.csv', [
  'date,sp500,h,l,nasdaq100,h,l,nasdaq100b',
  ...dates.map((d, i) => {
    const a = extremes(us.marche.prix, i).map((x) => (x / 20).toFixed(2));
    const b = extremes(us.marche.prix2, i).map((x) => (x / 2.5).toFixed(2));
    return [d, ...a, ...b, b[0]].join(',');
  }),
]);
// Les bougies américaines sont rangées par paquets de 10 sociétés, chargés à la demande
for (let i = 0; i < USA.length; i += 10)
  ecrire(
    `us/b${i / 10}.txt`,
    USA.slice(i, i + 10).map((s, k) => ligneBougies(s[0], us.bougies[i + k])),
  );

// ---------- Taux de change : combien vaut 1 dollar ----------
const h = generateur(99);
let mad = 10,
  eur = 0.92;
ecrire('taux.csv', [
  'date,mad,eur',
  ...jours('2024-03-02', FIN, true).map((d) => {
    mad += 0.004 * (10 - mad) + 0.02 * h.normal();
    eur += 0.004 * (0.92 - eur) + 0.003 * h.normal();
    return `${d},${mad.toFixed(5)},${eur.toFixed(5)}`;
  }),
]);

console.log(
  `${MAROC.length} sociétés marocaines et ${USA.length} américaines inventées, ${dates.length} séances.`,
);
