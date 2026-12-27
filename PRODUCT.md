# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: an Australian Dungeon Master who runs D&D in person, on a MacBook in Brave, at a table with players across from them. Metric units only. They use DM Forge about equally in two situations: **at the table** (mid-session, glancing, one hand on the mouse, a few seconds at a time, under lamp light among dice, books and snacks) and **at the desk** (prepping before a session, tidying notes after). Their four players do not use it today.

The job, in order: prepare a session (read last time, line up scenes, secrets and encounters), run it (log lines, timer, dice, combat, "what did I promise?"), then wrap it up (tidy the log, close out, push).

## Product Purpose

DM Forge turns a DM's pile of campaign notes into a working instrument for a live game: what is ready, what is waiting on the DM, what is happening now, and what has been forgotten. It reads and writes plain Markdown notes (NPCs, players, locations, factions, plot threads, sessions, items, maps) so the campaign is never locked in. Success is the DM running a session without losing the thread or looking away from the table for long, and walking out with the notes already tidy.

## Positioning

A DM's own campaign, its own notes and the table's rhythm are the product, not a generic note app or a generic RPG toolbox. Unlike VTTs and wikis it is built around the DM's three-beat evening (prep, run, wrap up) and the question every DM asks mid-game: "what am I forgetting?". It runs on the DM's own server, over Tailscale, with an offline-capable app.

## Operating Context

- Runs as one HTML file served from the DM's mini PC (Docker, Python server, SQLite), reached at a private Tailscale address from a MacBook (Brave) and other devices; also usable as a local file with a Mac helper (folder mode).
- Notes are Markdown with front matter and wikilinks. The session note is the centre of a night: it holds the prep, the scenes (a task list with minute estimates), the "must happen" list, secrets and clues, the log and the recap.
- A live session uses: timer and scene pacing, dice, a quick log, a combat tracker (initiative, HP, conditions, death saves), a party view with an encounter budget, NPC and place look-ups, clocks and faction standing, a rules cheat sheet and an SRD monster/spell/item library.
- Used mostly on a laptop, sometimes on a tablet or phone; mostly in the evening, in lamp light.
- Nothing is changed in the vault until the DM presses Push (folder mode); on the server, edits are local until pushed, with every earlier version kept.
- Release path: the DM approves each release; the server installs from a GitHub branch within a minute and rolls back by itself if a build fails.

## Capabilities and Constraints

- Every existing feature must survive any redesign (see `dmforge-v2/README.md`, `dmforge-v2/src/core/changelog.js` and the knowledge snapshot for the full list): note lists and pages per type, quick switcher (Ctrl/Cmd+K), tabs and panes, favourites, session prep (templates, prep check, cast, prepared encounters), live session tools, combat, party and encounter budget, secrets and clues, clocks and standing, what-am-I-forgetting, maps with pins, DMAtlas import, generators, Workshop (one-shot ideas), Character Library and creator, Table mode, player-safe copies, undo/trash/version history, server page and backups, settings that follow the DM to any browser.
- Terminology to keep: Push, Close out, Prep / Run / Wrap up, Live, Must happen, Spotlight, Clocks and standing, Workshop, Party, Combat, Table mode, Campaign, Vault.
- Technical: Preact single-file build (`dmforge-v2/`, `node build.mjs`), no network assets at runtime (fonts and SRD data embedded), light and dark modes plus follow-system, works offline once cached, keyboard shortcuts documented in the app (`?`). A browser regression of about 60 suites must keep passing on any layout that ships.
- Two layouts exist today, **Classic** (sidebar, the default) and **Cockpit** (a mode bar along the top; opt-in); both stay available until the DM says to remove one.
- Open product decisions: whether Classic is eventually removed; whether Table mode becomes the soft floating-cards layout the DM scoped (picture shown, not built); a future player-facing V4 app (scoped, not started).

## Brand Commitments

- Name: DM Forge. Voice: plain and direct ("Push changes", "Close out"), no jargon.
- Binding, from the owner (2026-12-09): the Cockpit looks **generic and AI-generated** and lacks **originality and identity**; the replacement must not look like a template ("looks like a template" and "slower to use" are the stated dealbreakers) and may change everything except the features. The owner found the Cockpit's look cold and sterile.
- Metric units only. In-person play (no remote-table assumptions).

## Evidence on Hand

- A fully loaded practice campaign, **Ashfall** (16 NPCs, 4 players, 9 places, 5 factions, 7 plot threads, 6 sessions, a Bestiary, handouts, clocks), built into the app (`src/core/showcase.js`, `demo.js`); the DM's real campaign data lives on their server and is not in the repository.
- The existing app, in two layouts, and screenshots of the three rejected concept mock-ups and the Cockpit (kept as anti-reference, not as the look to refine).
- A written history of owner decisions and open work: the knowledge snapshot `DM-Forge-knowledge-snapshot.md` (kept in the private DMAtlas repository, folder `docs/`) and `dmforge-v2/UI-OVERHAUL-PLAN.md`.
- No photographs, brand artwork, logo or player-facing material exist; none should be invented as fact.

## Product Principles

1. **The table comes first.** Nothing may add clicks or glances to a mid-session action; what matters most right now is the largest and quietest thing on screen.
2. **The notes are the campaign.** Plain Markdown the DM owns; the app never hides, rewrites or loses them, and every change is visible before it is pushed.
3. **One question the DM always has:** "what's ready, what's waiting on me, what did I forget?" The product answers it before it is asked.
4. **Everything one step away, nothing shouting.** Rare tools stay out of the way; the frequent ones are where a hand already is.
5. **It should feel like it belongs to a DM's table and not to a software category**: an identity of its own, earned from the game and the evening it serves.

## Accessibility & Inclusion

Readable at arm's length in dim light (the table), light and dark modes, keyboard operable (Ctrl/Cmd+K and documented shortcuts), text contrast checked in tests (WCAG) for every colour pair that carries text, touch targets large enough for a finger on a tablet or phone. No other standard was named.
