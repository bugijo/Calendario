"""Fila de folhas do Gemini: monta os pedidos, guarda o que ja foi feito e recorta as folhas em grade.

  python3 tools/arte/fila.py estado              folhas feitas e pendentes
  python3 tools/arte/fila.py pedido [folha]      texto para colar no Gemini (sem folha: a proxima pendente)
  python3 tools/arte/fila.py pedidos             grava fila/pedidos/<folha>.txt (anexar no Gemini)
  python3 tools/arte/fila.py receber <folha> <imagem baixada>   guarda, recorta e grava a previa

As folhas ficam em content/art/folhas-gemini/fila/*.txt: "@ folha | tipo | CxL | fundo" e uma linha por peca
"id | nome | descricao em ingles". Peca nova = linha nova numa folha nova; nada aqui muda.
Precisa de numpy, scipy, Pillow (e opencv para roupas).
"""
import json
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ARTE = Path(__file__).resolve().parents[2] / "content/art"
FILA = ARTE / "folhas-gemini/fila"
RECEBIDAS = ARTE / "folhas-gemini/recebidas"
SAIDA = ARTE / "biblioteca"
ESTILO = ("Style: modern graphic novel illustration, bold clean black ink outlines, flat colors, hard cel shading. "
          "Widescreen 16:9, highest resolution, sharp crisp lines. No text, no letters, no numbers, no labels, no watermark.")
FUNDO = {"verde": "flat pure green (#00B140)", "magenta": "flat pure magenta (#FF00FF)"}
SOLTAS = {
    "arma": "fantasy RPG weapons and gear. Each one is drawn perfectly VERTICAL, seen from the front, tip or head pointing UP and grip or handle at the BOTTOM",
    "escudo": "fantasy RPG shields and handheld objects, each seen from the front, upright",
    "item": "fantasy RPG inventory items, each seen in a clear three-quarter view",
    "monstro": "fantasy RPG monsters, each one FULL BODY in a dynamic pose, facing slightly to the left",
    "npc": "fantasy RPG characters, each one FULL BODY from head to feet, standing, front view, expressive face, adult proportions unless described otherwise",
}
CENAS = {
    "cena": "fantasy RPG background scenes, eye level, atmospheric lighting, no people",
    "palco": "fantasy RPG story scenes from one same adventure",
    "cidade": "fantasy RPG city locations, wide establishing views, atmospheric lighting, no main characters",
    "mapa": "fantasy RPG maps, strictly TOP-DOWN view from directly above, readable for tabletop play, no characters, no grid lines",
}


def folhas():
    out = {}
    for arq in sorted(FILA.glob("*.txt")):
        for linha in arq.read_text().splitlines():
            linha = linha.strip()
            if not linha or linha.startswith("#"):
                continue
            c = [x.strip() for x in linha.lstrip("@").split("|")]
            if linha.startswith("@"):
                col, lin = map(int, c[2].split("x"))
                atual = out[c[0]] = {"id": c[0], "tipo": c[1], "col": col, "lin": lin, "fundo": c[3], "pecas": [],
                                     **dict(x.split("=", 1) for x in c[4:])}
            else:
                atual["pecas"].append({"id": c[0], "nome": c[1], "desc": c[2], **dict(x.split("=", 1) for x in c[3:])})
    for f in out.values():
        if len(f["pecas"]) != f["col"] * f["lin"]:
            sys.exit(f"{f['id']}: {len(f['pecas'])} pecas numa grade {f['col']}x{f['lin']}")
    return out


def feita(f):
    return (RECEBIDAS / f"{f['id']}.jpg").exists()


def pedido(f):
    c, l, n = f["col"], f["lin"], len(f["pecas"])
    lista = " ".join(f"Row {r + 1}: " + "; ".join(f"{r * c + i + 1}) {p['desc']}" for i, p in enumerate(f["pecas"][r * c:(r + 1) * c])) + "."
                     for r in range(l))
    if f["tipo"] == "roupa":
        return ("Edit this exact image. It shows the same faceless bald mannequin sixteen times (2 rows of 8) on a flat green screen background. "
                "The faces are intentionally BLANK: do NOT draw eyes, eyebrows, nose, mouth or any facial feature; the face area must stay plain flat skin exactly as it is. "
                "Dress each one in a DIFFERENT full outfit with long sleeves, long trousers and boots, fitted to the body. " + lista +
                " Keep EVERYTHING else pixel-identical: same poses, same positions, same size, same bald blank heads, same ears, same flat pure green background with no gradient "
                "and no green reflections on the figures. No hair, no helmets, no hoods over the head, no weapons, no capes, no shadows on the floor. Hands stay bare and in place. " + ESTILO)
    if f["tipo"] == "palco":
        lista = ("The attached image is the CAST: use exactly these characters, same faces, clothes and colors. Top row from left: A Marta, B Bruno, C Tome, D goblin with spear. "
                 "Bottom row from left: E goblin, F goblin chief Grakk, G crystal crawler. " + lista +
                 " STAGING RULES for every panel: camera at adult eye level, so the horizon line is at about 45% of the panel height; the floor is visible and flat; "
                 "the LEFT THIRD of the foreground floor is completely EMPTY, with no furniture, no objects and no people, because another character will be added there later; "
                 "nothing stands between the camera and that empty floor. Goblins are about half the height of an adult human. Characters are drawn INSIDE the place, with correct perspective, "
                 "feet on the floor, soft contact shadow, and the same light and color mood as the place. ")
    if f["tipo"] in CENAS:
        return (f"Create one image: a contact sheet of exactly {n} separate {CENAS[f['tipo']]}, arranged in a perfect grid of {c} equal columns and {l} equal rows. "
                "Every panel is a full rectangle of identical size, separated only by a thin straight pure white line; no outer border. " + lista + " " + ESTILO)
    return (f"Create one image: a sprite sheet of exactly {n} separate {SOLTAS[f['tipo']]}. Arrange them in a perfect grid of {c} columns and {l} rows, one per cell, centered, "
            f"similar visual size, each filling about 80% of its cell, never touching or overlapping its neighbours or the image edges. Background: one single {FUNDO[f['fundo']]} "
            "color everywhere, including inside holes and gaps, with no gradient, no cell borders, no shadows on the ground and no colored reflections on the subjects. " + lista + " " + ESTILO)


# ---------- recorte ----------

def transparencia(rgb, fundo):
    """Quanto cada pixel tem de peca (0 a 1) supondo que o resto e fundo, e a cor da peca sozinha ("cor para alfa")."""
    a = np.where(rgb > fundo, (rgb - fundo) / np.maximum(255 - fundo, 90), (fundo - rgb) / np.maximum(fundo, 90)).max(axis=2)
    cor = fundo + (rgb - fundo) / np.maximum(a, .02)[..., None]
    return np.clip((a - .1) / .9, 0, 1), np.clip(cor, 0, 255)


def separar(rgb, f):
    """Dono (celula) de cada pixel que nao e fundo, com alfa e cor sem o fundo.

    O fundo cresce a partir da borda e dos vaos lisos e para no contorno preto. Brilho e fumaca, que o Gemini
    mistura com o fundo, ficam meio transparentes em vez de virar mancha verde.
    """
    (h, w, _), col, lin = rgb.shape, f["col"], f["lin"]
    borda = np.concatenate([rgb[:12].reshape(-1, 3), rgb[-12:].reshape(-1, 3), rgb[:, :12].reshape(-1, 3), rgb[:, -12:].reshape(-1, 3)])
    fundo = np.median(borda, axis=0)
    a, limpa = transparencia(rgb, fundo)
    viva = f["fundo"] == "magenta"  # nada nas criaturas tem essa cor: da para limpar ate as frestas
    dist = np.abs(rgb - fundo).max(axis=2)
    semente = dist < 80 if viva else ndimage.binary_opening(dist < 26, iterations=1)
    yy, xx = np.mgrid[0:h, 0:w]
    grade = np.minimum(yy * lin // h, lin - 1) * col + np.minimum(xx * col // w, col - 1)
    # vao=1 na fila: buraco tingido pelo brilho da peca (corda do arco de fogo) tambem e fundo
    vao = np.isin(grade, [i for i, p in enumerate(f["pecas"]) if p.get("vao")])
    semente |= ndimage.binary_opening(vao & (a < .4), iterations=2)
    tinta = rgb.max(axis=2) < 115
    fora = ndimage.binary_propagation(semente, mask=(a < .5) & ~tinta)
    # brilho forte so perto do fundo: mais longe que isso e cor clara da peca que vazou por uma falha do contorno
    miolo = (yy > 40) & (yy < h - 40)  # cabo cortado na beira da folha fica sem contorno: ali o brilho nao entra
    fora = ndimage.binary_dilation(fora, iterations=2 if f["tipo"] in ("monstro", "npc") else 10, mask=(a < .9) & ~tinta & miolo) | fora
    fora = ndimage.binary_dilation(fora, iterations=2)
    alfa = np.where(fora, a, 1).astype(np.float32)
    cor = np.where(fora[..., None], limpa, rgb)
    if viva:  # borda com a cor de dentro (o contorno), sem franja verde ou rosa
        solido = ndimage.binary_erosion(~fora)
        longe, (iy, ix) = ndimage.distance_transform_edt(~solido, return_indices=True)
        cor = np.where(((longe > 0) & (longe < 5))[..., None], rgb[iy, ix], cor)
    frente = alfa > .12
    rot, n = ndimage.label(frente)
    tam = ndimage.sum(frente, rot, range(1, n + 1))
    centros = ndimage.center_of_mass(frente, rot, range(1, n + 1))
    dono = np.full((h, w), -1)
    for i, (sl, t, (cy, cx)) in enumerate(zip(ndimage.find_objects(rot), tam, centros), 1):
        if t < 40:
            continue
        lar, alt = sl[1].stop - sl[1].start, sl[0].stop - sl[0].start
        aqui = rot[sl] == i
        if lar > 1.45 * w / col or alt > 1.45 * h / lin:  # duas pecas coladas: corta na linha da grade
            dono[sl][aqui] = grade[sl][aqui]
        else:  # cada parte solta vai inteira para a celula do seu centro
            dono[sl][aqui] = min(int(cy * lin / h), lin - 1) * col + min(int(cx * col / w), col - 1)
    return dono, alfa, cor


def peca_solta(m, alfa, cor):
    ys, xs = np.nonzero(m & (alfa > .3))
    s = np.s_[max(ys.min() - 6, 0):ys.max() + 7, max(xs.min() - 6, 0):xs.max() + 7]
    return Image.fromarray(np.dstack([cor[s], np.where(m, alfa, 0)[s] * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def linhas_brancas(rgb, col, lin):
    """Limites reais dos paineis: procura a linha branca perto de cada divisao esperada."""
    claro = rgb.min(axis=2) > 200
    def cortes(perfil, n):
        t, out = len(perfil), [(0, 0)]
        for i in range(1, n):
            a, b = int(t * i / n - t * .03), int(t * i / n + t * .03)
            bons = np.flatnonzero(perfil[a:b] > .8)
            out.append((a + bons[0], a + bons[-1] + 1) if len(bons) else (t * i // n, t * i // n))
        return out + [(t, t)]
    return cortes(claro.mean(axis=0), col), cortes(claro.mean(axis=1), lin)


def recortar(f, imagem):
    im = Image.open(imagem).convert("RGB")
    rgb, pasta = np.asarray(im, np.float32), SAIDA / f["tipo"]
    pasta.mkdir(parents=True, exist_ok=True)
    c, l, faltas, prontas = f["col"], f["lin"], [], []
    if f["tipo"] in CENAS:
        X, Y = linhas_brancas(rgb, c, l)
    else:
        dono, alfa, cor = separar(rgb, f)
    for i, p in enumerate(f["pecas"]):
        destino = pasta / f"{p['id']}.webp"
        if p.get("refazer"):  # esta figura nao serviu: vem de outra folha
            continue
        if f["tipo"] in CENAS:
            x, y = i % c, i // c
            q = im.crop((X[x][1] + 4, Y[y][1] + 4, X[x + 1][0] - 4, Y[y + 1][0] - 4))
            q.save(destino, "WEBP", quality=88)
        else:
            m = dono == i
            if m.sum() < 1500:
                faltas.append(p["id"])
                continue
            q = peca_solta(m, alfa, cor)
            if p.get("corta"):  # cabo que sai da folha termina manchado: tira a ponta
                q = q.crop((0, 0, q.width, q.height - int(p["corta"])))
            q.save(destino, "WEBP", quality=90)
        prontas.append((p, q))
    cel = 200
    pre = Image.new("RGB", (c * cel, l * (cel + 16)), (70, 74, 84))
    d = ImageDraw.Draw(pre)
    for i, (p, q) in enumerate(prontas):
        k = f["pecas"].index(p)
        t = q.convert("RGBA")
        t.thumbnail((cel - 8, cel - 8))
        pre.paste(t, (k % c * cel + (cel - t.width) // 2, k // c * (cel + 16) + 4), t)
        d.text((k % c * cel + 4, k // c * (cel + 16) + cel), p["id"], fill=(255, 255, 255))
    (SAIDA / "previas").mkdir(exist_ok=True)
    pre.save(SAIDA / "previas" / f"{f['id']}.jpg", quality=85)
    return faltas


def main():
    F, a = folhas(), sys.argv[1:] or ["estado"]
    pend = [f for f in F.values() if not feita(f)]
    if a[0] == "estado":
        print("feitas:", len(F) - len(pend), "| pendentes:", len(pend), " ".join(f["id"] for f in pend))
    elif a[0] == "pedido":
        f = F[a[1]] if len(a) > 1 else pend[0] if pend else sys.exit("fila vazia")
        print(f["id"], f["tipo"])
        print(pedido(f))
    elif a[0] == "pedidos":  # um .txt por folha pendente, para anexar no Gemini em vez de colar
        (FILA / "pedidos").mkdir(exist_ok=True)
        for f in F.values():
            (FILA / "pedidos" / f"{f['id']}.txt").write_text(pedido(f) + "\n")
    elif a[0] in ("receber", "recortar"):
        f = F[a[1]]
        alvo = RECEBIDAS / f"{f['id']}.jpg"
        if a[0] == "receber":
            shutil.move(a[2], alvo)
        if f["tipo"] == "roupa":
            import roupas_fila
            faltas = roupas_fila.recortar(f, alvo)
        else:
            faltas = recortar(f, alvo)
        print(f["id"], Image.open(alvo).size, "faltas:", faltas or "nenhuma")


if __name__ == "__main__":
    main()
