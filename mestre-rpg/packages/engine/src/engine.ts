import { attributeModifier, formatModifier, roll, rollDie } from "./dice.ts";
import { defesaTotal, levelForXp, skillBonus } from "./hero.ts";
import type {
  Campaign,
  Condition,
  Effect,
  GameState,
  Hero,
  Lance,
  LogEntry,
  Outcome,
  Ruleset,
  Scene,
  SceneView,
  TipoDeSopro,
} from "./types.ts";

/**
 * Motor de jogadas. Regras:
 *  - Funções puras: recebem um estado e devolvem um estado NOVO (nunca alteram o original).
 *    Assim, se algo der errado no meio de uma jogada, o estado salvo continua intacto,
 *    e o jogador nunca fica preso (bug do "continuar" que vimos no concorrente).
 *  - Toda aleatoriedade passa pelos dados com semente.
 *  - O estado é JSON puro: salvar = gravar o objeto inteiro a cada turno.
 */

export interface GameContext {
  campaign: Campaign;
  ruleset: Ruleset;
}

export interface TurnResult {
  state: GameState;
  events: LogEntry[];
}

const LOG_LIMIT = 60;
const NOME_DO_SOPRO: Record<TipoDeSopro, string> = { fogo: "fogo", gelo: "gelo", raio: "raios", veneno: "veneno", acido: "ácido", sombra: "sombras" };

export class GameError extends Error {}

// ───────────────────────── Início ─────────────────────────

export function newGame(ctx: GameContext, hero: Hero, seed: number): TurnResult {
  if (ctx.campaign.rulesetId !== ctx.ruleset.id) {
    throw new GameError(`A campanha usa o tema ${ctx.campaign.rulesetId}, não ${ctx.ruleset.id}.`);
  }
  const state: GameState = {
    version: 1,
    campaignId: ctx.campaign.id,
    hero: structuredClone(hero),
    sceneId: ctx.campaign.start,
    turn: 0,
    flags: {},
    relations: {},
    agreements: [],
    detourCount: 0,
    rng: { seed: seed >>> 0, calls: 0 },
    log: [],
  };
  const events: LogEntry[] = [];
  enterScene(ctx, state, ctx.campaign.start, events);
  return commit(state, events);
}

// ───────────────────────── Visão da cena (o que a tela mostra) ─────────────────────────

export function getView(ctx: GameContext, state: GameState): SceneView {
  const scene = getScene(ctx, state.sceneId);
  const view: SceneView = {
    sceneId: state.sceneId,
    text: interpolate(ctx, state, scene.text),
    options: [],
    freeTextAvailable: !!scene.freeText && !state.combat && !state.finished,
    defense: defesaTotal(ctx.campaign, state.hero),
  };
  if (state.finished) {
    view.ending = state.finished;
    return view;
  }
  if (state.combat) {
    view.combat = {
      enemies: state.combat.enemies.map((e) => ({ name: e.name, hp: e.hp, maxHp: e.maxHp })),
      actions: combatActions(ctx, state),
    };
    return view;
  }
  for (const opt of scene.options ?? []) {
    const ok = !opt.requires || evaluate(state, opt.requires);
    const lockReason = ok ? undefined : describeLock(ctx, opt.requires!);
    if (!ok && (opt.hideIfLocked ?? !lockReason)) continue;
    view.options.push({
      id: opt.id,
      label: opt.label,
      locked: !ok,
      lockReason,
      check: opt.check ? describeCheck(ctx, state, opt.check.skill, opt.check.dc) : undefined,
    });
  }
  return view;
}

// ───────────────────────── Ação rápida (botão) ─────────────────────────

export function chooseOption(ctx: GameContext, current: GameState, optionId: string): TurnResult {
  const state = structuredClone(current);
  assertPlayable(state);
  if (state.combat) throw new GameError("Em combate: use uma ação de combate.");
  const scene = getScene(ctx, state.sceneId);
  const opt = scene.options?.find((o) => o.id === optionId);
  if (!opt) throw new GameError(`Opção inexistente nesta cena: ${optionId}`);
  if (opt.requires && !evaluate(state, opt.requires)) throw new GameError("Opção bloqueada.");

  state.turn += 1;
  const events: LogEntry[] = [{ turn: state.turn, kind: "acao", text: opt.label }];
  if (opt.check) {
    const success = performCheck(ctx, state, opt.check.skill, opt.check.dc, events);
    applyOutcome(ctx, state, success ? opt.check.success : opt.check.failure, events);
  } else if (opt.outcome) {
    applyOutcome(ctx, state, opt.outcome, events);
  } else {
    throw new GameError(`Opção sem resultado: ${optionId}`);
  }
  return commit(state, events);
}

// ───────────────────────── Combate (100% local, sem IA) ─────────────────────────

export function combatActions(ctx: GameContext, state: GameState): string[] {
  const actions = ["atacar"];
  if (state.hero.inventory.includes("pocao-cura")) actions.push("pocao");
  if (getScene(ctx, state.sceneId).combat?.onFlee) actions.push("fugir");
  return actions;
}

export function combatAction(ctx: GameContext, current: GameState, action: string): TurnResult {
  const state = structuredClone(current);
  assertPlayable(state);
  const combat = state.combat;
  const def = getScene(ctx, state.sceneId).combat;
  if (!combat || !def) throw new GameError("Não há combate agora.");
  if (!combatActions(ctx, state).includes(action)) throw new GameError(`Ação de combate inválida: ${action}`);

  state.turn += 1;
  combat.round += 1;
  const events: LogEntry[] = [];
  const hero = state.hero;
  const cls = ctx.ruleset.classes.find((c) => c.id === hero.classId)!;
  const log = (text: string, lance?: Lance) => events.push({ turn: state.turn, kind: "combate", text, ...(lance && { lance }) });

  if (action === "atacar") {
    const target = combat.enemies.find((e) => e.hp > 0)!;
    const lance = { tipo: "golpe", de: "heroi", em: combat.enemies.indexOf(target) } as const;
    const enemyDef = ctx.campaign.enemies[target.id]!;
    const attrMod = attributeModifier(hero.attributes[cls.attack.attribute] ?? 10);
    const bonus = attrMod + ctx.ruleset.proficiencyBonus;
    const d20 = rollDie(state.rng, 20);
    const total = d20 + bonus;
    if (d20 === 20 || (d20 !== 1 && total >= enemyDef.defense)) {
      // Dano = dado da arma + modificador do atributo (crítico dobra só o dado).
      const dmg = roll(state.rng, cls.attack.damage);
      const amount = Math.max(1, (d20 === 20 ? dmg.total * 2 : dmg.total) + attrMod);
      target.hp = Math.max(0, target.hp - amount);
      log(`${cls.attack.name}: d20 ${d20}${formatModifier(bonus)} = ${total} → ACERTO${d20 === 20 ? " CRÍTICO" : ""}! ${amount} de dano em ${target.name}.`, { ...lance, acertou: true, dano: amount, critico: d20 === 20, hp: target.hp });
      if (target.hp === 0) log(`${target.name} cai.`);
    } else {
      log(`${cls.attack.name}: d20 ${d20}${formatModifier(bonus)} = ${total} → errou ${target.name}.`, { ...lance, acertou: false, dano: 0, critico: false, hp: target.hp });
    }
  } else if (action === "pocao") {
    hero.inventory.splice(hero.inventory.indexOf("pocao-cura"), 1);
    const heal = roll(state.rng, "2d4+2").total;
    hero.hp = Math.min(hero.maxHp, hero.hp + heal);
    log(`Você bebe a poção de cura e recupera ${heal} PV.`, { tipo: "cura", quanto: heal, hp: hero.hp });
  } else if (action === "fugir") {
    const ok = performCheck(ctx, state, "acrobacia", 12, events);
    if (ok) {
      log("Você escapa.", { tipo: "fuga", ok });
      state.combat = undefined;
      applyOutcome(ctx, state, def.onFlee!, events);
      return commit(state, events);
    }
    log("Você não consegue escapar!", { tipo: "fuga", ok });
  }

  // Vitória?
  if (combat.enemies.every((e) => e.hp <= 0)) {
    state.combat = undefined;
    applyOutcome(ctx, state, def.onWin, events);
    return commit(state, events);
  }

  // Turno dos inimigos.
  const defesa = defesaTotal(ctx.campaign, hero);
  for (const enemy of combat.enemies.filter((e) => e.hp > 0)) {
    const edef = ctx.campaign.enemies[enemy.id]!;
    const lance = { tipo: "golpe", de: combat.enemies.indexOf(enemy), em: "heroi" } as const;
    if (edef.sopro && enemy.soproPronto) {
      const { tipo, dano, cd } = edef.sopro;
      enemy.soproPronto = false;
      const cheio = Math.max(1, roll(state.rng, dano).total);
      const escapou = performCheck(ctx, state, "acrobacia", cd, events);
      const dmg = escapou ? Math.max(1, Math.floor(cheio / 2)) : cheio;
      hero.hp = Math.max(0, hero.hp - dmg);
      log(`${enemy.name} sopra ${NOME_DO_SOPRO[tipo]}! ${escapou ? "Você se joga para o lado e leva metade" : "O sopro pega você em cheio"}: ${dmg} de dano. (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: false, hp: hero.hp, sopro: tipo });
      if (hero.hp === 0) break;
      continue;
    }
    const d20 = rollDie(state.rng, 20);
    const total = d20 + edef.attackBonus;
    if (d20 === 20 || (d20 !== 1 && total >= defesa)) {
      const dmg = Math.max(1, roll(state.rng, edef.damage).total);
      hero.hp = Math.max(0, hero.hp - dmg);
      log(`${enemy.name} ataca: ${total} contra sua Defesa ${defesa} → ${dmg} de dano. (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: d20 === 20, hp: hero.hp });
    } else {
      log(`${enemy.name} ataca: ${total} contra sua Defesa ${defesa} → você desvia.`, { ...lance, acertou: false, dano: 0, critico: false, hp: hero.hp });
    }
    if (hero.hp === 0) break;
    if (edef.sopro && (combat.round === 1 || rollDie(state.rng, 6) >= 5)) {
      enemy.soproPronto = true;
      log(`${enemy.name} enche o peito. O sopro vem na próxima rodada!`, { tipo: "folego", de: lance.de, sopro: edef.sopro.tipo });
    }
  }

  // Derrota não é fim de jogo: a história continua (com consequência).
  if (hero.hp === 0) {
    hero.hp = 1;
    state.combat = undefined;
    applyOutcome(ctx, state, def.onLose, events);
  }
  return commit(state, events);
}

// ───────────────────────── Peças internas (exportadas para o Mestre de IA) ─────────────────────────

export function getScene(ctx: GameContext, id: string): Scene {
  const scene = ctx.campaign.scenes[id];
  if (!scene) throw new GameError(`Cena inexistente: ${id}`);
  return scene;
}

export function performCheck(
  ctx: GameContext,
  state: GameState,
  skillId: string,
  dc: number,
  events: LogEntry[],
): boolean {
  const bonus = skillBonus(ctx.ruleset, state.hero, skillId);
  const d20 = rollDie(state.rng, 20);
  const total = d20 + bonus;
  // 20 natural sempre passa, 1 natural sempre falha.
  const success = d20 === 20 || (d20 !== 1 && total >= dc);
  const skillName = ctx.ruleset.skills.find((s) => s.id === skillId)?.name ?? skillId;
  events.push({
    turn: state.turn,
    kind: "rolagem",
    text: `🎲 ${skillName}: d20 ${d20} ${formatModifier(bonus)} = ${total} contra CD ${dc} → ${success ? "SUCESSO" : "FALHA"}`,
  });
  return success;
}

export function applyOutcome(ctx: GameContext, state: GameState, outcome: Outcome, events: LogEntry[]): void {
  if (outcome.text) events.push({ turn: state.turn, kind: "cena", text: interpolate(ctx, state, outcome.text) });
  for (const e of outcome.effects ?? []) applyEffect(ctx, state, e, events);
  enterScene(ctx, state, outcome.goto, events);
}

export function enterScene(ctx: GameContext, state: GameState, sceneId: string, events: LogEntry[]): void {
  const scene = getScene(ctx, sceneId);
  state.sceneId = sceneId;
  state.detourCount = 0;
  for (const e of scene.onEnter ?? []) applyEffect(ctx, state, e, events);
  events.push({ turn: state.turn, kind: "cena", text: interpolate(ctx, state, scene.text) });
  if (scene.combat) {
    state.combat = {
      round: 0,
      enemies: scene.combat.enemies.map((id) => {
        const def = ctx.campaign.enemies[id];
        if (!def) throw new GameError(`Inimigo inexistente: ${id}`);
        return { id, name: def.name, hp: def.hp, maxHp: def.hp };
      }),
    };
    if (scene.combat.intro) events.push({ turn: state.turn, kind: "combate", text: scene.combat.intro });
  }
  if (scene.ending) {
    state.finished = { kind: scene.ending.kind, title: scene.ending.title };
    events.push({ turn: state.turn, kind: "sistema", text: `FIM: ${scene.ending.title}` });
  }
}

export function applyEffect(ctx: GameContext, state: GameState, effect: Effect, events: LogEntry[]): void {
  const hero = state.hero;
  const sys = (text: string) => events.push({ turn: state.turn, kind: "sistema", text });
  switch (effect.type) {
    case "flag":
      state.flags[effect.flag] = effect.value ?? true;
      break;
    case "item": {
      const name = ctx.campaign.items[effect.item]?.name ?? effect.item;
      if (effect.remove) {
        const i = hero.inventory.indexOf(effect.item);
        if (i >= 0) {
          hero.inventory.splice(i, 1);
          sys(`− ${name}`);
        }
      } else {
        hero.inventory.push(effect.item);
        sys(`+ ${name}`);
      }
      break;
    }
    case "gold":
      hero.gold = Math.max(0, hero.gold + effect.amount);
      sys(`${effect.amount >= 0 ? "+" : ""}${effect.amount} de ouro (total ${hero.gold})`);
      break;
    case "xp": {
      hero.xp += effect.amount;
      sys(`+${effect.amount} XP`);
      const newLevel = levelForXp(hero.xp);
      while (hero.level < newLevel) {
        hero.level += 1;
        const cls = ctx.ruleset.classes.find((c) => c.id === hero.classId)!;
        const gain = Math.floor(cls.hitDie / 2) + 1 + attributeModifier(hero.attributes.CON ?? 10);
        hero.maxHp += Math.max(1, gain);
        hero.hp = hero.maxHp;
        sys(`⭐ Subiu para o nível ${hero.level}! PV máximo agora é ${hero.maxHp}.`);
      }
      break;
    }
    case "hp":
      hero.hp = Math.min(hero.maxHp, Math.max(1, hero.hp + effect.amount));
      sys(`${effect.amount >= 0 ? "+" : ""}${effect.amount} PV (${hero.hp}/${hero.maxHp})`);
      break;
    case "relation": {
      const before = state.relations[effect.npc] ?? 0;
      state.relations[effect.npc] = Math.max(-100, Math.min(100, before + effect.delta));
      break;
    }
    case "agreement":
      if (!state.agreements.some((a) => a.id === effect.id)) {
        state.agreements.push({ id: effect.id, npc: effect.npc, text: effect.text, status: "ativo", turn: state.turn });
        sys(`📜 Acordo: ${effect.text}`);
      }
      break;
    case "resolveAgreement": {
      const ag = state.agreements.find((a) => a.id === effect.id);
      if (ag && ag.status === "ativo") {
        ag.status = effect.status;
        sys(`📜 Acordo ${effect.status}: ${ag.text}`);
      }
      break;
    }
  }
}

export function evaluate(state: GameState, c: Condition): boolean {
  if ("flag" in c) return !!state.flags[c.flag];
  if ("notFlag" in c) return !state.flags[c.notFlag];
  if ("item" in c) return state.hero.inventory.includes(c.item);
  if ("classIs" in c) return state.hero.classId === c.classIs;
  if ("raceIs" in c) return state.hero.raceId === c.raceIs;
  if ("relationAtLeast" in c) return (state.relations[c.relationAtLeast.npc] ?? 0) >= c.relationAtLeast.value;
  if ("goldAtLeast" in c) return state.hero.gold >= c.goldAtLeast;
  if ("all" in c) return c.all.every((x) => evaluate(state, x));
  if ("any" in c) return c.any.some((x) => evaluate(state, x));
  return false;
}

/** Cadeado visível só para classe/raça (vitrine do conteúdo premium). Outros bloqueios ficam escondidos. */
function describeLock(ctx: GameContext, c: Condition): string | undefined {
  if ("classIs" in c) return `Exclusivo: ${ctx.ruleset.classes.find((x) => x.id === c.classIs)?.name ?? c.classIs}`;
  if ("raceIs" in c) return `Exclusivo: ${ctx.ruleset.races.find((x) => x.id === c.raceIs)?.name ?? c.raceIs}`;
  if ("any" in c) {
    const parts = c.any.map((x) => describeLock(ctx, x)?.replace("Exclusivo: ", ""));
    if (parts.every(Boolean)) return `Exclusivo: ${parts.join(" ou ")}`;
  }
  return undefined;
}

export function describeCheck(ctx: GameContext, state: GameState, skillId: string, dc: number): string {
  const bonus = skillBonus(ctx.ruleset, state.hero, skillId);
  const name = ctx.ruleset.skills.find((s) => s.id === skillId)?.name ?? skillId;
  // Chance real em d20 (com 1 sempre falha e 20 sempre passa).
  const needed = Math.min(20, Math.max(2, dc - bonus));
  const chance = Math.round(((21 - needed) / 20) * 100);
  return `${name} ${formatModifier(bonus)} · ${chance}%`;
}

export function interpolate(ctx: GameContext, state: GameState, text: string): string {
  const cls = ctx.ruleset.classes.find((c) => c.id === state.hero.classId)?.name ?? "";
  const race = ctx.ruleset.races.find((r) => r.id === state.hero.raceId)?.name ?? "";
  return text.replaceAll("{heroi}", state.hero.name).replaceAll("{classe}", cls).replaceAll("{raca}", race);
}

function assertPlayable(state: GameState): void {
  if (state.finished) throw new GameError("Esta aventura já terminou.");
}

export function commit(state: GameState, events: LogEntry[]): TurnResult {
  state.log.push(...events);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
  return { state, events };
}
