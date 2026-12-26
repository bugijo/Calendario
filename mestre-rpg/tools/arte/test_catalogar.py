"""Rodar: python3 tools/arte/test_catalogar.py"""
import json
import tempfile
from pathlib import Path

from PIL import Image

import catalogar


def montar(pasta, *pacotes):
    arte = Path(pasta)
    (arte / "catalogo/pacotes").mkdir(parents=True)
    Image.new("RGBA", catalogar.QUADRO, (200, 0, 0, 255)).save(arte / "a.webp")
    Image.new("RGBA", (10, 10)).save(arte / "pequena.webp")
    for i, p in enumerate(pacotes):
        (arte / f"catalogo/pacotes/{i}.json").write_text(json.dumps(p))
    catalogar.ARTE, catalogar.CAT = arte, arte / "catalogo"


BASE = {"id": "base", "tipos": [{"id": "roupa"}], "classes": [{"id": "mago"}], "especies": [{"id": "elfo", "padrao": {}}]}


def test_pacote_novo_entra_sem_mexer_em_codigo():
    with tempfile.TemporaryDirectory() as d:
        montar(d, BASE, {"id": "campanha-x", "tipos": [{"id": "capa"}],
                         "pecas": [{"id": "capa-1", "tipo": "capa", "arquivo": "a.webp", "especies": ["elfo"], "classes": ["mago"]}]})
        catalogar.main()
        c = json.loads((Path(d) / "catalogo/catalogo.json").read_text())
        assert [t["id"] for t in c["tipos"]] == ["roupa", "capa"]
        assert c["pecas"][0]["pacote"] == "campanha-x" and (Path(d) / c["pecas"][0]["mini"]).exists()


def test_erros_sao_apontados():
    with tempfile.TemporaryDirectory() as d:
        p = {"tipo": "roupa", "arquivo": "a.webp"}
        montar(d, BASE, {"id": "ruim", "pecas": [{**p, "id": "x"}, {**p, "id": "x"}, {**p, "id": "t", "tipo": "nada"},
               {**p, "id": "f", "arquivo": "sumiu.webp"}, {**p, "id": "q", "arquivo": "pequena.webp"}, {**p, "id": "e", "especies": ["gnomo"]}]})
        erros = "\n".join(catalogar.juntar()[1])
        for trecho in ("repetido: x", "tipo desconhecido nada", "sumiu.webp", "q: precisa ter", "desconhecida gnomo"):
            assert trecho in erros, trecho


def test_catalogo_do_projeto_esta_em_dia():
    raiz = Path(__file__).resolve().parents[2] / "content/art"
    catalogar.ARTE, catalogar.CAT = raiz, raiz / "catalogo"
    tudo, erros = catalogar.juntar()
    assert not erros, erros
    salvo = json.loads((raiz / "catalogo/catalogo.json").read_text())
    assert [p["id"] for p in salvo["pecas"]] == [p["id"] for p in tudo["pecas"]], "rode catalogar.py"


if __name__ == "__main__":
    for nome, f in list(globals().items()):
        if nome.startswith("test_"):
            f()
            print("ok", nome)
