#!/usr/bin/env python3
"""
Servidor de desenvolvimento do front (só biblioteca padrão, sem instalação).

Serve a pasta web/, a arte em /arte/ (content/art) e encaminha /api/* para o backend. Assim o navegador vê tudo
na mesma origem e não precisa de CORS (o backend não envia cabeçalhos CORS).

Uso (com o backend rodando):
    API_URL=http://127.0.0.1:8799 PORT=8788 python3 web/dev-proxy.py

Variáveis: PORT (padrão 8788), HOST (padrão 127.0.0.1), API_URL (padrão http://127.0.0.1:8787).
Só para desenvolvimento local. Não é o servidor de produção.
"""
import http.server
import json
import os
import urllib.error
import urllib.request

WEB = os.path.dirname(os.path.abspath(__file__))
ARTE = os.path.join(os.path.dirname(WEB), "content", "art")
API = os.environ.get("API_URL", "http://127.0.0.1:8787").rstrip("/")
PORTA = int(os.environ.get("PORT", "8788"))
HOST = os.environ.get("HOST", "127.0.0.1")
CABECALHOS_ENCAMINHADOS = ("content-type", "x-user-id")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB, **kwargs)

    def translate_path(self, path):
        arte = path.startswith("/arte/")
        self.directory = ARTE if arte else WEB
        return super().translate_path(path[5:] if arte else path)

    def _encaminhar(self):
        corpo = None
        tamanho = int(self.headers.get("content-length") or 0)
        if tamanho:
            corpo = self.rfile.read(tamanho)
        req = urllib.request.Request(API + self.path, data=corpo, method=self.command)
        for nome in CABECALHOS_ENCAMINHADOS:
            if self.headers.get(nome):
                req.add_header(nome, self.headers[nome])
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                status, dados, tipo = r.status, r.read(), r.headers.get("content-type")
        except urllib.error.HTTPError as e:
            status, dados, tipo = e.code, e.read(), e.headers.get("content-type")
        except OSError:
            status = 502
            dados = json.dumps({"erro": "Backend indisponível. Rode npm run servidor."}).encode()
            tipo = "application/json; charset=utf-8"
        self.send_response(status)
        self.send_header("content-type", tipo or "application/json; charset=utf-8")
        self.send_header("content-length", str(len(dados)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(dados)

    def do_GET(self):
        if self.path.startswith("/api/"):
            self._encaminhar()
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            self._encaminhar()
        else:
            self.send_error(404)


if __name__ == "__main__":
    servidor = http.server.ThreadingHTTPServer((HOST, PORTA), Handler)
    print(f"front em http://{HOST}:{PORTA} -> API {API}", flush=True)
    servidor.serve_forever()
