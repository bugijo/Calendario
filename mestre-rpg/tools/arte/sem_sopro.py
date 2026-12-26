"""Tira o sopro que veio pintado nos dragões e refaz o interior da boca: o fogo só aparece no ataque (animador.js).
Uso único por desenho: python tools/arte/sem_sopro.py <original.webp> <id> <saida.webp>
Pontos em % da imagem. fora = some; boca = o que tem cor de sopro ali dentro vira boca escura; lingua = por cima, atrás dos dentes."""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DRAGOES = {
    "dragao-vermelho": dict(
        fora=[(0, 36), (10, 34.5), (14.4, 39.2), (20.6, 40), (22.8, 37.2), (25.6, 38.5), (27.5, 43.5), (27.4, 45), (24, 46.4), (26.8, 47), (26.4, 50.4), (23.4, 54), (20.6, 57), (17.2, 62), (17, 70), (12, 76), (9, 90), (0, 90)],
        boca=[(22.2, 35.6), (33.5, 32), (34.8, 33.4), (34.2, 38), (30, 44.6), (27, 43.4), (25, 38.4)],
        lingua=[(33, 35), (30, 37), (27.6, 40.4), (27.4, 42.6), (29.4, 42.4), (32.2, 38.8)], escuro=(66, 14, 18), cor=(176, 62, 60),
        sopro=lambda r, g, b: (r > 150) & (g > 85) & (r - b > 70)),
    "dragao-branco": dict(
        fora=[(0, 34.6), (11.5, 34.8), (14.3, 35.4), (16.4, 36), (17.4, 37.6), (19, 43), (18.4, 47), (15, 50), (14, 56), (12, 62), (0, 62)],
        boca=[(16.4, 34.4), (22, 32), (25.6, 32), (25.4, 37), (21, 44), (19, 44), (17.4, 38)],
        lingua=[(24, 35), (21.4, 37), (19.6, 40.6), (19.6, 42.6), (21.2, 42), (23.4, 38.6)], escuro=(24, 58, 78), cor=(120, 150, 186),
        sopro=lambda r, g, b: (b > 175) & (b - g > 8) | (r > 205) & (b > 225) & (g < 236), sem_verde=True),
    "filhote-dragao": dict(  # a boca já está certa: só some a chaminha
        fora=[(0, 32), (15, 32), (20, 42.4), (25, 43.2), (28.6, 43.4), (29.8, 45), (29.2, 48), (24, 56), (22, 64), (0, 64)]),
}


def limpar(img, d):
    w, h = img.size
    def mascara(pol, borda=.7):
        m = Image.new("L", (w * 4, h * 4))
        ImageDraw.Draw(m).polygon([(x * w / 25, y * h / 25) for x, y in pol], fill=255)
        return np.asarray(m.resize((w, h), Image.LANCZOS).filter(ImageFilter.GaussianBlur(borda)), float) / 255
    a = np.asarray(img.convert("RGBA"), float).copy()
    if d.get("sem_verde"):  # franja do fundo verde do recorte
        a[..., 1] = np.where(a[..., 1] > a[..., 2], a[..., 2], a[..., 1])
    if "boca" not in d:
        a[..., 3] *= 1 - mascara(d["fora"], .5)
        return Image.fromarray(a.clip(0, 255).astype("uint8"))
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    sopro = Image.fromarray((d["sopro"](r, g, b) * 255).astype("uint8")).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(.6))
    dentro = mascara(d["boca"]) * np.asarray(sopro, float) / 255
    lingua = mascara(d["lingua"], .9)
    fundo = np.array(d["escuro"], float) * (1 - lingua[..., None]) + np.array(d["cor"], float) * lingua[..., None]
    a[..., :3] = a[..., :3] * (1 - dentro[..., None]) + fundo * dentro[..., None]
    a[..., 3] = np.maximum(a[..., 3] * (1 - mascara(d["fora"], .5)), 255 * (dentro > .5) * (a[..., 3] > 0))
    return Image.fromarray(a.clip(0, 255).astype("uint8"))


if __name__ == "__main__":
    origem, qual, saida = sys.argv[1:]
    limpar(Image.open(origem), DRAGOES[qual]).save(saida, quality=92, method=6)
