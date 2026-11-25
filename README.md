# Liens fichiers Google

Module Obsidian complémentaire de [Drive View](https://github.com/alex-sherman/obsidian-drive-view). Il affiche les Google Docs, Sheets, Slides, Forms et Drawings du dossier Drive dans l'explorateur d'Obsidian, et les ouvre dans Google au clic. Il ne lit ni ne modifie jamais leur contenu.

- `plugin/` : le module (`manifest.json`, `main.js`), à copier dans `.obsidian/plugins/google-files-links/`.
- `test/` : tests Node, lancés avec `npm test`.
- `reference/` : copie de `main.js` de Drive View 0.1.1, utilisée par les tests.
- `CLAUDE.md` : contexte et décisions du projet.

## Licences

`plugin/main.js` reprend la logique de construction de l'arborescence de Drive View. `reference/drive-view-0.1.1-main.js` est une copie de Drive View 0.1.1. Ces deux parties sont soumises à la licence MIT de Drive View, (c) 2026 Alex Sherman, reproduite dans `reference/LICENSE-drive-view`.
