#!/usr/bin/env python3
"""DM Forge V3 server.

Serves DM-Forge.html and the notes API from one SQLite database, so the app works from any
device that can reach this machine (meant to be reached over Tailscale only).

  python3 dmforge_hosted.py --data /data --app /app/DM-Forge.html

Safety:
  * never put this on the public internet. Bind it to the Tailscale address (or localhost) only;
    the Docker compose file does that. There is no TLS here: Tailscale encrypts the link.
  * every API request needs the access token, as the X-DMF-Token header or the session cookie that
    signing in at "/" sets (HttpOnly, SameSite=Strict). Wrong tokens are rate limited.
  * Host and Origin headers are checked (DMFORGE_HOSTS lists the names this server answers to; leave it
    empty to accept any Host and rely on the token)
  * only .md notes can be written or deleted; nothing is ever erased (see dmforge_db.py)
  * the token comes from DMFORGE_TOKEN, or is generated once and kept in <data>/token (mode 600)

Standard library only.
"""
import argparse
import gzip
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import shutil
import sys
import tarfile
import tempfile
import threading
import time
import zipfile
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from dmforge_db import Store, StoreError, Conflict  # noqa: E402
import dmforge_io  # noqa: E402
from dmforge_atlas import Atlas, AtlasError, SHA_RE, check_dest, check_png, parse_base, proxy_open, clean_rest, HOP, open_backup, health as atlas_health  # noqa: E402

MAX_WRITE = 20 * 1024 * 1024
COOKIE = 'dmf_session'
LOOPBACK_HOSTS = ('127.0.0.1', 'localhost', '[::1]')
mimetypes.add_type('image/svg+xml', '.svg')
mimetypes.add_type('image/webp', '.webp')
mimetypes.add_type('text/markdown; charset=utf-8', '.md')


def load_token(data_dir):
    """The access token: DMFORGE_TOKEN if set, else the one kept in <data>/token (made on first start)."""
    env = (os.environ.get('DMFORGE_TOKEN') or '').strip()
    if env:
        if len(env) < 16:
            raise SystemExit('DMFORGE_TOKEN is too short (use at least 16 characters).')
        return env, False
    path = os.path.join(data_dir, 'token')
    try:
        with open(path, 'r', encoding='utf-8') as f:
            tok = f.read().strip()
        if tok:
            return tok, False
    except OSError:
        pass
    tok = secrets.token_urlsafe(24)
    os.makedirs(data_dir, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(tok + '\n')
    return tok, True


def session_value(token):
    return hmac.new(token.encode('utf-8'), b'dmforge-session-v1', hashlib.sha256).hexdigest()


LOGIN = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>%TITLE%</title>
<style>
:root{--bg:#f2ecdf;--surface:#fbf8f0;--border:#d5cab4;--fg:#122039;--muted:#566379;--accent:#a64d1f;--accent-fg:#fff7ee;--danger:#b3372f}
@media (prefers-color-scheme:dark){:root{--bg:#0b1528;--surface:#101d35;--border:#293d60;--fg:#ebe4d4;--muted:#9bacc5;--accent:#e8946a;--accent-fg:#1d1008;--danger:#ef8a8a}}
body{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);display:grid;place-items:center;min-height:100vh;margin:0}
form{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:28px;width:min(360px,90vw)}
h1{margin:0 0 6px;font-size:22px}p{margin:0 0 16px;color:var(--muted);font-size:14px}
input{width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--border);border-radius:8px;font-size:16px;margin-bottom:12px;background:var(--bg);color:var(--fg)}
input:focus{outline:2px solid var(--accent);outline-offset:1px}
button{width:100%;padding:10px;border:0;border-radius:8px;background:var(--accent);color:var(--accent-fg);font-size:16px;font-weight:600;cursor:pointer}
.err{color:var(--danger);font-size:14px;margin:0 0 10px}
</style>
<form method="post" action="/login">
<input type="hidden" name="next" value="%NEXT%">
<h1>%TITLE%</h1><p>Enter your access token to open the campaign.</p>
%ERR%<input type="password" name="token" autocomplete="current-password" autofocus aria-label="Access token">
<button type="submit">Open</button></form></html>"""


# the addresses the apps answer at (vdm at /vdm, and / goes there; the older DM Forge page at /dmforge); after signing in you go back to the one you asked for
APP_PAGES = {'/': 'vdm', '/dmforge': 'DM Forge', '/vdm': 'vdm', '/dmatlas': 'DMAtlas'}


def app_page_path(p):
    p = (p or '/').rstrip('/') or '/'
    return p if p in APP_PAGES else '/'


def login_page(err='', nxt='/'):
    nxt = app_page_path(nxt)
    return LOGIN.replace('%ERR%', err).replace('%NEXT%', nxt).replace('%TITLE%', APP_PAGES[nxt])


VDM_PUBLIC = {
    '/vdm.webmanifest': ('manifest', '', 'application/manifest+json'),
    '/vdm-sw.js': ('worker', 'vdm-sw.js', 'text/javascript; charset=utf-8'),
    '/vdm-icons/favicon-64.png': ('icon', 'vdm-icons/favicon-64.png', 'image/png'),
    '/vdm-icons/icon-192.png': ('icon', 'vdm-icons/icon-192.png', 'image/png'),
    '/vdm-icons/icon-512.png': ('icon', 'vdm-icons/icon-512.png', 'image/png'),
    '/vdm-icons/icon-maskable-512.png': ('icon', 'vdm-icons/icon-maskable-512.png', 'image/png'),
    '/vdm-icons/apple-touch-icon.png': ('icon', 'vdm-icons/apple-touch-icon.png', 'image/png'),
}


README_ALL = '''vdm, %s: everything in one file.

Notes/   every note and picture as an ordinary file. Open this folder in Obsidian, or as a folder in vdm.
Maps/    the maps' data folder: every map with its earlier versions, tokens, map pictures and sounds.

Putting it back on a server
  Notes: python3 dmforge_io.py import Notes --data <the data folder of the server>   (see deploy/DEPLOY-V3.md)
  Maps:  stop DMAtlas, put Maps/data in the place of its data folder, and start it again.
'''


class State:
    store = None
    token = ''
    session = ''
    app_path = ''
    name = 'DM Forge'
    hosts = ()
    verbose = False
    fails = {}
    fail_lock = threading.Lock()
    version = ''
    atlas = None
    app_cache = None
    vdm_path = ''
    vdm_cache = None
    vdm_ver = (None, '')
    backup_lock = threading.Lock()
    backup_keep = 14
    export_dir = ''
    data_dir = ''
    backup_hour = 3
    started = 0.0


def app_version():
    if State.version:
        return State.version
    for d in (os.path.dirname(State.app_path), os.path.join(HERE, '..')):
        try:
            with open(os.path.join(d, 'VERSION'), 'r', encoding='utf-8') as f:
                return f.read().strip()
        except OSError:
            continue
    return ''


def vdm_version():
    """The version of the vdm page this server has (tools/build-vdm.sh writes it into the page)."""
    try:
        st = os.stat(State.vdm_path)
        if State.vdm_ver[0] != (st.st_mtime_ns, st.st_size):
            with open(State.vdm_path, 'rb') as f:
                m = re.search(rb'<meta name="vdm-version" content="([0-9.]{1,20})"', f.read(20000))
            State.vdm_ver = ((st.st_mtime_ns, st.st_size), m.group(1).decode() if m else '')
        return State.vdm_ver[1]
    except OSError:
        return ''


class Handler(BaseHTTPRequestHandler):
    server_version = 'DMForgeServer'
    protocol_version = 'HTTP/1.1'
    disable_nagle_algorithm = True      # an answer goes out at once. Without this the body waited some 40 ms for the network to confirm the headers, on every request
    timeout = 30        # a connection that goes quiet for 30 seconds is dropped, so a stalled client cannot hold a thread for good

    def log_message(self, fmt, *args):
        if State.verbose:
            sys.stderr.write('  ' + (fmt % args) + '\n')

    # ---- plumbing ----
    def _send(self, status, body=b'', ctype='application/json', extra=None):
        if isinstance(body, str):
            body = body.encode('utf-8')
        headers = {'Content-Type': ctype, 'Content-Length': str(len(body)), 'Cache-Control': 'no-store',
                   'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin'}
        headers.update(extra or {})
        if getattr(self, '_unread', 0):
            # a request body we chose not to read is still on the wire: finish this exchange and close the connection
            self.close_connection = True
            headers['Connection'] = 'close'
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _read_body(self, cap):
        """Reads the request body (at most `cap` bytes). Called only once we know who is asking."""
        n = self._unread
        if n > cap:
            self.close_connection = True
            raise StoreError(413, 'That request is too large')
        self._unread = 0
        return self.rfile.read(n) if n > 0 else b''

    def _json(self, status, obj, extra=None):
        self._send(status, json.dumps(obj), extra=extra)

    def _host_ok(self):
        host = (self.headers.get('Host') or '').lower()
        if State.hosts:
            name = host.rsplit(':', 1)[0] if not host.startswith('[') else host.split(']')[0] + ']'
            # the machine talking to itself (health checks, the updater, docker exec) is always fine: a browser attacked over the
            # network always sends the attacker's own host name, never these
            if name not in State.hosts and name not in LOOPBACK_HOSTS:
                return False
        origin = self.headers.get('Origin')
        if origin:
            o = urlparse(origin)
            if (o.netloc or '').lower() != host:
                return False
        return True

    def _cookie(self):
        for part in (self.headers.get('Cookie') or '').split(';'):
            k, _, v = part.strip().partition('=')
            if k == COOKIE:
                return v
        return ''

    def _authed(self):
        got = self.headers.get('X-DMF-Token', '')
        if got and secrets.compare_digest(got, State.token):
            return True
        c = self._cookie()
        return bool(c) and secrets.compare_digest(c, State.session)

    def _client(self):
        return self.client_address[0] if self.client_address else '?'

    def _locked_out(self):
        with State.fail_lock:
            n, until = State.fails.get(self._client(), (0, 0))
            return n >= 5 and time.time() < until

    def _note_fail(self):
        with State.fail_lock:
            n, until = State.fails.get(self._client(), (0, 0))
            n += 1
            State.fails[self._client()] = (n, time.time() + min(900, 30 * (2 ** max(0, n - 5))))

    def _clear_fails(self):
        with State.fail_lock:
            State.fails.pop(self._client(), None)

    def _dispatch(self):
        parsed = urlparse(self.path)
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            length = 0
        self._unread = max(0, length)
        self._body = b''
        if length > MAX_WRITE:
            self.close_connection = True
            return self._json(413, {'error': 'That request is too large'})
        if parsed.path == '/healthz':
            if State.store is not None and not State.store.health():
                return self._json(503, {'ok': False, 'error': 'The database cannot be written to'})
            return self._json(200, {'ok': True})
        if not self._host_ok():
            return self._json(403, {'error': 'Forbidden'})
        try:
            if parsed.path == '/' and self.command in ('GET', 'HEAD'):
                if os.path.exists(State.vdm_path):      # the plain address opens vdm (a server without it still has DM Forge there)
                    return self._send(302, b'', 'text/plain', {'Location': '/vdm' + ('?' + parsed.query if parsed.query else ''), 'Cache-Control': 'no-cache'})
                return self._serve_app()
            if parsed.path in ('/vdm', '/vdm/') and self.command in ('GET', 'HEAD'):
                return self._serve_app(vdm=True)
            if parsed.path in ('/dmforge', '/dmforge/') and self.command in ('GET', 'HEAD'):
                return self._serve_app()
            if parsed.path == '/dmatlas':
                return self._send(301, b'', 'text/plain', {'Location': '/dmatlas/' + ('?' + parsed.query if parsed.query else '')})
            if parsed.path.startswith('/dmatlas/'):
                return self._atlas_proxy()
            if parsed.path == '/sw.js' and self.command in ('GET', 'HEAD'):
                return self._serve_worker()
            if parsed.path in VDM_PUBLIC and self.command in ('GET', 'HEAD'):
                return self._serve_vdm_public(parsed.path)
            if parsed.path == '/prefs.js' and self.command in ('GET', 'HEAD'):
                return self._serve_prefs()
            if parsed.path == '/login' and self.command == 'POST':
                self._body = self._read_body(16 * 1024)
                return self._login()
            if parsed.path == '/logout' and self.command == 'POST':
                return self._send(303, b'', 'text/plain', {'Location': '/', 'Set-Cookie': '%s=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict' % COOKIE})
            if parsed.path.startswith('/api/'):
                if not self._authed():
                    # Only a wrong token typed in counts against the sign-in limit. A request with no credentials, or with an old cookie
                    # (the token was changed while a tab stayed open), is just turned away: it must never lock the real owner out.
                    if self.headers.get('X-DMF-Token'):
                        if self._locked_out():
                            return self._json(429, {'error': 'Too many wrong tokens. Wait a minute and try again.'})
                        self._note_fail()
                    return self._json(401, {'error': 'Sign in again: the access token is missing or wrong.', 'auth': True})
                self._clear_fails()      # the right token always works, whatever others have tried
                self._body = self._read_body(MAX_WRITE)
                self._q = parse_qs(parsed.query)
                return self._api(parsed.path[5:], (self._q.get('path') or [''])[0])
            return self._json(404, {'error': 'Not found'})
        except TimeoutError:
            raise
        except Conflict as c:
            cur = None
            if c.current:
                cur = {'version': c.current['version'], 'mtime': c.current['mtime'],
                       'text': c.current['data'].decode('utf-8', errors='replace')}
            return self._json(409, {'error': 'This note changed on the server since you started editing it.',
                                    'conflict': c.kind, 'path': c.path, 'current': cur})
        except StoreError as e:
            return self._json(e.status, {'error': e.message})
        except AtlasError as e:
            return self._json(e.status, {'error': e.message})
        except Exception as e:  # keep the server alive; report the problem to the app
            if State.verbose:
                import traceback
                traceback.print_exc()
            return self._json(500, {'error': 'Server error: %s' % e})

    do_GET = do_POST = do_HEAD = do_PUT = do_DELETE = _dispatch

    # ---- the app and signing in ----
    def _app_page(self, vdm=False):
        """The app page with the server details put in, and its gzip form and tag. Made again only when the app file changes.
        vdm=True is the second app (vdm.html, at /vdm): the same server, the same sign-in, the same notes."""
        path = State.vdm_path if vdm else State.app_path
        st = os.stat(path)
        key = (st.st_mtime_ns, st.st_size, State.name)
        c = State.vdm_cache if vdm else State.app_cache
        if c and c['key'] == key:
            return c
        with open(path, 'rb') as f:
            html = f.read().decode('utf-8')
        info = json.dumps({'name': State.name, 'token': '', 'hosted': True})
        inject = '<script src="/prefs.js"></script><script>window.__DMF_SERVER__=%s;</script>' % info.replace('<', '\\u003c')
        if vdm:
            inject = ('<link rel="icon" type="image/png" sizes="64x64" href="/vdm-icons/favicon-64.png"><link rel="manifest" href="/vdm.webmanifest"><link rel="apple-touch-icon" href="/vdm-icons/apple-touch-icon.png">'
                      '<meta name="theme-color" content="#11121f"><meta name="apple-mobile-web-app-capable" content="yes">') + inject
        raw = html.replace('<!--DMF_SERVER-->', inject, 1).encode('utf-8')
        tag = hashlib.sha1(raw).hexdigest()[:20]
        c = {'key': key, 'raw': raw, 'gz': gzip.compress(raw, 6), 'tag': tag}
        if vdm:
            State.vdm_cache = c
        else:
            State.app_cache = c
        return c

    def _serve_app(self, vdm=False):
        if not self._authed():
            return self._send(200, login_page('', urlparse(self.path).path), 'text/html; charset=utf-8')
        try:
            page = self._app_page(vdm)
        except OSError:
            if vdm:
                return self._send(404, '<!doctype html><meta charset=utf-8><body style="font-family:sans-serif;padding:2em">'
                                       '<h3>vdm</h3><p>vdm is not installed on this server yet.</p><p><a href="/dmforge">Open DM Forge</a></p>',
                                  'text/html; charset=utf-8')
            return self._send(500, '<!doctype html><meta charset=utf-8><body style="font-family:sans-serif;padding:2em">'
                                   '<h3>DM Forge</h3><p>The app file was not found on the server (%s).</p>' % os.path.basename(State.app_path),
                              'text/html; charset=utf-8')
        gz = 'gzip' in (self.headers.get('Accept-Encoding') or '').lower()
        etag = '"%s%s"' % (page['tag'], '-gz' if gz else '')
        extra = {'X-DMF-App': '1', 'ETag': etag, 'Cache-Control': 'no-cache', 'Vary': 'Cookie, Accept-Encoding'}
        if (self.headers.get('If-None-Match') or '') == etag:
            return self._send(304, b'', 'text/html; charset=utf-8', extra)
        if gz:
            extra['Content-Encoding'] = 'gzip'
        self._send(200, page['gz'] if gz else page['raw'], 'text/html; charset=utf-8', extra)

    def _serve_prefs(self):
        """The saved preferences as a script that runs before the page does: window.__DMF_PREFS__ = { version, data }. The page applies them to
        this browser before anything is drawn, so a new browser opens looking the way you left the last one. Signed out, it says nothing."""
        if not self._authed():
            return self._send(200, '/* sign in first */', 'text/javascript; charset=utf-8')
        pr = State.store.prefs_all()
        etag = '"p%d"' % pr['version']
        extra = {'ETag': etag, 'Cache-Control': 'no-cache', 'Vary': 'Cookie'}
        if (self.headers.get('If-None-Match') or '') == etag:
            return self._send(304, b'', 'text/javascript; charset=utf-8', extra)
        body = 'window.__DMF_PREFS__=%s;' % json.dumps(pr).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
        self._send(200, body, 'text/javascript; charset=utf-8', extra)

    def _serve_vdm_public(self, path):
        """What a browser needs in order to offer vdm as an installable app: the manifest, the service worker and the icons. They hold nothing private
        (no notes, no token), and the browser asks for the manifest and the icons without the sign-in cookie, so they are served to anyone who can reach the server."""
        kind, name, ctype = VDM_PUBLIC[path]
        if kind == 'manifest':
            body = json.dumps({
                'name': 'vdm', 'short_name': 'vdm', 'description': 'Notes and tools for running the game.',
                'id': '/vdm', 'start_url': '/vdm', 'scope': '/vdm', 'display': 'standalone',
                'background_color': '#11121f', 'theme_color': '#11121f',
                'icons': [{'src': '/vdm-icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any'},
                          {'src': '/vdm-icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'},
                          {'src': '/vdm-icons/icon-maskable-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}],
            })
            return self._send(200, body, ctype, {'Cache-Control': 'no-cache'})
        try:
            with open(os.path.join(HERE, name), 'rb') as f:
                body = f.read()
        except OSError:
            return self._json(404, {'error': 'Not found'})
        extra = {'Cache-Control': 'no-cache' if kind == 'worker' else 'public, max-age=86400'}
        if kind == 'worker':
            extra['Service-Worker-Allowed'] = '/vdm'
        return self._send(200, body, ctype, extra)

    def _serve_worker(self):
        try:
            with open(os.path.join(HERE, 'sw.js'), 'rb') as f:
                body = f.read()
        except OSError:
            return self._json(404, {'error': 'Not found'})
        self._send(200, body, 'text/javascript; charset=utf-8', {'Service-Worker-Allowed': '/'})

    def _secure(self):
        return (self.headers.get('X-Forwarded-Proto') or '').lower() == 'https'

    def _login(self):
        form = parse_qs(self._body.decode('utf-8', errors='replace'))
        got = (form.get('token') or [''])[0].strip()
        nxt = app_page_path((form.get('next') or ['/'])[0])
        if not got or not secrets.compare_digest(got, State.token):
            if self._locked_out():
                return self._send(429, login_page('<p class="err">Too many tries. Wait a minute.</p>', nxt), 'text/html; charset=utf-8')
            self._note_fail()
            return self._send(401, login_page('<p class="err">That token is not right.</p>', nxt), 'text/html; charset=utf-8')
        self._clear_fails()
        cookie = '%s=%s; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict%s' % (COOKIE, State.session, '; Secure' if self._secure() else '')
        return self._send(303, b'', 'text/plain', {'Location': nxt, 'Set-Cookie': cookie})

    # ---- DMAtlas, served at /dmatlas/ with the same sign-in ----
    def _atlas_proxy(self):
        """Hands /dmatlas/<anything> to DMAtlas (the one address set in DMFORGE_DMATLAS_URL, never another) and streams its answer back, so DMAtlas
        opens at the same address and with the same sign-in as DM Forge. Only signed-in browsers get through."""
        parsed = urlparse(self.path)
        if not self._authed():
            if self.command in ('GET', 'HEAD') and 'text/html' in (self.headers.get('Accept') or ''):
                return self._send(200, login_page('', '/dmatlas'), 'text/html; charset=utf-8')
            return self._json(401, {'error': 'Sign in again: the access token is missing or wrong.', 'auth': True})
        if not State.atlas or not State.atlas.configured:
            return self._send(503, '<!doctype html><meta charset=utf-8><body style="font-family:sans-serif;padding:2em"><h3>DMAtlas</h3>'
                                   '<p>DMAtlas is not connected to this server (DMFORGE_DMATLAS_URL is not set).</p><p><a href="/">Back</a></p>',
                              'text/html; charset=utf-8')
        rest = clean_rest(self.path[len('/dmatlas'):])
        if not rest:
            return self._json(400, {'error': 'That address is not allowed'})
        body = self._read_body(MAX_WRITE) if self.command in ('POST', 'PUT', 'DELETE') else b''
        try:
            conn, resp = proxy_open(State.atlas, self.command, rest, dict(self.headers.items()), body, self.headers.get('Host') or '')
        except AtlasError as e:
            return self._json(e.status, {'error': e.message})
        try:
            keep = {k: v for k, v in resp.getheaders() if k.lower() not in HOP}
            size = resp.getheader('Content-Length')
            known = size is not None and size.isdigit() and resp.status not in (204, 304) and self.command != 'HEAD'
            self.send_response(resp.status)
            for k, v in keep.items():
                self.send_header(k, v)
            if self.command == 'HEAD' or resp.status in (204, 304):
                if size is not None and self.command == 'HEAD':
                    self.send_header('Content-Length', size)
                self.end_headers()
                return
            if known:
                self.send_header('Content-Length', size)
            else:
                self.send_header('Connection', 'close')          # a stream with no length (the live-update feed) ends when the connection does
                self.close_connection = True
            self.end_headers()
            left = int(size) if known else None
            while left is None or left > 0:
                chunk = resp.read1(65536) if left is None else resp.read(min(65536, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
                if left is not None:
                    left -= len(chunk)
            if known and left:
                self.close_connection = True
        except (OSError, http.client.HTTPException):
            self.close_connection = True
        finally:
            conn.close()

    # ---- DMAtlas importer ----
    def _atlas_off(self):
        raise AtlasError(503, 'DMAtlas is not set up on this server. Set DMFORGE_DMATLAS_URL (see deploy/DEPLOY-V3.md).')

    def _atlas_image(self):
        """Fetches a level's picture from DMAtlas (here on the server, never through the browser), checks it, and stores it."""
        if not State.atlas or not State.atlas.configured:
            self._atlas_off()
        try:
            req = json.loads(self._body.decode('utf-8') or '{}')
        except ValueError:
            raise StoreError(400, 'That request was not valid.')
        if not isinstance(req, dict):
            raise StoreError(400, 'That request was not valid.')
        dest = check_dest(req.get('dest'))
        sha = req.get('sha256')
        if not isinstance(sha, str) or not SHA_RE.match(sha):
            raise AtlasError(400, 'That is not a picture hash.')
        s = State.store
        try:
            have = s.read(dest)[0]
        except StoreError:
            have = None
        if have is not None:
            if hashlib.sha256(have).hexdigest() != sha:
                raise StoreError(409, 'A different picture is already stored at that path.')
            w, h = check_png(have)       # the picture has not changed: nothing is downloaded again
            return {'path': dest, 'stored': False, 'skipped': True, 'bytes': len(have), 'width': w, 'height': h, 'sha256': sha}
        data, w, h = State.atlas.image(req.get('mapId'), sha)
        r = s.write_image(dest, data, device=self._q1('device')[:60])
        return {'path': dest, 'stored': r['stored'], 'skipped': False, 'bytes': len(data), 'width': w, 'height': h, 'sha256': sha}

    # ---- the server's own report, holding updates, downloading a copy ----
    def _status(self):
        d = State.data_dir
        st = State.store.stats()
        try:
            du = shutil.disk_usage(d)
            disk = {'free': du.free, 'total': du.total}
        except OSError:
            disk = None
        dbb = 0
        for suffix in ('', '-wal'):
            try:
                dbb += os.path.getsize(os.path.join(d, 'dmforge.db' + suffix))
            except OSError:
                pass
        files = dmforge_io.backup_files(d)
        saved = dmforge_io.read_status(d)
        try:
            with open(os.path.join(d, 'update-status.json'), 'r', encoding='utf-8') as f:
                upd = json.load(f)
            upd = upd if isinstance(upd, dict) else None
        except (OSError, ValueError):
            upd = None
        try:
            checked = int(os.path.getmtime(os.path.join(d, '.update-checked')) * 1000)
        except OSError:
            checked = 0
        maps = dmforge_io.backup_files(d, ('.tar.gz',))
        about = atlas_health(State.atlas)
        return {'version': app_version(), 'vdm': vdm_version(), 'name': State.name, **st, 'disk': disk, 'db': {'bytes': dbb},
                'backup': {'last': saved.get('backup'), 'files': len(files), 'bytes': sum(b for _, b in files), 'hour': State.backup_hour,
                           'maps': {'last': saved.get('maps'), 'files': len(maps), 'bytes': sum(b for _, b in maps)}},
                'maps': {'configured': bool(State.atlas and State.atlas.configured), 'version': str(about.get('version') or '') if about else '',
                         'count': about.get('maps') if about else None, 'update': about.get('update') if about else None, 'checked_at': about.get('checked') or 0 if about else 0},
                'update': upd, 'checked_at': checked, 'hold_until': self._hold_until() * 1000,
                'up_hours': round((time.time() - State.started) / 3600.0, 1) if State.started else 0}

    def _hold_until(self):
        try:
            with open(os.path.join(State.data_dir, '.hold-updates'), 'r', encoding='utf-8') as f:
                t = int(f.read().strip() or 0)
            return t if t > time.time() else 0
        except (OSError, ValueError):
            return 0

    def _hold(self):
        """Stops the updater installing anything for N hours (it ends by itself, so it cannot be forgotten). 0 ends it now."""
        try:
            req = json.loads(self._body.decode('utf-8') or '{}')
            hours = float(req.get('hours', 0))
        except (ValueError, TypeError, AttributeError):
            raise StoreError(400, 'That request was not valid.')
        hours = max(0.0, min(48.0, hours))
        path = os.path.join(State.data_dir, '.hold-updates')
        try:
            if hours <= 0:
                if os.path.exists(path):
                    os.unlink(path)
            else:
                with open(path + '.part', 'w', encoding='utf-8') as f:
                    f.write(str(int(time.time() + hours * 3600)))
                os.replace(path + '.part', path)
        except OSError as e:
            raise StoreError(500, 'Could not change the hold (%s).' % e.strerror)
        return {'hold_until': self._hold_until() * 1000}

    def _backup_download(self):
        """A copy made right now, for the browser or the Mac's pull script. kind=all: notes, pictures, and every map with its pictures and sounds, in one zip.
        kind=zip: every note and picture as ordinary files.
        kind=db: the database itself, compressed (with every earlier version of every note)."""
        kind = self._q1('kind', 'zip')
        stamp = time.strftime('%Y-%m-%d-%H%M')
        s = State.store
        # kind=all can be large (map pictures and films), so it is put together on the disk that holds the data, not in the small memory disk
        with tempfile.TemporaryFile(dir=State.data_dir if kind == 'all' else None) as out:
            if kind in ('zip', 'all'):
                snap = s.snapshot()
                with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
                    under = 'Notes/' if kind == 'all' else ''
                    z.writestr('README.txt', README_ALL % stamp if kind == 'all' else 'DM Forge backup, %s.\nEvery note and picture as an ordinary file. Open this folder in Obsidian, or copy it back in with dmforge_io.py import.\n' % stamp)
                    for f in snap['files']:
                        try:
                            data = s.read(f['path'])[0]
                        except StoreError:
                            continue       # moved to the trash while the copy was being made
                        z.writestr(zipfile.ZipInfo(under + f['path'], time.localtime(f['mtime'] / 1000.0)[:6]), data,
                                   zipfile.ZIP_STORED if f['path'].lower().endswith('.png') else zipfile.ZIP_DEFLATED)
                    if kind == 'all':
                        self._maps_into(z)
                name, ctype = ('vdm-everything-%s.zip' if kind == 'all' else 'DM-Forge-notes-%s.zip') % stamp, 'application/zip'
            elif kind == 'db':
                with tempfile.TemporaryDirectory() as td:
                    plain = s.backup_to(os.path.join(td, 'dmforge.db'))
                    with open(plain, 'rb') as src, gzip.GzipFile(fileobj=out, mode='wb', compresslevel=6) as gz:
                        shutil.copyfileobj(src, gz, 1 << 20)
                name, ctype = 'DM-Forge-database-%s.db.gz' % stamp, 'application/gzip'
            else:
                raise StoreError(400, 'Choose kind=all, kind=zip or kind=db.')
            size = out.tell()
            out.seek(0)
            self._send_start(200, ctype, size, {'Content-Disposition': 'attachment; filename="%s"' % name})
            if self.command != 'HEAD':
                shutil.copyfileobj(out, self.wfile, 1 << 20)

    def _maps_into(self, z):
        """Adds DMAtlas's data folder to the zip, as Maps/data/... A copy without the maps would look complete and not be, so then there is none."""
        if not State.atlas or not State.atlas.configured:
            return
        conn, resp, maps = open_backup(State.atlas, media=True)
        n = 0
        try:
            with tarfile.open(fileobj=resp, mode='r|') as t:
                for m in t:
                    if not m.isfile() or not m.name.startswith('data/') or '..' in m.name.split('/'):
                        continue
                    info = zipfile.ZipInfo('Maps/' + m.name, time.localtime(max(m.mtime, 315619200))[:6])
                    info.compress_type = zipfile.ZIP_DEFLATED if m.name.endswith('.json') else zipfile.ZIP_STORED
                    info.file_size = m.size
                    with z.open(info, 'w') as to:
                        shutil.copyfileobj(t.extractfile(m), to, 1 << 20)
                    n += bool(re.match(r'data/maps/[^/]+\.json$', m.name))
        except (OSError, http.client.HTTPException, tarfile.TarError) as e:
            raise StoreError(502, 'The maps could not be read to the end, so there is no copy (%s). Try again.' % str(e)[:120])
        finally:
            conn.close()
        if n < maps:
            raise StoreError(502, 'The maps could not be read to the end, so there is no copy. Try again.')

    def _send_start(self, status, ctype, size, extra):
        headers = {'Content-Type': ctype, 'Content-Length': str(size), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
        headers.update(extra)
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()

    # ---- API ----
    def _q1(self, key, default=''):
        return (getattr(self, '_q', {}).get(key) or [default])[0]

    def _base(self):
        raw = self._q1('base')
        if raw == '':
            return None
        try:
            return int(raw)
        except ValueError:
            raise StoreError(400, 'Bad base version')

    # ---- vdm's shared background pictures: files kept in the data folder (never in the app, never in the code repository) ----
    ART_EXT = {b'RIFF': '.webp', b'\xff\xd8\xff': '.jpg', b'\x89PNG': '.png'}

    def _art_dir(self):
        d = os.path.join(State.data_dir, 'vdm-art')
        os.makedirs(d, exist_ok=True)
        return d

    def _art_name(self, rel, need_ext=True):
        name = os.path.basename(str(rel or '').replace('\\', '/'))
        if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9 _().,+-]{0,70}' + (r'\.(webp|jpg|png)' if need_ext else ''), name):
            raise StoreError(400, 'That picture name is not allowed.')
        return name

    def _art(self, op, rel):
        d = self._art_dir()
        ctype = {'.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png'}
        if op == 'art-list':
            out = []
            for n in sorted(os.listdir(d)):
                fp = os.path.join(d, n)
                if re.fullmatch(r'[^/\\]+\.(webp|jpg|png)', n) and os.path.isfile(fp):
                    out.append({'name': n, 'size': os.path.getsize(fp), 'at': int(os.path.getmtime(fp))})
            return self._json(200, out)
        name = self._art_name(rel)
        fp = os.path.join(d, name)
        if op == 'art-get':
            if not os.path.isfile(fp):
                raise StoreError(404, 'No such picture.')
            with open(fp, 'rb') as f:
                data = f.read()
            return self._send(200, data, ctype[os.path.splitext(name)[1]], {'Cache-Control': 'private, max-age=3600'})
        if self.command != 'POST':
            raise StoreError(405, 'Use POST.')
        if op == 'art-delete':
            if os.path.isfile(fp):
                os.remove(fp)
            return self._json(200, {'ok': True})
        data = self._body
        if not data or len(data) > 4 * 1024 * 1024:
            raise StoreError(413, 'A picture must be under 4 MB. vdm softens and shrinks pictures first.')
        ext = next((e for m, e in self.ART_EXT.items() if data.startswith(m)), None)
        if ext == '.webp' and data[8:12] != b'WEBP':
            ext = None
        if not ext or ext != os.path.splitext(name)[1]:
            raise StoreError(400, 'That is not a picture this server accepts (WebP, JPEG or PNG).')
        if not os.path.isfile(fp) and len([n for n in os.listdir(d) if not n.startswith('.')]) >= 80:
            raise StoreError(400, 'The shared picture shelf is full (80 pictures). Remove some first.')
        tmp = fp + '.tmp'
        with open(tmp, 'wb') as f:
            f.write(data)
        os.replace(tmp, fp)
        return self._json(200, {'ok': True, 'name': name, 'size': len(data)})

    def _api(self, op, rel):
        s = State.store
        post = self.command == 'POST'
        device = self._q1('device')[:60]
        if op in ('art-list', 'art-get', 'art-put', 'art-delete'):
            return self._art(op, rel)
        if op == 'ping':
            return self._json(200, {'ok': True, 'name': State.name, 'version': app_version(), 'hosted': True, **s.counts()})
        if op == 'status':
            return self._json(200, self._status())
        if op == 'prefs':
            if post:
                try:
                    req = json.loads(self._body.decode('utf-8') or '{}')
                except ValueError:
                    raise StoreError(400, 'That request was not valid.')
                if not isinstance(req, dict):
                    raise StoreError(400, 'That request was not valid.')
                r = s.prefs_apply(req.get('set'), req.get('remove'))
                return self._json(200, dict(s.prefs_all(), changed=r['changed'], rejected=r['rejected']))
            return self._json(200, s.prefs_all())
        if op == 'fight':                       # the running fight of a campaign: kept here so that another device can go on with it
            if not post:
                f = s.fight_get(self._q1('camp'))
                f = dict(f, data=None, same=True) if str(f['version']) == self._q1('since', '-1') else f
                p = s.party_get(self._q1('camp'))       # and how the heroes are, when that is news
                return self._json(200, f if str(p['party_version']) == self._q1('pv', '-1') else dict(f, **p))
            try:
                req = json.loads(self._body.decode('utf-8') or '{}')
            except ValueError:
                req = None
            if not isinstance(req, dict) or not isinstance(req.get('base', 0), int):
                raise StoreError(400, 'That request was not valid.')
            if req.get('only') == 'party':      # outside a fight: a long rest, a potion
                return self._json(200, s.party_put(req.get('camp'), req.get('party')))
            ok, f = s.fight_put(req.get('camp'), req.get('data'), req.get('base', 0), device, req.get('label') or '', bool(req.get('take')), req.get('party'))
            f = dict(f, **s.party_get(req.get('camp')))
            return self._json(200 if ok else 409, f if req.get('take') or not ok else dict(f, data=None, same=True))
        if op == 'hold' and post:
            return self._json(200, self._hold())
        if op == 'backup-download':
            return self._backup_download()
        if op == 'backup-now' and post:        # the same round as every night, right now
            if not State.backup_lock.acquire(blocking=False):
                raise StoreError(409, 'A backup is being made right now.')
            try:
                r = dmforge_io.nightly(s, State.data_dir, State.export_dir or None, State.backup_keep, State.atlas)
            except StoreError:
                raise
            except Exception as e:
                raise StoreError(500, 'The backup was not made: %s' % str(e)[:200])
            finally:
                State.backup_lock.release()
            return self._json(200, {'ok': True, 'notes': r.get('backup'), 'maps': r.get('maps')})
        if op in ('claude-status',):
            return self._json(200, {'available': False, 'reason': 'Claude is not set up on this server yet.'})
        if op in ('claude', 'claude-check'):
            raise StoreError(501, 'Claude is not set up on this server yet.')
        if op in ('update-info', 'update-install', 'rollback-info', 'rollback', 'rollforward'):
            raise StoreError(404, 'The server is updated by replacing its Docker image, not from inside the app.')
        if op == 'atlas-status':
            a = State.atlas
            return self._json(200, {'configured': bool(a and a.configured), 'base': a.base if a and a.configured else ''})
        if op == 'atlas-dungeons':
            return self._json(200, State.atlas.dungeons() if State.atlas else self._atlas_off())
        if op == 'atlas-dungeon':
            return self._json(200, State.atlas.dungeon(self._q1('id')) if State.atlas else self._atlas_off())
        if op == 'atlas-image' and post:
            return self._json(200, self._atlas_image())
        if op == 'undo-info':
            return self._json(200, s.undo_info())
        if op == 'undo-push' and post:
            try:
                req = json.loads(self._body.decode('utf-8') or '{}')
            except ValueError:
                raise StoreError(400, 'That request was not valid.')
            return self._json(200, s.undo_push(bool(req.get('force')), device))
        if op == 'trash-list':
            return self._json(200, s.trash_list())
        if op == 'trash-restore' and post:
            return self._json(200, {'path': s.trash_restore(rel, device)})
        if op == 'changes':
            try:
                since = int(self._q1('since', '0') or 0)
            except ValueError:
                raise StoreError(400, 'Bad since')
            out = s.changes(since)
            out['version'] = app_version()       # lets an open page notice that the server was updated while it stayed open
            out['prefs_version'] = s.prefs_all()['version']      # and that the preferences were changed from another browser
            return self._json(200, out)
        if op == 'snapshot':
            return self._json(200, s.snapshot())
        if op == 'bulk' and post:
            # a whole folder in one reply (opening a campaign used to take a request for every note); the client says which versions it holds
            try:
                req = json.loads(self._body.decode('utf-8') or '{}')
            except ValueError:
                raise StoreError(400, 'That request was not valid.')
            have = req.get('have') if isinstance(req, dict) else None
            if have is not None and (not isinstance(have, dict) or len(have) > 200000 or not all(isinstance(k, str) and isinstance(v, int) for k, v in have.items())):
                raise StoreError(400, 'That request was not valid.')
            body = json.dumps(s.bulk(rel, have)).encode('utf-8')
            extra = {}
            if len(body) > 1500 and 'gzip' in (self.headers.get('Accept-Encoding') or '').lower():
                body = gzip.compress(body, 5)
                extra['Content-Encoding'] = 'gzip'
            return self._send(200, body, 'application/json', extra)
        if op == 'history':
            return self._json(200, s.history(rel))
        if op == 'version':
            try:
                v = int(self._q1('v'))
            except ValueError:
                raise StoreError(400, 'Bad version')
            return self._send(200, s.version_data(rel, v), 'text/markdown; charset=utf-8')
        if op == 'search':
            return self._json(200, s.search(self._q1('q')))
        if op == 'backup' and post:
            stamp = time.strftime('%Y%m%d-%H%M%S')
            dest = s.backup_to(os.path.join(os.path.dirname(os.path.abspath(s.path)), 'backups', 'dmforge-%s.db' % stamp))
            return self._json(200, {'file': os.path.basename(dest)})
        # file-shaped operations (the same ones the Mac helper speaks)
        if op == 'list':
            return self._json(200, s.list(rel))
        if op == 'exists':
            return self._json(200, {'exists': s.exists(rel)})
        if op == 'stat':
            return self._json(200, s.stat(rel))
        if op == 'read':
            data, version, mtime = s.read(rel)
            ctype = mimetypes.guess_type(rel)[0] or 'application/octet-stream'
            return self._send(200, data, ctype, {'X-DMF-Version': str(version), 'X-DMF-Mtime': str(mtime)})
        if op == 'mkdir' and post:
            s.mkdir(rel)
            return self._json(200, {'ok': True})
        if op == 'write' and post:
            r = s.write(rel, self._body, base=self._base(), push=self._q1('push'), device=device)
            return self._json(200, {'ok': True, 'version': r['version'], 'mtime': r['mtime']})
        if op == 'trash' and post:
            r = s.trash(rel, base=self._base(), push=self._q1('push'), device=device)
            return self._json(200, r)
        raise StoreError(404, 'Unknown request')


def seconds_until(hour, now=None):
    """Seconds from `now` (local time) until the next time the clock says `hour`:00."""
    t = time.localtime(now if now is not None else time.time())
    nxt = time.mktime((t.tm_year, t.tm_mon, t.tm_mday, hour, 0, 0, 0, 0, -1))
    cur = time.mktime(t)
    if nxt <= cur:
        nxt = time.mktime((t.tm_year, t.tm_mon, t.tm_mday + 1, hour, 0, 0, 0, 0, -1))
    return max(1, int(nxt - cur))


def start_nightly(data_dir, export_dir, hour, keep, stop):
    """Every night: copy the database aside and refresh the Markdown export. A failure is logged and tried again tomorrow."""
    def loop():
        while not stop.wait(seconds_until(hour)):
            try:
                with State.backup_lock:
                    r = dmforge_io.nightly(State.store, data_dir, export_dir or None, keep, State.atlas)
                print('nightly backup done: %s' % json.dumps(r), flush=True)
            except Exception as e:  # never take the server down over a backup (the failure is recorded for the Server page)
                print('nightly backup FAILED: %s' % e, flush=True)
    t = threading.Thread(target=loop, daemon=True)
    t.start()
    return t


class Server(ThreadingHTTPServer):
    """request_queue_size: how many connections may wait to be let in. Python's own 5 is far too few here: tailscale serve passes a page's hundred files on all at once,
    each on a connection of its own, and the ones turned away only try again after 1, 3, 7, 15 and 31 seconds (the Maps page took half a minute)."""
    request_queue_size = 1024
    daemon_threads = True


def make_server(data_dir, app_path, bind='127.0.0.1', port=8765, name='DM Forge', hosts=(), token=None, verbose=False, dmatlas_url='', dmatlas_host='', vdm_path=''):
    State.store = Store(os.path.join(data_dir, 'dmforge.db'))
    State.token = token or load_token(data_dir)[0]
    State.session = session_value(State.token)
    State.app_path = app_path
    State.vdm_path = vdm_path or os.environ.get('DMFORGE_VDM', '') or os.path.join(os.path.dirname(app_path), 'vdm.html')
    State.app_cache = State.vdm_cache = None
    State.name = name
    State.hosts = tuple(h.strip().lower() for h in hosts if h.strip())
    State.verbose = verbose
    State.data_dir = data_dir
    State.started = time.time()
    State.fails = {}
    State.atlas = Atlas(dmatlas_url, host=dmatlas_host or os.environ.get('DMFORGE_DMATLAS_HOST', ''))
    srv = Server((bind, port), Handler)
    return srv


def main(argv=None):
    ap = argparse.ArgumentParser(description='DM Forge V3 server')
    ap.add_argument('--data', default=os.environ.get('DMFORGE_DATA', '/data'), help='folder for the database, token and backups')
    ap.add_argument('--app', default=os.environ.get('DMFORGE_APP', os.path.join(HERE, 'DM-Forge.html')))
    ap.add_argument('--vdm', default='', help='the vdm app file, served at /vdm (default: vdm.html beside the app file)')
    ap.add_argument('--bind', default=os.environ.get('DMFORGE_BIND', '127.0.0.1'), help='address to listen on (the Tailscale address, or 127.0.0.1)')
    ap.add_argument('--port', type=int, default=int(os.environ.get('DMFORGE_PORT', '8765')))
    ap.add_argument('--name', default=os.environ.get('DMFORGE_NAME', 'DM Forge'))
    ap.add_argument('--hosts', default=os.environ.get('DMFORGE_HOSTS', ''), help='comma-separated host names this server answers to (empty: any)')
    ap.add_argument('--export-dir', default=os.environ.get('DMFORGE_EXPORT_DIR', ''), help='where the nightly Markdown export goes (empty: no export)')
    ap.add_argument('--backup-hour', type=int, default=int(os.environ.get('DMFORGE_BACKUP_HOUR', '3')), help='local hour of the nightly backup')
    ap.add_argument('--backup-keep', type=int, default=int(os.environ.get('DMFORGE_BACKUP_KEEP', '14')), help='how many nightly database copies to keep')
    ap.add_argument('--dmatlas-url', default=os.environ.get('DMFORGE_DMATLAS_URL', ''), help='where DMAtlas publishes dungeons, for the importer (empty: the importer is off)')
    ap.add_argument('--show-token', action='store_true', help='print the access token and exit')
    ap.add_argument('--verbose', action='store_true')
    a = ap.parse_args(argv)
    token, fresh = load_token(a.data)
    if a.show_token:
        print(token)
        return 0
    try:
        parse_base(a.dmatlas_url)
    except ValueError as e:
        raise SystemExit(str(e))
    srv = make_server(a.data, a.app, a.bind, a.port, a.name, a.hosts.split(','), token, a.verbose, a.dmatlas_url, vdm_path=a.vdm)
    State.backup_hour = a.backup_hour % 24
    State.backup_keep = a.backup_keep
    State.export_dir = a.export_dir
    n = State.store.dedupe_image_versions()
    if n:
        print('dropped %d duplicate picture copies from the history (the pictures themselves are untouched)' % n, flush=True)
    start_nightly(a.data, a.export_dir, a.backup_hour % 24, a.backup_keep, threading.Event())
    if fresh:
        print('Your DM Forge access token (shown once; read it again with --show-token): %s' % token, flush=True)
    print('DM Forge server listening on http://%s:%d  (data: %s)' % (a.bind, a.port, a.data), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
