// Rodar: node tools/arte/test_sons.mjs — todo monstro tem som e todo lugar tem ambiente que existe
import assert from "node:assert";
import { readFileSync } from "node:fs";
const arte = new URL("../../content/art/", import.meta.url), ler = f => readFileSync(new URL(f, arte), "utf8");
const Sons = new Function(ler("sons/sons.js") + "; return Sons;")();
const itens = JSON.parse(ler("biblioteca/biblioteca.json")).itens, ids = itens.filter(i => i.tipo === "monstro").map(i => i.id);
assert.deepEqual(ids.filter(i => !Sons.CRIATURAS[i]), [], "monstro sem som");
assert.deepEqual(Object.keys(Sons.CRIATURAS).filter(i => !ids.includes(i)), [], "som sem monstro");
const lugares = {};
for (const i of itens.filter(i => ["cena", "cidade", "mapa"].includes(i.tipo))) {
  assert(Sons.AMBIENTES[Sons.ambienteDe(i.id)], i.id);
  (lugares[Sons.ambienteDe(i.id)] ??= []).push(i.id);
}
if (process.argv[2]) console.log(lugares);
console.log("ok", ids.length, "monstros,", Object.keys(Sons.AMBIENTES).length, "ambientes,", Object.keys(Sons.ACOES).length, "acoes");
