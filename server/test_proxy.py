"""Tests for DMAtlas at /dmatlas/ (the pass-through), against a stand-in DMAtlas. Run: python3 -I -m unittest discover -s server -v  (from dmforge-v2/)"""
import http.client
import http.server
import io
import json
import os
import socketserver
import sys
import tarfile
import tempfile
import threading
import time
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dmforge_atlas as A  # noqa: E402
import dmforge_hosted as H  # noqa: E402


class FakeAtlas:
    """Acts like DMAtlas: a host allow-list (421), a same-origin check on writes (403), static files, JSON, a live-update stream."""
    def __init__(self):
        self.allowed = ''
        self.seen = []
        self.maps, self.cut, self.more = {}, 0, 0
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'

            def log_message(self, *a):
                pass

            def _reply(self, status, body, ctype='text/plain', extra=None):
                self.send_response(status)
                self.send_header('Content-Type', ctype)
                self.send_header('Content-Length', str(len(body)))
                self.send_header('Set-Cookie', 'upstream=1')
                self.send_header('Content-Security-Policy', "default-src 'self'")
                for k, v in (extra or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                if self.command != 'HEAD':
                    self.wfile.write(body)

            def _go(self):
                n = int(self.headers.get('Content-Length') or 0)
                body = self.rfile.read(n) if n else b''
                outer.seen.append({'m': self.command, 'path': self.path, 'host': self.headers.get('Host'), 'origin': self.headers.get('Origin'),
                                   'cookie': self.headers.get('Cookie'), 'token': self.headers.get('X-DMF-Token'), 'body': body, 'ctype': self.headers.get('Content-Type')})
                host = (self.headers.get('Host') or '').rsplit(':', 1)[0]
                if outer.allowed and host != outer.allowed:
                    return self._reply(421, b'misdirected')
                if self.command in ('POST', 'PUT', 'DELETE'):
                    o = self.headers.get('Origin')
                    if not o or o.split('//', 1)[-1] != self.headers.get('Host'):
                        return self._reply(403, b'{"error":"cross-site"}', 'application/json')
                p = self.path.split('?')[0]
                if p == '/':
                    return self._reply(200, b'<html>atlas home</html>', 'text/html')
                if p == '/api/maps' and self.command == 'GET':
                    return self._reply(200, b'[{"id":"m1"}]', 'application/json')
                if p.startswith('/api/maps') and self.command in ('PUT', 'POST'):
                    return self._reply(200, body, self.headers.get('Content-Type') or 'application/octet-stream')
                if p == '/api/maps/m1/events':
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/event-stream')
                    self.send_header('Cache-Control', 'no-cache')
                    self.end_headers()
                    for i in range(3):
                        self.wfile.write(b'data: tick%d\n\n' % i)
                        self.wfile.flush()
                        time.sleep(0.15)
                    self.close_connection = True
                    return
                if p == '/api/health':
                    return self._reply(200, b'{"ok":true,"version":"9.1.0","maps":%d,"checked":5,"update":{"state":"ok","version":"9.1.0","at":7}}' % len(outer.maps), 'application/json')
                if p == '/api/backup' and outer.maps:
                    buf = io.BytesIO()
                    with tarfile.open(fileobj=buf, mode='w', format=tarfile.USTAR_FORMAT) as t:
                        things = [('data/maps/%s.json' % k, v) for k, v in outer.maps.items()] + [('data/campaigns.json', b'{}'), ('../evil', b'no')]
                        if 'media=1' in self.path:
                            things.append(('data/pictures/a.png', b'\x89PNG' + b'z' * 200000))
                        for name, body in things:
                            i = tarfile.TarInfo(name); i.size = len(body); i.mtime = 1767000000
                            t.addfile(i, io.BytesIO(body))
                    whole = buf.getvalue()
                    return self._reply(200, whole[:len(whole) - outer.cut] if outer.cut else whole, 'application/x-tar', {'X-Maps': str(len(outer.maps) + outer.more)})
                if p == '/big':
                    return self._reply(200, b'x' * 3_000_000, 'application/octet-stream')
                if p == '/redir':
                    return self._reply(302, b'', 'text/plain', {'Location': 'http://example.invalid/evil'})
                return self._reply(404, b'nope')

            do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = _go

        class Srv(socketserver.ThreadingMixIn, http.server.HTTPServer):
            daemon_threads = True
        self.srv = Srv(('127.0.0.1', 0), Handler)
        self.url = 'http://127.0.0.1:%d' % self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self):
        self.srv.shutdown(); self.srv.server_close()


class ProxyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = FakeAtlas()
        cls.tmp = tempfile.TemporaryDirectory()
        cls.token = 'proxy-test-token-0123456789abcdef'
        cls.srv = H.make_server(cls.tmp.name, os.path.join(cls.tmp.name, 'x.html'), '127.0.0.1', 0, 'T', ('forge.test',), cls.token, dmatlas_url=cls.fake.url)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown(); cls.srv.server_close(); H.State.store.close(); cls.fake.close(); cls.tmp.cleanup()

    def setUp(self):
        self.fake.allowed = ''
        self.fake.maps, self.fake.cut, self.fake.more = {}, 0, 0
        self.fake.seen.clear()
        H.State.atlas.host_used = ''
        H.State.atlas.host_header = ''

    def call(self, method, path, body=None, headers=None, auth=True, host='forge.test'):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=15)
        h = {'Host': host}
        h.update(headers or {})
        if auth:
            h['X-DMF-Token'] = self.token
        c.request(method, path, body=body, headers=h)
        r = c.getresponse()
        data = r.read()
        out = (r.status, data, dict((k.lower(), v) for k, v in r.getheaders()))
        c.close()
        return out

    def test_signed_out_gets_the_sign_in_page_that_returns_here(self):
        st, data, _ = self.call('GET', '/dmatlas/', headers={'Accept': 'text/html'}, auth=False)
        self.assertEqual(st, 200)
        self.assertIn(b'name="next" value="/dmatlas"', data)
        self.assertNotIn(b'atlas home', data)
        self.assertEqual(self.call('GET', '/dmatlas/api/maps', auth=False)[0], 401)
        self.assertEqual(self.call('PUT', '/dmatlas/api/maps/x', b'{}', auth=False)[0], 401)
        self.assertEqual(self.fake.seen, [])      # nothing reached DMAtlas

    def back_up(self):
        st, body, _ = self.call('POST', '/api/backup-now', b'')
        return st, json.loads(body)

    def test_one_backup_holds_the_notes_and_the_maps(self):
        self.fake.maps = {'m1': b'{"name":"One"}', 'm2': b'{"name":"Two"}'}
        self.fake.allowed = 'forge.test'                 # DMAtlas that answers only to its own name, and nobody asked it anything yet
        os.environ['DMFORGE_HOSTS'] = 'forge.test'
        try:
            st, r = self.back_up()
        finally:
            del os.environ['DMFORGE_HOSTS']
        self.assertEqual(st, 200)
        self.assertTrue(r['notes'].startswith('dmforge-') and r['maps']['ok'] and r['maps']['maps'] == 2, r)
        bdir = os.path.join(self.tmp.name, 'backups')
        with tarfile.open(os.path.join(bdir, r['maps']['file'])) as t:
            self.assertIn('data/maps/m1.json', t.getnames())
            self.assertNotIn('data/pictures/a.png', t.getnames())
        st, body, _ = self.call('GET', '/api/status')
        j = json.loads(body)
        self.assertEqual((j['maps']['version'], j['maps']['count'], j['maps']['update']['state'], j['maps']['checked_at']), ('9.1.0', 2, 'ok', 5))
        self.assertTrue(j['backup']['maps']['last']['ok'] and j['backup']['maps']['files'] >= 1)
        self.assertEqual(self.call('POST', '/api/backup-now', b'', auth=False)[0], 401)
        self.assertEqual(self.call('GET', '/api/backup-now')[0], 404)

    def test_a_copy_of_the_maps_that_is_not_whole_does_not_count_and_the_notes_are_kept_all_the_same(self):
        bdir = os.path.join(self.tmp.name, 'backups')
        kept = lambda: sorted(n for n in os.listdir(bdir) if n.startswith('dmatlas-')) if os.path.isdir(bdir) else []
        was = kept()
        for maps, cut, more in (({}, 0, 0), ({'m1': b'{"a":1}'}, 9000, 0), ({'m1': b'{"a":1}'}, 0, 1), ({'m1': b'{oops'}, 0, 0)):
            self.fake.maps, self.fake.cut, self.fake.more = maps, cut, more
            st, r = self.back_up()
            self.assertEqual(st, 200)
            self.assertTrue(r['notes'] and not r['maps']['ok'] and r['maps']['error'], r)
        self.assertEqual(kept(), was)
        self.assertEqual([n for n in os.listdir(bdir) if n.endswith('.part')], [])

    def test_only_the_newest_copies_of_the_maps_are_kept(self):
        import dmforge_io as IO
        self.fake.maps = {'m1': b'{}'}
        with tempfile.TemporaryDirectory() as d:
            for i in range(5):
                self.assertTrue(IO.maps_backup(H.State.atlas, d, 2, '20200101-00000%d' % i)['ok'])
            self.assertEqual([n for n, _ in IO.backup_files(d, ('.tar.gz',))], ['dmatlas-20200101-000004.tar.gz', 'dmatlas-20200101-000003.tar.gz'])

    def test_everything_in_one_download(self):
        self.fake.maps = {'m1': b'{"name":"One"}'}
        H.State.store.write('Camp/Old Tam.md', b'# Old Tam', device='t')
        st, body, hd = self.call('GET', '/api/backup-download?kind=all')
        self.assertEqual(st, 200)
        self.assertIn('vdm-everything-', hd['content-disposition'])
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            self.assertIsNone(z.testzip())
            names = z.namelist()
            self.assertEqual(z.read('Maps/data/maps/m1.json'), b'{"name":"One"}')
            self.assertEqual(len(z.read('Maps/data/pictures/a.png')), 200004)
            self.assertEqual(z.read('Notes/Camp/Old Tam.md'), b'# Old Tam')
            self.assertIn('README.txt', names)
            self.assertFalse([n for n in names if 'evil' in n])
        self.fake.more = 1                       # a map that is missing: no copy at all, rather than one that only looks whole
        self.assertEqual(self.call('GET', '/api/backup-download?kind=all')[0], 502)
        self.fake.maps = {}
        self.assertEqual(self.call('GET', '/api/backup-download?kind=all')[0], 502)

    def test_login_returns_to_dmatlas(self):
        st, _, hd = self.call('POST', '/login', b'token=%s&next=/dmatlas' % self.token.encode(), {'Content-Type': 'application/x-www-form-urlencoded'}, auth=False)
        self.assertEqual((st, hd['location']), (303, '/dmatlas'))

    def test_slash_dmatlas_goes_to_the_trailing_slash(self):
        st, _, hd = self.call('GET', '/dmatlas')
        self.assertEqual((st, hd['location']), (301, '/dmatlas/'))

    def test_pages_and_api_pass_through_and_keep_our_secrets_home(self):
        st, data, hd = self.call('GET', '/dmatlas/', headers={'Cookie': 'dmf=secret'})
        self.assertEqual((st, data), (200, b'<html>atlas home</html>'))
        self.assertIn('content-security-policy', hd)
        self.assertNotIn('set-cookie', hd)
        seen = self.fake.seen[-1]
        self.assertEqual(seen['path'], '/')
        self.assertIsNone(seen['cookie'])
        self.assertIsNone(seen['token'])
        st, data, _ = self.call('GET', '/dmatlas/api/maps?x=1')
        self.assertEqual((st, json.loads(data)), (200, [{'id': 'm1'}]))
        self.assertEqual(self.fake.seen[-1]['path'], '/api/maps?x=1')

    def test_writes_pass_with_a_matching_origin_and_big_bodies(self):
        body = b'{"name":"Keep"}'
        st, data, _ = self.call('PUT', '/dmatlas/api/maps/m1', body, {'Origin': 'https://forge.test'.replace('https', 'http'), 'Content-Type': 'application/json'})
        self.assertEqual((st, data), (200, body))
        self.assertEqual(self.fake.seen[-1]['ctype'], 'application/json')
        big = os.urandom(12 * 1024 * 1024)
        st, data, _ = self.call('PUT', '/dmatlas/api/maps/m1/publish/image', big, {'Origin': 'http://forge.test', 'Content-Type': 'image/png'})
        self.assertEqual((st, len(data)), (200, len(big)))
        self.assertEqual(data, big)

    def test_a_cross_site_write_is_refused_before_it_gets_to_dmatlas(self):
        st, _, _ = self.call('PUT', '/dmatlas/api/maps/m1', b'{}', {'Origin': 'http://evil.example'})
        self.assertEqual(st, 403)
        self.assertEqual(self.fake.seen, [])

    def test_a_large_download_arrives_whole(self):
        st, data, _ = self.call('GET', '/dmatlas/big')
        self.assertEqual((st, len(data)), (200, 3_000_000))

    def test_the_live_stream_arrives_piece_by_piece(self):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=15)
        c.request('GET', '/dmatlas/api/maps/m1/events', headers={'Host': 'forge.test', 'X-DMF-Token': self.token, 'Accept': 'text/event-stream'})
        r = c.getresponse()
        self.assertEqual((r.status, r.getheader('Content-Type')), (200, 'text/event-stream'))
        t0 = time.time()
        first = r.read1(100)
        self.assertIn(b'tick0', first)
        self.assertLess(time.time() - t0, 0.4)         # the first piece did not wait for the end of the stream
        rest = b''
        while True:
            more = r.read1(100)
            if not more:
                break
            rest += more
        self.assertIn(b'tick2', rest)
        c.close()

    def test_a_redirect_is_handed_back_not_followed(self):
        st, _, hd = self.call('GET', '/dmatlas/redir')
        self.assertEqual(st, 302)
        self.assertEqual(hd['location'], 'http://example.invalid/evil')

    def test_only_the_set_address_is_ever_asked(self):
        for bad in ('/dmatlas/../api/x', '/dmatlas/%2e%2e/x', '/dmatlas//evil.example/x', '/dmatlas/a%5c..%5cb', '/dmatlas/a/%00'):
            st = self.call('GET', bad)[0]
            self.assertIn(st, (400, 404), bad)
        self.assertEqual([s for s in self.fake.seen if 'evil' in s['path'] or '..' in s['path']], [])

    def test_it_finds_a_host_name_dmatlas_accepts(self):
        self.fake.allowed = 'atlas.internal'
        H.State.atlas.host_header = 'atlas.internal'
        self.assertEqual(self.call('GET', '/dmatlas/')[0], 200)
        self.assertEqual(self.fake.seen[-1]['host'], 'atlas.internal')
        # writes then carry an Origin that matches the name presented, which is what DMAtlas checks
        self.assertEqual(self.call('PUT', '/dmatlas/api/maps/m1', b'{}', {'Origin': 'http://forge.test'})[0], 200)
        self.assertEqual(self.fake.seen[-1]['origin'], 'http://atlas.internal')

    def test_dmatlas_down_is_said_plainly(self):
        dead = H.State.atlas.base
        H.State.atlas.base = 'http://127.0.0.1:1'
        try:
            st, data, _ = self.call('GET', '/dmatlas/')
        finally:
            H.State.atlas.base = dead
        self.assertEqual(st, 502)
        self.assertIn('Cannot reach DMAtlas', json.loads(data)['error'])

    def test_not_connected(self):
        keep = H.State.atlas.base
        H.State.atlas.base = ''
        try:
            st, data, _ = self.call('GET', '/dmatlas/')
        finally:
            H.State.atlas.base = keep
        self.assertEqual(st, 503)
        self.assertIn(b'not connected', data)

    def test_a_wrong_host_name_is_still_refused(self):
        self.assertEqual(self.call('GET', '/dmatlas/', host='attacker.example')[0], 403)


if __name__ == '__main__':
    unittest.main()
