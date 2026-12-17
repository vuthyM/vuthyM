# vdm: hosting it, inside and outside Tailscale

vdm talks to the same server DM Forge uses (`server/dmforge_hosted.py`: a SQLite database of your notes, one access token, lockout after wrong
tries, a change feed, refuses to overwrite a note that changed elsewhere).

## 1. On your tailnet (works today)
Serve vdm from the server instead of, or beside, DM Forge:

    python3 -I server/dmforge_hosted.py --data /srv/dmforge-data --bind 127.0.0.1 --port 8081 --name "My vault" --app vdm/dist/vdm.html

then put it behind Tailscale Serve (HTTPS) as DM Forge is now. You sign in with the access token once; vdm opens read-only until you turn editing on.
Both apps can share one data directory only if they are not writing at the same moment; the safe way is a second port with a copy, or just one
server with the app file swapped (`--app`). Ask before pointing two servers at one database.

## 2. Outside Tailscale (needs decisions)
The server today has **one shared token**, no accounts. That is fine on a private tailnet and is **not enough for the open internet**. Before it goes public:
- HTTPS in front (Caddy or a Cloudflare Tunnel; the server must see `X-Forwarded-Proto: https` so its cookie is marked Secure).
- Per-person accounts, not one token (a login with a password and a second factor), and a way to share a campaign with players read-only.
- Rate limiting and bot protection at the proxy; the built-in lockout is per token, not per person.
- Backups that are tested, and a plan for who holds the data (your notes would live on a machine you run).
- Players' side: a read-only link that shows only the players-safe copy of a note (vdm can already make that copy; serving it needs the accounts above).

The quickest *safe* way to reach it away from home without building accounts is Tailscale itself: install Tailscale on the phone or laptop
(or share the node with a friend). **Tailscale Funnel** can publish the same server to the internet, but then the single token is all that
stands in the way, so use it only for a short time with a long token.

## 3. Desktop app and a server
The desktop app can connect to your server by address and token (Connect to a server). Because it is not served from the server, it needs the
server reachable (on the tailnet or published as above).

## 4. Installing it from the browser (no store, no signing, no cost)

Open `https://<your server>/vdm` in Brave or Chrome (Mac or Windows) and choose **Install vdm** (the icon at the right of the address bar, or the
"Install vdm as an app" line on Home). It then has its own window and icon, and opens with no connection: the page itself is kept by a small
service worker (`server/vdm-sw.js`), and the campaign is kept on that computer (the copy is updated every time you open it online).

- It needs a secure address (https, or `localhost`). The Tailscale address `https://water.…ts.net` qualifies.
- Safari: Share, then **Add to Dock** (macOS 14 and later).
- The manifest, icons and worker are the only things served without signing in; they hold nothing private.
- Opening a campaign is one request, however many notes it has. The second time, only the notes that changed are sent.
