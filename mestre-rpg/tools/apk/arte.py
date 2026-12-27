#!/usr/bin/env python3
"""
Lista os arquivos de content/art que o jogo abre, um por linha. Item novo no catálogo ou na biblioteca entra sozinho.
Ficam fora: vídeos, prévias, folhas de origem do Gemini e testes de estilo.
"""
import glob
import json
import os

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "content", "art")
os.chdir(RAIZ)
usados = set()
for padrao in ("campanhas/*.json", "catalogo/**/*.json", "sons/*.js", "animacoes/*.js", "animacoes/*.json", "biblioteca/*.js", "biblioteca/*.json",
               "biblioteca/*.html", "prototipo-camadas/*.js", "prototipo-camadas/*.css", "prototipo-camadas/*.html"):
    usados.update(glob.glob(padrao, recursive=True))


def procurar(dado):
    """Todo texto do JSON que for um arquivo (ou uma pasta terminada em /) de content/art."""
    if isinstance(dado, dict):
        dado = list(dado.values())
    if isinstance(dado, list):
        for d in dado:
            procurar(d)
    elif isinstance(dado, str) and dado.endswith("/") and os.path.isdir(dado):
        usados.update(f for f in glob.glob(dado + "*") if os.path.isfile(f))
    elif isinstance(dado, str) and "/" in dado and os.path.isfile(dado):
        usados.add(dado)


for f in [u for u in usados if u.endswith(".json")]:
    with open(f, encoding="utf-8") as arquivo:
        procurar(json.load(arquivo))
print("\n".join(sorted(usados)))
