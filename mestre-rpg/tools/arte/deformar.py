"""Estica uma peca desenhada em UM corpo para qualquer outro tipo de corpo.

Para cada linha da imagem guarda 8 marcas: borda de fora e de dentro de cada
braco, lados do tronco (ou das pernas) e o vao entre as pernas. Misturando as
marcas dos 4 manequins surgem corpos intermediarios; deformar e so esticar cada
linha entre as marcas (nunca dobra a imagem). O app faz a mesma conta em JS.

Uso: python3 deformar.py <pasta_fonte> <pasta_saida> [--comparar arquivo.png]
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d

from extrair_camadas import CORPOS, alfa_suave, carregar, mascara_corpo, mascara_peca

PASSO = 6  # guarda as marcas a cada 6 linhas


def trechos(linha):
    d = np.diff(np.concatenate([[0], linha.astype(np.int8), [0]]))
    return [(a, b) for a, b in zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)) if b - a > 6]


def marcas(m):
    """(altura, 8): braco esq fora/dentro, tronco esq, vao esq/dir, tronco dir, braco dir dentro/fora."""
    h, w = m.shape
    cx, e = w / 2, h / 1530
    r = np.full((h, 8), np.nan)
    linhas = [trechos(m[y]) for y in range(h)]
    contendo = lambda l, x: min(l, key=lambda t: max(t[0] - x, x - t[1], 0))
    for y, l in enumerate(linhas):
        if not l:
            continue
        yy = y / e
        te, td = contendo(l, cx - 45 * e), contendo(l, cx + 45 * e)
        r[y, 2], r[y, 5] = te[0], td[1]
        r[y, 3:5] = (te[1], td[0]) if te != td and yy > 800 else (cx, cx)
        be = [t for t in l if t[1] <= te[0]]
        bd = [t for t in l if t[0] >= td[1]]
        if be and bd and 450 < yy < 930:
            r[y, 0], r[y, 1], r[y, 6], r[y, 7] = be[0][0], be[-1][1], bd[0][0], bd[-1][1]
    bracos = np.flatnonzero(~np.isnan(r[:, 0]))
    y0, y1 = bracos[0], bracos[-1]
    com = np.flatnonzero(~np.isnan(r[:, 2]))
    # acima da axila: o contorno e o do braco; a dobra fica na mesma proporcao
    fe = (r[y0, 1] - r[y0, 0]) / (cx - r[y0, 0])
    fd = (r[y0, 7] - r[y0, 6]) / (r[y0, 7] - cx)
    for y in range(com[0], y0):
        a, b = r[y, 2], r[y, 5]
        r[y, 0], r[y, 7] = a, b
        r[y, 1] = r[y, 2] = a + fe * (cx - a)
        r[y, 6] = r[y, 5] = b - fd * (b - cx)
    falta = np.isnan(r[:, 0]) & ~np.isnan(r[:, 2])
    falta[:y0] = False
    for y in np.flatnonzero(falta):
        if y > y1:  # abaixo das maos
            r[y, 1], r[y, 0], r[y, 6], r[y, 7] = r[y, 2] - 25, r[y, 2] - 85, r[y, 5] + 25, r[y, 5] + 85
    for k in range(8):  # linhas sem dado copiam a vizinha
        ok = ~np.isnan(r[:, k])
        r[:, k] = np.interp(np.arange(h), np.flatnonzero(ok), r[ok, k])
    # topo da cabeca e sola do pe tem recorte irregular: repete a linha boa mais proxima
    r[:int(165 * e)] = r[int(165 * e)]
    r[int(1425 * e):] = r[int(1425 * e)]
    return r


def ordenar(r):
    r = r.copy()
    for k in range(1, 8):
        r[:, k] = np.maximum(r[:, k], r[:, k - 1] + .5)
    return r


def mapa(de, para, w, h):
    de, para = ordenar(de), ordenar(para)
    x = np.arange(w, dtype=np.float64)
    dx = np.empty((h, w), np.float32)
    for y in range(h):
        p = np.concatenate([[para[y, 0] - 60], para[y], [para[y, 7] + 60]])
        o = np.concatenate([[de[y, 0] - 60], de[y], [de[y, 7] + 60]])
        dx[y] = np.interp(x, p, o - p)
    dx = gaussian_filter(dx, (7, 1.5))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return xx + dx, yy


def deformar(rgba, mp):
    pre = np.dstack([rgba[..., :3] * (rgba[..., 3:] / 255.0), rgba[..., 3]]).astype(np.float32)
    r = cv2.remap(pre, *mp, cv2.INTER_LINEAR, borderValue=0)
    cor = r[..., :3] / np.maximum(r[..., 3:] / 255, 1e-3)
    return np.dstack([np.clip(cor, 0, 255), r[..., 3]]).astype(np.uint8)


def sem_rosto(rgba):
    """Apaga olhos, nariz e boca (o app desenha por cima)."""
    h, w = rgba.shape[:2]
    e, cx = h / 1530, w / 2
    pele = np.median(rgba[int(165 * e):int(195 * e), int(cx - 25 * e):int(cx + 25 * e), :3].reshape(-1, 3), axis=0)
    yy, xx = np.mgrid[0:h, 0:w]
    m = ((np.abs((xx - cx) / (54 * e)) ** 3 + np.abs((yy - 256 * e) / (56 * e)) ** 3) < 1).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 3 * e)[..., None]
    out = rgba.copy()
    out[..., :3] = (rgba[..., :3] * (1 - m) + pele * m).astype(np.uint8)
    return out


def limpar_pele(peca, corpo, cabelo):
    """Tira da peca a pele que a IA redesenhou, para a cor de pele funcionar."""
    p, c = peca[..., :3].astype(int), corpo[..., :3].astype(int)
    pele = lambda a: (a[..., 0] > 175) & (a[..., 1] > 115) & (a[..., 2] > 75) & (a[..., 0] - a[..., 2] > 35) & (a[..., 0] - a[..., 2] < 125)
    m = (peca[..., 3] > 0) & ~(pele(p) & pele(c))
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, rot, st, _ = cv2.connectedComponentsWithStats(m)
    minimo = 2500 if cabelo else 250  # sobrancelha tingida nao e cabelo
    m = np.isin(rot, [i for i in range(1, n) if st[i, 4] >= minimo])
    if cabelo:  # restos claros de fundo na ponta das mechas
        claro = (p.min(axis=2) > 120) & (p.max(axis=2) - p.min(axis=2) < 40)
        borda = cv2.erode((peca[..., 3] > 200).astype(np.uint8), np.ones((3, 3), np.uint8), iterations=5) == 0
        m &= ~cv2.dilate((claro & borda).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    else:  # brilho do couro parecido com pele: devolve furos pequenos dentro da peca
        n, rot, st, _ = cv2.connectedComponentsWithStats((~m & (peca[..., 3] > 0)).astype(np.uint8))
        for i in range(1, n):
            x, y, bw, bh, area = st[i]
            igual = np.abs(p[rot == i].mean(axis=0) - c[rot == i].mean(axis=0)).max() < 22  # e pele mesmo
            if area < 1500 and not igual:
                ilha = (rot[max(y - 2, 0):y + bh + 2, max(x - 2, 0):x + bw + 2] == i).astype(np.uint8)
                anel = cv2.dilate(ilha, np.ones((3, 3), np.uint8)).astype(bool) & (ilha == 0)
                if m[max(y - 2, 0):y + bh + 2, max(x - 2, 0):x + bw + 2][anel].mean() > .9:
                    m[rot == i] = True
    out = peca.copy()
    out[..., 3] = np.where(m, peca[..., 3], 0)
    return out


def compor(camadas, fundo=(34, 38, 46)):
    out = np.full((*camadas[0].shape[:2], 3), fundo, np.float32)
    for c in camadas:
        a = c[..., 3:] / 255.0
        out = out * (1 - a) + c[..., :3] * a
    return out.astype(np.uint8)


def main():
    from PIL import Image
    fonte, saida = Path(sys.argv[1]), Path(sys.argv[2])
    base = carregar(fonte / "00-manequins.webp")
    h, w = base.shape[0], base.shape[1] // 4
    mc = mascara_corpo(base)
    fatia = lambda a, i: a[:, i * w:(i + 1) * w]
    desloc = []  # centraliza cada corpo pela cabeca
    for i in range(4):
        a, b = trechos(fatia(mc, i)[int(h * .12)])[0]
        desloc.append(int(round(w / 2 - (a + b) / 2)))

    def folha(rgb, m):
        return [cv2.warpAffine(np.dstack([fatia(rgb, i).astype(np.uint8), alfa_suave(fatia(m, i))]),
                               np.float32([[1, 0, desloc[i]], [0, 1, 0]]), (w, h)) for i in range(4)]

    corpos = folha(base, mc)
    mk = [marcas(cv2.warpAffine(fatia(mc, i).astype(np.uint8), np.float32([[1, 0, desloc[i]], [0, 1, 0]]), (w, h)) > 0)
          for i in range(4)]
    pecas = {}
    for p in sorted(fonte.glob("*.webp")):
        if not p.name.startswith("00-"):
            rgb = carregar(p)
            pecas[p.stem] = folha(rgb, mascara_peca(base, rgb, mc))

    if "--comparar" in sys.argv:
        linhas = []
        for nome in ("armadura-couro", "armadura-placas"):
            linhas.append(np.hstack([compor([corpos[i], pecas[nome][i]]) for i in range(4)]))
            linhas.append(np.hstack([compor([corpos[i], deformar(pecas[nome][1], mapa(mk[1], mk[i], w, h))])
                                     for i in range(4)]))
        cv2.imwrite(sys.argv[sys.argv.index("--comparar") + 1], np.vstack(linhas)[..., ::-1])

    saida.mkdir(parents=True, exist_ok=True)
    grava = lambda img, n: Image.fromarray(img, "RGBA").save(saida / f"{n}.webp", "WEBP", quality=88, method=4)
    for c, img in zip(CORPOS, corpos):
        grava(sem_rosto(img), f"corpo-{c}")
    for n, imgs in pecas.items():
        grava(limpar_pele(imgs[1], corpos[1], n.startswith("cabelo")), n)  # so a versao do corpo medio
    (saida / "marcas.json").write_text(json.dumps({
        "largura": w, "altura": h, "passo": PASSO,
        "marcas": {c: np.round(gaussian_filter1d(m, 5, axis=0)[::PASSO], 1).tolist() for c, m in zip(CORPOS, mk)},
        "pecas": list(pecas)}))


if __name__ == "__main__":
    main()
