"""Folha de 16 roupas (2x8 manequins): amplia cada manequim ate a escala da base de 4 e usa recortar_folha.

A base de 16 e o manequim 1 da base de 4, reduzido e repetido; aqui o caminho e o inverso.
Uso direto: python3 roupas_fila.py base   (refaz a base de 16)
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

import recortar_folha as rf

ARTE = Path(__file__).resolve().parents[2] / "content/art"
BASE4 = ARTE / "folhas-gemini/base-4-corpos-sem-rosto-verde.png"
BASE16 = ARTE / "folhas-gemini/base-16-corpos-sem-rosto-verde.png"
SAIDA = ARTE / "camadas-gemini/fila"
W, H = 2720, 1530
CAIXA = (74, 108, 644, 1489)  # manequim 1 da base de 4, com margem
ESCALA = 700 / 1321
CW, CH = W // 8, H // 2
PESCOCO, PE = 400, 1464  # na base de 4 (a sola da bota passa um pouco do pe descalco)


def canto():
    """Onde a caixa do manequim comeca dentro da celula de 340x765."""
    l, a = round((CAIXA[2] - CAIXA[0]) * ESCALA), round((CAIXA[3] - CAIXA[1]) * ESCALA)
    return (CW - l) // 2, (CH - a) // 2, l, a


def fazer_base():
    b = Image.open(BASE4).convert("RGB")
    x, y, l, a = canto()
    m, o = b.crop(CAIXA).resize((l, a), Image.LANCZOS), Image.new("RGB", (W, H), b.getpixel((3, 3)))
    for i in range(16):
        o.paste(m, (i % 8 * CW + x, i // 8 * CH + y))
    o.save(BASE16)


def acertar_pes(cel, topo, fundo):
    """Pernas desenhadas mais longas ou curtas que as do manequim: acerta a altura do pescoco para baixo."""
    figura = np.abs(np.asarray(cel, np.float32) - np.float32(fundo)).max(axis=2) > 60
    pe = int(np.flatnonzero(figura.sum(axis=1) > 12)[-1])
    certo, pescoco = PE - topo, PESCOCO - topo
    if abs(pe - certo) < 6 or abs(pe - certo) > 90:
        return cel
    o = Image.new("RGB", cel.size, fundo)
    o.paste(cel.crop((0, 0, cel.width, pescoco)), (0, 0))
    o.paste(cel.crop((0, pescoco, cel.width, pe + 4)).resize((cel.width, certo + 4 - pescoco), Image.LANCZOS), (0, pescoco))
    return o


def ampliar(folha16, grupo, fundo):
    """Os 4 manequins do grupo (0..3) na mesma posicao e escala da base de 4."""
    x, y, _, _ = canto()
    o = Image.new("RGB", (W, H), fundo)
    lar, alt = round(CW / ESCALA), round(CH / ESCALA)
    for k in range(4):
        i = grupo * 4 + k
        cel = folha16.crop((i % 8 * CW, i // 8 * CH, (i % 8 + 1) * CW, (i // 8 + 1) * CH))
        cel = acertar_pes(cel.resize((lar, alt), Image.LANCZOS), CAIXA[1] - round(y / ESCALA), fundo)
        o.paste(cel, (k * 680 + CAIXA[0] - round(x / ESCALA), CAIXA[1] - round(y / ESCALA)))
    return o


def rostos(rgb):
    """Centro e altura do rosto liso de cada um dos 16 manequins."""
    out, pele = [], rf.eh_pele(rgb)
    for i in range(16):
        x0, y0 = i % 8 * CW, i // 8 * CH
        rot, n = ndimage.label(ndimage.binary_opening(pele[y0:y0 + 200, x0:x0 + CW], iterations=2))
        if not n:
            return None
        k = 1 + int(np.argmax(ndimage.sum(rot > 0, rot, range(1, n + 1))))
        ys, xs = np.nonzero(rot == k)
        out.append((x0 + np.median(xs), y0 + ys.min()))  # o topo nao depende da gola
    return np.float64(out)


def alinhar(b16, folha):
    """O Gemini as vezes devolve as figuras maiores ou deslocadas: ajusta pelos 16 rostos, depois o ajuste fino."""
    folha = cv2.resize(folha, (W, H), interpolation=cv2.INTER_LANCZOS4)
    a, b = rostos(b16), rostos(folha)
    if b is not None:
        px, py = np.polyfit(a[:, 0], b[:, 0], 1), np.polyfit(a[:, 1], b[:, 1], 1)
        if max(abs(px[0] - 1), abs(py[0] - 1)) < .12:
            M = np.float32([[px[0], 0, px[1]], [0, py[0], py[1]]])
            folha = cv2.warpAffine(folha, M, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return rf.alinhar(b16, folha)


def recortar(f, alvo):
    b16 = rf.carregar_rgb(BASE16)
    folha, _ = alinhar(b16, rf.carregar_rgb(alvo))
    fundo = tuple(int(v) for v in rf.cor_fundo(folha))
    folha = Image.fromarray(folha.clip(0, 255).astype(np.uint8))
    base = Image.open(BASE4).convert("RGB")
    b4 = Image.new("RGB", (W, H), base.getpixel((3, 3)))
    for k in range(4):
        b4.paste(base.crop((0, 0, 680, H)), (k * 680, 0))
    previas, faltas = [], []
    for g in range(4):
        pecas = f["pecas"][g * 4:g * 4 + 4]
        pasta = SAIDA / f"{f['id']}-{g + 1}"
        pasta.mkdir(parents=True, exist_ok=True)
        tb, tf = pasta / "_base.png", pasta / "_folha.png"
        b4.save(tb)
        ampliar(folha, g, fundo).save(tf)
        rf.recortar("corpos", tb, tf, pasta, [p["id"] for p in pecas], ajustar=False)
        tb.unlink(), tf.unlink()
        dados = json.loads((pasta / "recorte.json").read_text())["pecas"]
        faltas += [n for n, d in dados.items() if d["pixels"] < 60000]
        previas.append(Image.open(pasta / "previa.png").convert("RGB").resize((1360, 765), Image.LANCZOS))
        (pasta / "previa.png").unlink()
    pre = Image.new("RGB", (2720, 1530))
    for g, p in enumerate(previas):
        pre.paste(p, (g % 2 * 1360, g // 2 * 765))
    pre.save(ARTE / "biblioteca/previas" / f"{f['id']}.jpg", quality=88)
    return faltas


if __name__ == "__main__" and sys.argv[1:] == ["base"]:
    fazer_base()
