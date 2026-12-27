/**
 * Joga campanhas inteiras com escolhas ao acaso: `npm run percursos [partidas] [campanha]`.
 * Mostra quanto dura, que finais saem, que cenas quase ninguém vê e quanto cada luta derruba.
 * O herói é apressado (não volta de propósito para cenas já vistas) e veste o que ganha.
 */
import { readFileSync } from "node:fs";
import { campaigns, rulesets } from "../content/index.ts";
import { chooseOption, combatAction, createHero, getView, newGame, type GameState } from "../packages/engine/src/index.ts";

const N = Number(process.argv[2] ?? 300), campaign = campaigns[process.argv[3] ?? "a-mina-silenciosa"]!, ruleset = rulesets[campaign.rulesetId]!, ctx = { campaign, ruleset };
const kits = Object.fromEntries(JSON.parse(readFileSync(new URL("../content/art/catalogo/catalogo.json", import.meta.url), "utf8")).classes.map((k: any) => [k.id, k.kit]));
const LIMITE = 400;
const vistas: Record<string, number> = {}, lutas: Record<string, [number, number]> = {}, finais: Record<string, number> = {};
let total = 0, presas = 0;

/** Veste a melhor armadura e empunha a arma especial, como um jogador faria. */
function equipar(s: GameState) {
  const pecas = (s.hero.aparencia as any).pecas, itens = s.hero.inventory.map((i) => campaign.items[i]!);
  const roupa = itens.filter((i) => i.veste).sort((a, b) => (b.defesa ?? 0) - (a.defesa ?? 0))[0];
  const arma = itens.find((i) => i.bonus);
  if (roupa) pecas.roupa = roupa.veste;
  if (arma) pecas.arma = arma.arma;
}

console.log(`${N} partidas por classe, ${Object.keys(campaign.scenes).length} cenas\nclasse\tdecisões\tpalavras\tlutas\tnível`);
for (const { id: classId } of ruleset.classes) {
  let decisoes = 0, palavras = 0, brigas = 0, nivel = 0;
  for (let i = 0; i < N; i++) {
    const unlocks = [`classe:${classId}`];
    let s = newGame(ctx, createHero(ruleset, { name: "Teste", classId, raceId: "humano", unlocks, aparencia: { pecas: { ...kits[classId] } } as any }), i * 7919 + 1).state;
    const visitas: Record<string, number> = {};
    let passo = 0, sorte = i * 31 + 7;
    const acaso = () => (sorte = (sorte * 1103515245 + 12345) % 2147483648) / 2147483648;
    while (!s.finished && passo++ < LIMITE) {
      const v = getView(ctx, s), antes = s.sceneId;
      let r;
      if (v.combat) {
        const { actions } = v.combat, mal = s.hero.hp <= s.hero.maxHp * 0.45;
        const curas = actions.filter((a) => (a === "pocao" || campaign.items[a.slice(5)]?.uso?.cura) && a !== "atacar"), ataques = actions.filter((a) => a.startsWith("item:") && !curas.includes(a));
        const chefe = campaign.enemies[s.combat!.enemies[0]!.id]!.hp >= 30;
        r = combatAction(ctx, s, mal && curas.length ? curas[0]! : chefe && ataques.length ? ataques[0]! : "atacar");
        if (!r.state.combat) {
          const l = (lutas[antes] ??= [0, 0]);
          l[0]++;
          if (r.state.sceneId !== campaign.scenes[antes]!.combat!.onLose.goto) l[1]++;
          brigas++;
        }
      } else {
        equipar(s);
        const livres = v.options.filter((o) => !o.locked), destino = (id: string) => { const o = campaign.scenes[s.sceneId]!.options!.find((x) => x.id === id)!; return (o.outcome ?? o.check!.success).goto; };
        // Prefere o que ainda não viu; quanto mais passou por um lugar, menos volta.
        // Quem está jogando para valer não abandona a missão no meio: esse final sai pouco.
        const pesos = livres.map((o) => (campaign.scenes[destino(o.id)]!.ending?.kind === "neutro" && livres.length > 1 && !o.id.startsWith("vila") ? 0.1 : 1) / (1 + (visitas[destino(o.id)] ?? 0)) ** 1.5);
        let alvo = acaso() * pesos.reduce((a, b) => a + b, 0), k = 0;
        while ((alvo -= pesos[k]!) > 0 && k < livres.length - 1) k++;
        r = chooseOption(ctx, s, livres[k]!.id);
        decisoes++;
      }
      s = r.state;
      visitas[s.sceneId] = (visitas[s.sceneId] ?? 0) + 1;
      palavras += r.events.map((e) => e.text).join(" ").split(/\s+/).length;
    }
    total++;
    if (!s.finished) presas++;
    finais[s.finished?.title ?? "(não terminou)"] = (finais[s.finished?.title ?? "(não terminou)"] ?? 0) + 1;
    for (const c of Object.keys(visitas)) vistas[c] = (vistas[c] ?? 0) + 1;
    nivel += s.hero.level;
  }
  console.log([classId, (decisoes / N).toFixed(0), (palavras / N).toFixed(0), (brigas / N).toFixed(1), (nivel / N).toFixed(1)].join("\t"));
}
const pct = (n: number, de = total) => `${((n / de) * 100).toFixed(0)}%`;
console.log("\nFINAIS\n" + Object.entries(finais).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${pct(n)}\t${k}`).join("\n"));
console.log("\nLUTAS (vitórias ou fugas com vida)\n" + Object.entries(lutas).map(([k, [n, v]]) => `${pct(v, n)}\t${k}`).join("\n"));
console.log("\nCENAS por partida\n" + Object.keys(campaign.scenes).filter((c) => c !== campaign.start).map((c) => `${c} ${pct(vistas[c] ?? 0)}`).join(", "));
if (presas) { console.error(`\n${presas} partidas passaram de ${LIMITE} jogadas sem terminar.`); process.exitCode = 1; }
