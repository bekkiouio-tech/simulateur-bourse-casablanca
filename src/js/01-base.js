// Constantes, formats de nombres et de dates

const $ = (i) => document.getElementById(i),
  RENDEMENT_FUTUR = 0.07,
  TAUX_SANS_RISQUE = 0.025,
  SEANCES_PAR_AN = 250,
  MAX_SEANCES_SIMULEES = 2500;
let tauxFrais = 0.0099,
  cleSauvegarde = 'bvc-sim-2',
  symboleDevise = 'DH',
  estUSA = false,
  nomsIndices = ['MASI', 'MASI 20'];
// « + 0 » : JavaScript connaît un zéro négatif, qui s'afficherait « -0 »
const formatEntier = (x) => (Math.round(x) + 0).toLocaleString('fr-FR'),
  formatDecimal = (x) =>
    x.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatPourcent = (x) => (x > -0.00005 ? '+' : '−') + formatDecimal(Math.abs(x * 100)) + ' %',
  classeSigne = (x) => (x >= 0 ? 'g' : 'l'),
  montantSigne = (x) => (x > -0.5 ? '+' : '−') + formatEntier(Math.abs(x)) + ' ' + symboleDevise;
// Neutralise les caractères spéciaux : un texte venu de l'extérieur ne peut pas injecter de HTML
const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const formatDate = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const [a, m, j] = d.split('-');
  return new Date(+a, m - 1, +j).toLocaleDateString('fr-FR', o);
};
