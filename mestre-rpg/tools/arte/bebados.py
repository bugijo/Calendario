"""Põe três fregueses da festa na mesa vazia da taverna de Marta (as duas imagens têm o mesmo cenário).
Uso: python tools/arte/bebados.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
B = Path(__file__).parents[2] / "content/art/biblioteca/palco"
OX, OY = 397, 147
GRUPOS = [[(66, 88), (112, 88), (114, 138), (125, 150), (122, 134), (160, 130), (166, 190), (182, 204), (186, 235), (132, 239), (132, 254), (166, 262), (166, 356), (140, 360), (88, 342), (92, 290), (94, 215), (68, 165)],
          [(290, 90), (383, 90), (383, 236), (358, 252), (300, 262), (298, 346), (240, 346), (240, 262), (268, 252), (246, 244), (246, 203), (268, 203), (270, 216), (288, 200)]]
vazia, festa = (Image.open(B / f"{n}.webp").convert("RGB") for n in ("taverna-marta", "festa-taverna"))
m = Image.new("L", vazia.size)
for g in GRUPOS:
    ImageDraw.Draw(m).polygon([(x + OX, y + OY) for x, y in g], fill=255)
vazia.paste(festa, (0, 0), m.filter(ImageFilter.GaussianBlur(1.2)))
vazia.save(B / "taverna-bebados.webp", quality=90, method=6)
