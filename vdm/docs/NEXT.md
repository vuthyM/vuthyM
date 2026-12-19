# vdm: queued by the owner, not started (build when they say so)

Raised 2026-12-19, after the /dmforge address work. Do not start until the owner says "go".

1. **Hide the formatting symbols while editing.** In a block being edited, a callout shows `> [!quote] Read aloud` / `> hey son`.
   Wanted: never see the symbols, only that the formatting works. The file stays ordinary Markdown. Applies to every kind of formatting
   (callouts first; likely headings, lists, tick boxes, bold too). Needs a rich-text style editor instead of a plain textarea per block.
2. **Official artwork as the background** (blurred, behind the dot grid, same look as today's colour glow). Wizards of the Coast art is
   copyrighted: do not scrape it. Options to put to the owner: they supply images they have the right to use; or open-licensed / public-domain
   fantasy paintings (Wikimedia Commons, Met open access) in the same style. Owner could not find any and asked if it can be scraped: no, not into the repo
   (public repo = redistribution). Plan: a Background picture setting where the owner uploads any picture they like, kept privately on their own server/browser,
   plus a few open-licensed defaults shipped with the app. Never copy VVD's artwork. Keep scrolling smooth: bake the blur into
   the image ahead of time (no live CSS blur on a big layer; see the 2.73.1 scrolling fix).
3. **A and D move left and right between the bottom tabs** (W and S not wanted) (Home, Planner, Notes, Workshop, Library). Only when the cursor is not in a text box, and not
   clashing with existing keys (N = next turn in combat, Ctrl/Cmd+K).
4. **Bottom bar shrinks to icons when not in use**, and springs open (fast, snappy, like the iPhone's Dynamic Island) on mouse hover or when
   A or D is pressed (left and right only; W and S are not used). Own icon set. Respect reduced-motion. On touch screens, tap to open.
5. **Wiki view** (new mode): read-only, no editing at all. Everything is linked, so: a page per note with its properties as a side card,
   links and backlinks, contents, search, browse by kind (NPCs, places, factions...). DM-only secrets are hidden behind a spoiler warning. Click once to show the acknowledgement, click the acknowledgement to reveal. The acknowledgement counts for the whole page (one per page, not one per secret). Owner's answer, 2026-12-19.
6. **Still open from before:** DMAtlas at /dmatlas (waiting on the owner's choice: DM Forge proxy vs Tailscale path).
