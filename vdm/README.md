# vdm

A smaller, calmer campaign notebook for game masters. Grows out of DM Forge; a separate app (Mac, Windows and web).

- `src/lib/blocks.js` the editor's model: notes as blocks, filing under headings (pure functions, unit tested)
- `src/lib/combatx.js` combat store with undo/redo, on top of DM Forge's combat rules
- `src/ui/` the interface (Preact), `styles.css` the glass look (proportions measured from the VVD study, own colours and art)
- `build.mjs` one HTML file: `node build.mjs` writes `dist/vdm.html`
- tests: `node --test test/*.test.mjs` (logic), `node test/editor-e2e.mjs` and `node test/combat-e2e.mjs` (browser, need `dist/vdm.html`)

Not yet: opening a real vault (folder / server), the Journal book, Workshop, Library, players' side view, DMAtlas maps, installers, hosted version.
Until vdm has its own copy, it imports DM Forge's note-reading and combat code from `../dmforge-v2/src/core`.
