// Portefeuille d'exemple, pour découvrir l'app sans rien saisir

// Les prix viennent des cours du jour choisi : l'exemple reste juste si l'on refait les données
$('exemple').onclick = () => {
  // L'exemple remplace la liste entière : jamais si des opérations existent, même dans l'autre bourse
  if (operations.length) return;
  const ligne = (d, s, t, q, n = '', prixAvantDivision = 1) => ({
    d,
    s,
    t,
    q,
    p: Math.round(cours[seanceApres(d)][indexSociete[t]] * prixAvantDivision * 100) / 100,
    f: null,
    ...(n && { n }),
  });
  // L'exemple est marocain : on lit les cours de Casablanca, même si la simulation est sur USA
  operations = dansMarche('ma', () => [
    ligne('2024-02-05', 'A', 'ARG', 12, 'Banque solide, dividende régulier'),
    // Achat fait avant la division par 10 : l'app doit le convertir toute seule
    ligne('2024-09-10', 'A', 'OUR', 2, 'Je crois à la hausse des métaux', 10),
    ligne('2025-03-12', 'A', 'PHA', 15),
    ligne('2025-07-08', 'A', 'PRT', 10, 'Diversifier hors de la banque'),
    ligne('2025-11-18', 'V', 'ARG', 4),
    ligne('2026-04-14', 'A', 'SUC', 20),
  ]);
  if (marchePortefeuille === 'us') {
    marchePortefeuille = 'ma';
    try {
      localStorage.setItem('bvc-rm', 'ma');
    } catch {}
    afficherChoixMarche();
  }
  garderOperations();
  $('rmsg').textContent = 'Exemple chargé. Ce n’est pas une recommandation.';
};
