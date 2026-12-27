#!/usr/bin/env python3
"""
Recomprime os .webp de uma pasta, no lugar: comprimir.py <pasta> [qualidade].
Só mexe na cópia que vai para o APK. As dimensões não mudam: o encaixe de roupas e figuras depende delas.
"""
import io
import os
import sys
from multiprocessing import Pool
from pathlib import Path

from PIL import Image

QUALIDADE = int(sys.argv[2]) if len(sys.argv) > 2 else 75


def comprimir(caminho):
    antes = os.path.getsize(caminho)
    saida = io.BytesIO()
    with Image.open(caminho) as imagem:
        imagem.save(saida, "WEBP", quality=QUALIDADE, alpha_quality=80, method=6)
    if saida.tell() >= antes:
        return antes, antes
    Path(caminho).write_bytes(saida.getvalue())
    return antes, saida.tell()


if __name__ == "__main__":
    with Pool() as p:
        pares = p.map(comprimir, sorted(map(str, Path(sys.argv[1]).rglob("*.webp"))))
    print(f"Imagens: {sum(a for a, _ in pares) / 1e6:.1f} -> {sum(d for _, d in pares) / 1e6:.1f} MB (qualidade {QUALIDADE})")
