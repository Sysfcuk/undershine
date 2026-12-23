"""Dev server: serves web/ uncached at http://localhost:8150 (set PORT to change it).

POST /__shot?name=x.png (or .wav) from this machine saves the body in shots/, for checking renders.
"""
import functools, http.server, os, re

ROOT = os.path.dirname(os.path.abspath(__file__))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript',
                      '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a): pass

    def do_POST(self):
        m = re.match(r'^/__shot\?name=([\w-]+\.(?:png|jpg|wav))$', self.path)
        data = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if not m: return self.send_error(404)
        os.makedirs(os.path.join(ROOT, 'shots'), exist_ok=True)
        with open(os.path.join(ROOT, 'shots', m.group(1)), 'wb') as f: f.write(data)
        self.send_response(204); self.end_headers()

port = int(os.environ.get('PORT', 8150))
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=os.path.join(ROOT, 'web'))).serve_forever()
