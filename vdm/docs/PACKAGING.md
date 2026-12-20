# vdm: Mac and Windows apps

The app is one HTML file (`node build.mjs` writes `dist/vdm.html`). The desktop apps are that file inside an Electron window
(`desktop/`). Your notes stay in the folder you pick; vdm reads and writes ordinary Markdown files.

## Build an installer
- **Easiest:** push a tag like `vdm-v0.3.0`, or run the "vdm desktop" workflow by hand on GitHub (Actions tab). It builds on a Mac and a Windows
  machine and attaches the installers to the run (`.dmg`/`.zip` for Mac, `.exe`/`.zip` for Windows).
- **By hand on a Mac or PC:** `cd dmforge-v2 && npm ci`, then `cd ../vdm/desktop && npm install && npm run dist`.

## What is not done (needs you)
- **Signing.** Without it, macOS shows "cannot be opened because the developer cannot be verified" (right-click, Open works) and Windows shows
  SmartScreen. To fix:
  - Mac: an Apple Developer account (about US$99 a year). Add the certificate and an app-specific password as repository secrets
    (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) and turn on notarisation in `desktop/package.json`.
  - Windows: a code-signing certificate (an EV certificate avoids the SmartScreen warning at once). Add `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`.
- **Auto-update.** Not set up. The usual route is `electron-updater` with the signed releases on GitHub; it needs the signing above first.
- **Icon.** Done: `desktop/build/icon.icns`, `icon.ico` and `icon.png` are drawn from `pwa/icon.svg` (electron-builder picks them up by name). If the artwork changes, redraw them from the SVG.
- **Opening a folder in Electron** uses the Chromium folder picker. It is tested in a normal browser here; the first real run on a Mac and a PC
  should check that the folder is remembered after quitting and reopening.
