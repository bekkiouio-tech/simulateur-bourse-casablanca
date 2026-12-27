// Assemble l'app dans docs/ : les fichiers de src/js collés dans l'ordre, la page, le style et les données.
// Utilisation : npm run build

const fs = require('fs');
const path = require('path');

const ici = (...p) => path.join(__dirname, ...p);
const SORTIE = ici('docs');

fs.rmSync(SORTIE, { recursive: true, force: true });
fs.mkdirSync(SORTIE);

// Les fichiers partagent les mêmes variables : on les colle dans l'ordre de leur numéro, dans une seule fonction
const morceaux = fs
  .readdirSync(ici('src/js'))
  .filter((f) => f.endsWith('.js'))
  .sort()
  .map((f) => `// ===== ${f} =====\n${fs.readFileSync(ici('src/js', f), 'utf8')}`);
fs.writeFileSync(path.join(SORTIE, 'app.js'), `(() => {\n${morceaux.join('\n')}})();\n`);

for (const f of ['index.html', 'style.css']) fs.copyFileSync(ici('src', f), path.join(SORTIE, f));
fs.cpSync(ici('data'), SORTIE, { recursive: true });
fs.writeFileSync(path.join(SORTIE, '.nojekyll'), '');

console.log(`${morceaux.length} fichiers assemblés dans docs/`);
