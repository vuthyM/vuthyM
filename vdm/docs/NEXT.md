# vdm: queue

Everything raised on 2026-12-19 is built (0.5.0): page-style editor (symbols hidden), Background picture, A/D tab keys, collapsing icon dock, read-only Wiki, DMAtlas at /dmatlas.

Known limits worth revisiting:
- Tables, code blocks, footnotes, raw HTML and nested quotes still edit as plain Markdown text (the page-style editor hands those blocks to the text box).
- Background pictures live in each browser (IndexedDB), so a new device needs them added again. A shared, server-side copy would fix that.
- Wiki is read-only by design; it follows the same vault as Notes.
