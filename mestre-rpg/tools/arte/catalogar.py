"""Junta os pacotes de content/art/catalogo/pacotes/*.json no catalogo.json que o criador le.

Para incluir itens novos: crie (ou edite) um pacote com uma linha por peca e rode este script.
Ele confere arquivos e referencias, faz as miniaturas e copia a posicao das imagens grandes
(retrato nitido) do recorte.json gravado por recortar_folha.py. Nada no codigo do criador muda.

Uso: python3 tools/arte/catalogar.py   (precisa de Pillow)
"""
import json
import sys
from pathlib import Path

from PIL import Image

ARTE = Path(__file__).resolve().parents[2] / "content/art"
CAT = ARTE / "catalogo"
LISTAS = ("tipos", "corpos", "classes", "especies", "pecas")
QUADRO = (680, 1530)


def juntar():
    tudo, erros = {k: [] for k in LISTAS}, []
    vistos = {k: set() for k in LISTAS}
    for arq in sorted((CAT / "pacotes").glob("*.json")):
        pac = json.loads(arq.read_text())
        for k in LISTAS:
            for item in pac.get(k, []):
                if item["id"] in vistos[k]:
                    erros.append(f"{arq.name}: {k} repetido: {item['id']}")
                vistos[k].add(item["id"])
                tudo[k].append({**item, "pacote": pac["id"]} if k == "pecas" else item)
    soltas = {t["id"] for t in tudo["tipos"] if t.get("ajuste") == "mao"}  # arma e escudo: imagem solta, com ponto de pega
    for p in tudo["pecas"]:
        if p["tipo"] not in vistos["tipos"]:
            erros.append(f"{p['id']}: tipo desconhecido {p['tipo']}")
        # especies: so elas podem usar; racas: estilo daquela raca, mas qualquer uma veste
        for campo, lista in (("especies", "especies"), ("racas", "especies"), ("classes", "classes")):
            erros += [f"{p['id']}: {campo} desconhecida {x}" for x in p.get(campo, []) if x not in vistos[lista]]
        arq = ARTE / p["arquivo"]
        if not arq.exists():
            erros.append(f"{p['id']}: arquivo nao existe {p['arquivo']}")
        elif p["tipo"] in soltas:
            erros += [f"{p['id']}: falta {c}" for c in ("metros", "pega") if c not in p]
        elif Image.open(arq).size != QUADRO:
            erros.append(f"{p['id']}: precisa ter {QUADRO[0]}x{QUADRO[1]}")
    for c in tudo["classes"]:
        erros += [f"classe {c['id']}: kit desconhecido {x}" for x in c.get("kit", {}).values() if x and x not in vistos["pecas"]]
    for e in tudo["especies"]:
        for t in vistos["tipos"]:
            if e["padrao"].get(t) and e["padrao"][t] not in vistos["pecas"]:
                erros.append(f"especie {e['id']}: peca padrao desconhecida {e['padrao'][t]}")
    return tudo, erros


def completar(p):
    arq = ARTE / p["arquivo"]
    im = Image.open(arq).convert("RGBA")
    im = im.crop(im.getchannel("A").point(lambda a: 255 * (a > 20)).getbbox())
    im.thumbnail((150, 150), Image.LANCZOS)
    im.save(CAT / "mini" / f"{p['id']}.webp", "WEBP", quality=85)
    p["mini"] = f"catalogo/mini/{p['id']}.webp"
    rec = arq.parent / "recorte.json"
    dados = json.loads(rec.read_text())["pecas"].get(arq.stem, {}) if rec.exists() else {}
    if dados.get("grande", {}).get("caixa"):
        (x0, y0, x1, y1), s, (tx, ty) = dados["grande"]["caixa"], dados["escala"], dados["deslocamento"]
        p["grande"] = {"arquivo": str(Path(p["arquivo"]).parent / dados["grande"]["arquivo"]),
                       "caixa": [round(v, 2) for v in (tx + s * x0, ty + s * y0, s * (x1 - x0), s * (y1 - y0))]}


def main():
    tudo, erros = juntar()
    if erros:
        sys.exit("Catalogo com erro:\n- " + "\n- ".join(erros))
    (CAT / "mini").mkdir(exist_ok=True)
    for p in tudo["pecas"]:
        completar(p)
    (CAT / "catalogo.json").write_text(json.dumps({"versao": 1, **tudo}, ensure_ascii=False, indent=1) + "\n")
    usados = {p["arquivo"] for p in tudo["pecas"]}
    for w in sorted((ARTE / "camadas-gemini").rglob("*.webp")):
        r = str(w.relative_to(ARTE))
        if r not in usados and not w.stem.endswith("-grande") and not w.stem.startswith("corpo-"):
            print("aviso: recortada, mas fora do catalogo:", r)
    conta = {t["id"]: sum(p["tipo"] == t["id"] for p in tudo["pecas"]) for t in tudo["tipos"]}
    print("catalogo.json:", len(tudo["especies"]), "especies,", conta)


if __name__ == "__main__":
    main()
