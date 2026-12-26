"""Junta os quadros do Blender com o cenário e põe fogo, faísca, câmera e som.
python efeitos.py <pasta com q/ e fundo.png> <saida.mp4>   (precisa de numpy, Pillow e ffmpeg)"""
import subprocess, sys, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

P, saida, FPS, HZ = Path(sys.argv[1]), sys.argv[2], 24, 44100
fundo = Image.open(P / "fundo.png").convert("RGBA")
L, A = fundo.size
sorte = np.random.default_rng(3)
TOCHAS = [(122, 200, 260), (447, 262, 170), (637, 240, 190), (842, 270, 150)]
GOLPES = [(2.33, 845, 470, 1), (4.0, 560, 470, .8)]   # segundo, x, y, força
yy, xx = np.mgrid[0:A, 0:L]
halos = [np.exp(-(((xx - x) ** 2 + (yy - y) ** 2) / (2 * (r * .5) ** 2)))[..., None] * np.array([255, 150, 60]) for x, y, r in TOCHAS]
ruido = np.array([np.convolve(np.tile(sorte.normal(size=144), 3), np.ones(4) / 4, "same")[144:288] for _ in TOCHAS])
faiscas = [[(sorte.uniform(-2.6, .5), sorte.uniform(180, 620), sorte.uniform(.18, .42)) for _ in range(26)] for _ in GOLPES]

video = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1280x712", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", str(P / "mudo.mp4")], stdin=subprocess.PIPE)
for n in range(144):
    t = n / FPS
    q = Image.alpha_composite(fundo, Image.open(P / "q" / f"q{n + 1:04}.png").convert("RGBA")).convert("RGB")
    a = np.asarray(q, np.float32)
    for h, r in zip(halos, ruido): a = a + h * (.10 + .07 * r[n])
    q = Image.fromarray(a.clip(0, 255).astype("uint8"))
    luz = Image.new("RGB", (L, A)); d = ImageDraw.Draw(luz)
    zoom, dx, dy = 1.03, 0, 0
    for (g, x, y, f), lista in zip(GOLPES, faiscas):
        k = t - g
        if 0 <= k < .45:
            for ang, v, vida in lista:
                if k < vida:
                    px, py = x + np.cos(ang) * v * k, y + np.sin(ang) * v * k + 500 * k * k
                    b = (1 - k / vida); cor = (255, int(130 + 110 * b), int(150 * b))
                    d.line((px, py, px - np.cos(ang) * 26 * b, py - np.sin(ang) * 26 * b), fill=cor, width=3)
            if k < .1:
                r = (60 + 500 * k) * f; d.ellipse((x - r * .35, y - r * .35, x + r * .35, y + r * .35), fill=(255, 225, 160))
            treme = 9 * f * np.exp(-k * 11); dx, dy = treme * np.cos(k * 70), treme * np.sin(k * 90)
        zoom += .05 * f * np.exp(-((k - .05) / .28) ** 2)
    brilho = np.asarray(luz, np.float32) + 1.4 * np.asarray(luz.filter(ImageFilter.GaussianBlur(9)), np.float32)
    q = Image.fromarray((np.asarray(q, np.float32) + brilho).clip(0, 255).astype("uint8"))
    w = L / zoom; h = w * 712 / 1280; cx, cy = L * .5 + dx, A * .5 + 8 + dy
    video.stdin.write(q.transform((1280, 712), Image.Transform.AFFINE, (w / 1280, 0, cx - w / 2, 0, h / 712, cy - h / 2), Image.Resampling.BICUBIC).tobytes())
video.stdin.close(); video.wait()

som = np.zeros(6 * HZ); tt = lambda s: np.arange(int(s * HZ)) / HZ
def por(t, x): i = int(t * HZ); x = x[:len(som) - i]; som[i:i + len(x)] += x
def liso(x, n): return np.convolve(x, np.ones(n) / n, "same")
fogo = liso(sorte.normal(size=len(som)), 60) * .12
for c in sorte.uniform(0, 5.9, 60): por(c, sorte.normal(size=300) * np.exp(-np.arange(300) / 50) * .05)
som += fogo
def vento(s, n): k = tt(s); return liso(sorte.normal(size=len(k)), n) * np.sin(np.pi * k / s) ** 2
def metal(fs, s): k = tt(s); return sum(np.sin(2 * np.pi * f * k) * np.exp(-k * (5 + i * 3)) / (i + 1) for i, f in enumerate(fs))
def baque(f): k = tt(.35); return np.sin(2 * np.pi * (f * k + 25 * (1 - np.exp(-k * 18)) / 18)) * np.exp(-k * 13)
por(2.08, vento(.28, 9) * .9); por(2.33, baque(70) * .8 + 0); por(2.33, metal([1900, 2870, 4120], .5) * .16)
por(3.8, vento(.28, 22) * 1.4); por(4.0, baque(55) * .9); por(4.0, metal([610, 1130, 1720, 2650], .9) * .3)
for t in (2.3, 3.25, 4.02, 4.75): por(t, baque(48) * .25)
som = np.tanh(som * .9)
with wave.open(str(P / "som.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(HZ); w.writeframes((som * 30000).astype("<i2").tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", P / "mudo.mp4", "-i", P / "som.wav", "-c:v", "copy", "-c:a", "aac", "-shortest", "-movflags", "+faststart", saida], check=True)
