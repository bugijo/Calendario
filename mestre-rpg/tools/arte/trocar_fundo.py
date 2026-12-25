"""Troca o fundo cinza liso de uma folha-base por outra cor lisa (ex.: verde, para cabelo prateado nao sumir no fundo).

Uso: python3 trocar_fundo.py <entrada.png> <saida.png> [#RRGGBB]   (padrao #00B140, verde chroma)
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

src, dst = sys.argv[1], sys.argv[2]
cor = sys.argv[3] if len(sys.argv) > 3 else "#00B140"
nova = np.array([int(cor[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float32)
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
fundo = np.median(im[:40].reshape(-1, 3), axis=0)
perto = np.abs(im - fundo).max(axis=2) < 18
rot, _ = ndimage.label(perto)
bordas = np.unique(np.concatenate([rot[0], rot[-1], rot[:, 0], rot[:, -1]]))
m = np.isin(rot, bordas[bordas > 0])  # so o fundo ligado a borda da imagem
# antisserrilhado: pixel entre o fundo e o contorno preto vira mistura proporcional
viz = ndimage.binary_dilation(m, iterations=2) & ~m
t = np.clip(im.mean(axis=2) / fundo.mean(), 0, 1)[..., None]  # 1 = cor de fundo, 0 = preto
out = im.copy()
out[m] = nova
out[viz] = (nova * t + im * 0 + (1 - t) * im.min(axis=2, keepdims=True))[viz]
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst)
