"""Testes do recorte com imagens sinteticas.  Rodar: python3 tools/arte/test_recortar_folha.py  (ou pytest)."""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import recortar_folha as R  # noqa: E402

VERDE = (0, 177, 64)
CINZA = (203, 202, 202)
PELE = (240, 192, 160)
PRATA = (210, 210, 214)


def cabeca(fundo, h=600, w=800):
    """Fundo liso, pescoco e cabeca de pele com contorno preto."""
    img = np.full((h, w, 3), fundo, np.uint8)
    cv2.rectangle(img, (360, 380), (440, 600), PELE, -1)
    cv2.rectangle(img, (360, 380), (440, 600), (0, 0, 0), 6)
    cv2.ellipse(img, (400, 300), (110, 140), 0, 0, 360, PELE, -1)
    cv2.ellipse(img, (400, 300), (110, 140), 0, 0, 360, (0, 0, 0), 6)
    return img


def com_cabelo(base, deslocar=3):
    """Cabelo prateado (cor parecida com o fundo cinza) por cima da cabeca, com o desenho um pouco deslocado."""
    f = base.copy()
    cv2.ellipse(f, (400, 230), (170, 130), 0, 180, 360, PRATA, -1)
    cv2.rectangle(f, (230, 230), (290, 470), PRATA, -1)  # mecha lateral comprida, encostada no pescoco
    cv2.ellipse(f, (400, 230), (170, 130), 0, 180, 360, (0, 0, 0), 6)
    cv2.line(f, (230, 230), (570, 230), (0, 0, 0), 6)
    cv2.rectangle(f, (230, 230), (290, 470), (0, 0, 0), 6)
    for x in range(260, 560, 30):  # fios
        cv2.line(f, (x, 140), (x + 10, 225), (90, 90, 95), 2)
    M = np.float32([[1, 0, deslocar], [0, 1, 0]])
    f = cv2.warpAffine(f, M, (f.shape[1], f.shape[0]), borderMode=cv2.BORDER_REPLICATE)
    ruido = np.random.default_rng(1).normal(0, 2, f.shape)
    return np.clip(f + ruido, 0, 255).astype(np.float32)


def area_cabelo(h=600, w=800):
    m = np.zeros((h, w), np.uint8)
    cv2.ellipse(m, (400, 230), (160, 120), 0, 180, 360, 1, -1)
    cv2.rectangle(m, (240, 240), (280, 460), 1, -1)
    return m.astype(bool)


def area_rosto(h=600, w=800):
    m = np.zeros((h, w), np.uint8)
    cv2.ellipse(m, (400, 330), (90, 100), 0, 0, 360, 1, -1)
    return m.astype(bool) & ~area_cabelo(h, w)


def recorte(fundo):
    base = cabeca(fundo).astype(np.float32)
    folha, _ = R.alinhar(base, com_cabelo(base.astype(np.uint8)))
    return R.mascara_peca(base, folha, "cabecas"), folha


def test_cabelo_em_fundo_verde_sai_inteiro_sem_rosto_e_sem_verde():
    m, folha = recorte(VERDE)
    assert m[area_cabelo()].mean() > 0.9, m[area_cabelo()].mean()
    assert m[area_rosto()].mean() < 0.05, m[area_rosto()].mean()
    verde = np.abs(folha - np.array(VERDE)).max(axis=2) < 45
    assert (m & verde).sum() == 0


def test_alinhamento_corrige_deslocamento():
    base = cabeca(VERDE).astype(np.float32)
    f = cv2.warpAffine(base, np.float32([[1, 0, 6], [0, 1, 0]]), (800, 600), borderMode=cv2.BORDER_REPLICATE)
    _, W = R.alinhar(base, f)
    assert abs(W[0, 2] - 6) < 1.5 and abs(W[1, 2]) < 1.5, W


def test_vao_de_fundo_entre_peca_e_corpo_sai_na_folha_de_roupa():
    base = np.full((600, 800, 3), VERDE, np.uint8)
    cv2.rectangle(base, (300, 100), (500, 590), (128, 128, 128), -1)  # tronco
    cv2.rectangle(base, (300, 100), (500, 590), (0, 0, 0), 6)
    f = base.copy()
    cv2.rectangle(f, (240, 90), (560, 300), (40, 50, 90), -1)  # manga/capa larga com vao no meio
    cv2.rectangle(f, (240, 90), (560, 300), (0, 0, 0), 6)
    cv2.rectangle(f, (250, 150), (290, 250), VERDE, -1)  # vao de fundo preso dentro da roupa
    m = R.mascara_peca(base.astype(np.float32), f.astype(np.float32), "corpos")
    assert m[160:240, 260:280].mean() < 0.05
    assert m[120:280, 320:480].mean() > 0.9


def test_roupa_com_cores_parecidas_com_a_base_sai_inteira():
    """Malha cinza sobre regata cinza e dourado sobre pele ja sumiram do recorte (clerigo)."""
    base = np.full((600, 800, 3), VERDE, np.uint8)
    cv2.rectangle(base, (300, 60), (500, 590), PELE, -1)
    cv2.rectangle(base, (300, 200), (500, 400), (150, 150, 150), -1)  # regata
    cv2.rectangle(base, (300, 60), (500, 590), (0, 0, 0), 6)
    f = base.copy()
    cv2.rectangle(f, (300, 180), (500, 420), (152, 152, 154), -1)  # malha da cor da regata
    cv2.rectangle(f, (300, 420), (500, 500), (222, 184, 100), -1)  # barra dourada sobre a pele
    cv2.rectangle(f, (300, 180), (500, 500), (0, 0, 0), 6)
    m = R.mascara_peca(base.astype(np.float32), f.astype(np.float32), "corpos")
    assert m[190:410, 310:490].mean() > 0.99
    assert m[430:490, 310:490].mean() > 0.99
    assert m[80:165, 312:488].mean() < 0.01 and m[515:580, 312:488].mean() < 0.01  # pele fica no corpo


def test_cabeca_de_especie_leva_orelha_e_para_no_queixo():
    from pathlib import Path
    from recortar_folha import carregar_rgb, mascara_cabeca, mascara_chifre
    pasta = Path(__file__).resolve().parents[2] / "content/art/folhas-gemini"
    base = carregar_rgb(pasta / "base-8-cabecas-sem-rosto-verde.png")
    folha = carregar_rgb(pasta / "recebidas/especies-01.jpg")
    if base.shape != folha.shape:
        import cv2
        folha = cv2.resize(folha, (base.shape[1], base.shape[0]), interpolation=cv2.INTER_AREA)
    h, w = base.shape[0] // 2, base.shape[1] // 4
    humano, elfo = mascara_cabeca(base[:h, :w], base[:h, :w]), mascara_cabeca(base[:h, :w], folha[:h, :w])
    larg = lambda m: np.ptp(np.flatnonzero(m.any(axis=0)))
    assert larg(elfo) > larg(humano) * 1.15               # orelhas compridas entraram
    assert abs(np.flatnonzero(elfo.any(axis=1))[-1] - np.flatnonzero(humano.any(axis=1))[-1]) < 12  # sem pescoco
    chifre = mascara_chifre(base[:h, 3 * w:], folha[:h, 3 * w:])
    assert chifre[:, :w // 2].sum() > 5000 and chifre[:, w // 2:].sum() > 5000  # um de cada lado


def _folha(nome, base):
    import cv2
    from pathlib import Path
    pasta = Path(__file__).resolve().parents[2] / "content/art/folhas-gemini"
    b = R.carregar_rgb(pasta / base)
    f, _ = R.alinhar(b, R.carregar_rgb(pasta / "recebidas" / nome))
    return b, f


def test_tecido_verde_e_bronze_saem_sem_furos():
    from scipy import ndimage
    for nome, i in (("roupas-03.jpg", 2), ("roupas-05.jpg", 0)):  # manto esmeralda, lamelar de bronze
        b, f = _folha(nome, "base-4-corpos-sem-rosto-verde.png")
        w = b.shape[1] // 4
        m = R.mascara_peca(b, f, "corpos")[:, i * w:(i + 1) * w]
        peito = m[420:700, w // 2 - 70:w // 2 + 70]
        assert peito.mean() > 0.995, (nome, peito.mean())


def test_xadrez_rosado_fica_e_braco_de_fora_sai():
    b, f = _folha("roupas-raca-halfling.jpg", "base-4-corpos-sem-rosto-verde.png")
    w = b.shape[1] // 4
    m = R.mascara_peca(b, f, "corpos")[:, w:2 * w]
    assert m[660:720, 145:170].mean() > 0.97, m[660:720, 145:170].mean()  # manga do taverneiro
    b, f = _folha("roupas-raca-draconato.jpg", "base-4-corpos-sem-rosto-verde.png")
    m = R.mascara_peca(b, f, "corpos")[:, 2 * w:3 * w]
    assert not m[495:505, 205:215].any()  # pele entre a manta e as faixas do nomade


def test_mecha_sobre_a_regata_sai_inteira():
    b, f = _folha("cabelos-03.jpg", "base-8-cabecas-sem-rosto-verde.png")
    h, w = b.shape[0] // 2, b.shape[1] // 4
    m = R.mascara_peca(b, f, "cabecas")[:h, :w]
    linhas = m[600:690, 180:270].sum(axis=1)  # mecha esquerda do cabelo longo com franja
    assert linhas.min() > 25, linhas.min()


if __name__ == "__main__":
    for nome, fn in list(globals().items()):
        if nome.startswith("test_"):
            fn()
            print("ok", nome)
