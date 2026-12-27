// Confere esqueletos e movimentos: node tools/arte/test_animacoes.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
const ler = (p) => JSON.parse(readFileSync(new URL(`../../content/art/${p}`, import.meta.url)));
const { nota: _a, ...bonecos } = ler("animacoes/bonecos.json"), { nota: _b, ...movimentos } = ler("animacoes/movimentos.json");
const fonte = readFileSync(new URL("../../content/art/animacoes/animador.js", import.meta.url), "utf8");
const { curva, trilhas, distribuir, livre } = new Function(fonte + ";return Animador")();

// Ossos que o animador inventa ou que servem de alavanca (não estão no desenho cortado à mão)
const FALSOS = new Set(["boca", "mira", "mira-a", "mira-b", "altura", "passos", "patas-frente", "asas", "pescoco", "cabeca", "rabo", "ombros"]);
const conferir = (nome, movs, ossos) => {
  for (const m of ["golpe", "dano", "desvia", "cai"]) assert.ok(movs[m], `${nome}: falta ${m}`);
  for (const [m, mov] of Object.entries(movs)) {
    if (!mov.poses) continue;
    if (["golpe", "magia", "dano", "defende", "desvia", "sopro"].includes(m)) assert.ok(mov.toque > 0 && mov.toque < mov.dura, `${nome}.${m}: toque`);
    for (const lista of [mov.poses, mov.anda ?? [], mov.some ?? []]) lista.forEach(([t], i) => assert.ok(t <= mov.dura && (!i || t > lista[i - 1][0]), `${nome}.${m}: tempo ${t}`));
    for (const [, pose] of mov.poses) for (const o of Object.keys(pose)) assert.ok(!ossos || o in ossos || FALSOS.has(o), `${nome}.${m}: osso ${o}`);
    for (const t of Object.values(trilhas(mov))) { assert.equal(curva(t.giro, 0), 0); if (!mov.fica) assert.ok(Math.abs(curva(t.giro, mov.dura)) < 1e-9, `${nome}.${m}: não volta`); }
  }
};
for (const [nome, b] of Object.entries(bonecos)) {
  assert.ok(movimentos[b.movimentos], `${nome}: movimentos`);
  const ordem = Object.keys(b.ossos);
  ordem.forEach((o, i) => { const pai = b.ossos[o][4]; assert.ok(pai === null || ordem.indexOf(pai) >= 0 && ordem.indexOf(pai) < i, `${nome}.${o}: pai antes do filho`); });
  for (const p of b.partes) for (const o of p.ossos) assert.ok(b.ossos[o], `${nome}: osso ${o}`);
  conferir(nome, { ...movimentos[b.movimentos], ...b.proprios }, b.ossos);
}
for (const [nome, m] of Object.entries(movimentos)) conferir(nome, m);
// Todo gesto existe só com movimento de verdade
for (const [nome, m] of Object.entries(movimentos)) for (const [g, mov] of Object.entries(m)) if (g.startsWith("gesto-")) assert.ok(mov.dura > 0 && mov.poses.length > 1, `${nome}.${g}`);

// Figuras: uma linha por desenho da biblioteca, com altura e juntas dentro da imagem
const pasta = (p) => new URL(`../../content/art/biblioteca/${p}`, import.meta.url);
const ids = (p) => readdirSync(pasta(p)).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)).sort();
const { nota: _c, ...figuras } = ler("animacoes/figuras.json");
for (const tipo of ["monstro", "npc"]) {
  assert.deepEqual(Object.keys(figuras[tipo]).sort(), ids(tipo), `figuras de ${tipo}`);
  for (const [id, f] of Object.entries(figuras[tipo])) {
    assert.ok(f.m > 0 && f.m < 15 && f.topo < f.pe, `${id}: altura`);
    assert.ok(movimentos[f.tipo], `${id}: tipo ${f.tipo}`);
    assert.ok(Object.keys(f.ossos).length, `${id}: sem ossos`);
    assert.ok(!f.boca, `${id}: boca desenhada por cima não volta; quem fala ganha balão`);
    if (f.sopro) assert.ok(["fogo", "gelo", "raio", "veneno", "acido", "sombra"].includes(f.sopro) && f.ossos.j && movimentos[f.tipo].sopro, `${id}: sopro`);
    for (const n of JSON.stringify([f.ossos, f.olhos ?? 0]).match(/-?\d+(\.\d+)?/g)) assert.ok(+n >= -2 && +n <= 48, `${id}: ponto ${n}`);
  }
}
// Quem é maior no mundo é maior na tela
const alto = (...lista) => lista.map((r) => figuras[r.split("/")[0]][r.split("/")[1]].m).reduce((a, b) => (assert.ok(a < b, lista.join(" < ")), b));
alto("monstro/goblin", "npc/anao-ferreiro", "npc/marta", "npc/bruno", "monstro/ogro", "monstro/dragao-vermelho");
alto("npc/crianca-menina", "npc/anao-ferreiro", "npc/bruno", "monstro/troll", "monstro/tita-ancestral");

// Cenários vivos
const cenario = readFileSync(new URL("../../content/art/animacoes/cenario.js", import.meta.url), "utf8"), Cenario = new Function(cenario + ";return Cenario")();
const { imagens } = ler("animacoes/cenarios.json"), pct = (n, o) => assert.ok(n >= 0 && n <= 100, `${o}: ${n}`);
assert.deepEqual(Object.keys(imagens).sort(), [...["cena", "palco"].flatMap((t) => ids(t).map((i) => `${t}/${i}`)), "cidade/ferraria"].sort());
for (const [k, d] of Object.entries(imagens)) {
  assert.ok((d.mexe ?? []).length <= 24 && (d.luz ?? []).length <= 16, `${k}: passa do limite do desenho`);
  for (const m of d.mexe ?? []) { m.slice(0, 6).forEach((n) => pct(n, k)); assert.ok(m[2] && m[3] && m[7], k); if (m[10]) assert.ok(d.fala?.[m[10]] || k === "palco/festa-taverna" || k === "palco/encosta-noite" || k === "palco/porta-marta", `${k}: ${m[10]} sem boca`); }
  for (const [tipo, ...n] of d.luz ?? []) { assert.ok(Cenario.TIPO.includes(tipo), `${k}: ${tipo}`); n.slice(0, 4).forEach((v) => pct(v, k)); }
  for (const [tipo] of d.ar ?? []) assert.ok(Cenario.AR.includes(tipo), `${k}: ${tipo}`);
  for (const [, , , i] of Object.values(d.fala ?? {})) assert.ok(d.mexe[i], `${k}: fala sem cabeça`);
}
// Chão: todo lugar diz onde pisar, e ninguém fica com o pé fora dele
const { palcos } = ler("animacoes/palcos.json");
assert.deepEqual(Object.keys(palcos).sort(), Object.keys(imagens).sort(), "palcos");
for (const [k, p] of Object.entries(palcos)) {
  assert.ok(p.chao || p.perto, `${k}: sem chão`); pct(p.horizonte, k);
  assert.ok(["esquerda", "direita"].includes(p.luz[0]) && p.luz.length === 3, `${k}: luz`);
  for (const pol of p.chao ?? []) for (const [x, y] of pol) { pct(x, k); pct(y, k); assert.ok(y > p.horizonte, `${k}: chão acima do horizonte`); }
  for (const id of ["goblin", "ogro"]) {
    const [heroi, outro] = distribuir(p, [{ id: "heroi", metros: 1.75, razao: .5, luta: true }, { id, figura: figuras.monstro[id], razao: .8, inimigo: true, luta: true }]);
    assert.ok(heroi[0][0] < outro[0][0] + 1, `${k}: herói à direita do ${id}`);
    if (p.perto) { assert.equal(heroi[1], outro[1]); continue; }
    for (const [[x, y], e] of [heroi, outro]) { assert.ok(e > 0); assert.ok(livre(p.chao, y).some(([a, b]) => x >= a - .01 && x <= b + .01), `${k}: ${id} pisa fora do chão (${x}, ${y})`); }
    // tamanho sai da distância até o horizonte, igual para todos
    assert.ok(Math.abs(heroi[1] / (heroi[0][1] - p.horizonte) - outro[1] / (outro[0][1] - p.horizonte)) < 1e-9, `${k}: proporção`);
  }
}
const arte = ler("campanhas/a-mina-silenciosa.json");
for (const id of Object.keys(arte.vozes)) assert.ok(id in arte.npcs || id in arte.enemies || Object.values(arte.scenes).some((c) => c.fala === id), `voz sem dono: ${id}`);
for (const [k, c] of Object.entries(arte.scenes)) if (c.fala) assert.ok(arte.vozes[c.fala], `${k}: ${c.fala} sem voz`);
for (const [id, ref] of Object.entries(arte.enemies)) assert.ok(figuras[ref[0]]?.[ref[1]], `inimigo sem figura: ${id}`);
for (const [id, c] of Object.entries(arte.scenes)) assert.ok(imagens[c.imagem.join("/")], `cena parada: ${id}`);
assert.ok(existsSync(new URL("../../content/art/animacoes/index.html", import.meta.url)));
console.log(`ok: ${Object.keys(bonecos).length} esqueletos, ${Object.keys(movimentos).length} conjuntos de movimentos, ${Object.keys(figuras.monstro).length} monstros, ${Object.keys(figuras.npc).length} personagens, ${Object.keys(imagens).length} cenários`);
