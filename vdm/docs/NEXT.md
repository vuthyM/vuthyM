# vdm: queue

Everything raised on 2026-12-19 is built (0.5.0): page-style editor (symbols hidden), Background picture, left and right arrow keys for the tabs, collapsing icon dock, read-only Wiki, DMAtlas at /dmatlas.

Motion (0.9.0): all ten ideas are built behind one Effects setting on Home (Full / Subtle / Off; Off by default when the system asks for less motion). The code is `src/ui/fx.js` (embers, cursor light, lean, settle, hit effects), `effects.jsx` (the dialog), the bar highlight in `dock.jsx`, dice in `panels.jsx`, the turn marker and bars in `combat.jsx`, and the `motion` block at the end of `styles.css`. Test: `node test/fx-e2e.mjs`.

Known limits worth revisiting:
- Tables edit as a grid, code blocks in a code box, footnotes and nested quotes as page lines (0.8.0). Raw HTML, a quote with a callout inside it, and tables with more cells in a row than the header still edit as plain Markdown text.
- Background pictures live in each browser (IndexedDB). On the server, tick Share when adding and they go on the shared shelf (`<data>/vdm-art/`) for every device. They are never committed: the repo is public and the art is copyrighted.
- Wiki is read-only by design; it follows the same vault as Notes.
