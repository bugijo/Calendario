import { combatActions, iniciarCombate, itensDeCombate, acaoDoItem, verHabilidades } from "./combate.ts";
import { attributeModifier, formatModifier, limites, rollDie } from "./dice.ts";
import { aplicarNivel, equipamento, escolhasDeNivel, levelForXp, skillBonus } from "./hero.ts";
import type {
  Campaign,
  Condition,
  Effect,
  GameState,
  Hero,
  LogEntry,
  Outcome,
  ResumoDaAventura,
  Ruleset,
  Scene,
  SceneView,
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
    visitadas: [],
    vitorias: 0,
    ...(hero.aparencia && { visualInicial: structuredClone(hero.aparencia) }),
  };
  const events: LogEntry[] = [];
  enterScene(ctx, state, ctx.campaign.start, events);
  return commit(state, events);
}

// ───────────────────────── Visão da cena (o que a tela mostra) ─────────────────────────

export function getView(ctx: GameContext, state: GameState): SceneView {
  const scene = getScene(ctx, state.sceneId);
  const eq = equipamento(ctx.campaign, ctx.ruleset, state.hero);
  const attack = ctx.ruleset.classes.find((c) => c.id === state.hero.classId)!.attack;
  const maisDano = attributeModifier(state.hero.attributes[attack.attribute] ?? 10) + eq.maisDano;
  const [menor, maior] = limites(eq.dano);
  const nivel = state.finished ? undefined : escolhasDeNivel(ctx.ruleset, state.hero);
  const view: SceneView = {
    sceneId: state.sceneId,
    text: textoDaCena(ctx, state, scene),
    options: [],
    freeTextAvailable: !state.finished,
    defense: eq.defesa,
    inventario: state.hero.inventory.map((id) => {
      const { name = id, description = "", veste, arma } = ctx.campaign.items[id] ?? {};
      return { id, nome: name, descricao: description, ...(veste && { veste }), ...(arma && { arma }) };
    }),
    ataque: { nome: eq.nome, dano: `${eq.dano}${maisDano ? formatModifier(maisDano) : ""}`, faixa: [Math.max(1, menor + maisDano), Math.max(1, maior + maisDano)], acerto: eq.acerto, tipo: eq.tipo, ...(eq.nota && { nota: eq.nota }) },
    habilidades: verHabilidades(ctx, state),
    ...(nivel && { nivel }),
  };
  if (state.finished) {
    view.ending = { ...state.finished, resumo: resumoDaAventura(ctx, state) };
    return view;
  }
  if (state.combat) {
    view.combat = {
      enemies: state.combat.enemies.map((e) => {
        const { fraco, resiste } = ctx.campaign.enemies[e.id] ?? {};
        return { name: e.name, hp: e.hp, maxHp: e.maxHp, ...(fraco?.length && { fraco }), ...(resiste?.length && { resiste }) };
      }),
      actions: combatActions(ctx, state),
      itens: itensDeCombate(ctx, state).map((id) => ({
        acao: acaoDoItem(id),
        nome: ctx.campaign.items[id]?.name ?? id,
        descricao: ctx.campaign.items[id]?.description ?? "",
        quantos: state.hero.inventory.filter((i) => i === id).length,
      })),
      efeitos: (state.combat.efeitos ?? []).map((e) => (e.restam > 90 ? `${e.nome} (até o fim da luta)` : `${e.nome} (${e.restam} ${e.restam === 1 ? "rodada" : "rodadas"})`)),
      ordem: state.combat.ordem ?? [],
      espera: !!state.combat.espera,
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

// ───────────────────────── Subir de nível ─────────────────────────

export function subirNivel(ctx: GameContext, current: GameState, escolha: { atributo: string; habilidade?: string }): TurnResult {
  const state = structuredClone(current);
  assertPlayable(state);
  try {
    aplicarNivel(ctx.ruleset, state.hero, escolha);
  } catch (e) {
    throw new GameError((e as Error).message);
  }
  const atributo = ctx.ruleset.attributes.find((a) => a.id === escolha.atributo)!.name;
  const habilidade = escolha.habilidade && ctx.ruleset.habilidades![escolha.habilidade]!.nome;
  return commit(state, [{ turn: state.turn, kind: "sistema", text: `${atributo} agora é ${state.hero.attributes[escolha.atributo]}.${habilidade ? ` Nova habilidade: ${habilidade}.` : ""}` }]);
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
    dado: { titulo: skillName, d20, bonus, total, alvo: dc, contra: "Dificuldade", ok: success },
  });
  return success;
}

/** Texto da cena mais os parágrafos que dependem do que o herói já fez. */
export function textoDaCena(ctx: GameContext, state: GameState, scene: Scene): string {
  const partes = [scene.text, ...(scene.variacoes ?? []).filter((v) => evaluate(state, v.requires)).map((v) => v.text)];
  return interpolate(ctx, state, partes.join("\n\n"));
}

const OPINIOES: [number, string][] = [[40, "daria a vida por você"], [15, "confia em você"], [1, "gosta de você"], [0, "não tem opinião sobre você"], [-14, "desconfia de você"], [-100, "não quer ver você nem de longe"]];

/** O que a tela final mostra. Só fatos do estado, nada calculado por IA. */
function resumoDaAventura(ctx: GameContext, state: GameState): ResumoDaAventura {
  const { hero, visitadas } = state;
  return {
    numeros: [
      ["Decisões tomadas", String(state.turn)],
      ...(state.vitorias === undefined ? [] : [["Lutas vencidas", String(state.vitorias)] as [string, string]]),
      ["Nível", String(hero.level)],
      ["Ouro", String(hero.gold)],
      ...(visitadas ? [["Cenas vistas", `${visitadas.length} de ${Object.keys(ctx.campaign.scenes).length}`] as [string, string]] : []),
    ],
    promessas: state.agreements.map((a) => ({ texto: a.text, situacao: a.status === "ativo" ? "em aberto" : a.status === "cumprido" ? "cumprida" : "quebrada" })),
    opinioes: Object.entries(state.relations).filter(([, v]) => v).map(([npc, v]) => `${ctx.campaign.npcs[npc]?.name ?? npc} ${OPINIOES.find(([n]) => v >= n)![1]}.`),
    totalDeFinais: Object.values(ctx.campaign.scenes).filter((s) => s.ending).length,
  };
}

export function applyOutcome(ctx: GameContext, state: GameState, outcome: Outcome, events: LogEntry[]): void {
  if (outcome.text) events.push({ turn: state.turn, kind: "cena", text: interpolate(ctx, state, outcome.text) });
  for (const e of outcome.effects ?? []) applyEffect(ctx, state, e, events);
  enterScene(ctx, state, outcome.desvios?.find((d) => evaluate(state, d.requires))?.goto ?? outcome.goto, events);
}

export function enterScene(ctx: GameContext, state: GameState, sceneId: string, events: LogEntry[]): void {
  const scene = getScene(ctx, sceneId);
  state.sceneId = sceneId;
  state.detourCount = 0;
  for (const e of scene.onEnter ?? []) applyEffect(ctx, state, e, events);
  if (state.visitadas && !state.visitadas.includes(sceneId)) state.visitadas.push(sceneId);
  events.push({ turn: state.turn, kind: "cena", text: textoDaCena(ctx, state, scene) });
  if (scene.combat) {
    if (scene.combat.intro) events.push({ turn: state.turn, kind: "combate", text: scene.combat.intro });
    iniciarCombate(ctx, state, scene.combat.enemies, events);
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
        hero.pontos = (hero.pontos ?? 0) + 1;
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

export function assertPlayable(state: GameState): void {
  if (state.finished) throw new GameError("Esta aventura já terminou.");
}

export function commit(state: GameState, events: LogEntry[]): TurnResult {
  state.log.push(...events);
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
  return { state, events };
}
