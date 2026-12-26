"""Teste: heroina contra Grakk. blender -b --python luta_teste.py -- <pasta> [quadro inicial] [final] [passo]"""
import json, math, sys
from pathlib import Path
AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import bpy
import boneco

args = sys.argv[sys.argv.index("--") + 1:]
PASTA, ARTE = Path(args[0]), AQUI.parents[2] / "content/art"
bpy.ops.wm.read_factory_settings(use_empty=True)
arte = json.loads((ARTE / "campanhas/a-mina-silenciosa.json").read_text())
palco, moldes = arte["palcos"]["galeria-luta"], json.loads((ARTE / "animacoes/bonecos.json").read_text())
chao = boneco.camera(1326, 738, palco["horizonte"])

h = moldes["heroi"] | {"imagem": str(PASTA / "nu.png")}
h["presos"] = [
    {"nome": "espada", "imagem": str(ARTE / "biblioteca/arma/espada-longa.webp"), "osso": "arma", "pega": [.5, .88], "em": [313, 1035], "altura": 1.0, "giro": -14, "frente": 4},
    {"nome": "escudo", "imagem": str(ARTE / "biblioteca/escudo/escudo-heater.webp"), "osso": "mao-escudo", "pega": [.5, .5], "em": [690, 1000], "altura": .72, "frente": 6}]
heroi = boneco.criar("heroi", h, palco["luz"])
grakk = boneco.criar("grakk", moldes["goblin-chefe"] | {"imagem": str(PASTA / "grakk.png")}, palco["luz"])
(hx, hy, _), (gx, gy, _) = chao(27, 91), chao(66, 90)

# respiração: 2 s por ciclo, a cabeça e o cabelo atrasam em relação ao peito
def respira(t0, t1, base, fase=0):
    saida, t = [], t0
    while t <= t1 + .01:
        s = math.sin((t + fase) * math.pi)
        a = math.sin((t + fase - .25) * math.pi)
        p = {"tronco": (base.get("tronco", 0) + s * .6, 0, 1 + .012 * s), "cabeca": base.get("cabeca", 0) - s * 1.1, "braco-arma": base.get("braco-arma", 0) - 2.5 * a, "mao-arma": base.get("mao-arma", 0) - 3 * a, "braco-escudo": base.get("braco-escudo", 0) + 2.5 * a}
        if "rabo" in base: p |= {"rabo": 4 * a, "arma": base["arma"] + 3 * a}
        saida.append((t, p)); t += .5
    return saida

GH = {"tronco": 0, "cabeca": 0, "braco-arma": -14, "mao-arma": -22, "braco-escudo": 6, "rabo": 0, "arma": 28}
GG = {"tronco": 0, "cabeca": 0, "braco-arma": 0, "mao-arma": 0, "braco-escudo": 0}
boneco.animar(heroi, respira(0, 1.5, GH) + [
    (1.95, {"raiz": (6, -.05, 1), "tronco": 9, "cabeca": -8, "braco-arma": -112, "mao-arma": -62, "braco-escudo": 14, "rabo": -8, "arma": 167}),   # recua antes
    (2.12, {"raiz": (6, -.05, 1), "tronco": 10, "cabeca": -8, "braco-arma": -118, "mao-arma": -66, "braco-escudo": 14, "rabo": -10, "arma": 182}),
    (2.27, {"raiz": (-6, -.02, 1), "tronco": -13, "cabeca": 8, "braco-arma": -215, "mao-arma": -42, "braco-escudo": -8, "rabo": -26, "arma": 202}),  # golpe
    (2.42, {"raiz": (-7, -.03, 1), "tronco": -16, "cabeca": 9, "braco-arma": -262, "mao-arma": -30, "braco-escudo": -10, "rabo": 16, "arma": 186}),  # segue o golpe
    (2.75, {"raiz": (-3, -.02, 1), "tronco": -7, "cabeca": 4, "braco-arma": -240, "mao-arma": -24, "braco-escudo": 0, "rabo": 8, "arma": 135}),
    (3.25, {"raiz": 0, "tronco": 2, "cabeca": 0, "braco-arma": -20, "mao-arma": -26, "braco-escudo": 10, "rabo": -4, "arma": 34}),
    (3.7, {"tronco": 3, "cabeca": 3, "braco-arma": -26, "mao-arma": -30, "braco-escudo": 34, "mao-escudo": 26, "rabo": 0, "arma": 40}),  # ergue o escudo
    (3.92, {"raiz": (2, -.03, 1), "tronco": 4, "cabeca": 3, "braco-arma": -26, "mao-arma": -30, "braco-escudo": 42, "mao-escudo": 34, "rabo": 0, "arma": 40}),
    (4.05, {"raiz": (6, -.07, 1), "tronco": 9, "cabeca": 7, "braco-arma": -34, "mao-arma": -36, "braco-escudo": 34, "mao-escudo": 24, "rabo": 20, "arma": 46}),  # aguenta o impacto
    (4.5, {"raiz": 0, "tronco": 1, "cabeca": 0, "braco-arma": -16, "mao-arma": -24, "braco-escudo": 10, "mao-escudo": 4, "rabo": -6, "arma": 30})] + respira(5, 6, GH))
boneco.animar(grakk, respira(0, 2, GG, .6) + [
    (2.27, {"tronco": 2, "cabeca": 4, "raiz": 0, "braco-arma": 0, "mao-arma": 0, "braco-escudo": 4}),
    (2.38, {"raiz": (-9, -.05, 1), "tronco": -13, "cabeca": -14, "braco-arma": -14, "mao-arma": 22, "braco-escudo": 30}),  # apanha
    (2.8, {"raiz": (-4, -.02, 1), "tronco": -6, "cabeca": -4, "braco-arma": -6, "mao-arma": 8, "braco-escudo": 12}),
    (3.2, {"raiz": 0, "tronco": 0, "cabeca": 0, "braco-arma": 0, "mao-arma": 0, "braco-escudo": 0}),
    (3.65, {"raiz": (-5, -.04, 1), "tronco": -9, "cabeca": 7, "braco-arma": -22, "mao-arma": -30, "braco-escudo": -10}),  # arma o golpe
    (3.85, {"raiz": (-5, -.04, 1), "tronco": -10, "cabeca": 7, "braco-arma": -24, "mao-arma": -34, "braco-escudo": -10}),
    (4.0, {"raiz": (7, -.02, 1), "tronco": 16, "cabeca": -10, "braco-arma": 28, "mao-arma": 62, "braco-escudo": 18}),
    (4.12, {"raiz": (6, -.02, 1), "tronco": 13, "cabeca": -8, "braco-arma": 20, "mao-arma": 48, "braco-escudo": 14}),
    (4.6, {"raiz": 0, "tronco": 0, "cabeca": 0, "braco-arma": 0, "mao-arma": 0, "braco-escudo": 0})] + respira(5, 6, GG, .6))

def anda(ob, lista):
    for t, x, y, z in lista:
        ob.location = (x, y, z); ob.keyframe_insert("location", frame=1 + t * 24)
anda(heroi, [(0, hx, hy, 0), (1.5, hx, hy, 0), (2.05, hx - .14, hy, 0), (2.17, hx + .2, hy, .08), (2.3, hx + .46, hy, 0), (2.75, hx + .42, hy, 0), (3.0, hx + .2, hy, .06), (3.25, hx, hy, 0), (3.98, hx, hy, 0), (4.15, hx - .13, hy, 0), (4.8, hx, hy, 0), (6, hx, hy, 0)])
anda(grakk, [(0, gx, gy, 0), (2.3, gx, gy, 0), (2.45, gx + .22, gy, 0), (3.2, gx + .1, gy, 0), (3.8, gx + .16, gy, 0), (3.9, gx - .3, gy, .08), (4.02, gx - .72, gy, 0), (4.3, gx - .66, gy, 0), (4.5, gx - .3, gy, .06), (4.75, gx, gy, 0), (6, gx, gy, 0)])
branco = bpy.data.materials["grakk"].node_tree.nodes["golpe"].inputs[0]
for t, v in ((2.29, 0), (2.33, .3), (2.46, 0)):
    branco.default_value = v; branco.keyframe_insert("default_value", frame=1 + t * 24)

# chão que só recebe sombra, e a tocha da esquerda como luz
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 10, -.05))  # um pouco abaixo, para não cortar a ponta do pé
bpy.context.object.is_shadow_catcher = True
sol = bpy.data.objects.new("tocha", bpy.data.lights.new("tocha", "SUN"))
sol.data.energy, sol.data.angle = 3, .25
sol.rotation_euler = (math.radians(38), math.radians(-34), 0)
bpy.context.collection.objects.link(sol)

c = bpy.context.scene
c.world = bpy.data.worlds.new("mundo"); c.world.use_nodes = True
c.world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
c.world.node_tree.nodes["Background"].inputs[1].default_value = .8
c.render.engine, c.cycles.samples, c.cycles.use_denoising = "CYCLES", 14, False
c.cycles.transparent_max_bounces, c.cycles.max_bounces = 24, 2
c.render.film_transparent, c.view_settings.view_transform = True, "Standard"
c.render.use_persistent_data = True
c.render.fps, c.frame_start, c.frame_end = 24, 1, 144
if len(args) > 1: c.frame_start, c.frame_end = int(args[1]), int(args[2])
if len(args) > 3: c.frame_step = int(args[3])
c.render.filepath = str(PASTA / "q" / "q####")
bpy.ops.wm.save_as_mainfile(filepath=str(PASTA / "luta.blend"))
bpy.ops.render.render(animation=True)
