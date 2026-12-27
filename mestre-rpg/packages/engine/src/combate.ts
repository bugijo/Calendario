import { attributeModifier, formatModifier, roll, rollDie } from "./dice.ts";
import { applyOutcome, assertPlayable, commit, GameError, getScene, performCheck, type GameContext, type TurnResult } from "./engine.ts";
import { equipamento, habilidadesDe } from "./hero.ts";
import type { Dado, EfeitoDef, GameState, HabilidadeDef, Lance, LogEntry, SceneView, TipoDano, TipoDeSopro, UsoDef } from "./types.ts";

/**
 * Combate por turnos, 100% local (sem IA).
 *  - Ao entrar na luta todos rolam iniciativa. Quem tirou mais que o herói age antes dele uma vez (ação `iniciar`,
 *    ou junto da primeira ação do herói). Depois disso cada ação do herói é seguida da vez de cada inimigo.
 *  - Ações: `atacar`, `hab:<id>`, `pocao`, `item:<id>`, `fugir` e `iniciar`.
 */

const NOME_DO_SOPRO: Record<TipoDeSopro, string> = { fogo: "fogo", gelo: "gelo", raio: "raios", veneno: "veneno", acido: "ácido", sombra: "sombras" };
const FRASE: Record<UsoDef["verbo"], string> = { beber: "Você bebe", usar: "Você usa", jogar: "Você joga", passar: "Você passa na arma", ler: "Você lê" };

/** Item de combate: a poção de cura vale mesmo em campanha antiga, sem `uso` escrito. */
function usoDe(ctx: GameContext, id: string): UsoDef | undefined {
  return ctx.campaign.items[id]?.uso ?? (id === "pocao-cura" ? { verbo: "beber", cura: "2d4+2" } : undefined);
}
export const acaoDoItem = (id: string) => (id === "pocao-cura" ? "pocao" : `item:${id}`);

export function itensDeCombate(ctx: GameContext, state: GameState): string[] {
  const magico = ctx.ruleset.classes.find((c) => c.id === state.hero.classId)?.attack.magico;
  return [...new Set(state.hero.inventory)].filter((id) => { const uso = usoDe(ctx, id); return uso && (!uso.soMagia || magico); });
}

export function verHabilidades(ctx: GameContext, state: GameState): SceneView["habilidades"] {
  return habilidadesDe(ctx.ruleset, state.hero).flatMap((id) => {
    const h = ctx.ruleset.habilidades?.[id];
    return h ? [{ id, acao: `hab:${id}`, nome: h.nome, descricao: h.descricao, usos: h.usos, restam: h.usos - (state.combat?.usos?.[id] ?? 0) }] : [];
  });
}

export function combatActions(ctx: GameContext, state: GameState): string[] {
  return [
    ...(state.combat?.espera ? ["iniciar"] : []),
    "atacar",
    ...verHabilidades(ctx, state).filter((h) => h.restam > 0).map((h) => h.acao),
    ...itensDeCombate(ctx, state).map(acaoDoItem),
    ...(getScene(ctx, state.sceneId).combat?.onFlee ? ["fugir"] : []),
  ];
}

export function iniciarCombate(ctx: GameContext, state: GameState, inimigos: string[], events: LogEntry[]): void {
  const enemies = inimigos.map((id) => {
    const def = ctx.campaign.enemies[id];
    if (!def) throw new GameError(`Inimigo inexistente: ${id}`);
    return { id, name: def.name, hp: def.hp, maxHp: def.hp };
  });
  // No empate o herói passa na frente (a ordenação mantém quem veio primeiro na lista).
  const ordem = [
    { quem: "heroi" as const, valor: rollDie(state.rng, 20) + attributeModifier(state.hero.attributes.DES ?? 10) },
    ...enemies.map((_, quem) => ({ quem, valor: rollDie(state.rng, 20) })),
  ].sort((a, b) => b.valor - a.valor);
  state.combat = { round: 0, enemies, ordem, ...(ordem[0]!.quem !== "heroi" && { espera: true }) };
  events.push({ turn: state.turn, kind: "combate", text: `Iniciativa: ${ordem.map(({ quem, valor }) => `${quem === "heroi" ? "você" : enemies[quem]!.name} ${valor}`).join(", ")}.` });
}

/** Fraqueza dá uma vez e meia (para cima); resistência corta pela metade. Sempre machuca pelo menos 1. */
function comTipo(dano: number, tipo: TipoDano, alvo: { fraco?: TipoDano[]; resiste?: TipoDano[] | "tudo" }): { dano: number; nota: string } {
  if (alvo.fraco?.includes(tipo)) return { dano: Math.ceil(dano * 1.5), nota: " Ponto fraco!" };
  if (alvo.resiste === "tudo" || alvo.resiste?.includes(tipo)) return { dano: Math.max(1, Math.floor(dano / 2)), nota: " Resistiu: só metade." };
  return { dano: Math.max(1, dano), nota: "" };
}

/**
 * Uma ação do herói e o que vem depois dela.
 * `alvo` é a posição do inimigo na lista (sem isso, o primeiro vivo); `fala` é o que o jogador escreveu, só para o registro.
 */
export function combatAction(ctx: GameContext, current: GameState, action: string, { alvo, fala }: { alvo?: number; fala?: string } = {}): TurnResult {
  const state = structuredClone(current);
  assertPlayable(state);
  const combat = state.combat;
  const def = getScene(ctx, state.sceneId).combat;
  if (!combat || !def) throw new GameError("Não há combate agora.");
  if (!combatActions(ctx, state).includes(action)) throw new GameError(`Ação de combate inválida: ${action}`);

  const events: LogEntry[] = [];
  const hero = state.hero;
  const cls = ctx.ruleset.classes.find((c) => c.id === hero.classId)!;
  const eq = equipamento(ctx.campaign, ctx.ruleset, hero);
  const efeitos = (combat.efeitos ??= []);
  const soma = (k: "acerto" | "dano" | "defesa" | "golpes" | "esquiva") => efeitos.reduce((t, e) => t + (e[k] ?? 0), 0);
  const log = (text: string, lance?: Lance, dado?: Dado) => events.push({ turn: state.turn, kind: "combate", text, ...(lance && { lance }), ...(dado && { dado }) });
  /** Inimigos de pé, com o alvo escolhido na frente. */
  const vivos = () => combat.enemies.filter((e) => e.hp > 0).sort((a, b) => Number(combat.enemies.indexOf(b) === alvo) - Number(combat.enemies.indexOf(a) === alvo));
  type Inimigo = (typeof combat.enemies)[number];

  const ferir = (inimigo: Inimigo, dano: number) => {
    combat.causado = (combat.causado ?? 0) + Math.min(dano, inimigo.hp);
    inimigo.hp = Math.max(0, inimigo.hp - dano);
  };
  const sofrer = (dano: number) => {
    combat.sofrido = (combat.sofrido ?? 0) + Math.min(dano, hero.hp);
    hero.hp = Math.max(0, hero.hp - dano);
  };
  const curar = (notacao: string) => {
    const quanto = Math.min(roll(state.rng, notacao).total, hero.maxHp - hero.hp);
    hero.hp += quanto;
    return quanto;
  };
  /** Usar de novo renova, não soma. A rodada em que se usa não conta. */
  const ligarEfeito = (nome: string, efeito: EfeitoDef) => {
    const velho = efeitos.findIndex((e) => e.nome === nome);
    if (velho >= 0) efeitos.splice(velho, 1);
    efeitos.push({ ...efeito, nome, restam: efeito.rodadas + 1 });
  };

  /** Ataque com a arma: d20 contra a Defesa. */
  const golpear = (target: Inimigo, nome = eq.nome, extra: NonNullable<HabilidadeDef["golpe"]> = {}) => {
    const enemyDef = ctx.campaign.enemies[target.id]!;
    const lance = { tipo: "golpe", de: "heroi", em: combat.enemies.indexOf(target), dor: eq.tipo, ...(eq.longe && { longe: true }) } as const;
    const bonus = eq.acerto + soma("acerto") + (extra.acerto ?? 0) + (enemyDef.defense >= 15 ? eq.furaDefesa : 0);
    const d20 = rollDie(state.rng, 20);
    const total = d20 + bonus;
    const critico = d20 >= eq.critico;
    const ok = critico || (d20 !== 1 && total >= enemyDef.defense);
    const dado: Dado = { titulo: `${nome} em ${target.name}`, d20, bonus, total, alvo: enemyDef.defense, contra: "Defesa", ok, ...(critico && { critico }) };
    if (!ok) return log(`${nome}: d20 ${d20}${formatModifier(bonus)} = ${total} → errou ${target.name}.`, { ...lance, acertou: false, dano: 0, critico: false, hp: target.hp }, dado);
    // Dano = dados + modificador do atributo (crítico dobra só os dados).
    const dados = roll(state.rng, eq.dano).total + (extra.dano ? roll(state.rng, extra.dano).total : 0);
    const { dano, nota } = comTipo((critico ? dados * 2 : dados) + attributeModifier(hero.attributes[cls.attack.attribute] ?? 10) + eq.maisDano + soma("dano"), eq.tipo, enemyDef);
    ferir(target, dano);
    log(`${nome}: d20 ${d20}${formatModifier(bonus)} = ${total} → ACERTO${critico ? " CRÍTICO" : ""}! ${dano} de dano em ${target.name}.${nota}`, { ...lance, acertou: true, dano, critico, hp: target.hp }, dado);
    if (target.hp === 0) log(`${target.name} cai.`);
  };

  /** Dano que não precisa acertar: bomba, pergaminho, magia. */
  const atingir = (nome: string, notacao: string, tipo: TipoDano, todos?: boolean) => {
    const cheio = roll(state.rng, notacao).total;
    for (const inimigo of todos ? vivos() : vivos().slice(0, 1)) {
      const { dano, nota } = comTipo(cheio, tipo, ctx.campaign.enemies[inimigo.id]!);
      ferir(inimigo, dano);
      log(`${nome}: ${dano} de dano em ${inimigo.name}.${nota}`, { tipo: "golpe", de: "heroi", em: combat.enemies.indexOf(inimigo), acertou: true, dano, critico: false, hp: inimigo.hp, dor: tipo, longe: true });
      if (inimigo.hp === 0) log(`${inimigo.name} cai.`);
    }
  };

  const vezDoInimigo = (enemy: Inimigo) => {
    const defesa = eq.defesa + soma("defesa");
    const protege = { resiste: efeitos.some((e) => e.resiste === "tudo") ? ("tudo" as const) : [...eq.resiste, ...efeitos.flatMap((e) => (Array.isArray(e.resiste) ? e.resiste : []))] };
    const edef = ctx.campaign.enemies[enemy.id]!;
    const lance = { tipo: "golpe", de: combat.enemies.indexOf(enemy), em: "heroi" } as const;
    if (edef.sopro && enemy.soproPronto) {
      const { tipo, dano, cd } = edef.sopro;
      enemy.soproPronto = false;
      const anula = efeitos.findIndex((e) => e.anulaSopro);
      if (anula >= 0) {
        const { nome } = efeitos.splice(anula, 1)[0]!;
        return log(`${enemy.name} sopra ${NOME_DO_SOPRO[tipo]}! ${nome}: o sopro não faz nada em você.`, { ...lance, acertou: false, dano: 0, critico: false, hp: hero.hp, sopro: tipo });
      }
      const cheio = Math.max(1, roll(state.rng, dano).total);
      const escapou = performCheck(ctx, state, "acrobacia", cd - soma("esquiva"), events);
      const { dano: dmg, nota } = comTipo(escapou ? Math.floor(cheio / 2) : cheio, tipo, protege);
      sofrer(dmg);
      return log(`${enemy.name} sopra ${NOME_DO_SOPRO[tipo]}! ${escapou ? "Você se joga para o lado e leva metade" : "O sopro pega você em cheio"}: ${dmg} de dano.${nota && " Sua proteção segurou parte."} (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: false, hp: hero.hp, sopro: tipo });
    }
    const d20 = rollDie(state.rng, 20);
    const total = d20 + edef.attackBonus;
    if (d20 === 20 || (d20 !== 1 && total >= defesa)) {
      const { dano: dmg, nota } = comTipo(roll(state.rng, edef.damage).total, edef.tipoDano ?? "impacto", protege);
      sofrer(dmg);
      log(`${enemy.name} ataca: ${total} contra sua Defesa ${defesa} → ${dmg} de dano.${nota && " Sua proteção segurou parte."} (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: d20 === 20, hp: hero.hp });
    } else {
      log(`${enemy.name} ataca: ${total} contra sua Defesa ${defesa} → você desvia.`, { ...lance, acertou: false, dano: 0, critico: false, hp: hero.hp });
    }
    if (hero.hp && edef.sopro && (combat.round <= 1 || rollDie(state.rng, 6) >= 5)) {
      enemy.soproPronto = true;
      log(`${enemy.name} enche o peito. O sopro vem na próxima rodada!`, { tipo: "folego", de: lance.de, sopro: edef.sopro.tipo });
    }
  };
  /** Devolve false se o herói caiu. */
  const vezDosInimigos = (quem: Inimigo[]) => quem.every((e) => (e.hp > 0 && vezDoInimigo(e), hero.hp > 0));
  // Derrota não é fim de jogo: a história continua (com consequência).
  const cair = () => {
    hero.hp = 1;
    state.combat = undefined;
    applyOutcome(ctx, state, def.onLose, events);
    return commit(state, events);
  };

  // Depois do herói vêm os mais lentos que ele e, na rodada seguinte, os mais rápidos.
  const ordem = combat.ordem ?? [{ quem: "heroi" as const, valor: 0 }, ...combat.enemies.map((_, quem) => ({ quem, valor: 0 }))];
  const eu = ordem.findIndex((o) => o.quem === "heroi");
  const daOrdem = (parte: typeof ordem) => parte.map((o) => combat.enemies[o.quem as number]!);
  const rapidos = daOrdem(ordem.slice(0, eu)), lentos = daOrdem(ordem.slice(eu + 1));

  if (combat.espera) {
    delete combat.espera;
    if (!vezDosInimigos(rapidos)) return cair();
    if (action === "iniciar") return commit(state, events);
  }

  state.turn += 1;
  combat.round += 1;
  if (fala) events.push({ turn: state.turn, kind: "acao", text: fala });

  if (action === "atacar") {
    for (let golpe = 0; golpe <= soma("golpes") && vivos().length; golpe++) golpear(vivos()[0]!);
  } else if (action === "fugir") {
    const ok = performCheck(ctx, state, "acrobacia", 12, events);
    log(ok ? "Você escapa." : "Você não consegue escapar!", { tipo: "fuga", ok });
    if (ok) {
      state.combat = undefined;
      applyOutcome(ctx, state, def.onFlee!, events);
      return commit(state, events);
    }
  } else if (action.startsWith("hab:")) {
    const id = action.slice("hab:".length);
    const h = ctx.ruleset.habilidades![id]!;
    combat.usos = { ...combat.usos, [id]: (combat.usos?.[id] ?? 0) + 1 };
    if (h.golpe?.todos) for (const inimigo of vivos()) golpear(inimigo, h.nome, h.golpe);
    else if (h.golpe) for (let i = 0; i < (h.golpe.vezes ?? 1) && vivos().length; i++) golpear(vivos()[0]!, h.nome, h.golpe);
    if (h.dano) atingir(h.nome, h.dano, h.tipo ?? "impacto", h.todos);
    if (h.efeito) {
      ligarEfeito(h.nome, h.efeito);
      log(`${h.nome}: ${h.descricao}`, { tipo: "item", item: id, verbo: "usar" });
    }
    if (h.cura) {
      const quanto = curar(h.cura);
      log(`${h.nome}: você recupera ${quanto} PV.`, { tipo: "cura", quanto, hp: hero.hp });
    }
  } else {
    const id = action === "pocao" ? "pocao-cura" : action.slice("item:".length);
    const uso = usoDe(ctx, id)!;
    const nome = ctx.campaign.items[id]?.name ?? id;
    hero.inventory.splice(hero.inventory.indexOf(id), 1);
    if (uso.cura) {
      const heal = curar(uso.cura);
      log(id === "pocao-cura" ? `Você bebe a poção de cura e recupera ${heal} PV.` : `${FRASE[uso.verbo]}: ${nome}. Recupera ${heal} PV.`, { tipo: "cura", quanto: heal, hp: hero.hp });
    } else {
      log(`${FRASE[uso.verbo]}: ${nome}.${uso.efeito ? ` ${ctx.campaign.items[id]?.description ?? ""}` : ""}`, { tipo: "item", item: id, verbo: uso.verbo });
    }
    if (uso.efeito) ligarEfeito(nome, uso.efeito);
    if (uso.dano) atingir(nome, uso.dano, uso.tipo ?? "impacto", uso.todos);
  }

  if (!vivos().length) {
    const { round: rodadas, causado = 0, sofrido = 0 } = combat;
    state.combat = undefined;
    if (state.vitorias !== undefined) state.vitorias += 1;
    const antes = events.length;
    applyOutcome(ctx, state, def.onWin, events);
    const ganhos = events.slice(antes).filter((e) => e.kind === "sistema").map((e) => e.text);
    events.push({ turn: state.turn, kind: "sistema", text: `Vitória em ${rodadas} ${rodadas === 1 ? "rodada" : "rodadas"}: ${causado} de dano causado, ${sofrido} sofrido.`, luta: { inimigos: combat.enemies.map((e) => e.name), rodadas, causado, sofrido, ganhos } });
    return commit(state, events);
  }

  if (!vezDosInimigos([...lentos, ...rapidos])) return cair();
  combat.efeitos = efeitos.map((e) => ({ ...e, restam: e.restam - 1 })).filter((e) => {
    if (e.restam <= 0) log(`${e.nome}: o efeito acabou.`);
    return e.restam > 0;
  });
  return commit(state, events);
}
