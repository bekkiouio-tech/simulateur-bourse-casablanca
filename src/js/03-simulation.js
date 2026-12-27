// Calcul de la partie : ordres, frais, dividendes et risque

// Rejoue tous les ordres pour retrouver liquidités, positions et valeur de chaque séance
function rejouerOrdres() {
  let liquidites = partie.cap,
    gainRealise = 0,
    fraisPayes = 0,
    prochain = 0,
    dividendes = 0;
  const positions = {},
    valeurs = [],
    detailDividendes = [];
  for (let d = partie.s0; d <= partie.day; d++) {
    // Dividende net versé à ceux qui avaient l'action la veille
    if (d > partie.s0)
      for (const [t, a, tx] of dividendesDuJour(d))
        if (positions[t]) {
          const n = positions[t].q * a * (1 - tx);
          liquidites += n;
          dividendes += n;
          detailDividendes.push({ d, t, q: positions[t].q, a, n });
        }
    for (; prochain < partie.tx.length && partie.tx[prochain].d <= d; prochain++) {
      const o = partie.tx[prochain],
        a = o.q * o.p,
        f = a * tauxFrais,
        x = positions[o.t] || (positions[o.t] = { q: 0, c: 0 });
      fraisPayes += f;
      if (o.s === 'A') {
        liquidites -= a + f;
        x.q += o.q;
        x.c += a + f;
      } else {
        const c = (x.c / x.q) * o.q;
        liquidites += a - f;
        gainRealise += a - f - c;
        x.q -= o.q;
        x.c -= c;
        if (!x.q) delete positions[o.t];
      }
    }
    let v = liquidites;
    for (const t in positions) v += positions[t].q * cours[d][indexSociete[t]];
    valeurs.push(v);
  }
  return {
    cash: liquidites,
    real: gainRealise,
    fees: fraisPayes,
    h: positions,
    eq: valeurs,
    div: dividendes,
    dl: detailDividendes,
    v: valeurs[valeurs.length - 1],
  };
}
// Pires séances, en part du portefeuille : la VaR est le seuil des 5 % pires, l'expected shortfall la moyenne des pertes à partir de ce seuil
function pertesExtremes(rendements) {
  const tries = [...rendements].sort((x, y) => x - y),
    seuil = Math.floor(tries.length * 0.05);
  return {
    va: Math.max(0, -tries[seuil]),
    es: Math.max(0, -moyenne(tries.slice(0, seuil + 1))),
  };
}
// Risque : ce qu'aurait vécu ton portefeuille d'aujourd'hui sur les 250 séances passées
function mesurerRisque(b) {
  const titres = Object.keys(b.h),
    rendements = [],
    rendementsMarche = [];
  let plusHaut = partie.cap,
    pireBaisse = 0,
    sharpe = null;
  for (const e of b.eq) {
    plusHaut = Math.max(plusHaut, e);
    pireBaisse = Math.min(pireBaisse, e / plusHaut - 1);
  }
  const e = [];
  for (let i = 1; i < b.eq.length; i++)
    if (!trousDeDonnees.has(partie.s0 + i)) e.push(b.eq[i] / b.eq[i - 1] - 1);
  if (e.length >= 60) {
    const a = moyenne(e),
      sd = Math.sqrt(e.reduce((x, c) => x + (c - a) ** 2, 0) / (e.length - 1));
    if (sd > 1e-9)
      sharpe = (a * SEANCES_PAR_AN - TAUX_SANS_RISQUE) / (sd * Math.sqrt(SEANCES_PAR_AN));
  }
  for (let d = Math.max(1, partie.day - 249); d <= partie.day; d++) {
    if (trousDeDonnees.has(d) || titres.some((t) => !cours[d - 1][indexSociete[t]])) continue;
    let x = 0;
    for (const t of titres)
      x +=
        ((b.h[t].q * coursDe(t)) / b.v) *
        (cours[d][indexSociete[t]] / cours[d - 1][indexSociete[t]] - 1);
    rendements.push(x);
    rendementsMarche.push(indiceMarche[d] / indiceMarche[d - 1] - 1);
  }
  if (rendements.length < 60) return { dd: pireBaisse, sh: sharpe, n: rendements.length, ko: true };
  const a = moyenne(rendements),
    c = moyenne(rendementsMarche),
    pertes = pertesExtremes(rendements);
  return {
    dd: pireBaisse,
    sh: sharpe,
    n: rendements.length,
    vol: Math.sqrt(
      (rendements.reduce((x, v) => x + (v - a) ** 2, 0) / (rendements.length - 1)) * SEANCES_PAR_AN,
    ),
    be:
      moyenne(rendements.map((v, i) => (v - a) * (rendementsMarche[i] - c))) /
      moyenne(rendementsMarche.map((v) => (v - c) ** 2)),
    va: pertes.va * b.v,
    es: pertes.es * b.v,
  };
}
