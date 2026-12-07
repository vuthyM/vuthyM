# DM Forge UI overhaul: "Cockpit" (plan)

Owner choices: concept **A, Cockpit**; keep the existing colour schemes (Tide navy and rust by default, Fig, Olive, Classic; each light, dark, system); all use is from a laptop, so **laptop first, phone after** the desktop is done.
Branch: `ui-overhaul` (from 2.62.1, tag `pre-overhaul-2.62.1`). Nothing reaches the live server without the owner's say-so.

## 1. The promise: nothing breaks

1. **The notes are untouched.** No change to the vault format, the server, the database, sync, conflict handling, backups or preferences. The overhaul is the app's *shell and screens* only (`src/ui/*`, CSS). Server tests (111) and core tests (304) must stay green with no edits.
2. **Old and new side by side.** The new layout is built as a second shell behind one setting, `Layout: Classic | Cockpit`. Classic stays exactly as it is until the owner says to remove it.
3. **Instant undo that needs no deploy.** If the Cockpit misbehaves, flip the setting back to Classic (Settings, or `?layout=classic` in the address bar, which works even if a screen is broken). First release ships with Classic as the default, so nothing changes for anyone until they opt in.
4. **The regression suite is the net, run twice.** All ~60 browser suites run against Classic (must pass unchanged) *and* against Cockpit. The new controls keep the existing element ids (`#navCombat`, `#navParty`, `#navSettings`, `#pushBtn`, ...), so most existing tests exercise the new layout unchanged. A failure on Cockpit is either a missing feature (fix the app) or an intended layout change (update the test and record why in the log below). No test is deleted or skipped to get green.
5. **Feature inventory.** Section 3 lists every control in today's app and where it goes. Each row gets a check in a new `cockpit-parity` suite. Nothing is "dropped" without the owner approving that row.
6. **Staged release.** Build locally, run both passes, screenshot every screen in every palette and light/dark, then release with Classic as the default. Flip the default only after the owner has used it at a real session.

## 2. Backup and rollback (made before any change)

| What | Where | Gets back |
|---|---|---|
| Branch `backup/pre-overhaul-2.62.1` (and a local tag of the same name) -> f2c6024 | GitHub (the tag could not be pushed, so a branch holds it); never touched again | exact source of 2.62.1 |
| Live release `dmforge-release` @ d715a37 | GitHub, already deployed | the built 2.62.1 the server runs today |
| `git bundle` of every ref + source tarball + built `DM-Forge.html` + SHA256 list | session scratchpad (`backup-2.62.1/`) | whole repo offline (this container is temporary, so the GitHub backup branch is the durable copy) |
| Server data and `.env` | **on "water", not reachable from here** | Server page -> *Download backup* (zip and db) before the first release; Mac `pull-backup` already keeps copies; nightly backups already verified |

Rollback ladder, quickest first: (1) switch Layout to Classic; (2) *Hold updates* on the Server page, so a bad release is not installed; (3) `update.sh` already rolls back a build that fails its health check; (4) re-release the tag: `git checkout backup/pre-overhaul-2.62.1 && dmforge-v2/tools/release.sh` returns the server to 2.62.1 within a minute.

## 3. Where everything goes

**Top bar (always):** logo, campaign switcher (switch campaign, reload from vault, edit folder mapping), mode bar, search box (`/`) with Ctrl+K palette, back, forward, recent-notes menu, timer, dice, log, View menu (cheat sheet, snapshot, layout, table mode, light/dark/system), push button with count, offline chip, server-warning chip, "update ready" / "reload" / "preferences changed" bars, Menu (settings, history, version).

| Mode | Contains (today's destination) |
|---|---|
| **Today** | Overview: practice banner, tidy-ups strip, next-session hero, must-happen list, party strip, "What am I forgetting?" (waiting, quiet threads, unrevealed secrets, no spotlight) as one filterable list with the same actions |
| **Plan** | Sessions list, Plot threads, Secrets, Clocks; prep check, import last session, "move unrun encounters" |
| **Run** | the current session: Prep / Run / Wrap up, log lines, must happen, cast, details, wrap-up strips, Island, timer |
| **Fight** | Combat: round, turn, next/undo, roll for enemies, end combat, add party/monsters/custom, log, HP/temp HP/conditions/notes/reaction, show all details |
| **World** | NPCs, Locations, Factions, Items, Maps, custom categories, Other notes, "Add or remove categories", Party and Players |
| **Library** | Characters library, Monsters, Rules, Graph, Generate, Workshop (ideas), Claude tools (when on) |
| Everywhere | Favourites (pinned pages, drag to pin), tabs (appear once a second page is open), split layouts, Table mode, peek cards, context menus, dialogs, tour, sidebar auto-hide setting (becomes "Keep the mode bar visible"; the sidebar itself is Classic-only) |

Open questions on placement are flagged in section 7.

## 4. Build order (each step is its own local commit, tested before the next)

1. **Foundations.** `Layout` setting (Classic default; Cockpit only offered at 1024px and wider, narrower always uses Classic until the phone phase), `?layout=` override, Cockpit CSS scoped under one root class so Classic cannot be affected, shared pieces (cards, chips, buttons, stepper, dock). *Gate: full suite on Classic identical to today.*
2. **Shell.** Top bar, modes, hubs for Plan / World / Library, tabs, favourites, History/Settings access, bars and chips. *Gate: full suite on Cockpit; every id still reachable.*
3. **Today.** *Gate: overview56 + new parity checks.*
4. **Fight.** *Gate: combat2, combat55, enc48, moveenc54, e2e combat paths.*
5. **Run (session).** See the honesty note below. *Gate: session, prep40, slots61, story25, resume30.*
6. **Remaining screens** in this order: Party, Secrets, Clocks, Plot threads/Sessions list, World hubs and note pages, Monsters, Rules, Graph, Generate, Characters library, Workshop, Settings, Menu, History, dialogs, onboarding and tour. Each restyled in Cockpit tokens; layouts only where they help.
7. **Polish and audit.** Keyboard order and focus, contrast in all 4 palettes x light/dark, 1280x720 and 1024x700 laptop sizes, performance (the app must not feel slower), offline and hosted modes, service-worker cache bump.
8. **Release as opt-in**, owner tries it, fixes, then **default flip**, and later removal of Classic (only when the owner says).
9. **Phone phase** (afterwards): same modes with a bottom bar, built on the finished desktop.

## 5. Honesty note: the Run screen and "scenes"

A session is a free-form markdown note, not structured data, and it must stay that way (the vault is plain notes). The Run order on the left is *derived* from the note itself (its headings and numbered scenes, must-happen items, cast and places). Where a note has no clear scenes, Run shows the note whole instead of inventing a structure. Ticking a beat or scene writes the same markdown the app writes today. No new file format.

## 6. Test and review plan

- Existing: core, atlas, server unittest (unchanged); the chain of ~60 browser suites on Classic and on Cockpit.
- New: `cockpit-parity` (every row of section 3), `cockpit-layout` (switching Classic <-> Cockpit keeps your place, tabs, combat in progress and unsaved edits), `cockpit-shots` (screens x palettes x light/dark x 3 laptop sizes), hosted-mode and offline passes with Cockpit on.
- Each step ends with a short screenshot set for the owner before the next begins.

## 7. Decisions I am making unless you object

- Party lives in World and is also one click from Today's party strip and Run's side panel.
- Cockpit is laptop-width only for now (>= 1024px); smaller windows show Classic.
- Layout choice is a setting that is synced to the server like your other preferences, but narrow screens always fall back to Classic, so the phone is never stuck on an unfinished layout.
- Version numbers: 2.63.0 is the opt-in preview, later steps are minor versions, the default flip is its own release.

## 8. Feedback queue (from the owner's own use; nothing here is built yet)

Released as 2.63.0 (opt-in preview, Classic is still the default). Owner: "looks good".

- **Fight, empty state:** the first Combat screen (no fight yet, "Ready when you are" / Start combat) should be centred in the window, not tucked at the top left. Do this as part of step 4 (Fight).
- **Party button on the top bar:** pin Party to the top bar and keep it under World as well, with a setting to hide the pinned one. Not yet built.
- **Tab strip:** owner is fine with leaving it as it is for now.
- **Log, dice and timer:** go into the floating bar on Run as part of step 5 (as in the concept), keeping the small icons on the top bar.
- Waiting on more playthrough feedback before building steps 3 to 5.

### Feedback round 2 (queued, not built)

1. **Light/dark change looks instant.** Measured in both layouts: the colours do fade, over 0.3 seconds, the same in Classic and Cockpit (styles.css has said `--theme-ms:.3s` since 2.51.2, while a code comment in actions.js says the fade is 3 seconds). So the Cockpit did not change it, but 0.3s reads as instant. Ask the owner what they remember; if they want a visible fade, make it about 0.8 to 1 second (one number, `--theme-ms`, plus `THEME_MS` for the graph) and check the graph repaints through it.
2. **Table mode is not highlighted in the View menu; "Prep and two panes" stays ticked.** Table mode is an action (it sets the Prep layout and fills the three panes with the session, Party and NPCs), not a state, so the menu has nothing to tick. Same in Classic. Fix: treat it as on while the Prep layout is showing those three pages, tick "Table mode" and not the layout line, and untick it when any pane is changed.
3. **Run hides the second row.** Today, Run and Fight have no page row, so the bar changes height and the page jumps when you move between modes. Make the row always there, with the same height in every mode, and put something useful in it for Today, Run and Fight (for Run: Prep, Run, Wrap up and the other sessions; to be decided with the owner).

### Status after 2.65.0

Built and released or ready: the Cockpit shell (2.63.0), Today, Fight and Run plus the Party button, Table mode highlight, steady bar and slower theme fade (2.64.0), the phone, tablet and small-window layout, and the mode strip on the Character Library and Workshop (2.65.0).
Not redesigned (they already use the Cockpit's colours and sit inside its shell): the layouts of Party, Secrets, Clocks, Rules, Graph, Generate, Settings, History and the note pages.
Classic is still the default and is unchanged. Removing it is a separate decision for the owner.
