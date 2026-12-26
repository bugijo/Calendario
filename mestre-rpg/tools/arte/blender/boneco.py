"""Dá esqueleto a um desenho 2D dentro do Blender (rodar só pelo Blender: importa bpy).

Um boneco é um dicionário (veja content/art/animacoes/bonecos.json, o mesmo que o jogo usa); medidas em pixels do desenho, y para baixo:
  imagem, pxm (pixels por metro), chao (y dos pés), eixo (x do meio)
  ossos:  nome -> [x0, y0, x1, y1, pai]            (o pai vem antes do filho)
  partes: [{nome, ossos, frente, so: poligono, menos: [poligonos], limite: {osso: poligono}}]
  presos: [{nome, imagem, osso, pega: [fx, fy], em: [x, y], altura, giro, frente}]   arma, escudo
"frente" é a ordem: maior fica mais perto da câmera. O desenho é cortado em malha e cada ponto
segue os ossos mais próximos, então a mesma pose serve para qualquer roupa desenhada no mesmo molde.
"""
import math
from array import array
import bpy

PASSO = 12  # tamanho do quadradinho da malha, em pixels


def dentro(pol, x, y):
    ok, j = False, len(pol) - 1
    for i in range(len(pol)):
        (a, b), (c, d) = pol[i], pol[j]
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
            ok = not ok
        j = i
    return ok


def ao_osso(x, y, o):
    a, b, c, d = o[:4]
    t = max(0, min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / max(1e-6, (c - a) ** 2 + (d - b) ** 2)))
    return math.hypot(x - a - t * (c - a), y - b - t * (d - b))


def material(nome, img, luz):
    """Cor do desenho sem sombreamento 3D, só com a luz do lugar: clara de um lado, escura do outro."""
    lado, claro, escuro = luz
    m = bpy.data.materials.new(nome)
    m.use_nodes = True
    n, liga = m.node_tree.nodes, m.node_tree.links.new
    n.clear()
    tex, uv, sep = n.new("ShaderNodeTexImage"), n.new("ShaderNodeTexCoord"), n.new("ShaderNodeSeparateXYZ")
    rampa, vezes, brilho = n.new("ShaderNodeValToRGB"), n.new("ShaderNodeMix"), n.new("ShaderNodeMix")
    emite, vazio, junta, fim = (n.new(t) for t in ("ShaderNodeEmission", "ShaderNodeBsdfTransparent", "ShaderNodeMixShader", "ShaderNodeOutputMaterial"))
    tex.image, tex.extension = img, "CLIP"
    cor = lambda h: [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)] + [1]
    e = rampa.color_ramp.elements
    e[0].position, e[1].position = .3, .7
    e[0].color, e[1].color = (cor(claro), cor(escuro)) if lado == "esquerda" else (cor(escuro), cor(claro))
    vezes.data_type = brilho.data_type = "RGBA"
    vezes.blend_type = "MULTIPLY"
    vezes.inputs[0].default_value = 1
    brilho.name = "golpe"  # entrada 0: 0 normal, 1 todo branco (pisca quando apanha)
    brilho.inputs[0].default_value = 0
    brilho.inputs[7].default_value = (1, 1, 1, 1)
    liga(uv.outputs["UV"], sep.inputs[0]); liga(sep.outputs[0], rampa.inputs[0])
    liga(tex.outputs[0], vezes.inputs[6]); liga(rampa.outputs[0], vezes.inputs[7])
    liga(vezes.outputs[2], brilho.inputs[6]); liga(brilho.outputs[2], emite.inputs[0])
    liga(tex.outputs[1], junta.inputs[0]); liga(vazio.outputs[0], junta.inputs[1]); liga(emite.outputs[0], junta.inputs[2])
    liga(junta.outputs[0], fim.inputs[0])
    return m


def malha(nome, pontos, faces, uvs, mat, pai, frente):
    me = bpy.data.meshes.new(nome)
    me.from_pydata([(x, -.004 * frente, z) for x, z in pontos], [], faces)
    me.materials.append(mat)
    camada = me.uv_layers.new()
    for laco in me.loops:
        camada.data[laco.index].uv = uvs[laco.vertex_index]
    ob = bpy.data.objects.new(nome, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = pai
    ob.modifiers.new("esqueleto", "ARMATURE").object = pai
    return ob


def criar(nome, d, luz):
    """Monta o boneco com os pés na origem. Devolve a armadura (mova, gire e anime por ela)."""
    pxm, X, Z = d["pxm"], lambda x: (x - d["eixo"]) / d["pxm"], lambda y: (d["chao"] - y) / d["pxm"]
    arm = bpy.data.objects.new(nome, bpy.data.armatures.new(nome))
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for k, (a, b, c, e, pai) in d["ossos"].items():
        o = arm.data.edit_bones.new(k)
        o.head, o.tail = (X(a), 0, Z(b)), (X(c), 0, Z(e))
        o.align_roll((0, -1, 0))  # girar em Z = girar na tela, anti-horário positivo
        o.parent = arm.data.edit_bones.get(pai) if pai else None
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in arm.pose.bones:
        o.rotation_mode = "XYZ"

    img = bpy.data.images.load(d["imagem"])
    W, H = img.size
    px = array("f", bytes(W * H * 16))  # sem numpy: o Blender do apt não traz
    img.pixels.foreach_get(px)
    tem = lambda x, y: any(max(px[((H - 1 - l) * W + x) * 4 + 3:((H - 1 - l) * W + min(x + PASSO, W)) * 4:4]) >= .02 for l in range(y, min(y + PASSO, H)))
    mat = material(nome, img, luz)
    for p in d["partes"]:
        ids, pontos, uvs, faces = {}, [], [], []
        for y in range(0, H, PASSO):
            for x in range(0, W, PASSO):
                mx, my = x + PASSO / 2, y + PASSO / 2
                if not tem(x, y) or "so" in p and not dentro(p["so"], mx, my) or any(dentro(q, mx, my) for q in p.get("menos", [])):
                    continue
                f = []
                for c in ((x, y + PASSO), (x + PASSO, y + PASSO), (x + PASSO, y), (x, y)):
                    if c not in ids:
                        ids[c] = len(pontos)
                        pontos.append((X(c[0]), Z(c[1])))
                        uvs.append((c[0] / W, 1 - c[1] / H))
                    f.append(ids[c])
                faces.append(f)
        ob = malha(f"{nome}-{p['nome']}", pontos, faces, uvs, mat, arm, p["frente"])
        grupos = {k: ob.vertex_groups.new(name=k) for k in p["ossos"]}
        for (x, y), i in ids.items():
            w = {k: 1 / (ao_osso(x, y, d["ossos"][k]) + 6) ** 4 for k in p["ossos"] if k not in p.get("limite", {}) or dentro(p["limite"][k], x, y)}
            t = sum(w.values())
            for k, v in w.items():
                if v / t > .01:
                    grupos[k].add([i], v / t, "REPLACE")
    for q in d.get("presos", []):
        im = bpy.data.images.load(q["imagem"])
        h = q["altura"] * pxm
        w, g = h * im.size[0] / im.size[1], math.radians(q.get("giro", 0))
        pontos = []
        for fx, fy in ((0, 1), (1, 1), (1, 0), (0, 0)):
            u, v = (fx - q["pega"][0]) * w, (fy - q["pega"][1]) * h
            pontos.append((X(q["em"][0] + u * math.cos(g) - v * math.sin(g)), Z(q["em"][1] + u * math.sin(g) + v * math.cos(g))))
        ob = malha(f"{nome}-{q['nome']}", pontos, [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)], material(q["nome"], im, luz), arm, q["frente"])
        ob.vertex_groups.new(name=q["osso"]).add(range(4), 1, "REPLACE")
    return arm


def animar(arm, poses, fps=24):
    """poses: [(segundos, {osso: graus | (graus, sobe, estica)})]. Curvas suaves: arranca e freia devagar."""
    for t, pose in poses:
        for k, v in pose.items():
            g, z, s = v if isinstance(v, tuple) else (v, 0, 1)
            o = arm.pose.bones[k]
            o.rotation_euler.z, o.location.y, o.scale = math.radians(g), z, (1, s, 1)
            for c in ("rotation_euler", "location", "scale"):
                o.keyframe_insert(c, frame=1 + t * fps)


def camera(largura, altura, horizonte, olhos=1.63, focal=1422):
    """Câmera que bate com o cenário: horizonte em % da altura. Devolve chao(x%, y%) -> posição em metros."""
    c = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(c)
    bpy.context.scene.camera = c
    c.location, c.rotation_euler = (0, 0, olhos), (math.pi / 2, 0, 0)
    c.data.sensor_width, c.data.lens = 36, focal / largura * 36
    c.data.shift_y = -(.5 - horizonte / 100) * altura / largura
    r = bpy.context.scene.render
    r.resolution_x, r.resolution_y = largura, altura

    def chao(x, y):
        longe = focal * olhos / ((y - horizonte) / 100 * altura)
        return ((x / 100 - .5) * largura / focal * longe, longe, 0)
    return chao
