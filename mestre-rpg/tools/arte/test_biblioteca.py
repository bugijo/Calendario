"""Rodar: python3 tools/arte/test_biblioteca.py"""
import json

import numpy as np

import biblioteca
import fila

ARTE = biblioteca.ARTE
GERAL = json.loads((ARTE / "biblioteca/biblioteca.json").read_text())


def test_fila_e_biblioteca_batem():
    esperado = [i["id"] for i in biblioteca.MONTADAS] + [(p["id"]) for f in fila.folhas().values() if fila.feita(f) for p in f["pecas"] if not p.get("refazer")]
    assert [i["id"] for i in GERAL["itens"]] == esperado, "rode biblioteca.py"
    assert not [i["arquivo"] for i in GERAL["itens"] if not (ARTE / i["arquivo"]).exists()]


def test_toda_arma_tem_regra_de_mao():
    for i in GERAL["itens"]:
        if i["tipo"] in ("arma", "escudo"):
            assert biblioteca.como_segura(i["id"]), i["id"]


def test_campanha_aponta_para_arte_que_existe():
    tem = {(i["tipo"], i["id"]) for i in GERAL["itens"]}
    for arq in (ARTE / "campanhas").glob("*.json"):
        d = json.loads(arq.read_text())
        jogo = json.loads((ARTE.parent / f"campaigns/{d['campanha']}.json").read_text())
        for k in ("npcs", "enemies", "items", "scenes"):
            assert set(d[k]) == set(jogo[k]), (arq.name, k)
        assert d["nomes"] == {i: v["name"] for g in ("npcs", "enemies", "items") for i, v in jogo[g].items()}
        for s in d["scenes"].values():
            assert all(p in d["npcs"] or p in d["enemies"] for p in s.get("pessoas", []))
            assert "mapa" not in s or s["mapa"] in d["mapas"]
            if s["imagem"][0] == "palco":  # lugar de cada um em pe
                p = d["palcos"][s["imagem"][1]]
                assert all(0 < x < 100 and p["horizonte"] < y <= 100 for x, y in [p["heroi"], *p.get("inimigos", [])]), s["imagem"]
                assert p["luz"][0] in ("esquerda", "direita") and len(p["luz"]) == 3
        assert set(d.get("metros", {})) <= set(d["npcs"]) | set(d["enemies"])
        # item que veste: a arte aponta para a mesma roupa, e ela e de campanha
        so_campanha = set(json.loads((ARTE.parent / "armaduras-campanha.json").read_text()))
        for i, v in jogo["items"].items():
            assert (d["items"][i][0] == "armadura") == ("veste" in v), i
            assert "veste" not in v or (d["items"][i][1] == v["veste"] and v["veste"] in so_campanha), i
        refs = [d["capa"], *d["npcs"].values(), *d["enemies"].values(), *d["items"].values(),
                *(s["imagem"] for s in d["scenes"].values()), *(["mapa", m] for m in d["mapas"])]
        assert not [r for r in refs if tuple(r) not in tem]


def test_recorte_separa_pecas_e_tira_o_fundo():
    rgb = np.zeros((400, 800, 3), np.float32) + np.float32([255, 0, 255])
    for x in (100, 500):
        rgb[100:300, x:x + 200] = 0
        rgb[110:290, x + 10:x + 190] = (90, 140, 200)
    dono, alfa, _ = fila.separar(rgb, {"col": 2, "lin": 1, "fundo": "magenta", "tipo": "monstro", "pecas": [{}, {}]})
    assert dono[200, 200] == 0 and dono[200, 600] == 1 and alfa[200, 200] == 1
    assert alfa[20, 20] < .12 and alfa[200, 400] < .12


if __name__ == "__main__":
    for nome, f in list(globals().items()):
        if nome.startswith("test_"):
            f()
            print("ok", nome)
