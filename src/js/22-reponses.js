// Les réponses de l’assistant : pour chaque sujet, l’app calcule puis explique

// Une réponse est { t: texte, s: questions à proposer ensuite }. Une suite est [texte du bouton, sujet]
const LIENS = {
  'm:bilan': 'Fais le bilan de mon portefeuille',
  'm:gain': 'Combien j’ai gagné ?',
  'm:valeur': 'Combien vaut mon portefeuille ?',
  'm:meilleure': 'Quelle est ma meilleure action ?',
  'm:pire': 'Où est-ce que je perds le plus ?',
  'm:risque': 'Quel est mon risque ?',
  'm:diversification': 'Suis-je assez diversifié ?',
  'm:secteurs': 'Quelle est ma répartition par secteur ?',
  'm:dividendes': 'Combien j’ai reçu de dividendes ?',
  'm:frais': 'Combien j’ai payé de frais ?',
  'm:indice': 'Est-ce que je fais mieux que l’indice ?',
  'm:semaine': 'Comment s’est passée ma semaine ?',
  'm:mois': 'Comment ont évolué mes actions ?',
  'm:scenario': 'Et si tout perdait 20 % ?',
  'm:essai': 'Et si j’achetais 10 actions ?',
  'm:societe': 'Parle-moi d’une société',
  'm:operations': 'Quelles sont mes dernières opérations ?',
  'm:prix': 'Quel est mon prix de revient ?',
  'm:journal': 'Relis mon journal',
  'm:ameliorer': 'Que puis-je améliorer ?',
  'm:acheter': 'Comment choisir une action ?',
  'm:vendre': 'Vendre ou garder ?',
  'm:prevision': 'Est-ce que ça va monter ?',
  'm:actualite': 'Quelles sont les nouvelles ?',
  'm:stress': 'La bourse m’inquiète',
  'm:emprunt': 'Puis-je investir de l’argent emprunté ?',
  'm:apprendre': 'Par où commencer pour apprendre ?',
  'm:aide': 'Que sais-tu faire ?',
  'm:qui': 'Qui es-tu ?',
};
const suite = (...cles) =>
  cles.map((k) => [LIENS[k] || LECON_PAR_CLE[k][1], k]).filter((x) => x[0]);

const virgule = (x, n = 1) =>
  Number(x).toLocaleString('fr-FR', { maximumFractionDigits: n }).replace('-', '−');
const pourcent = (x, n = 1) => (x === null || x === undefined ? 'inconnu' : virgule(x, n) + ' %');
const pourcentSigne = (x) =>
  x === null || x === undefined ? '—' : (x > 0 ? '+' : '') + pourcent(x);
const aLaLigne = (l) => l.filter(Boolean).join('\n');
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// ---------- Ce qu'on lit dans la question ----------
const lirePourcent = (q) => {
  const z = sansAccents(q),
    m = z.match(/(\d+(?:[.,]\d+)?)\s*(?:%|pour ?cents?\b)/);
  if (m) return Math.min(100, lireNombre(m[1]));
  if (/moitie|divise par (?:deux|2)/.test(z)) return 50;
  const n = z.match(/\b(?:de|perd\w*|baiss\w*|mont\w*)\s+(\d{1,2})\b(?!\s*(?:action|titre))/);
  return n ? +n[1] : null;
};
// Un nombre d'actions : « 1 000 », « 1.000 » et « 1,000 » valent tous mille
const lireQuantite = (q) => {
  const m = q.match(/[1-9]\d{0,2}(?:[\s.,]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/);
  if (!m) return null;
  return /^[1-9]\d{0,2}([\s.,]\d{3})+$/.test(m[0]) ? +m[0].replace(/\D/g, '') : lireNombre(m[0]);
};
const estHausse = (q) => {
  const z = sansAccents(q);
  return (
    !/baiss|chut|perd|recul|effondr|ecroul|plong|degringol|krach|crash|crise|tomb|divise/.test(z) &&
    /mont|hauss|grimp|augment|gagn|pren|progress|double/.test(z)
  );
};
// Cherche une société citée : nom complet d'abord, puis le mot qui la distingue (« Argane », « Nova »)
function societeCiteeIci(q) {
  const complet = trouverSocieteDans(q);
  if (complet) return complet.t;
  const mots = new Set(sansAccents(q).split(/[^a-z]+/));
  return (
    societes.find((s) => {
      const m = sansAccents(s.n).split(/[^a-z]+/),
        cle = estUSA ? m[0] : m.at(-1);
      return cle.length > (estUSA ? 3 : 2) && mots.has(cle);
    })?.t || null
  );
}
async function societeCitee(q) {
  const t = dansMarche('ma', () => societeCiteeIci(q));
  if (t) return ['ma', t];
  if (!marchesCharges.us)
    try {
      await Promise.all([chargerUSA(), chargerTaux()]);
    } catch {
      return null;
    }
  const u = dansMarche('us', () => societeCiteeIci(q));
  return u ? ['us', u] : null;
}
const nomsConnus = () =>
  ['ma', 'us']
    .filter((m) => marchesCharges[m])
    .flatMap((m) =>
      dansMarche(m, () =>
        societes.flatMap((s) => [s.n, m === 'us' ? s.n.split(' ')[0] : s.n.split(' ').at(-1)]),
      ),
    )
    .filter((n) => n.length > 2)
    .sort((a, b) => b.length - a.length);
const positionDe = (f, c, w) =>
  c && f?.positions.find((p) => p.t === (w === 'reel' ? cleTitre(c[0], c[1]) : c[1]));

// ---------- Les réponses sur ses chiffres ----------
// f : faits calculés, w : 'reel' ou 'simu', q : la question, c : [marché, code] de la société citée
const REPONSES = {
  'm:bilan'(f) {
    const a = conseilsPour(f),
      r = f.risque.var_95_un_jour ? f.risque : null,
      i = f.meme_argent_dans_l_indice;
    return {
      t: aLaLigne([
        `Ton portefeuille vaut **${formatEntier(f.valeur)} ${f.devise}**, avec ${pluriel(f.nombre_de_societes, 'société')}. Gain total : **${signe(f.gain_total)} ${f.devise}**.`,
        i &&
          `- **Face à l’indice :** le même argent aurait donné ${signe(i.gain)} ${f.devise}, donc tu es ${f.gain_total >= i.gain ? 'devant' : 'derrière'} de ${formatEntier(Math.abs(f.gain_total - i.gain))} ${f.devise}.`,
        r &&
          `- **Risque :** environ 1 séance sur 20, tu perdrais plus de ${formatEntier(r.var_95_un_jour)} ${f.devise}. Volatilité : ${pourcent(r.volatilite_annuelle_pct)} par an.`,
        `- **Plus grosse position :** ${f.positions[0].nom}, ${pourcent(f.positions[0].poids_pct)}.`,
        a.length
          ? `**À regarder en premier :** ${a[0].constat}`
          : '**Rien d’inquiétant** dans la répartition, les frais ou les pertes. Garde tes règles et ton journal.',
      ]),
      s: suite('m:ameliorer', 'm:risque', 'm:indice'),
    };
  },
  'm:gain'(f, w) {
    return {
      t: aLaLigne([
        `Au total : **${signe(f.gain_total)} ${f.devise}**${f.total_achete ? `, soit ${pourcentSigne((f.gain_total / f.total_achete) * 100)} de tout ce que tu as acheté` : ''}.`,
        f.gain_en_cours !== undefined &&
          `- Encore en cours : ${signe(f.gain_en_cours)} ${f.devise}. Ce chiffre change chaque jour.`,
        `- Déjà encaissé sur tes ventes : ${signe(f.gain_deja_encaisse)} ${f.devise}.`,
        `- Dividendes nets : ${signe(f.dividendes_nets)} ${f.devise}.`,
        f.meme_argent_dans_l_indice &&
          `Pour juger ce résultat, compare-le : le même argent dans l’indice aurait donné ${signe(f.meme_argent_dans_l_indice.gain)} ${f.devise}.`,
      ]),
      s: suite(...(w === 'reel' ? ['m:indice'] : []), 'm:meilleure', 'm:pire', 'realise'),
    };
  },
  'm:valeur'(f, w) {
    return {
      t: aLaLigne([
        `Tes actions valent **${formatEntier(f.valeur - (f.argent_disponible || 0))} ${f.devise}** (${f.date_des_cours}).`,
        w === 'reel'
          ? `Tu as acheté pour ${formatEntier(f.total_achete)} ${f.devise} et vendu pour ${formatEntier(f.total_vendu)} ${f.devise} depuis le début, frais compris.\nSi tu vendais tout, il faudrait encore retirer les frais de vente et l’impôt éventuel.`
          : `Il te reste ${formatEntier(f.argent_disponible)} ${f.devise} à investir dans la simulation.`,
      ]),
      s: suite('m:gain', 'm:diversification', 'm:scenario'),
    };
  },
  'm:meilleure': (f) => classement(f, 1),
  'm:pire': (f) => classement(f, -1),
  'm:risque'(f) {
    const r = f.risque;
    if (!r.var_95_un_jour)
      return {
        t: 'Tes actions n’ont pas encore assez d’historique pour mesurer le risque.',
        s: suite('var', 'volatilite'),
      };
    const p = [...f.positions]
      .filter((x) => x.volatilite_annuelle_pct)
      .sort((a, b) => b.volatilite_annuelle_pct - a.volatilite_annuelle_pct)[0];
    return {
      t: aLaLigne([
        `Sur les ${r.seances} dernières séances :`,
        `- **VaR à 95 % sur un jour : ${formatEntier(r.var_95_un_jour)} ${f.devise}** (${pourcent((r.var_95_un_jour / f.valeur) * 100)} du portefeuille). Environ 1 séance sur 20, la perte dépasse ce montant.`,
        `- **Expected shortfall : ${formatEntier(r.expected_shortfall_95_un_jour)} ${f.devise}** (${pourcent((r.expected_shortfall_95_un_jour / f.valeur) * 100)} du portefeuille). C’est ta perte moyenne pendant ces pires séances.`,
        `- **Volatilité : ${pourcent(r.volatilite_annuelle_pct)} par an.**`,
        f.pire_baisse_pct !== undefined &&
          `- **Pire baisse depuis un plus haut :** ${pourcent(f.pire_baisse_pct)}.`,
        p &&
          `- **Action la plus agitée :** ${p.nom}, ${pourcent(p.volatilite_annuelle_pct)} par an, pour ${pourcent(p.poids_pct)} de ton portefeuille.`,
        r.part_du_portefeuille_mesuree_pct < 99 &&
          `Mesuré sur ${pourcent(r.part_du_portefeuille_mesuree_pct)} du portefeuille : le reste est coté depuis trop peu de temps.`,
        '**Question à te poser :** si tu perdais 20 % d’ici un mois, est-ce que tu garderais tes actions ? Si non, ton portefeuille est trop risqué pour toi.',
      ]),
      s: suite('m:scenario', 'var', 'm:ameliorer'),
    };
  },
  'm:diversification'(f) {
    const p = f.positions,
      trois = p.slice(0, 3).reduce((a, x) => a + x.poids_pct, 0),
      // Nombre de lignes de même taille qui donnerait la même concentration (inverse de l'indice Herfindahl)
      // On compare les actions entre elles : l'argent pas encore investi ne diversifie pas
      investi = p.reduce((a, x) => a + x.valeur, 0),
      equivalent = investi ? 1 / p.reduce((a, x) => a + (x.valeur / investi) ** 2, 0) : p.length;
    return {
      t: aLaLigne([
        `Tu as **${pluriel(p.length, 'société')}**.${p.length > 1 ? ` Selon leurs poids, cela équivaut à environ **${virgule(equivalent)} positions de même taille**.` : ''}`,
        ...p.slice(0, 6).map((x) => `- ${x.nom} : ${pourcent(x.poids_pct)}`),
        p.length > 3 && `Les trois premières pèsent ${pourcent(trois)}.`,
        f.argent_disponible > 0 &&
          `Ces poids comptent aussi ton argent pas encore investi : ${formatEntier(f.argent_disponible)} ${f.devise}.`,
        equivalent < 5
          ? 'C’est **concentré** : une mauvaise nouvelle sur une seule société se verrait beaucoup.'
          : equivalent < 12
            ? 'C’est une répartition **moyenne**. Un accident sur une société ferait mal, sans tout casser.'
            : 'C’est **bien réparti** entre les sociétés. Vérifie aussi les secteurs.',
      ]),
      s: suite('m:secteurs', 'taille', 'diversification'),
    };
  },
  'm:secteurs'(f) {
    const s = Object.entries(f.secteurs_pct);
    return {
      t: aLaLigne([
        `Ton argent est réparti dans **${pluriel(s.length, 'secteur')}** :`,
        ...s.map(([n, x]) => `- ${n} : ${pourcent(x)}`),
        s[0][1] > 40
          ? `**${s[0][0]}** pèse beaucoup. Les sociétés d’un même secteur baissent souvent ensemble.`
          : 'Aucun secteur ne domine vraiment.',
      ]),
      s: suite('cycle', 'correlation', 'm:diversification'),
    };
  },
  'm:dividendes'(f, w) {
    const l =
      w === 'reel'
        ? f.positions
            .filter((p) => p.bourse === 'Casablanca')
            .map((p) => [p, dansMarche('ma', () => dividendesUnAn(p.code) / dernierCours(p.code))])
            .filter(([, r]) => r > 0)
            .sort((a, b) => b[1] - a[1])
        : [];
    return {
      t: aLaLigne([
        `Tu as reçu **${formatEntier(f.dividendes_nets)} ${f.devise}** de dividendes, impôt déjà retiré.`,
        l.length && 'Rendement brut sur un an de tes actions :',
        ...l.slice(0, 6).map(([p, r]) => `- ${p.nom} : ${pourcent(r * 100, 2)}`),
        f.positions.some((p) => p.bourse === 'USA') &&
          'Les dividendes américains ne sont pas comptés par l’app.',
        'Un dividende passé n’est pas une promesse : la société peut le réduire.',
      ]),
      s: suite('rendement', 'reinvestir', 'payout'),
    };
  },
  'm:frais'(f) {
    const total = f.total_achete ? f.total_achete + f.total_vendu : 0,
      part = total ? (f.frais / total) * 100 : null;
    return {
      t: aLaLigne([
        `Tu as payé **${formatEntier(f.frais)} ${f.devise}** de frais${part ? `, soit ${pourcent(part, 2)} des sommes échangées` : ''}${f.frais_en_partie_estimes ? ' (en partie estimés)' : ''}.`,
        f.gain_total > 0 &&
          f.frais > 0 &&
          `Cela représente ${pourcent((f.frais / (f.gain_total + f.frais)) * 100)} de ce que tu aurais gagné sans frais.`,
        '**Pour les réduire :** regroupe tes petits ordres, évite les allers-retours rapides, et compare les tarifs des intermédiaires.',
      ]),
      s: suite('frais', 'dca', 'm:operations'),
    };
  },
  'm:indice'(f) {
    const i = f.meme_argent_dans_l_indice;
    if (!i)
      return {
        t: `Sur la même période, l’indice a fait ${Object.entries(f.indice_meme_periode_pct)
          .map(([n, x]) => `${pourcentSigne(x)} (${n})`)
          .join(
            ', ',
          )}. Ta simulation : ${pourcentSigne((f.gain_total / f.budget_de_depart) * 100)}.\nAttention : l’argent que tu n’as pas investi ne travaille pas, ce qui réduit ton résultat quand le marché monte.`,
        s: suite('indice', 'alpha'),
      };
    const d = f.gain_total - i.gain,
      p = [...f.positions].sort((a, b) => b.gain - a.gain);
    return {
      t: aLaLigne([
        `Tu es **${d >= 0 ? 'devant' : 'derrière'}** l’indice de **${formatEntier(Math.abs(d))} ${f.devise}**.`,
        `- Toi : ${signe(f.gain_total)} ${f.devise}`,
        `- Le même argent, aux mêmes dates, dans ${i.indice} : ${signe(i.gain)} ${f.devise}`,
        p.length > 1 &&
          `Ce qui a le plus compté parmi tes positions : ${p[0].nom} (${signe(p[0].gain)}) et ${p.at(-1).nom} (${signe(p.at(-1).gain)}).`,
        d >= 0
          ? '**Reste prudent :** sur une courte période, la chance et le talent se ressemblent beaucoup.'
          : '**Pas de panique :** regarde si l’écart vient d’une seule erreur ou d’une méthode. Un fonds indiciel est aussi une option honnête pour une partie de l’argent.',
      ]),
      s: suite('alpha', 'etf', 'm:pire'),
    };
  },
  'm:semaine'(f, w) {
    if (w !== 'reel')
      return {
        t: 'Le résumé de la semaine existe seulement pour ton vrai portefeuille.',
        s: suite('m:mois', 'm:gain'),
      };
    const r = avecOrdresEssai('reel', [], (R) => {
      const x = gainSemaine(R);
      return { ...x, l: x.l.map(([t, v]) => [societes[indexSociete[t]].n, v]) };
    });
    return {
      t: aLaLigne([
        `Depuis le ${formatDate(r.a, { day: 'numeric', month: 'long' })} : **${signe(r.g)} ${f.devise}**. Le même argent dans l’indice : ${signe(r.mg)} ${f.devise}.`,
        ...r.l.slice(0, 6).map(([n, v]) => `- ${n} : ${signe(v)} ${f.devise}`),
        'Une semaine ne dit presque rien sur la qualité de tes choix. Sers-t’en pour suivre, pas pour décider.',
      ]),
      s: suite('m:mois', 'm:indice', 'horizon'),
    };
  },
  'm:mois': (f) => ({
    t: aLaLigne([
      'Évolution du cours de tes actions :',
      ...f.positions
        .slice(0, 10)
        .map(
          (p) =>
            `- **${p.nom}** : ${pourcentSigne(p.un_mois_pct)} sur un mois, ${pourcentSigne(p.un_an_pct)} sur un an`,
        ),
      'Une action qui a beaucoup monté peut continuer ou retomber : le passé ne suffit pas pour choisir.',
    ]),
    s: suite('m:meilleure', 'm:pire', 'moment'),
  }),
  async 'm:scenario'(f, w, q, c) {
    const lu = lirePourcent(q),
      x = (lu ?? 20) * (estHausse(q) ? 1 : -1),
      p = positionDe(f, c, w);
    if (c && !p)
      return {
        t: `${dansMarche(c[0], () => societes[indexSociete[c[1]]].n)} n’est pas dans ce portefeuille : son cours ne changerait rien.`,
        s: suite('m:essai', 'm:scenario'),
      };
    const r = await CALCULS.scenario(
      w,
      p ? { actions: [{ societe: p.nom, pct: x }] } : { toutes_pct: x },
    );
    return {
      t: aLaLigne([
        `Si ${p ? `**${p.nom}**` : '**toutes tes actions**'} ${x < 0 ? 'perdai' : 'gagnai'}${p ? '' : 'en'}t ${pourcent(Math.abs(x))} : **${signe(r.effet_total)} ${r.devise}** (${pourcentSigne(r.effet_pct)}).`,
        `Ton portefeuille vaudrait ${formatEntier(r.nouvelle_valeur)} ${r.devise}.`,
        x < 0 &&
          !p &&
          x > -100 &&
          `Pour revenir au départ, il faudrait ensuite une hausse de ${pourcent((1 / (1 + x / 100) - 1) * 100)}.`,
        lu === null &&
          'Tu n’as pas donné de chiffre, j’ai pris 20 %. Tu peux écrire « et si tout perdait 35 % ? ».',
        'C’est un calcul, pas une prévision.',
      ]),
      s: suite('drawdown', 'krach', 'm:risque'),
    };
  },
  async 'm:essai'(f, w, q, c) {
    if (c && w === 'simu' && c[0] !== marcheActif)
      return {
        t: 'Ta simulation est sur l’autre bourse. Change de bourse en haut de l’écran, puis repose ta question.',
        s: suite('m:aide'),
      };
    const lu = lireQuantite(q),
      // La simulation n'accepte que des actions entières
      n = w === 'simu' ? Math.floor(lu) : lu;
    if (!c || !n)
      return {
        t: 'Je peux montrer l’effet d’un achat ou d’une vente, sans rien enregistrer. Écris le nombre et la société, par exemple :\n- « Et si j’achetais 10 Pharma Oasis ? »\n- « Et si je vendais 3 Banque Argane ? »',
        s: suite('taille', 'm:diversification'),
      };
    const nom = dansMarche(c[0], () => societes[indexSociete[c[1]]].n),
      vente = /vend|vente/.test(sansAccents(q)),
      r = await CALCULS.essai(w, [
        { sens: vente ? 'vente' : 'achat', marche: c[0], code: c[1], quantite: n },
      ]),
      a = r.avant,
      b = r.apres,
      v = (z) =>
        z.risque.var_95_un_jour
          ? `${formatEntier(z.risque.var_95_un_jour)} ${r.devise}`
          : 'non mesurée';
    return {
      t: aLaLigne([
        `**${vente ? 'Vendre' : 'Acheter'} ${virgule(n, 4)} ${nom}** (essai, rien n’est enregistré) :`,
        `- ${vente ? 'Tu recevrais' : 'Tu dépenserais'} environ ${formatEntier(Math.abs(r.argent_recu_ou_depense))} ${r.devise}, dont ${formatEntier(r.frais_estimes)} de frais.`,
        `- Poids de ${nom} : ${pourcent(a.poids_pct[nom] || 0)} → **${pourcent(b.poids_pct[nom] || 0)}**`,
        `- VaR sur un jour : ${v(a)} → **${v(b)}**`,
        a.risque.volatilite_annuelle_pct &&
          b.risque.volatilite_annuelle_pct &&
          `- Volatilité : ${pourcent(a.risque.volatilite_annuelle_pct)} → **${pourcent(b.risque.volatilite_annuelle_pct)}**`,
        (b.poids_pct[nom] || 0) > 20 &&
          `**Attention :** ${nom} dépasserait 20 % de ton portefeuille.`,
      ]),
      s: suite('taille', 'plan', 'm:diversification'),
    };
  },
  async 'm:societe'(f, w, q, c) {
    if (!c)
      return {
        t: 'De quelle société veux-tu parler ? Écris son nom, par exemple « Parle-moi de Pharma Oasis ».',
        s: suite('fondamentale', 'm:mois'),
      };
    const x = CALCULS.societe(c),
      p = positionDe(f, c, w),
      place = ((x.cours - x.plus_bas_1an) / (x.plus_haut_1an - x.plus_bas_1an)) * 100;
    return {
      t: aLaLigne([
        `**${x.nom}** (${x.secteur}, ${x.bourse}) : **${formatDecimal(x.cours)} ${x.devise}** au ${formatDate(x.date)}`,
        `- Un mois : ${pourcentSigne(x.un_mois_pct)} · six mois : ${pourcentSigne(x.six_mois_pct)} · un an : ${pourcentSigne(x.un_an_pct)}`,
        `- Sur un an, entre ${formatDecimal(x.plus_bas_1an)} et ${formatDecimal(x.plus_haut_1an)}. Le cours est ${place > 80 ? 'proche du plus haut' : place < 20 ? 'proche du plus bas' : 'entre les deux'}.`,
        x.volatilite_annuelle_pct && `- Volatilité : ${pourcent(x.volatilite_annuelle_pct)} par an`,
        x.rendement_dividende_pct > 0 &&
          `- Rendement du dividende : ${pourcent(x.rendement_dividende_pct, 2)}`,
        p
          ? `**Chez toi :** ${virgule(p.quantite, 2)} actions, ${pourcent(p.poids_pct)} du portefeuille, ${signe(p.gain)} ${f.devise} (${pourcentSigne(p.gain_pct)}).`
          : 'Tu n’en as pas dans ce portefeuille.',
        'Il manque les bénéfices et les dettes : l’app ne les a pas. Lis les comptes officiels avant de décider.',
      ]),
      s: suite('fondamentale', 'per', p ? 'm:vendre' : 'm:acheter'),
    };
  },
  'm:operations': (f) => ({
    t: aLaLigne([
      `Tu as ${pluriel(f.operations.length, 'opération')}${f.operations.length === 50 ? ' ou plus' : ''}. Les dernières :`,
      ...f.operations
        .slice(-6)
        .reverse()
        .map(
          (x) =>
            '- ' +
            x
              .replace(/^(\d{4}-\d\d-\d\d)/, (d) => formatDate(d))
              .replace(/(\d)\.(\d)/g, '$1,$2')
              .replace(/ ; raison écrite : /, ', '),
        ),
    ]),
    s: suite('m:journal', 'm:frais', 'm:gain'),
  }),
  'm:prix'(f, w, q, c) {
    const p = positionDe(f, c, w),
      l = p ? [p] : f.positions.slice(0, 8);
    return {
      t: aLaLigne([
        'Ton prix de revient moyen, frais d’achat compris :',
        ...l.map((x) => {
          const taux = x.bourse === 'USA' ? 0.0025 : 0.0099,
            d =
              f.positions.some((y) => y.bourse !== l[0].bourse) || f.devise !== 'DH'
                ? ' ' + f.devise
                : '';
          return `- **${x.nom}** : ${formatDecimal(x.prix_achat_moyen_frais_compris)}${d}, cours ${formatDecimal(x.cours)}. Pour ne rien perdre en vendant, il faut environ ${formatDecimal(x.prix_achat_moyen_frais_compris / (1 - taux))}.`;
        }),
        'Ce prix est utile pour mesurer ton gain, mais le marché ne le connaît pas : il ne doit pas décider seul d’une vente.',
      ]),
      s: suite('coutmoyen', 'moyenne', 'biais'),
    };
  },
  'm:journal'(f, w) {
    const n = w === 'reel' ? operations.filter((o) => o.n) : [];
    if (!n.length)
      return {
        t: 'Ton journal est vide. Quand tu ajoutes une opération, réponds à « Pourquoi ? » en une phrase. Dans six mois, tu sauras si tu as eu raison **pour les bonnes raisons**.',
        s: suite('journal', 'plan'),
      };
    return {
      t: aLaLigne([
        `Tu as écrit ${pluriel(n.length, 'raison')} pour ${pluriel(operations.length, 'opération')} :`,
        ...n.slice(-6).map((o) => {
          const m = marcheDe(o),
            p = f.positions.find((x) => x.t === cleTitre(m, o.t));
          return `- **${dansMarche(m, () => societes[indexSociete[o.t]]?.n || o.t)}** (${formatDate(o.d)}) : « ${o.n} » ${p ? `Depuis, ta position est à ${pourcentSigne(p.gain_pct)}.` : 'Tu n’en as plus.'}`;
        }),
        '**Pour chaque ligne, deux questions :** est-ce que cette raison est toujours vraie ? Et aurais-tu pu la vérifier avant d’acheter ?',
        'Une bonne raison peut mal finir, et une mauvaise raison bien finir par chance.',
      ]),
      s: suite('biais', 'plan', 'm:ameliorer'),
    };
  },
  'm:ameliorer'(f) {
    const a = conseilsPour(f);
    if (!a.length)
      return {
        t: 'Je ne vois pas de fragilité évidente dans tes chiffres. Le plus utile maintenant : écrire tes règles (poids maximum, condition de vente) et t’y tenir.',
        s: suite('plan', 'reequilibrer', 'm:risque'),
      };
    return {
      t: aLaLigne([
        a.length > 1
          ? `Voici ce qui fragilise le plus ton portefeuille, dans l’ordre :`
          : 'Un point ressort :',
        ...a.slice(0, 3).map((x, i) => `${i + 1}. **${x.constat}** ${x.pourquoi} ${x.pistes}`),
        'Commence par un seul point. Ce sont des pistes de méthode : la décision est à toi.',
      ]),
      s: a.slice(0, 3).map((x) => suite(x.lecon)[0]),
    };
  },
  async 'm:acheter'(f, w, q, c) {
    const regles =
      '**Avant d’acheter, vérifie cinq choses :**\n1. Tu sais expliquer comment la société gagne de l’argent.\n2. Son prix est raisonnable face à ses bénéfices (PER).\n3. Ses dettes sont supportables.\n4. Tu as fixé le montant et ce qui te ferait vendre.\n5. Tu n’as pas besoin de cet argent avant plusieurs années.';
    if (!c) {
      const s = f ? Object.keys(f.secteurs_pct) : [];
      return {
        t: aLaLigne([
          'Je ne choisis pas d’action à ta place : personne ne sait laquelle va monter, et je ne connais pas ta situation.',
          s.length &&
            `Ce que je vois chez toi : tu es présent dans ${s.slice(0, 4).join(', ')}. Un secteur absent diversifie plus qu’une action de plus dans le même.`,
          regles,
          'Donne-moi un nom et je te montre ce qui plaide pour et contre.',
        ]),
        s: suite('fondamentale', 'per', 'etf'),
      };
    }
    const x = CALCULS.societe(c),
      p = positionDe(f, c, w),
      secteur = f?.secteurs_pct[x.secteur] || 0,
      pour = [],
      contre = [],
      vol = f?.risque.volatilite_annuelle_pct;
    if (f && !secteur) pour.push(`Tu n’as rien en ${x.secteur} : cela diversifierait.`);
    if (x.rendement_dividende_pct > 3)
      pour.push(
        `Son dividende rapporte ${pourcent(x.rendement_dividende_pct)} brut, s’il est maintenu.`,
      );
    if (vol && x.volatilite_annuelle_pct < vol + 5)
      pour.push(
        `Elle ne bouge pas beaucoup plus que ton portefeuille (${pourcent(x.volatilite_annuelle_pct)} par an).`,
      );
    if (x.un_an_pct < -10) {
      pour.push(`Elle a perdu ${pourcent(-x.un_an_pct)} en un an : peut-être une occasion…`);
      contre.push('… ou le signe que ses affaires vont mal. Il faut savoir pourquoi.');
    }
    if (x.un_an_pct > 25)
      contre.push(
        `Elle a déjà pris ${pourcent(x.un_an_pct)} en un an : vérifie que tu n’achètes pas seulement parce que ça monte.`,
      );
    if (secteur > 25) contre.push(`Tu as déjà ${pourcent(secteur)} en ${x.secteur}.`);
    if (p?.poids_pct > 15)
      contre.push(`Elle pèse déjà ${pourcent(p.poids_pct)} de ton portefeuille.`);
    if (x.volatilite_annuelle_pct > 30)
      contre.push(`Elle est agitée : ${pourcent(x.volatilite_annuelle_pct)} de volatilité.`);
    contre.push('L’app ne connaît ni ses bénéfices, ni ses dettes, ni l’actualité.');
    return {
      t: aLaLigne([
        `Je ne tranche pas pour toi, mais voici les faits sur **${x.nom}** (${formatDecimal(x.cours)} ${x.devise} au ${formatDate(x.date)}).`,
        pour.length && '**Ce qui peut plaider pour :**',
        ...pour.map((y) => '- ' + y),
        '**Ce qui doit te freiner :**',
        ...contre.map((y) => '- ' + y),
        regles,
      ]),
      s: suite('taille', 'per', 'plan'),
    };
  },
  'm:vendre'(f, w, q, c) {
    const p =
      positionDe(f, c, w) ||
      (c ? null : f.positions.find((x) => sansAccents(q).includes(sansAccents(x.nom))));
    if (c && !p)
      return {
        t: 'Tu n’as pas cette action dans ce portefeuille.',
        s: suite('m:societe', 'm:operations'),
      };
    const note =
        p &&
        w === 'reel' &&
        operations.filter((o) => o.n && cleTitre(marcheDe(o), o.t) === p.t).at(-1)?.n,
      garder = [],
      vendre = [];
    if (p) {
      if (p.poids_pct > 20)
        vendre.push(
          `Elle pèse ${pourcent(p.poids_pct)} : en vendre une partie réduirait ta dépendance.`,
        );
      if (p.gain_pct < -15)
        vendre.push(
          `Elle est à ${pourcent(p.gain_pct)}. Si ta raison d’achat n’est plus vraie, attendre ne la rendra pas vraie.`,
        );
      if (p.gain_pct > 30)
        vendre.push(`Tu gagnes ${pourcent(p.gain_pct)} : en vendre une partie sécurise un gain.`);
      if (p.gain_pct < 0)
        garder.push(
          'Si la société va bien et que seul le cours a baissé, vendre figerait la perte.',
        );
      if (p.gain_pct > 0) garder.push('Vendre trop tôt ses gagnantes est une erreur fréquente.');
      garder.push('Vendre coûte des frais, et parfois un impôt.');
    }
    return {
      t: aLaLigne([
        p
          ? `**${p.nom}** : ${signe(p.gain)} ${f.devise} (${pourcentSigne(p.gain_pct)}), ${pourcent(p.poids_pct)} de ton portefeuille.`
          : 'Je ne décide pas à ta place, mais je peux t’aider à réfléchir. Donne-moi un nom pour voir les chiffres.',
        note && `Ta raison d’achat : « ${note} ». Est-elle toujours vraie ?`,
        vendre.length && '**Pour vendre, au moins en partie :**',
        ...vendre.map((y) => '- ' + y),
        garder.length && '**Pour garder :**',
        ...garder.map((y) => '- ' + y),
        '**Trois bonnes raisons de vendre :** ta raison d’achat a disparu, la position est devenue trop lourde, ou tu as besoin de l’argent. « Le cours a baissé » seul n’en est pas une, « il a monté » non plus.',
        '**Le test :** si tu n’avais pas cette action, l’achèterais-tu aujourd’hui à ce prix ?',
      ]),
      s: suite('stop', 'biais', p?.gain_pct < 0 ? 'moyenne' : 'reequilibrer'),
    };
  },
  'm:prevision'(f, w, q, c) {
    const x = c && CALCULS.societe(c),
      vol = x ? x.volatilite_annuelle_pct : f?.risque.volatilite_annuelle_pct;
    return {
      t: aLaLigne([
        'Personne ne le sait, et je préfère te le dire : ni moi, ni les experts, ni les graphiques.',
        vol &&
          `Ce que l’historique permet de dire : ${x ? x.nom : 'ton portefeuille'} a une volatilité de ${pourcent(vol)} par an. Un écart de cette taille sur un an, **vers le haut comme vers le bas**, n’aurait donc rien d’étonnant.`,
        '**Plus utile que prévoir :** décider maintenant de ce que tu feras si ça baisse de 20 %, et si ça monte de 20 %.',
      ]),
      s: suite('m:scenario', 'moment', 'plan'),
    };
  },
  'm:actualite': () => ({
    t: 'Je n’ai pas accès à l’actualité : je fonctionne sans internet, avec les cours enregistrés dans l’app.\nPour savoir pourquoi une action a bougé, regarde d’abord les sources officielles : le site de l’AMMC, celui de la Bourse et celui de la société. Souvent, il n’y a pas de raison claire, et la presse en invente une après coup.',
    s: suite('prospectus', 'm:mois', 'volatilite'),
  }),
  'm:stress': () => ({
    t: 'Je suis désolé, voir son argent baisser est vraiment dur. Respire : **rien ne t’oblige à décider aujourd’hui**.\n- Évite d’acheter ou de vendre tant que tu es sous le coup de l’émotion. Attends au moins une nuit.\n- N’essaie pas de te « refaire » avec une mise plus grosse.\n- Si tu as besoin de cet argent pour vivre, ou si c’est de l’argent emprunté, parles-en vite à quelqu’un de confiance ou à ta banque.\nSi ça pèse sur ton sommeil ou ton moral, ne reste pas seul avec ça : un proche ou un médecin peut t’aider. Aucun placement ne vaut ta santé.',
    s: suite('krach', 'securite', 'biais'),
  }),
  'm:emprunt': () => ({
    t: '**C’est très risqué, et je te le déconseille.**\n- Le crédit se rembourse à date fixe, même si tes actions ont perdu 40 %.\n- Un besoin d’argent t’obligerait à vendre au pire moment.\n- L’argent du loyer, des études ou d’un proche n’est pas fait pour la bourse.\n**Règle simple :** n’investis que l’argent dont tu n’auras pas besoin avant plusieurs années, après avoir mis de côté 3 à 6 mois de dépenses.\nSi tu as déjà des dettes difficiles à rembourser, parles-en à ta banque avant d’investir.',
    s: suite('securite', 'levier', 'horizon'),
  }),
  'm:apprendre': () => ({
    t: `Je connais **${LECONS.length} leçons**. Voici un bon ordre pour débuter :\n${PARCOURS.map(([n, l], i) => `${i + 1}. **${n} :** ${l.map((k) => LECON_PAR_CLE[k][1].replace(/^(L’|Le |La |Les |Un |Une )/, (x) => x.toLowerCase())).join(', ')}`).join('\n')}\nClique sur une leçon, ou pose ta question. Pour t’entraîner sans risque, utilise la **Simulation**.`,
    s: suite('securite', 'action', 'diversification', 'fondamentale'),
  }),
  'm:aide': () => ({
    t: 'Je peux :\n- **analyser ton portefeuille :** gain, risque, secteurs, frais, comparaison avec l’indice ;\n- **calculer :** « et si tout perdait 20 % ? », « et si j’achetais 10 Pharma Oasis ? » ;\n- **t’expliquer** la bourse : PER, VaR, stop-loss, diversification… ;\n- **t’aider à réfléchir** avant un achat ou une vente, sans décider à ta place.\nJe ne connais pas l’actualité et je ne prédis pas les cours.',
    s: suite('m:bilan', 'm:ameliorer', 'm:apprendre'),
  }),
  'm:qui': () => ({
    t: `Je suis un **petit modèle entraîné pour cette app**, pas une personne ni une grande IA.\n- Je reconnais le sujet de ta question parmi une centaine, puis l’app répond avec tes chiffres et des leçons écrites à l’avance.\n- Je peux donc mal te comprendre, mais je n’invente pas de chiffres.\n- **Tes données restent sur ton appareil :** rien n’est envoyé.`,
    s: suite('m:aide', 'm:apprendre'),
  }),
  'm:salut': () => ({
    t: 'Salut ! Je peux regarder ton portefeuille avec toi, ou t’expliquer une notion de bourse. Par quoi on commence ?',
    s: suite('m:bilan', 'm:ameliorer', 'm:apprendre'),
  }),
  'm:merci': () => ({ t: 'Avec plaisir ! On continue ?', s: suite('m:ameliorer', 'm:apprendre') }),
  'm:hors': () => ({
    t: 'Là, je ne peux pas t’aider : je ne connais que la bourse et ton portefeuille. Je n’analyse pas non plus les cryptomonnaies ni l’immobilier.',
    s: suite('m:aide', 'm:bilan', 'm:apprendre'),
  }),
};
const SANS_CHIFFRES = new Set([
  'm:actualite',
  'm:stress',
  'm:emprunt',
  'm:apprendre',
  'm:aide',
  'm:qui',
  'm:salut',
  'm:merci',
  'm:hors',
  'm:acheter',
  'm:prevision',
]);

function classement(f, sens) {
  const p = [...f.positions]
    .filter((x) => x.gain * sens > 0)
    .sort((a, b) => (b.gain - a.gain) * sens);
  if (!p.length)
    return sens > 0
      ? {
          t: 'Aucune de tes positions n’est en gain pour le moment.',
          s: suite('m:pire', 'horizon', 'm:ameliorer'),
        }
      : {
          t: 'Bonne nouvelle : aucune de tes positions n’est en perte.',
          s: suite('m:meilleure', 'reequilibrer'),
        };
  return {
    t: aLaLigne([
      `${sens > 0 ? 'Ta meilleure position' : 'Ta plus grosse perte'} : **${p[0].nom}**, ${signe(p[0].gain)} ${f.devise} (${pourcentSigne(p[0].gain_pct)}).`,
      ...p
        .slice(1, 5)
        .map((x) => `- ${x.nom} : ${signe(x.gain)} ${f.devise} (${pourcentSigne(x.gain_pct)})`),
      sens > 0
        ? `Elle pèse ${pourcent(p[0].poids_pct)} de ton portefeuille. Une gagnante peut devenir trop lourde sans qu’on s’en rende compte.`
        : '**La bonne question** n’est pas « quand vais-je revenir à zéro ? », mais « est-ce que je l’achèterais aujourd’hui ? ».',
    ]),
    s:
      sens > 0
        ? suite('reequilibrer', 'm:pire', 'm:vendre')
        : suite('biais', 'moyenne', 'm:vendre'),
  };
}
// Compare les chiffres à quelques repères courants, du plus fragile au moins fragile
function conseilsPour(f) {
  const l = [],
    p = f.positions,
    a = p[0],
    s = Object.entries(f.secteurs_pct)[0],
    ajouter = (gravite, lecon, constat, pourquoi, pistes) =>
      l.push({ gravite, lecon, constat, pourquoi, pistes });
  if (!a) return l;
  if (a.poids_pct > 20)
    ajouter(
      a.poids_pct / 20,
      'taille',
      `${a.nom} pèse ${pourcent(a.poids_pct)}.`,
      `Une chute de 30 % de cette seule action te coûterait ${formatEntier(a.valeur * 0.3)} ${f.devise}.`,
      'Pistes : ne plus en racheter et mettre tes prochains versements ailleurs (gratuit, mais lent), ou en vendre une partie (rapide, mais avec des frais). Tu peux aussi l’assumer, si c’est un choix.',
    );
  if (p.length < 8)
    ajouter(
      1 + (8 - p.length) / 6,
      'diversification',
      `Tu n’as que ${pluriel(p.length, 'société')}.`,
      'Une seule mauvaise nouvelle peut effacer plusieurs mois de gains.',
      'Piste : ajouter peu à peu des sociétés de secteurs différents, ou un fonds indiciel. Le prix à payer : plus de lignes à suivre.',
    );
  if (s && s[1] > 40 && p.length > 2)
    ajouter(
      s[1] / 40,
      'cycle',
      `${s[0]} représente ${pourcent(s[1])} de ton argent.`,
      'Les sociétés d’un même secteur baissent souvent en même temps.',
      'Piste : choisir ta prochaine société dans un autre secteur.',
    );
  const perdantes = p.filter((x) => x.gain_pct < -20);
  if (perdantes.length)
    ajouter(
      1.2 + -perdantes[0].gain_pct / 100,
      'biais',
      `${perdantes
        .map((x) => `${x.nom} est à ${pourcent(x.gain_pct)}`)
        .slice(0, 2)
        .join(', ')}.`,
      'On garde souvent une perte par espoir plutôt que par conviction.',
      'Piste : relis ta raison d’achat. Si elle ne tient plus, le prix payé ne doit pas te retenir. Si elle tient, la baisse seule n’est pas une raison de vendre.',
    );
  if (f.total_achete && f.frais / (f.total_achete + f.total_vendu) > 0.012)
    ajouter(
      1.1,
      'frais',
      `Tes frais prennent ${pourcent((f.frais / (f.total_achete + f.total_vendu)) * 100, 2)} de chaque somme échangée.`,
      'C’est la seule perte certaine.',
      'Piste : moins d’ordres, plus gros, et comparer les tarifs.',
    );
  if (f.risque.volatilite_annuelle_pct > 25)
    ajouter(
      f.risque.volatilite_annuelle_pct / 25,
      'volatilite',
      `Ton portefeuille est agité : ${pourcent(f.risque.volatilite_annuelle_pct)} de volatilité.`,
      'De fortes variations poussent à vendre au mauvais moment.',
      'Piste : donner plus de place à des actions calmes ou à des liquidités, quitte à monter moins vite.',
    );
  if (
    f.meme_argent_dans_l_indice &&
    f.gain_total < f.meme_argent_dans_l_indice.gain &&
    f.total_achete
  )
    ajouter(
      0.8 + Math.min(1, (f.meme_argent_dans_l_indice.gain - f.gain_total) / f.total_achete),
      'etf',
      `Tu es derrière l’indice de ${formatEntier(f.meme_argent_dans_l_indice.gain - f.gain_total)} ${f.devise}.`,
      'Sur une courte période, cela peut être de la malchance.',
      'Piste : placer une partie de l’argent dans un fonds indiciel, et garder tes choix pour le reste.',
    );
  if (f.operations?.length > 2 && f.gain_en_cours !== undefined) {
    const notes = operations.filter((o) => o.n).length;
    if (notes < operations.length / 2)
      ajouter(
        0.7,
        'journal',
        `Seulement ${notes} de tes ${operations.length} opérations ont une raison écrite.`,
        'Sans trace, impossible de savoir si tu as eu raison ou de la chance.',
        'Piste : complète « Pourquoi ? » pour tes prochains achats.',
      );
  }
  return l.sort((x, y) => y.gravite - x.gravite);
}

// ---------- Les leçons, avec un exemple tiré de ses chiffres ----------
const CHEZ_TOI = {
  volatilite: (f) =>
    f.risque.volatilite_annuelle_pct &&
    `ta volatilité est de ${pourcent(f.risque.volatilite_annuelle_pct)} par an.`,
  var: (f) =>
    f.risque.var_95_un_jour &&
    `ta VaR à 95 % sur un jour est de ${formatEntier(f.risque.var_95_un_jour)} ${f.devise}, soit ${pourcent((f.risque.var_95_un_jour / f.valeur) * 100)} du portefeuille.`,
  es: (f) =>
    f.risque.expected_shortfall_95_un_jour &&
    `pendant les 5 % pires séances, ta perte moyenne est de ${formatEntier(f.risque.expected_shortfall_95_un_jour)} ${f.devise}, contre une VaR de ${formatEntier(f.risque.var_95_un_jour)} ${f.devise}.`,
  drawdown: (f) =>
    f.pire_baisse_pct !== undefined && `ta pire baisse a été de ${pourcent(f.pire_baisse_pct)}.`,
  diversification: (f) =>
    `tu as ${pluriel(f.nombre_de_societes, 'société')}, et la première pèse ${pourcent(f.positions[0].poids_pct)}.`,
  taille: (f) =>
    `ta plus grosse position est ${f.positions[0].nom}, avec ${pourcent(f.positions[0].poids_pct)}.`,
  cycle: (f) => {
    const s = Object.entries(f.secteurs_pct)[0];
    return `ton premier secteur est ${s[0]}, avec ${pourcent(s[1])}.`;
  },
  frais: (f) => `tu as payé ${formatEntier(f.frais)} ${f.devise} de frais jusqu’ici.`,
  dividende: (f) => `tu as reçu ${formatEntier(f.dividendes_nets)} ${f.devise} de dividendes nets.`,
  indice: (f) =>
    f.meme_argent_dans_l_indice &&
    `tu as gagné ${signe(f.gain_total)} ${f.devise}, contre ${signe(f.meme_argent_dans_l_indice.gain)} pour le même argent dans l’indice.`,
  alpha: (f) =>
    f.meme_argent_dans_l_indice &&
    `ton écart avec l’indice est de ${signe(f.gain_total - f.meme_argent_dans_l_indice.gain)} ${f.devise}. Une partie peut venir de la chance.`,
  realise: (f) =>
    f.gain_en_cours !== undefined &&
    `${signe(f.gain_en_cours)} ${f.devise} en cours et ${signe(f.gain_deja_encaisse)} ${f.devise} réalisés.`,
  coutmoyen: (f) =>
    `${f.positions[0].nom} te revient à ${formatDecimal(f.positions[0].prix_achat_moyen_frais_compris)}, et cote ${formatDecimal(f.positions[0].cours)}.`,
  journal: () =>
    operations.length &&
    `${operations.filter((o) => o.n).length} de tes ${operations.length} opérations ont une raison écrite.`,
};
function repondreLecon(cle, f) {
  const [, titre, , texte, liens] = LECON_PAR_CLE[cle],
    moi = f?.positions.length && CHEZ_TOI[cle]?.(f);
  return {
    t: aLaLigne([`**${titre}**`, texte, moi && `**Chez toi :** ${moi}`]),
    s: suite(...liens),
  };
}

// ---------- De la question à la réponse ----------
let modeleAssistant = null;
const chargerModele = () =>
  (modeleAssistant ??= lireFichier('modele.json')
    .then((t) => lireModele(JSON.parse(t)))
    .catch((e) => {
      modeleAssistant = null;
      throw e;
    }));
const SEUIL_SUR = 0.4,
  SEUIL_REPONSE = 0.15;
// Une personne en détresse passe avant tout le reste, et sans passer par le modèle
// Mieux vaut répondre une fois de trop que d'ignorer quelqu'un : les tournures sont volontairement larges
const DETRESSE = new RegExp(
  [
    'suicid|me tuer|en finir|me faire du mal',
    // « je veux mourir », « jveux mourir », « envie de mourir »
    '(?:veu[xt]?|voudrais|aimerais|envie?|vais|prefere|pense a) (?:\\S+ ){0,2}mourir',
    // « je veux plus vivre », « plus envie de vivre », mais pas « vivre de mes dividendes »
    '(?:veu[xt]?|envie?) (?:plus|pas) (?:de )?vivre(?! de )',
    '(?:plus|pas|aucune) (?:la |le |de |d.)?(?:envie?|force|gout|raison) de vivre(?! de )',
    'marre de (?:la vie|vivre)|(?:mieux|etre|serais) morte?s?\\b',
    'me pendre\\b|me noyer|me supprimer|me jeter (?:sous|d)|me foutre en l.air|les veines',
    'fin a (?:mes jours|ma vie)',
  ].join('|'),
);
// « C'est quoi le PER ? » : si la question se résume au nom d'une notion, pas besoin du modèle
const MOTS_VIDES = new Set(
  'c est quoi qu ce que veut dire explique expliquer moi definition definir le la les l un une d de du des en bourse svp a sert comment calculer calcule on ca'.split(
    ' ',
  ),
);
const noyau = (x) =>
  motsDe(x)
    .filter((m) => !MOTS_VIDES.has(m))
    .join(' ');
const leconDemandee = (q) => {
  const z = noyau(q);
  return z && LECONS.find(([, titre, noms]) => [titre, ...noms].some((n) => noyau(n) === z))?.[0];
};
async function repondre(q, w, f, sujetConnu) {
  if (DETRESSE.test(sansAccents(q)))
    return {
      t: 'Ce que tu écris compte bien plus que la bourse. Je suis un petit programme et je ne peux pas t’aider comme une personne.\n**Si tu penses à te faire du mal, appelle les secours maintenant** (le 15 au Maroc) ou va voir quelqu’un près de toi, tout de suite. Ne reste pas seul.\nL’argent perdu peut se rattraper. Toi, tu es irremplaçable.',
      s: [],
    };
  let sujet = sujetConnu,
    avis = '',
    autres = [];
  const c = await societeCitee(q);
  if (!sujet) {
    const lecon = leconDemandee(q),
      r = lecon
        ? [{ sujet: lecon, p: 1 }]
        : classer(masquerSocietes(q, nomsConnus()), await chargerModele());
    sujet = r[0].sujet;
    autres = r.slice(1, 3).map((x) => x.sujet);
    if (r[0].p < SEUIL_REPONSE)
      return {
        t: 'Je ne suis pas sûr de comprendre. Est-ce que tu voulais parler de ça ? Sinon, écris-le autrement, avec des mots simples.',
        s: suite(
          ...new Set(
            [sujet, ...autres, 'm:aide', 'm:bilan'].filter((x) => LIENS[x] || LECON_PAR_CLE[x]),
          ),
        ).slice(0, 4),
      };
    if (r[0].p < SEUIL_SUR)
      avis = '\nSi ce n’est pas ta question, regarde les propositions en dessous.';
    else autres = [];
  }
  let x;
  if (!sujet.startsWith('m:')) x = repondreLecon(sujet, f);
  else if (!f?.positions.length && !SANS_CHIFFRES.has(sujet))
    x = {
      t: f
        ? 'Tu n’as plus d’action dans ce portefeuille, donc je n’ai rien à calculer ici. Je peux quand même t’expliquer une notion.'
        : `Je n’ai pas encore de chiffres à regarder. ${w === 'reel' ? 'Ajoute tes achats dans Portefeuille, ou clique sur « Voir un exemple ».' : 'Achète quelques actions dans la Simulation.'} En attendant, je peux t’apprendre les bases.`,
      s: suite('m:apprendre', 'm:aide'),
    };
  else
    try {
      x = await REPONSES[sujet](f?.positions.length ? f : null, w, q, c);
    } catch (e) {
      x = { t: e.message || 'Je n’ai pas réussi à faire ce calcul.', s: suite('m:aide') };
    }
  const s = [...suite(...autres.filter((y) => LIENS[y] || LECON_PAR_CLE[y])), ...x.s];
  return {
    t: x.t + avis,
    s: s.filter((y, i) => s.findIndex((z) => z[1] === y[1]) === i && y[1] !== sujet).slice(0, 4),
  };
}
