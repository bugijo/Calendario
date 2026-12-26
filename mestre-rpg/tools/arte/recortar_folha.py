"""Recorta as folhas novas do Gemini (4 armaduras ou 8 cabelos) em camadas transparentes.

A folha do Gemini e a base SEM rosto editada (ver content/art/folhas-gemini/PEDIDOS.md).
A peca e o que mudou em relacao a base, com tres correcoes:
  - alinhamento: o Gemini muda um pouco o tamanho e a posicao; alinhamos a folha na base antes de comparar;
  - pele: maos, pes e testa que o Gemini redesenhou sao do corpo, nao da peca (o corpo vem de outra camada);
  - cinza claro: cabelo prateado quase igual ao fundo some na diferenca; o contorno preto fecha a area
    e ela e preenchida. Vaos de fundo presos entre a peca e o corpo (rabo de cavalo, dreads) saem de novo.

Saida (pasta destino):
  corpos:  <nome>.webp  quadro 680x1530 alinhado ao corpo medio (mesmo quadro de prototipo-camadas/elastico)
  cabecas: <nome>-grande.webp  recorte na resolucao da folha (retrato grande), com posicao no recorte.json
           <nome>.webp         reduzido e posicionado na cabeca do corpo medio, quadro 680x1530
  recorte.json e previa.png (cada peca sobre o corpo medio).

Uso:
  python3 recortar_folha.py corpos  <base.png> <folha.jpg> <destino> --nomes a,b,c,d [--corpo corpo-medio.webp]
  python3 recortar_folha.py especies <base.png> <folha.jpg> <destino> --nomes cabeca-elfo,...,chifre-carneiro,... (8)
  python3 recortar_folha.py cabecas <base.png> <folha.jpg> <destino> --nomes a,b,c,d,e,f,g,h [--corpo ...]
Precisa de numpy, scipy, Pillow e opencv-python-headless.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

QUADRO = (680, 1530)  # largura, altura do quadro do corpo (igual a prototipo-camadas/elastico)
CORPO_PADRAO = Path(__file__).resolve().parents[2] / "content/art/prototipo-camadas/elastico/corpo-medio.webp"


# ---------- leitura e alinhamento ----------

def carregar_rgb(p):
    return np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)


def alinhar(base, folha):
    """Redimensiona a folha para o tamanho da base e corrige deslocamento/escala com ECC (afim)."""
    h, w, _ = base.shape
    f = cv2.resize(folha, (w, h), interpolation=cv2.INTER_LANCZOS4)
    red = 4
    cinza = lambda a: cv2.resize(cv2.cvtColor(a.astype(np.uint8), cv2.COLOR_RGB2GRAY), (w // red, h // red),
                                 interpolation=cv2.INTER_AREA).astype(np.float32)
    W = np.eye(2, 3, dtype=np.float32)
    try:
        _, W = cv2.findTransformECC(cinza(base), cinza(f), W, cv2.MOTION_AFFINE,
                                    (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
    except cv2.error:
        return f, np.eye(2, 3, dtype=np.float32)
    W[:, 2] *= red
    if np.abs(W[:, :2] - np.eye(2)).max() > 0.05 or np.abs(W[:, 2]).max() > 0.05 * w:
        return f, np.eye(2, 3, dtype=np.float32)  # alinhamento absurdo: fica so o redimensionamento
    al = cv2.warpAffine(f, W, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return al, W


# ---------- mascaras ----------

def cor_fundo(base):
    return np.median(base[:40].reshape(-1, 3), axis=0)


def eh_pele(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r > 175) & (g > 115) & (b > 75) & (r - b > 35) & (r - b < 125)


def eh_escuro(a):
    return a.sum(axis=2) < 300


def mascara_corpo(base, fundo):
    m = ndimage.binary_opening(np.abs(base - fundo).max(axis=2) > 15, iterations=2)
    return ndimage.binary_fill_holes(m)


def tirar_pequenos(m, minimo):
    rot, n = ndimage.label(m)
    if not n:
        return m
    tam = ndimage.sum(m, rot, range(1, n + 1))
    return np.isin(rot, 1 + np.flatnonzero(tam >= minimo))


def zona_de_pele(base):
    """Cabeca, pescoco e maos de cada manequim: a pele visivel sempre encosta nessas zonas."""
    rot, _ = ndimage.label(np.abs(base - cor_fundo(base)).max(axis=2) > 15)
    zona = np.zeros(rot.shape, bool)
    for i, (ys, xs) in enumerate(ndimage.find_objects(rot), 1):
        c = rot[ys, xs] == i
        if c.sum() < 3000:
            continue
        t, alt = ys.start, ys.stop - ys.start
        cx = xs.start + np.flatnonzero(c[int(alt * .05)]).mean()
        x0, x1 = max(xs.start - 40, 0), xs.stop + 40
        dx = np.abs(np.arange(x0, min(x1, rot.shape[1])) - cx)
        zona[t:t + int(alt * .175), x0:x1] |= dx < alt * .085
        zona[t + int(alt * .43):t + int(alt * .64), x0:x1] |= dx > alt * .09
    return zona


def pele_grande(base, folha, pele):
    """Perna, braco ou barriga de fora: area grande com o mesmo tom de pele da base."""
    tom = np.median(base[eh_pele(base)], axis=0)
    rot, n = ndimage.label(pele)
    ok = []
    for i, tam in enumerate(ndimage.sum(pele, rot, range(1, n + 1)), 1):
        if tam < 800:
            continue
        r, g, b = cor = np.median(folha[rot == i], axis=0)
        na_sombra = g / b < 1.27 and r / g > 1.2  # couro, areia e dourado tem bem menos azul
        if na_sombra or tam > 2500 and np.abs(cor - tom).max() < 18:
            ok.append(i)
    return np.isin(rot, ok)


def mascara_roupa(base, folha):
    """Roupa em fundo colorido: tudo que nao e fundo nem pele visivel.

    Nao compara com a base, porque malha cinza parece a regata e dourado parece pele.
    """
    fundo = cor_fundo(folha)
    # fundo: parte do verde exato e cresce so por contato; tecido verde, cercado de contorno preto, fica
    dist = np.abs(folha - fundo).max(axis=2)
    verde = ndimage.binary_propagation(ndimage.binary_opening(dist < 22, iterations=2), mask=dist <= 60)
    frente = tirar_pequenos(~verde, 600)
    r, g, b = folha[..., 0], folha[..., 1], folha[..., 2]
    # pele: rosada (dourado tem muito menos azul que verde; tecido creme e metal quase nao tem cor)
    pele = (r > 165) & (g > 100) & (b > 65) & (g - b < 50) & (r - g > 28)
    # xadrez e estampa: o tom rosado encosta direto no vermelho; pele tem sempre contorno preto no meio
    encosta = pele & ndimage.binary_dilation((r > 130) & (r - g > 75), iterations=2)
    pele &= ~(ndimage.uniform_filter(encosta.astype(np.float32), 41) > .12)
    onde = ndimage.binary_dilation(eh_pele(base), iterations=12)
    pele = tirar_pequenos(ndimage.binary_opening(pele & onde, iterations=1), 60)
    pele = tirar_pequenos(ndimage.binary_propagation(pele & zona_de_pele(base), mask=pele), 300) | pele_grande(base, folha, pele)  # brilho dourado solto nao e pele
    pele = ndimage.binary_dilation(pele, iterations=2) & ~(eh_escuro(folha))
    m = frente & ~pele
    # sobram as linhas da cabeca e das maos: finas, somem na abertura; o contorno da roupa volta
    nucleo = tirar_pequenos(ndimage.binary_opening(m, iterations=5), 600)
    return tirar_pequenos(m & ndimage.binary_dilation(nucleo, iterations=8), 3000)  # orelhas e dedos soltos saem


def cabelo_sobre_corpo(base, folha):
    """Mechas prateadas sobre a regata cinza e o colo: quase a mesma cor, a diferenca geral perde pedacos.

    Compara com o claro e o escuro da base numa vizinhanca, para o contorno deslocado nao contar.
    """
    lb, lf = base.mean(axis=2), folha.mean(axis=2)
    neutro = np.ptp(folha, axis=2) < 34
    novo = (lf > ndimage.maximum_filter(lb, 9) + 9) | (lf < ndimage.minimum_filter(lb, 9) - 9)
    rosada = ndimage.uniform_filter(np.ptp(base, axis=2), 9) > 45
    corpo = np.abs(base - cor_fundo(base)).max(axis=2) > 15
    m = corpo & neutro & (novo | rosada & ~ndimage.binary_dilation(eh_escuro(base), iterations=5))
    m = ndimage.binary_closing(m, iterations=4)
    m = ndimage.binary_fill_holes(tirar_pequenos(m, 60)) & (neutro | eh_escuro(folha))
    return tirar_pequenos(ndimage.binary_opening(m, iterations=1), 60)


def mascara_cabeca(base, folha):
    """Cabeca inteira de uma celula (pele, orelhas, focinho), cortada na linha do queixo."""
    fundo = cor_fundo(folha)
    frente = tirar_pequenos(np.abs(folha - fundo).max(axis=2) > 60, 600)
    q = medir_cabeca(base, cor_fundo(base))["queixo"]
    escuro, h, w = eh_escuro(folha), *folha.shape[:2]
    pescoco = np.flatnonzero(frente[q + 32])  # so o pescoco fica embaixo do queixo
    corte = np.full(w, float(q + 8))
    x0, x1 = pescoco[0], pescoco[-1]
    corte[x0:x1 + 1] = np.nan
    for x in range(x0 + 10, x1 - 9):
        ys = np.flatnonzero(escuro[q - 70:q + 28, x]) + q - 70
        if len(ys):
            ini = ys[-1]
            while escuro[ini - 1, x]:
                ini -= 1
            if ys[-1] - ini < 26:
                corte[x] = ys[-1] + 1
    ok = ~np.isnan(corte)
    corte = np.interp(np.arange(w), np.flatnonzero(ok), corte[ok])
    # nas laterais do pescoco segue a linha do maxilar, sem levar o contorno do pescoco
    for lado in (range(x0 - 1, x0 + 11), range(x1 - 10, x1 + 2)):
        for x in lado:
            corte[x] = min(corte[x], corte[x0 + 11] if x < w // 2 else corte[x1 - 11])
    return tirar_pequenos(frente & (np.arange(h)[:, None] <= corte), 600)


def mascara_chifre(base, folha):
    """Chifres e outras pecas claras presas na cabeca: tudo que nao e fundo nem pele nem corpo antigo."""
    fundo = cor_fundo(folha)
    frente = np.abs(folha - fundo).max(axis=2) > 60
    rg = folha[..., 0] - folha[..., 1]  # pele e rosada (vermelho bem acima do verde); osso, metal e pano claro nao
    mudou = ndimage.binary_closing(np.abs(folha - base).max(axis=2) > 12, iterations=4)
    osso = frente & (rg < 34) & ~eh_escuro(folha) & mudou
    osso = tirar_pequenos(ndimage.binary_opening(osso, iterations=1), 60)
    junto = ndimage.binary_closing(np.pad(osso, 20), iterations=9)[20:-20, 20:-20]  # as estrias pretas separam o chifre em gomos
    grande = tirar_pequenos(junto, 2500)
    m = grande & frente & ((rg < 34) | eh_escuro(folha))
    m |= ndimage.binary_dilation(grande, iterations=8) & eh_escuro(folha) & frente  # contorno
    m = ndimage.binary_opening(m, iterations=2)
    rot, n = ndimage.label(~m)  # furinhos dentro da peca voltam
    if n:
        m |= np.isin(rot, 1 + np.flatnonzero(ndimage.sum(~m, rot, range(1, n + 1)) < 300)) & frente
    return tirar_pequenos(m, 1500)


def mascara_peca(base, folha, tipo):
    fundo = cor_fundo(base)
    if tipo == "corpos" and np.ptp(cor_fundo(folha)) > 40:
        return mascara_roupa(base, folha)
    dif = np.abs(folha - base).max(axis=2)
    escuro_b = ndimage.binary_dilation(eh_escuro(base), iterations=3)
    novo_escuro = eh_escuro(folha) & ~escuro_b
    m = (dif > 40) | novo_escuro
    m = ndimage.binary_opening(m, iterations=2)  # linhas fantasmas finas do contorno deslocado
    m = ndimage.binary_closing(m, iterations=3)
    m = tirar_pequenos(m, 400)
    cheio = ndimage.binary_fill_holes(m)
    buracos = cheio & ~m

    # buracos da cor do fundo e lisos: vao (fundo preso) ou interior claro do cabelo?
    fundo_f = cor_fundo(folha)  # o Gemini devolve o fundo num tom um pouco diferente do da base
    perto_fundo = np.abs(folha - fundo_f).max(axis=2) < 18
    liso = ndimage.uniform_filter(folha.mean(axis=2), 7)
    liso = np.abs(folha.mean(axis=2) - liso) < 4
    contorno_velho = eh_escuro(base) & eh_escuro(folha)  # contorno do corpo que continua igual
    rot, n = ndimage.label(buracos)
    tirar = np.zeros_like(m)
    for i in range(1, n + 1):
        b = rot == i
        if b.sum() < 250:
            continue
        if (perto_fundo & liso)[b].mean() < 0.6:
            continue  # nao parece fundo: e parte da peca
        anel = ndimage.binary_dilation(b, iterations=4) & ~b
        toca_corpo = contorno_velho[anel].mean() > 0.12
        if tipo == "corpos" or toca_corpo:
            tirar |= b
    m = cheio & ~tirar

    # pele redesenhada (maos, pes, testa) e area igual a base sobre o corpo voltam para a camada do corpo
    corpo = mascara_corpo(base, fundo)
    pele = eh_pele(folha) & eh_pele(base)
    igual = (dif < 25) & corpo & ~novo_escuro
    igual = tirar_pequenos(ndimage.binary_opening(igual, iterations=2), 3000)  # so areas grandes (malha parece tecido)
    m &= ~(ndimage.binary_opening(pele, iterations=1) | igual)
    # furinhos (brilho do metal parecido com o tecido da base) voltam
    rot, n = ndimage.label(~m)
    if n:
        tam = ndimage.sum(~m, rot, range(1, n + 1))
        m |= np.isin(rot, 1 + np.flatnonzero(tam < 300))
    m = tirar_pequenos(ndimage.binary_opening(m, iterations=1), 600)
    # halo: borda da peca com cor de fundo (contorno deslocado / antisserrilhado do fundo)
    borda = m & ~ndimage.binary_erosion(m, iterations=4)
    parece_fundo = np.abs(folha - fundo_f).max(axis=2) < 30
    halo = borda & parece_fundo
    # onde a base tinha corpo e a folha mostra fundo, o Gemini so encolheu/deslocou o corpo: nao e peca
    sumiu = ndimage.binary_opening(parece_fundo & corpo, iterations=1)
    m = tirar_pequenos(m & ~halo & ~sumiu, 600)
    # linhas finas soltas (contorno da cabeca, orelhas e maos redesenhado): so fica o que encosta na peca
    nucleo = tirar_pequenos(ndimage.binary_opening(m, iterations=4), 600)
    m = nucleo | (m & ndimage.binary_dilation(nucleo, iterations=8))
    if np.ptp(fundo_f) > 40:
        # fundo colorido (chroma): nenhuma cor de fundo fica na peca (vaos pequenos entre braco e tronco, mechas)
        dist = np.abs(folha - fundo_f).max(axis=2)
        m &= ~ndimage.binary_dilation(dist < 45, iterations=1)
        if tipo == "cabecas":
            extra = cabelo_sobre_corpo(base, folha)
            m |= ndimage.binary_propagation(extra & ndimage.binary_dilation(m, iterations=6), mask=extra)
            pele = (folha[..., 0] - folha[..., 2] > 45) & ~eh_escuro(folha)  # cabelo e prateado: cor quente e resto de pele
            m = tirar_pequenos(m & ~ndimage.binary_dilation(ndimage.binary_opening(pele), iterations=1), 150)
    return m


def tirar_reflexo(rgba, fundo):
    """Tira o reflexo da cor do fundo (ex.: verde) na borda da peca."""
    m = rgba[..., 3] > 0
    borda = m & ~ndimage.binary_erosion(m, iterations=8)
    rgb = rgba[..., :3].astype(np.float32)
    k = int(np.argmax(fundo))  # canal dominante do fundo
    outros = [c for c in range(3) if c != k]
    lim = rgb[..., outros].max(axis=2)
    excesso = borda & (rgb[..., k] - lim > 8)
    rgb[..., k] = np.where(excesso, lim, rgb[..., k])
    out = rgba.copy()
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return out


def alfa_suave(m):
    m = ndimage.binary_erosion(m, iterations=1)
    a = ndimage.gaussian_filter(m.astype(np.float32), 0.8)
    a[m] = np.maximum(a[m], 0.5)
    return np.clip(a * 255, 0, 255).astype(np.uint8)


# ---------- geometria da cabeca ----------

def medir_cabeca(rgb, fundo):
    """Topo do cranio, queixo, centro e largura do cranio (a 25% da altura), pela area de pele do rosto."""
    corpo = np.abs(rgb - fundo).max(axis=2) > 15
    ys = np.flatnonzero(corpo.any(axis=1))
    topo = ys[0]
    linha = np.flatnonzero(corpo[topo + 25])
    cx = int((linha[0] + linha[-1]) / 2)
    reg, _ = ndimage.label(~eh_escuro(rgb) & corpo)
    face = reg == reg[topo + 25, cx]
    fy = np.flatnonzero(face.any(axis=1))
    t, q = fy[0], fy[-1]
    y25 = int(t + 0.25 * (q - t))
    xs = np.flatnonzero(face[y25])
    return dict(topo=int(t), queixo=int(q), cx=float((xs[0] + xs[-1]) / 2), largura=float(xs[-1] - xs[0]))


def corpo_medio(caminho, fundo):
    rgba = np.asarray(Image.open(caminho).convert("RGBA"), dtype=np.float32)
    a = rgba[..., 3:] / 255.0
    rgb = rgba[..., :3] * a + fundo * (1 - a)
    return rgba, rgb


# ---------- composicao e gravacao ----------

def compor(camadas, fundo=(34, 38, 46)):
    out = np.full((*camadas[0].shape[:2], 3), fundo, np.float32)
    for c in camadas:
        a = c[..., 3:].astype(np.float32) / 255.0
        out = out * (1 - a) + c[..., :3] * a
    return out.astype(np.uint8)


def gravar(rgba, destino):
    Image.fromarray(rgba.astype(np.uint8), "RGBA").save(destino, "WEBP", quality=90, method=4)


def recortar(tipo, base_p, folha_p, destino, nomes, corpo_p=CORPO_PADRAO, ajustar=True):
    destino = Path(destino)
    destino.mkdir(parents=True, exist_ok=True)
    base = carregar_rgb(base_p)
    folha, W = alinhar(base, carregar_rgb(folha_p)) if ajustar else (carregar_rgb(folha_p), np.eye(2, 3))
    fundo = cor_fundo(base)
    h, w, _ = base.shape
    m = np.zeros((h, w), bool) if tipo == "especies" else mascara_peca(base, folha, tipo)
    corpo_rgba, corpo_rgb = corpo_medio(corpo_p, fundo)
    cab_corpo = medir_cabeca(corpo_rgb, fundo)
    celulas = [(0, h, i * w // 4, (i + 1) * w // 4) for i in range(4)] if tipo == "corpos" else \
        [(r * h // 2, (r + 1) * h // 2, i * w // 4, (i + 1) * w // 4) for r in range(2) for i in range(4)]
    if len(nomes) != len(celulas):
        raise SystemExit(f"{tipo} precisa de {len(celulas)} nomes, recebi {len(nomes)}")
    manifesto = {"tipo": tipo, "folha": Path(folha_p).name, "base": Path(base_p).name,
                 "alinhamento": np.round(W, 4).tolist(), "quadro": list(QUADRO), "pecas": {}}
    previas = []
    for nome, (y0, y1, x0, x1) in zip(nomes, celulas):
        rgb, mm = folha[y0:y1, x0:x1], m[y0:y1, x0:x1]
        if tipo == "especies":  # o nome diz o que recortar: cabeca-* (cabeca toda) ou chifre-*
            mm = (mascara_cabeca if nome.startswith("cabeca-") else mascara_chifre)(base[y0:y1, x0:x1], rgb)
        rgba = np.dstack([np.clip(rgb, 0, 255), alfa_suave(mm)]).astype(np.uint8)
        if np.ptp(fundo) > 40:  # fundo colorido (chroma): tira o reflexo na borda
            rgba = tirar_reflexo(rgba, fundo)
        cab = medir_cabeca(base[y0:y1, x0:x1], fundo)
        if tipo == "corpos":
            # mesma escala do corpo medio; centraliza pela cabeca e alinha o topo do cranio
            s = 1.0
        else:
            s = cab_corpo["largura"] / cab["largura"]
            caixa = Image.fromarray(rgba).getbbox()
            if caixa:
                gravar(rgba[caixa[1]:caixa[3], caixa[0]:caixa[2]], destino / f"{nome}-grande.webp")
            manifesto["pecas"].setdefault(nome, {})["grande"] = {
                "arquivo": f"{nome}-grande.webp", "caixa": list(caixa) if caixa else None,
                "cabeca": cab}
        tx = cab_corpo["cx"] - s * cab["cx"]
        ty = cab_corpo["topo"] - s * cab["topo"]
        M = np.float32([[s, 0, tx], [0, s, ty]])
        pre = rgba.astype(np.float32)
        pre[..., :3] *= pre[..., 3:] / 255.0  # alfa pre-multiplicado evita halo ao reduzir
        q = cv2.warpAffine(pre, M, QUADRO, flags=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR, borderValue=0)
        cor = q[..., :3] / np.maximum(q[..., 3:] / 255.0, 1e-3)
        q = np.dstack([np.clip(cor, 0, 255), q[..., 3]]).astype(np.uint8)
        gravar(q, destino / f"{nome}.webp")
        manifesto["pecas"].setdefault(nome, {}).update(
            {"arquivo": f"{nome}.webp", "escala": round(float(s), 4),
             "deslocamento": [round(float(tx), 1), round(float(ty), 1)], "pixels": int(mm.sum())})
        previas.append(compor([corpo_rgba, q]))
    (destino / "recorte.json").write_text(json.dumps(manifesto, indent=2, ensure_ascii=False))
    grade = np.hstack(previas) if tipo == "corpos" else np.vstack([np.hstack(previas[:4]), np.hstack(previas[4:])])
    Image.fromarray(grade).save(destino / "previa.png")
    return manifesto


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tipo", choices=["corpos", "cabecas", "especies"])
    ap.add_argument("base")
    ap.add_argument("folha")
    ap.add_argument("destino")
    ap.add_argument("--nomes", required=True, help="nomes das pecas separados por virgula, na ordem da folha")
    ap.add_argument("--corpo", default=str(CORPO_PADRAO), help="corpo medio (RGBA 680x1530)")
    a = ap.parse_args()
    man = recortar(a.tipo, a.base, a.folha, a.destino, [n.strip() for n in a.nomes.split(",")], a.corpo)
    for n, p in man["pecas"].items():
        print(f"{n}: {p['pixels']} pixels, escala {p['escala']}")


if __name__ == "__main__":
    main()
