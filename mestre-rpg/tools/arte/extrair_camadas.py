"""Extrai camadas (sprites com fundo transparente) a partir das folhas geradas pela IA.

Como funciona:
  - 00-manequins.webp: os 4 corpos (magro, medio, forte, gordo) carecas, sobre fundo cinza liso.
  - Cada outra folha e a MESMA imagem editada pela IA com uma peca a mais
    (cabelo, armadura...). A peca e tudo que mudou em relacao aos manequins.
  - O corpo base vira camada removendo o fundo cinza.
  - Cada folha e cortada em 4 colunas, uma por tipo de corpo.

Uso: python3 extrair_camadas.py <pasta_fonte> <pasta_saida>
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

CORPOS = ["magro", "medio", "forte", "gordo"]
FUNDO = np.array([200, 200, 200], dtype=np.float32)  # #C8C8C8


def carregar(p):
    return np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)


def limpar(mascara, minimo=400):
    """Fecha buracos e tira pontinhos soltos."""
    m = ndimage.binary_closing(mascara, iterations=3)
    m = ndimage.binary_opening(m, iterations=2)
    m = ndimage.binary_fill_holes(m)
    rot, n = ndimage.label(m)
    if n:
        tam = ndimage.sum(m, rot, range(1, n + 1))
        manter = np.isin(rot, 1 + np.flatnonzero(tam >= minimo))
        m = m & manter
    return m


def alfa_suave(m):
    """Borda levemente suavizada para nao ficar serrilhada.
    Antes, come 2 pixels da borda para tirar o halo do fundo cinza."""
    m = ndimage.binary_erosion(m, iterations=2)
    a = ndimage.gaussian_filter(m.astype(np.float32), 0.8)
    a[m] = np.maximum(a[m], 0.5)
    return np.clip(a * 255, 0, 255).astype(np.uint8)


def sem_vaos(m, base, folha):
    """Tira pedacos de fundo cinza presos dentro da peca (entre braco e tronco, dedos, mechas)."""
    perto = lambda a: np.abs(a - np.median(a[:40].reshape(-1, 3), axis=0)).max(axis=2) < 15
    vao = ndimage.binary_opening(perto(base) & perto(folha) & m, iterations=2)
    rot, n = ndimage.label(vao)  # brilho de metal da manchas pequenas; vao de verdade e maior
    if n:
        tam = ndimage.sum(vao, rot, range(1, n + 1))
        vao &= np.isin(rot, 1 + np.flatnonzero(tam >= 250))
    return m & ~ndimage.binary_dilation(vao, iterations=2)


def mascara_corpo(base):
    fundo = np.median(base[:40].reshape(-1, 3), axis=0)
    m = ndimage.binary_opening(np.abs(base - fundo).max(axis=2) > 15, iterations=2)
    rot, n = ndimage.label(m)
    m = np.isin(rot, 1 + np.flatnonzero(ndimage.sum(m, rot, range(1, n + 1)) >= 5000))
    rot, n = ndimage.label(~m)  # so tapa buraco pequeno; vao entre braco e tronco fica aberto
    return m | np.isin(rot, 1 + np.flatnonzero(ndimage.sum(~m, rot, range(1, n + 1)) < 40))


def mascara_peca(base, folha, corpo):
    dif = np.abs(folha - base).max(axis=2)
    m = dif > 40
    # a peca tem que estar sobre o corpo ou fora do fundo cinza da folha
    fora_do_fundo = np.abs(folha - FUNDO).max(axis=2) > 18
    return sem_vaos(limpar(m & fora_do_fundo), base, folha)


def salvar(rgb, alfa, destino):
    img = np.dstack([rgb.astype(np.uint8), alfa])
    im = Image.fromarray(img, "RGBA")
    caixa = im.getbbox()  # corta o vazio, guarda o deslocamento
    im.crop(caixa).save(destino, "WEBP", quality=88, method=6)
    return caixa


def main(fonte, saida):
    fonte, saida = Path(fonte), Path(saida)
    saida.mkdir(parents=True, exist_ok=True)
    base = carregar(fonte / "00-manequins.webp")
    h, w, _ = base.shape
    col = w // 4
    m_corpo = mascara_corpo(base)

    manifesto = {"corpos": CORPOS, "largura": col, "altura": h, "camadas": {}}

    manifesto["posicoes"] = {c: {} for c in CORPOS}

    def cortar_e_salvar(rgb, m, nome):
        for i, c in enumerate(CORPOS):
            x0, x1 = i * col, (i + 1) * col
            d = saida / c
            d.mkdir(exist_ok=True)
            caixa = salvar(rgb[:, x0:x1], alfa_suave(m[:, x0:x1]), d / f"{nome}.webp")
            manifesto["posicoes"][c][nome] = list(caixa)  # x0, y0, x1, y1

    cortar_e_salvar(base, m_corpo, "corpo")
    manifesto["camadas"]["corpo"] = ["corpo"]

    for p in sorted(fonte.glob("*.webp")):
        if p.name.startswith("00-"):
            continue
        folha = carregar(p)
        if folha.shape != base.shape:
            print(f"pulando {p.name}: tamanho diferente")
            continue
        nome = p.stem  # ex.: cabelo-trancas
        tipo = nome.split("-")[0]
        m = mascara_peca(base, folha, m_corpo)
        cortar_e_salvar(folha, m, nome)
        manifesto["camadas"].setdefault(tipo, []).append(nome)
        print(f"{nome}: {int(m.sum())} pixels")

    (saida / "camadas.json").write_text(json.dumps(manifesto, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
