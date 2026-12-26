"""Cria um conjunto novo de corpos (magro, medio, forte, gordo) a partir de uma folha em fundo verde.

Grava <destino>/corpo-<tipo>.webp e <destino>/marcas.json no mesmo quadro (680x1530) do conjunto
padrao. Como as marcas sao as mesmas 8 por linha, toda roupa ja desenhada serve no conjunto novo.

Uso: python3 corpos_verde.py <folha.jpg> <destino>
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d

from deformar import PASSO, marcas, trechos
from extrair_camadas import CORPOS
from recortar_folha import QUADRO, CORPO_PADRAO, alfa_suave, carregar_rgb, cor_fundo, gravar, tirar_pequenos, tirar_reflexo


def cranio(m):
    """topo, sola e centro da cabeca."""
    ys = np.flatnonzero(m.any(axis=1))
    a, b = trechos(m[ys[0] + int((ys[-1] - ys[0]) * .05)])[0]
    return ys[0], ys[-1], (a + b) / 2


def main():
    folha, destino = carregar_rgb(sys.argv[1]), Path(sys.argv[2])
    destino.mkdir(parents=True, exist_ok=True)
    L, A = QUADRO
    ref = np.asarray(Image.open(CORPO_PADRAO).convert("RGBA"))[..., 3] > 128
    topo, sola, cx = cranio(ref)
    fundo, w = cor_fundo(folha), folha.shape[1] // 4
    mk = {}
    for i, nome in enumerate(CORPOS):
        c = folha[:, i * w:(i + 1) * w]
        m = tirar_pequenos(np.abs(c - fundo).max(axis=2) > 60, 5000)
        t, s, x = cranio(m)
        e = (sola - topo) / (s - t)
        M = np.float32([[e, 0, cx - e * x], [0, e, topo - e * t]])
        rgba = tirar_reflexo(np.dstack([c, alfa_suave(m)]).astype(np.uint8), fundo).astype(np.float32)
        rgba[..., :3] *= rgba[..., 3:] / 255
        q = cv2.warpAffine(rgba, M, (L, A), flags=cv2.INTER_CUBIC, borderValue=0)
        q[..., 3] = np.clip(q[..., 3], 0, 255)
        q[..., :3] = np.clip(q[..., :3] / np.maximum(q[..., 3:] / 255, 1e-3), 0, 255)
        gravar(q, destino / f"corpo-{nome}.webp")
        mk[nome] = np.round(gaussian_filter1d(marcas(q[..., 3] > 128), 5, axis=0)[::PASSO], 1).tolist()
        print(nome, "escala", round(float(e), 4))
    (destino / "marcas.json").write_text(json.dumps({"largura": L, "altura": A, "passo": PASSO, "marcas": mk}))


if __name__ == "__main__":
    main()
