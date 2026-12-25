import sys
import numpy as np
from PIL import Image
from scipy import ndimage
R = "/home/giovanni/Documentos/calendario/mestre-rpg/content/art/folhas-gemini/"
casos = [("com rosto", R + "base-8-cabecas.png", R + "recebidas/base-8-cabecas.jpg"),
         ("sem rosto", R + "base-8-cabecas-sem-rosto.png", "sem-rosto-gerada.jpg")]
cols = [335, 978, 1622, 2266]
tiles = []
for nome, b, g in casos:
    G = Image.open(g).convert("RGB"); w, h = G.size
    B = np.asarray(Image.open(b).convert("RGB").resize((w, h), Image.LANCZOS)).astype(int)
    Ga = np.asarray(G).astype(int)
    d = np.abs(Ga - B).max(axis=2) > 45
    k = w / 2576
    escuro = B.sum(axis=2) < 300
    reg, _ = ndimage.label(~escuro)
    tot_face = tot_px = 0
    for dy in (0, 722):
        for cx in cols:
            sx, sy = int(cx * k), int((170 + dy) * k)
            face = ndimage.binary_fill_holes(reg == reg[sy, sx])
            face = ndimage.binary_erosion(face, iterations=int(10 * k))
            band = np.zeros_like(face); band[int((240 + dy) * k):int((420 + dy) * k)] = True
            m = face & band
            tot_face += d[m].sum(); tot_px += m.sum()
    print(f"{nome}: {w}x{h}; pixels do rosto (olhos→boca) que mudaram: {100*tot_face/tot_px:.1f}%")
    vis = np.where(d[..., None], Ga, 255).astype(np.uint8)
    tiles.append(Image.fromarray(vis).resize((1310, 736)))
out = Image.new("RGB", (1310, 1472 + 20), "white")
out.paste(tiles[0], (0, 0)); out.paste(tiles[1], (0, 756))
out.save("comparacao-recorte.png")
