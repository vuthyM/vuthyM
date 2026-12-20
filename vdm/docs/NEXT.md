# vdm: queue

Everything raised on 2026-12-19 is built (0.5.0): page-style editor (symbols hidden), Background picture, left and right arrow keys for the tabs, collapsing icon dock, read-only Wiki, DMAtlas at /dmatlas.

Known limits worth revisiting:
- Tables edit as a grid, code blocks in a code box, footnotes and nested quotes as page lines (0.8.0). Raw HTML, a quote with a callout inside it, and tables with more cells in a row than the header still edit as plain Markdown text.
- Background pictures live in each browser (IndexedDB). On the server, tick Share when adding and they go on the shared shelf (`<data>/vdm-art/`) for every device. They are never committed: the repo is public and the art is copyrighted.
- Wiki is read-only by design; it follows the same vault as Notes.
