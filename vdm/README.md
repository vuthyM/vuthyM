# vdm

A smaller, calmer campaign notebook for game masters. Grows out of DM Forge; a separate app (Mac, Windows and web).

- `src/lib/blocks.js` the editor's model: notes as blocks, filing under headings (pure functions, unit tested)
- `src/lib/combatx.js` combat store with undo/redo, on top of DM Forge's combat rules
- `src/lib/rich.js`, `richdom.js`, `src/ui/rich.jsx` the page-style editor (formatting shown, symbols hidden; saved as plain Markdown; tables and code blocks fall back to the text box)
- `src/lib/background.js` Background picture (kept in the browser; the server's shared shelf lives in its data folder, `vdm-art/`), `src/ui/wiki.jsx` + `lib/spoilers.js` read-only Wiki, `ui/dock.jsx` + `icons.jsx` the icon dock and arrow keys
- `src/lib/tablelink.js` keeps the fight and the tokens on the DMAtlas maps in step (on a server only; the rules are in `dmforge-v2/src/core/tablelink.js`)
- `src/ui/maps.jsx` the Maps page: DMAtlas (a program of its own on the same server, `/dmatlas/`) shown in a frame; it says where it is and passes vdm's keys on
- `src/lib/mapnotes.js`, `src/lib/mapblock.js`, `src/ui/mapcard.jsx` notes for the rooms and pins of a map, and a map inside a note (a ```map block)
- `src/lib/clocks.js`, `levels.js`, `src/ui/{clocks,items,spells,levelup,older,server}.jsx` clocks and factions, magic items, spells, level up, earlier versions of a note, and version, updates and backups (server only)
- `src/ui/` the interface (Preact), `styles.css` the glass look (proportions measured from the VVD study, own colours and art)
- `build.mjs` one HTML file: `node build.mjs` writes `dist/vdm.html`
- tests: `node --test test/*.test.mjs` (logic), `node test/editor-e2e.mjs` and `node test/combat-e2e.mjs` (browser, need `dist/vdm.html`; also `bar-e2e` (the row at the top, at every width; `release.sh` runs it too), `fight-e2e` (the 2024 rules on the cards and one fight on two devices), `polish-e2e`, `rich-e2e`, `monkey-e2e`)

Done: page-style editor, Wiki, background picture, icon dock with arrow keys, opening a real vault (a folder, or a DM Forge server), editor, Planner, Combat, Workshop, Library, Secrets, Maps (pictures), players' side view, quick finder.
DMAtlas maps are the Maps page (on a server), by campaign, with the fight, party, creatures and session notes beside a map; rooms and pins lead to notes. One version number with the server and DMAtlas from 3.0.0. Not yet: the character builder (still on `/dmforge`), installers that are signed, accounts for hosting outside Tailscale (see docs/).
Until vdm has its own copy, it imports DM Forge's note-reading and combat code from `../dmforge-v2/src/core`.


Docs: `docs/COMBAT.md` (what combat counts, and the house rules), `docs/PACKAGING.md` (Mac and Windows apps), `docs/HOSTING.md` (the server, on and off Tailscale).
