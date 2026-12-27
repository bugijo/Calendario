import { getView, type GameContext, type GameState } from "../packages/engine/src/index.ts";

/** Jogador simulado sensato: cura quando está mal, liga proteção no começo, gasta as habilidades de dano e depois ataca. */
export function jogarBem(ctx: GameContext, state: GameState, { habilidades = true } = {}): string {
  const { combat } = getView(ctx, state), { actions } = combat!, { hp, maxHp } = state.hero, defs = ctx.ruleset.habilidades ?? {};
  const mal = hp <= maxHp * 0.45, vivos = combat!.enemies.filter((e) => e.hp > 0), resta = vivos.reduce((t, e) => t + e.hp, 0);
  const itens = actions.filter((a) => a === "pocao" || a.startsWith("item:")), curaDoItem = (a: string) => a === "pocao" || !!ctx.campaign.items[a.slice(5)]?.uso?.cura;
  const habs = habilidades ? actions.filter((a) => a.startsWith("hab:")).map((acao) => ({ acao, h: defs[acao.slice(4)]! })) : [];
  if (mal) {
    const cura = habs.find(({ h }) => h.cura)?.acao ?? itens.find(curaDoItem);
    if (cura) return cura;
  }
  const chefe = resta >= 14;
  return (
    (chefe && state.combat!.round < 2 && habs.find(({ h }) => h.efeito && !h.cura)?.acao) ||
    (resta > 5 && habs.find(({ h }) => (h.dano || h.golpe) && (vivos.length > 1 || !(h.todos || h.golpe?.todos)))?.acao) ||
    (chefe && habs.find(({ h }) => h.dano || h.golpe)?.acao) ||
    (resta >= 25 && itens.find((a) => !curaDoItem(a))) ||
    "atacar"
  );
}

/** Ordem em que cada classe costuma investir: o atributo do ataque primeiro, depois Constituição. */
export function escolherNivel(ctx: GameContext, state: GameState): { atributo: string; habilidade?: string } | undefined {
  const { nivel } = getView(ctx, state);
  if (!nivel) return undefined;
  const principal = ctx.ruleset.classes.find((c) => c.id === state.hero.classId)!.attack.attribute;
  const atributo = [principal, "CON", "DES"].find((id) => nivel.atributos.some((a) => a.id === id && a.depois > a.antes)) ?? nivel.atributos.find((a) => a.depois > a.antes)!.id;
  return { atributo, ...(nivel.habilidades[0] && { habilidade: nivel.habilidades[0].id }) };
}
