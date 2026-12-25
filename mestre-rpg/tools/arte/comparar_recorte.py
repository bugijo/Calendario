"""Mede quanto do rosto 'mudou' entre a folha-base e a folha do Gemini (sujeira no recorte por diferenca).

Uso: python3 comparar_recorte.py <cabecas|corpos> <saida.png> <nome:base:gerada> [<nome:base:gerada> ...]
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

PRESETS = {
    "cabecas": dict(cols=[335, 978, 1622, 2266], linhas=[0, 722], testa=170, faixa=(240, 420), eros=10),
    "corpos": dict(cols=[340, 984, 1628, 2272], linhas=[0], testa=165, faixa=(200, 300), eros=5),
}
p = PRESETS[sys.argv[1]]
tiles = []
for caso in sys.argv[3:]:
    nome, b, g = caso.split(":")
    G = Image.open(g).convert("RGB"); w, h = G.size
    B = np.asarray(Image.open(b).convert("RGB").resize((w, h), Image.LANCZOS)).astype(int)
    Ga = np.asarray(G).astype(int)
    d = np.abs(Ga - B).max(axis=2) > 45
    k = w / 2576
    reg, _ = ndimage.label(~(B.sum(axis=2) < 300))
    mud = tot = 0
    for dy in p["linhas"]:
        for cx in p["cols"]:
            sx, sy = int(cx * k), int((p["testa"] + dy) * k)
            face = ndimage.binary_erosion(ndimage.binary_fill_holes(reg == reg[sy, sx]), iterations=int(p["eros"] * k))
            band = np.zeros_like(face); band[int((p["faixa"][0] + dy) * k):int((p["faixa"][1] + dy) * k)] = True
            m = face & band
            mud += d[m].sum(); tot += m.sum()
    print(f"{nome}: {w}x{h}; pixels do rosto que mudaram: {100 * mud / tot:.1f}%")
    tiles.append(Image.fromarray(np.where(d[..., None], Ga, 255).astype(np.uint8)).resize((1310, int(1310 * h / w))))
out = Image.new("RGB", (1310, sum(t.height for t in tiles) + 20 * (len(tiles) - 1)), "white")
y = 0
for t in tiles:
    out.paste(t, (0, y)); y += t.height + 20
out.save(sys.argv[2])
