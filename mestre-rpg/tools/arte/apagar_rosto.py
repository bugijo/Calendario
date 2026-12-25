"""Apaga sobrancelhas, olhos, nariz e boca das folhas-base (o app desenha o rosto por codigo).

Uso: python3 apagar_rosto.py <cabecas|corpos> <entrada.png> <saida.png>
As coordenadas abaixo foram medidas nas folhas exibidas com 2576 px de largura.
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

PRESETS = {
    # colunas (centro da cabeca), deslocamento das linhas, y da testa, faixa (topo, base) do rosto
    "cabecas": dict(cols=[335, 978, 1622, 2266], linhas=[0, 722], testa=170, faixa=(225, 425)),
    "corpos": dict(cols=[340, 984, 1628, 2272], linhas=[0], testa=165, faixa=(195, 305)),
}

preset, src, dst = sys.argv[1], sys.argv[2], sys.argv[3]
p = PRESETS[preset]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.int32)
h, w, _ = im.shape
k = w / 2576
escuro = im.sum(axis=2) < 300  # contorno preto
reg, _ = ndimage.label(~escuro)
out = im.astype(float)
for dy in p["linhas"]:
    for cx in p["cols"]:
        sx, sy = int(cx * k), int((p["testa"] + dy) * k)
        face = ndimage.binary_fill_holes(reg == reg[sy, sx])
        face = ndimage.binary_erosion(face, iterations=max(2, int(6 * k * (1 if preset == "cabecas" else 0.6))))
        faixa = np.zeros_like(face)
        faixa[int((p["faixa"][0] + dy) * k):int((p["faixa"][1] + dy) * k), :] = True
        m = face & faixa
        pele = np.median(im[sy - 15:sy + 15, sx - 20:sx + 20].reshape(-1, 3), axis=0)
        mf = ndimage.gaussian_filter(m.astype(float), 1.5 * k)[..., None]
        out = out * (1 - mf) + pele * mf
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst)
