// Confere esqueletos e movimentos: node tools/arte/test_animacoes.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const ler = (p) => JSON.parse(readFileSync(new URL(`../../content/art/${p}`, import.meta.url)));
const { nota: _a, ...bonecos } = ler("animacoes/bonecos.json"), { nota: _b, ...movimentos } = ler("animacoes/movimentos.json");
const fonte = readFileSync(new URL("../../content/art/animacoes/animador.js", import.meta.url), "utf8");
const { curva, trilhas } = new Function(fonte + ";return Animador")();

const conferir = (nome, movs, ossos) => {
  for (const m of ["golpe", "dano", "desvia", "cai"]) assert.ok(movs[m], `${nome}: falta ${m}`);
  for (const [m, mov] of Object.entries(movs)) {
    if (!mov.poses) continue;
    if (["golpe", "magia", "dano", "defende", "desvia"].includes(m)) assert.ok(mov.toque > 0 && mov.toque < mov.dura, `${nome}.${m}: toque`);
    for (const lista of [mov.poses, mov.anda ?? [], mov.some ?? []]) lista.forEach(([t], i) => assert.ok(t <= mov.dura && (!i || t > lista[i - 1][0]), `${nome}.${m}: tempo ${t}`));
    for (const [, pose] of mov.poses) for (const o of Object.keys(pose)) assert.ok(!ossos || o in ossos, `${nome}.${m}: osso ${o}`);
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
const arte = ler("campanhas/a-mina-silenciosa.json");
for (const [id, [, d]] of Object.entries(arte.enemies)) assert.ok(bonecos[d], `inimigo sem esqueleto: ${id}`);
assert.ok(existsSync(new URL("../../content/art/animacoes/index.html", import.meta.url)));
console.log(`ok: ${Object.keys(bonecos).length} esqueletos, ${Object.keys(movimentos).length} conjuntos de movimentos`);
