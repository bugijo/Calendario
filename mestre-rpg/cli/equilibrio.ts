/**
 * Simula lutas para calibrar o acervo: `npm run equilibrio [lutas]`.
 * Números medidos por simulação com o mesmo motor do jogo. O herói escolhe seus níveis e usa habilidades e cura (cli/tatica.ts).
 */
import { readFileSync } from "node:fs";
import { campaigns, rulesets } from "../content/index.ts";
import { escolherNivel, jogarBem } from "./tatica.ts";
import { combatAction, createHero, enterScene, subirNivel, XP_TABLE, applyEffect, type Campaign, type GameState, type Hero } from "../packages/engine/src/index.ts";

const N = Number(process.argv[2] ?? 400);
const ruleset = rulesets["fantasia-classica"]!;
const { monstros, armas } = ruleset.acervo!;
const catalogo = JSON.parse(readFileSync(new URL("../content/art/catalogo/catalogo.json", import.meta.url), "utf8"));
const kit: Record<string, { arma: string; escudo: string | null }> = Object.fromEntries(catalogo.classes.map((c: any) => [c.id, c.kit]));
const unlocks = ruleset.classes.map((c) => `classe:${c.id}`);

function heroi(classId: string, nivel: number, mao: { arma: string | null; escudo: string | null } = kit[classId]!, itens: string[] = []): Hero {
  const hero = createHero(ruleset, { name: "Teste", classId, raceId: "humano", unlocks, aparencia: { pecas: { arma: mao.arma, escudo: mao.escudo } } as any });
  hero.inventory.push(...itens);
  const ctx = { campaign: campaigns["a-mina-silenciosa"]!, ruleset };
  let estado = { campaignId: ctx.campaign.id, sceneId: ctx.campaign.start, hero, flags: {}, relations: {}, agreements: [], log: [], turn: 0 } as unknown as GameState;
  if (nivel > 1) applyEffect(ctx, estado, { type: "xp", amount: XP_TABLE[Math.min(nivel, XP_TABLE.length) - 1]! }, []);
  for (let e; (e = escolherNivel(ctx, estado)); ) estado = subirNivel(ctx, estado, e).state;
  estado.hero.hp = estado.hero.maxHp;
  return estado.hero;
}

const cura = (acao: string) => !!ruleset.acervo!.itens[acao.replace("item:", "")]?.uso?.cura;

/** Devolve quantas lutas o herói venceu, em %, e a média de rodadas. */
function lutar(campaign: Campaign, inimigos: string[], hero: Hero, abrir: string[] = []): { vitoria: number; rodadas: number } {
  const sceneId = "luta";
  const c: Campaign = { ...campaign, scenes: { luta: { text: "", combat: { enemies: inimigos, onWin: { goto: "venceu" }, onLose: { goto: "perdeu" } } }, venceu: { text: "" }, perdeu: { text: "" } } as any };
  let vitorias = 0, rodadas = 0;
  for (let seed = 1; seed <= N; seed++) {
    let state = { campaignId: c.id, sceneId, hero: structuredClone(hero), flags: {}, relations: {}, agreements: [], log: [], turn: 0, rng: { seed: seed * 7919, calls: 0 } } as unknown as GameState;
    enterScene({ campaign: c, ruleset }, state, sceneId, []);
    const fila = abrir.filter((a) => !cura(a)); // cura quem decide a hora é a tática
    for (; state.combat && rodadas < 1e9; rodadas++) {
      const acao = fila.shift() ?? jogarBem({ campaign: c, ruleset }, state);
      state = combatAction({ campaign: c, ruleset }, state, acao).state;
    }
    if (state.sceneId === "venceu") vitorias++;
  }
  return { vitoria: Math.round((vitorias / N) * 100), rodadas: rodadas / N };
}

const mina = campaigns["a-mina-silenciosa"]!;
const tudo: Campaign = { ...mina, enemies: monstros, items: { ...ruleset.acervo!.itens, ...mina.items } };
const classes = ruleset.classes.map((c) => c.id);
const media = (l: number[]) => Math.round(l.reduce((a, b) => a + b, 0) / l.length);

console.log(`\n${N} lutas por caso. % de vitória.\n\nA MINA (vida cheia em cada luta; 1 poção de cura)`);
const lutas = Object.entries(mina.scenes).filter(([, s]) => s.combat);
console.log(["luta", ...classes].join("\t"));
for (const [id, s] of lutas) console.log([id, ...classes.map((k) => lutar(mina, s.combat!.enemies, heroi(k, 1, undefined, ["pocao-cura"])).vitoria)].join("\t"));

console.log("\nMONSTROS (herói do mesmo nível, sem poção; média das 8 classes)");
const porNivel: Record<number, [string, number][]> = {};
for (const [id, m] of Object.entries(monstros)) (porNivel[m.nivel!] ??= []).push([id, media(classes.map((k) => lutar(tudo, [id], heroi(k, m.nivel!)).vitoria))]);
for (const [n, l] of Object.entries(porNivel)) {
  l.sort((a, b) => a[1] - b[1]);
  console.log(`nível ${n}: média ${media(l.map((x) => x[1]))}  | ${l.map(([id, v]) => `${id} ${v}`).join(", ")}`);
}

console.log("\nCHEFES COM PREPARO (herói nível 6, armadura +3 e arma +2 da campanha, 2 curas maiores, velocidade e resistência)");
for (const id of Object.keys(monstros).filter((m) => monstros[m]!.nivel! >= 7)) {
  const arma = (k: string) => kit[k]!.arma;
  const vitoria = classes.map((k) => {
    const h = heroi(k, 6, undefined, ["placas", "especial", "pocao-cura-maior", "pocao-cura-maior", "pocao-velocidade", "pocao-resistencia"]);
    (h.aparencia as any).pecas.roupa = "x";
    const itens = { ...tudo.items, placas: { name: "Placas", description: "", veste: "x", defesa: 3 }, especial: { name: "Arma", description: "", arma: arma(k), bonus: 2 } };
    return lutar({ ...tudo, items: itens }, [id], h, ["item:pocao-velocidade", "item:pocao-resistencia", "item:pocao-cura-maior", "item:pocao-cura-maior"]).vitoria;
  });
  console.log(`${id}\t${media(vitoria)}  (de ${Math.min(...vitoria)} a ${Math.max(...vitoria)})`);
}

const alvos = ["goblin-sentinela", "orc", "armadura-viva", "urso", "ogro"];
const contra = (h: (n: number) => Hero, abrir?: string[]) => media(alvos.map((a) => lutar(tudo, [a], h(monstros[a]!.nivel!), abrir).vitoria));
console.log(`\nARMAS (média contra ${alvos.join(", ")})`);
const familias: [string, string][] = [["leve", "adaga"], ["espada", "espada-longa"], ["machado", "machado-batalha"], ["esmaga", "maca"], ["haste", "lanca"], ["pesada", "montante"], ["arco", "arco-longo"], ["mao", "besta-mao"], ["chicote", "chicote"]];
for (const [f, arma] of familias) {
  const escudo = armas[arma]!.duasMaos ? null : "escudo-heater";
  console.log([f, ...["guerreiro", "ladino", "clerigo", "patrulheiro"].map((k) => `${k} ${contra((n) => heroi(k, n, { arma, escudo }))}`)].join("\t"));
}
for (const [f, arma, escudo] of [["cajado", "cajado-cristal", null], ["varinha+orbe", "varinha", "orbe"], ["varinha+escudo", "varinha", "broquel"], ["espada+escudo", "espada-longa", "broquel"]] as const)
  console.log([f, ...["mago", "bruxo"].map((k) => `${k} ${contra((n) => heroi(k, n, { arma, escudo }))}`)].join("\t"));

console.log("\nITENS (cura quando está mal, o resto na primeira rodada; guerreiro, mago; sem item = base)");
console.log(`base\t${["guerreiro", "mago"].map((k) => contra((n) => heroi(k, n))).join("\t")}`);
for (const [id, item] of Object.entries(ruleset.acervo!.itens)) {
  if (!item.uso) continue;
  const quem = item.uso.soMagia ? ["mago"] : ["guerreiro", "mago"];
  const acao = id === "pocao-cura" ? undefined : [`item:${id}`];
  console.log(`${id}\t${quem.map((k) => contra((n) => heroi(k, n, undefined, [id]), acao)).join("\t")}`);
}
