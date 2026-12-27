// Petit serveur pour essayer l'app sur son ordinateur : npm start, puis http://localhost:8080

const http = require('http');
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..', 'docs');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

http
  .createServer((demande, reponse) => {
    const chemin = decodeURIComponent(new URL(demande.url, 'http://localhost').pathname);
    const fichier = path.join(RACINE, chemin.endsWith('/') ? chemin + 'index.html' : chemin);
    // Refuse tout chemin qui sortirait du dossier docs/
    if (!fichier.startsWith(RACINE + path.sep)) return reponse.writeHead(403).end();
    fs.readFile(fichier, (erreur, contenu) => {
      if (erreur) return reponse.writeHead(404).end('Introuvable');
      const type = TYPES[path.extname(fichier)] || 'text/plain; charset=utf-8';
      reponse.writeHead(200, { 'Content-Type': type }).end(contenu);
    });
  })
  .listen(8080, '127.0.0.1', () => console.log('App ouverte sur http://localhost:8080'));
