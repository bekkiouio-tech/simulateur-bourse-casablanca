// Navigation entre les sections

// Onglets
let fenetresPretes = false;
const ONGLETS = ['real', 'etude', 'port', 'act', 'risk', 'log', 'info'];
let ongletActif = 'port';
const ONGLETS_SIMULATION = new Set(['port', 'act', 'risk', 'log']);
function ouvrirOnglet(t, f) {
  if (t !== ongletActif && !(ONGLETS_SIMULATION.has(t) && ONGLETS_SIMULATION.has(ongletActif)))
    scrollTo(0, 0);
  const wr = ongletActif === 'real' && partieEnAttente;
  if (wr && t !== 'real') {
    activerPortefeuille(false);
    partChoisie = null;
  }
  ongletActif = t;
  for (const x of ONGLETS) {
    const b = $('t-' + x),
      on = x === t;
    b.setAttribute(x === 'info' ? 'aria-pressed' : 'aria-selected', on);
    if (x !== 'info')
      b.tabIndex =
        on || (x === 'real' && t === 'info') || (x === 'port' && !ONGLETS_SIMULATION.has(t))
          ? 0
          : -1;
    $('p-' + x).hidden = !on;
    if (on && f) b.focus();
  }
  {
    const m = ONGLETS_SIMULATION.has(t);
    $('t-sim').setAttribute('aria-selected', m);
    $('t-sim').tabIndex = m ? 0 : -1;
    $('sub').hidden = !m;
  }
  try {
    localStorage.setItem('bvc-tab', t);
  } catch {}
  const S0 = document.documentElement.classList,
    w = S0.contains('study');
  S0.toggle('study', t === 'etude');
  if (fenetresPretes) {
    placerFenetres();
    afficherChoixMarche();
  }
  if (w !== (t === 'etude')) {
    Object.assign(reglagesGraphiques[w ? 'e' : 'p'], {
      sym: symbole,
      tf: periode,
      kd: typeGraphique,
    });
    ({ sym: symbole, tf: periode, kd: typeGraphique } = reglagesGraphiques[w ? 'p' : 'e']);
    dessinChoisi = null;
    brouillon = null;
    cleGraphique = '';
    if (graphique) choisirOutil('cur');
    if (pret) {
      dire('');
      dessinerGraphique();
      dessinerFenetres();
      setTimeout(() => {
        cleGraphique = '';
        dessinerGraphique();
      }, 120);
    }
  }
  S0.toggle('real', t === 'real');
  if (pret) {
    if (t === 'real') {
      if (!partieEnAttente) {
        partChoisie = null;
        actualiserPortefeuille();
        setTimeout(dessinerGraphique, 120);
      }
    } else if (wr) {
      cleGraphique = '';
      afficherSimulation();
      setTimeout(() => {
        cleGraphique = '';
        dessinerGraphique();
      }, 120);
    }
  }
}
for (const x of ONGLETS)
  $('t-' + x).onclick = () => {
    ouvrirOnglet(x);
    if (x === 'port' && pret && symbole !== '@') montrerSociete('@');
  };
$('t-sim').onclick = () => $('t-port').click();
for (const m of document.querySelectorAll('[role=tablist]'))
  m.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      const a = [...m.children],
        b = a[(a.indexOf(e.target.closest('[role=tab]')) + d + a.length) % a.length];
      b.click();
      b.focus();
    }
  };
$('tomk').onclick = () => ouvrirOnglet('act');
$('trade').onclick = () => {
  const k = partChoisie;
  ouvrirOnglet('act');
  montrerSociete(k);
};
try {
  const t = localStorage.getItem('bvc-tab');
  ouvrirOnglet(ONGLETS.includes(t) ? t : 'real');
} catch {
  ouvrirOnglet('real');
}
$('q').oninput = $('sec').onchange = () => pret && dessinerListeActions();
$('n').oninput = () => pret && dessinerOrdre();
