"""Liga tudo que veio da fila ao jogo. Rodar depois de receber folhas novas; em seguida rode catalogar.py.

Gera:
  catalogo/pacotes/05-fila.json   roupas, armaduras, armas e objetos de mao para o criador de personagem
  ../armaduras-campanha.json      ids das armaduras que so a campanha entrega (o servidor confere)
  biblioteca/biblioteca.json      lista geral (armas, itens, monstros, NPCs, lugares, mapas, sons) para as campanhas

Uso: python3 tools/arte/biblioteca.py   (precisa de numpy, scipy e Pillow)
"""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import fila

ARTE = Path(__file__).resolve().parents[2] / "content/art"
MEDIO = ARTE / "prototipo-camadas/elastico/corpo-medio.webp"
# como se segura: (inicio do id, altura em metros, ponto da pega em fracao da imagem [x, y], giro em graus)
# giro positivo inclina para fora do corpo; a primeira regra que casar vale
MAO = [
    (r"aljava|flechas|virotes|bolsa-tiracolo", None, None, 0),  # nao se empunha
    (r"adaga|punhal|faca", .42, (.5, .84), 14), (r"espada-curta|gladio", .72, (.5, .87), 14),
    (r"montante", 1.4, (.5, .86), 10), (r"espada|katana|sabre|cimitarra|falchion|rapieira", 1.02, (.5, .88), 14),
    (r"machadinha|martelo-leve", .5, (.5, .82), 14), (r"machado-duplo|marreta", 1, (.5, .78), 12),
    (r"machado|martelo|picareta", .85, (.5, .78), 14), (r"mangual", .8, (.3, .8), 10),
    (r"clava|maca|estrela-manha", .75, (.5, .85), 14), (r"chicote", .5, (.5, .9), 0),
    (r"lanca|tridente|alabarda|glaive|foice", 1.6, (.5, .66), 5), (r"azagaia", 1.4, (.5, .55), 0),
    (r"arco-curto", .95, (.13, .5), 0), (r"arco", 1.25, (.13, .5), 0),
    (r"besta-mao", .45, (.5, .85), 8), (r"besta", .8, (.5, .85), 8),
    (r"cajado|bordao", 1.25, (.5, .7), 5), (r"varinha", .4, (.5, .85), 16), (r"cetro", .55, (.5, .8), 14),
    (r"broquel", .42, (.5, .5), 0), (r"escudo-torre", 1.05, (.5, .5), 0), (r"escudo", .74, (.5, .5), 0),
    (r"alaude|violino", .8, (.5, .35), 0), (r"harpa", .6, (.2, .5), 0), (r"flauta", .5, (.5, .5), 0),
    (r"tambor|pandeiro|gaita-fole|trompa", .42, (.5, .5), 0), (r"tocha", .7, (.2, .82), 0),
    (r"lanterna", .4, (.5, .07), 0), (r"simbolo-sagrado", .4, (.5, .08), 0), (r"orbe", .28, (.5, .8), 0),
]
NA_FRENTE = r"escudo|broquel|alaude|violino|harpa|tambor|pandeiro|gaita-fole|trompa|orbe"  # cobre a mao
ACABAMENTOS = [("Ouro", "#d9a83c"), ("Aço negro", "#3b3f4a"), ("Rubro", "#8c2f2f"), ("Floresta", "#2f6d4a"), ("Real", "#3a5fa8"), ("Arcano", "#6a3f8c"),
               ("Marfim", "#e8e4da"), ("Prata", "#b9c2cc"), ("Bronze", "#a86a35"), ("Cobre", "#c4623a"), ("Couro", "#7a4f30"), ("Mitral", "#9fd6e6"),
               ("Adamante", "#4d5c55"), ("Obsidiana", "#241f2e"), ("Jade", "#4fb58a"), ("Mar", "#1f7f8c"), ("Rosa", "#cf6f96"), ("Brasa", "#e0662a"),
               ("Areia", "#c9ad7a"), ("Noite", "#232f5c")]


def como_segura(ident):
    return next((r[1:] for r in MAO if re.match(r[0], ident)), None)


def ganho(rgba):
    """Quanto clarear antes de tingir, para roupa escura e clara aceitarem a cor do mesmo jeito."""
    a = rgba[..., :3][rgba[..., 3] > 200] @ np.float32([.3, .59, .11]) / 255
    return round(float(np.clip(.62 / np.median(a[a > .12]), 1, 3)), 2)


def pele_de_fora(roupa, corpo):
    """Bracos ou pernas que a roupa deixa a mostra: faixa de alturas em que o corpo precisa aparecer."""
    v = ndimage.binary_opening((corpo[..., 3] > 128) & (roupa[..., 3] < 60), iterations=7)
    dx = np.abs(np.arange(v.shape[1]) - v.shape[1] / 2)
    out = {}
    for nome, z in (("bracos", np.s_[430:760]), ("pernas", np.s_[960:1530])):
        m = v[z] & ((dx > 85) if nome == "bracos" else (dx > 0))
        if m.sum() > 1500:
            ys = np.flatnonzero(m.sum(axis=1) > 8) + z.start
            out[nome] = [int(ys[0]) - 14, int(ys[-1]) + 14]
    return out


def pacote(folhas):
    corpo, pecas = np.asarray(Image.open(MEDIO).convert("RGBA")), []
    for f in folhas:
        for i, p in enumerate(f["pecas"]):
            if p.get("refazer"):
                continue
            q = {"id": p["id"], "nome": p["nome"]}
            if f["tipo"] == "roupa":
                q |= {"tipo": "roupa", "arquivo": f"camadas-gemini/fila/{f['id']}-{i // 4 + 1}/{p['id']}.webp"}
                im = np.asarray(Image.open(ARTE / q["arquivo"]).convert("RGBA"))
                q |= {"ganho": ganho(im), "cobre": True}
                if fora := pele_de_fora(im, corpo):
                    q["pele"] = fora
                donos = {k: p[k].split(",") for k in ("classes", "racas") if p.get(k)}
                q |= donos or {"campanha": True}
            elif f["tipo"] in ("arma", "escudo") and como_segura(p["id"]) and como_segura(p["id"])[0]:
                m, pega, giro = como_segura(p["id"])
                arq = f"biblioteca/{f['tipo']}/{p['id']}.webp"
                q |= {"tipo": f["tipo"], "arquivo": arq, "metros": m, "pega": pega, "giro": giro, **({"frente": True} if re.match(NA_FRENTE, p["id"]) else {}), **({"espelho": True} if p["id"].startswith(("arco", "foice")) else {}),
                      "ganho": ganho(np.asarray(Image.open(ARTE / arq).convert("RGBA")))}
            else:
                continue
            pecas.append(q)
    return {"id": "fila", "nome": "Roupas, armaduras e armas da fila", "pecas": pecas}


# feitas a partir de outras imagens, fora da fila: quem cria e o script ao lado
MONTADAS = [{"id": "taverna-bebados", "nome": "Taverna da Marta com fregueses", "tipo": "palco", "arquivo": "biblioteca/palco/taverna-bebados.webp"}]  # bebados.py


def geral(folhas):
    itens = list(MONTADAS)
    for f in folhas:
        for i, p in enumerate(f["pecas"]):
            if p.get("refazer"):
                continue
            arq = f"camadas-gemini/fila/{f['id']}-{i // 4 + 1}/{p['id']}.webp" if f["tipo"] == "roupa" else f"biblioteca/{f['tipo']}/{p['id']}.webp"
            tipo = "armadura" if f["tipo"] == "roupa" and not (p.get("classes") or p.get("racas")) else f["tipo"]
            itens.append({"id": p["id"], "nome": p["nome"], "tipo": tipo, "arquivo": arq})
    return {"versao": 1, "acabamentos": [{"nome": n, "cor": c} for n, c in ACABAMENTOS], "itens": itens}


def main():
    prontas = [f for f in fila.folhas().values() if fila.feita(f)]
    pac, ger = pacote(prontas), geral(prontas)
    rep = {(i["tipo"], i["id"]) for i in ger["itens"]}
    assert len(rep) == len(ger["itens"]), "id repetido no mesmo tipo"
    falta = [i["arquivo"] for i in ger["itens"] if not (ARTE / i["arquivo"]).exists()]
    assert not falta, falta
    (ARTE / "catalogo/pacotes/05-fila.json").write_text(json.dumps(pac, ensure_ascii=False, indent=1) + "\n")
    (ARTE / "biblioteca/biblioteca.json").write_text(json.dumps(ger, ensure_ascii=False, indent=1) + "\n")
    # o servidor usa esta lista para so deixar vestir armadura de campanha quem a ganhou
    (ARTE.parent / "armaduras-campanha.json").write_text(json.dumps([p["id"] for p in pac["pecas"] if p.get("campanha")], indent=1) + "\n")
    conta = {}
    for i in ger["itens"]:
        conta[i["tipo"]] = conta.get(i["tipo"], 0) + 1
    print("pacote:", len(pac["pecas"]), "pecas | biblioteca:", len(ger["itens"]), conta)
    print("com pele a mostra:", {p["id"]: p["pele"] for p in pac["pecas"] if "pele" in p})


if __name__ == "__main__":
    main()
