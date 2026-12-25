import sys
import numpy as np
from PIL import Image
from scipy import ndimage
src, dst = sys.argv[1], sys.argv[2]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.int32)
h, w, _ = im.shape
k = w / 2576  # coords medidas na imagem exibida a 2576 px
escuro = im.sum(axis=2) < 300  # contorno preto
cols = [335, 978, 1622, 2266]
out = im.copy()
for r, dy in enumerate([0, 722]):
    for cx in cols:
        sx, sy = int(cx * k), int((170 + dy) * k)  # ponto na testa
        reg, _ = ndimage.label(~escuro)
        face = reg == reg[sy, sx]
        face = ndimage.binary_fill_holes(face)
        face = ndimage.binary_erosion(face, iterations=int(6 * k))
        faixa = np.zeros_like(face)
        faixa[int((225 + dy) * k):int((425 + dy) * k), :] = True
        m = face & faixa
        pele = np.median(im[sy - 20:sy + 20, sx - 30:sx + 30].reshape(-1, 3), axis=0)
        # suaviza a borda da máscara
        mf = ndimage.gaussian_filter(m.astype(float), 2 * k)[..., None]
        out = (out * (1 - mf) + pele * mf)
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(dst)
