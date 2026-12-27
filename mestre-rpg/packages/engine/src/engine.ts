import { attributeModifier, formatModifier, roll, rollDie } from "./dice.ts";
import { equipamento, levelForXp, skillBonus } from "./hero.ts";
import type {
  Campaign,
  Condition,
  Effect,
  GameState,
  Hero,
  Lance,
  LogEntry,
  Outcome,
  ResumoDaAventura,
  Ruleset,
  Scene,
  SceneView,
  TipoDano,
  TipoDeSopro,
  UsoDef,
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
  const view: SceneView = {
    sceneId: state.sceneId,
    text: textoDaCena(ctx, state, scene),
    options: [],
    freeTextAvailable: !!scene.freeText && !state.combat && !state.finished,
    defense: eq.defesa,
    inventario: state.hero.inventory.map((id) => {
      const { name = id, description = "", veste, arma } = ctx.campaign.items[id] ?? {};
      return { id, nome: name, descricao: description, ...(veste && { veste }), ...(arma && { arma }) };
    }),
    ataque: { nome: eq.nome, dano: `${eq.dano}${maisDano ? formatModifier(maisDano) : ""}`, acerto: eq.acerto, tipo: eq.tipo, ...(eq.nota && { nota: eq.nota }) },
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

/** Item de combate: a poção de cura vale mesmo em campanha antiga, sem `uso` escrito. */
function usoDe(ctx: GameContext, id: string): UsoDef | undefined {
  return ctx.campaign.items[id]?.uso ?? (id === "pocao-cura" ? { verbo: "beber", cura: "2d4+2" } : undefined);
}
const acaoDoItem = (id: string) => (id === "pocao-cura" ? "pocao" : `item:${id}`);

function itensDeCombate(ctx: GameContext, state: GameState): string[] {
  const magico = ctx.ruleset.classes.find((c) => c.id === state.hero.classId)?.attack.magico;
  return [...new Set(state.hero.inventory)].filter((id) => { const uso = usoDe(ctx, id); return uso && (!uso.soMagia || magico); });
}

export function combatActions(ctx: GameContext, state: GameState): string[] {
  const actions = ["atacar", ...itensDeCombate(ctx, state).map(acaoDoItem)];
  if (getScene(ctx, state.sceneId).combat?.onFlee) actions.push("fugir");
  return actions;
}

/** Fraqueza dá uma vez e meia (para cima); resistência corta pela metade. Sempre machuca pelo menos 1. */
function comTipo(dano: number, tipo: TipoDano, alvo: { fraco?: TipoDano[]; resiste?: TipoDano[] | "tudo" }): { dano: number; nota: string } {
  if (alvo.fraco?.includes(tipo)) return { dano: Math.ceil(dano * 1.5), nota: " Ponto fraco!" };
  if (alvo.resiste === "tudo" || alvo.resiste?.includes(tipo)) return { dano: Math.max(1, Math.floor(dano / 2)), nota: " Resistiu: só metade." };
  return { dano: Math.max(1, dano), nota: "" };
}

const FRASE: Record<UsoDef["verbo"], string> = { beber: "Você bebe", usar: "Você usa", jogar: "Você joga", passar: "Você passa na arma", ler: "Você lê" };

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
  const eq = equipamento(ctx.campaign, ctx.ruleset, hero);
  const efeitos = (combat.efeitos ??= []);
  const soma = (k: "acerto" | "dano" | "defesa" | "golpes" | "esquiva") => efeitos.reduce((t, e) => t + (e[k] ?? 0), 0);
  const log = (text: string, lance?: Lance) => events.push({ turn: state.turn, kind: "combate", text, ...(lance && { lance }) });
  const vivos = () => combat.enemies.filter((e) => e.hp > 0);

  if (action === "atacar") {
    const attrMod = attributeModifier(hero.attributes[cls.attack.attribute] ?? 10);
    for (let golpe = 0; golpe <= soma("golpes") && vivos().length; golpe++) {
      const target = vivos()[0]!;
      const enemyDef = ctx.campaign.enemies[target.id]!;
      const lance = { tipo: "golpe", de: "heroi", em: combat.enemies.indexOf(target), dor: eq.tipo, ...(eq.longe && { longe: true }) } as const;
      const bonus = eq.acerto + soma("acerto") + (enemyDef.defense >= 15 ? eq.furaDefesa : 0);
      const d20 = rollDie(state.rng, 20);
      const total = d20 + bonus;
      const critico = d20 >= eq.critico;
      if (critico || (d20 !== 1 && total >= enemyDef.defense)) {
        // Dano = dado da arma + modificador do atributo (crítico dobra só o dado).
        const dmg = roll(state.rng, eq.dano).total;
        const { dano, nota } = comTipo((critico ? dmg * 2 : dmg) + attrMod + eq.maisDano + soma("dano"), eq.tipo, enemyDef);
        target.hp = Math.max(0, target.hp - dano);
        log(`${eq.nome}: d20 ${d20}${formatModifier(bonus)} = ${total} → ACERTO${critico ? " CRÍTICO" : ""}! ${dano} de dano em ${target.name}.${nota}`, { ...lance, acertou: true, dano, critico, hp: target.hp });
        if (target.hp === 0) log(`${target.name} cai.`);
      } else {
        log(`${eq.nome}: d20 ${d20}${formatModifier(bonus)} = ${total} → errou ${target.name}.`, { ...lance, acertou: false, dano: 0, critico: false, hp: target.hp });
      }
    }
  } else if (action === "fugir") {
    const ok = performCheck(ctx, state, "acrobacia", 12, events);
    if (ok) {
      log("Você escapa.", { tipo: "fuga", ok });
      state.combat = undefined;
      applyOutcome(ctx, state, def.onFlee!, events);
      return commit(state, events);
    }
    log("Você não consegue escapar!", { tipo: "fuga", ok });
  } else {
    const id = action === "pocao" ? "pocao-cura" : action.slice("item:".length);
    const uso = usoDe(ctx, id)!;
    const nome = ctx.campaign.items[id]?.name ?? id;
    hero.inventory.splice(hero.inventory.indexOf(id), 1);
    if (uso.cura) {
      const heal = Math.min(roll(state.rng, uso.cura).total, hero.maxHp - hero.hp);
      hero.hp += heal;
      log(id === "pocao-cura" ? `Você bebe a poção de cura e recupera ${heal} PV.` : `${FRASE[uso.verbo]}: ${nome}. Recupera ${heal} PV.`, { tipo: "cura", quanto: heal, hp: hero.hp });
    } else {
      log(`${FRASE[uso.verbo]}: ${nome}.${uso.efeito ? ` ${ctx.campaign.items[id]?.description ?? ""}` : ""}`, { tipo: "item", item: id, verbo: uso.verbo });
    }
    if (uso.efeito) {
      // Beber de novo renova, não soma. A rodada em que se usa não conta.
      combat.efeitos = efeitos.filter((e) => e.nome !== nome);
      efeitos.splice(0, efeitos.length, ...combat.efeitos, { ...uso.efeito, nome, restam: uso.efeito.rodadas + 1 });
      combat.efeitos = efeitos;
    }
    if (uso.dano) {
      const tipo = uso.tipo ?? "impacto";
      const cheio = roll(state.rng, uso.dano).total;
      for (const alvo of uso.todos ? vivos() : vivos().slice(0, 1)) {
        const { dano, nota } = comTipo(cheio, tipo, ctx.campaign.enemies[alvo.id]!);
        alvo.hp = Math.max(0, alvo.hp - dano);
        log(`${nome}: ${dano} de dano em ${alvo.name}.${nota}`, { tipo: "golpe", de: "heroi", em: combat.enemies.indexOf(alvo), acertou: true, dano, critico: false, hp: alvo.hp, dor: tipo, longe: true });
        if (alvo.hp === 0) log(`${alvo.name} cai.`);
      }
    }
  }

  // Vitória?
  if (!vivos().length) {
    state.combat = undefined;
    if (state.vitorias !== undefined) state.vitorias += 1;
    applyOutcome(ctx, state, def.onWin, events);
    return commit(state, events);
  }

  // Turno dos inimigos.
  const defesa = eq.defesa + soma("defesa");
  const protege = { resiste: efeitos.some((e) => e.resiste === "tudo") ? ("tudo" as const) : [...eq.resiste, ...efeitos.flatMap((e) => (Array.isArray(e.resiste) ? e.resiste : []))] };
  for (const enemy of vivos()) {
    const edef = ctx.campaign.enemies[enemy.id]!;
    const lance = { tipo: "golpe", de: combat.enemies.indexOf(enemy), em: "heroi" } as const;
    if (edef.sopro && enemy.soproPronto) {
      const { tipo, dano, cd } = edef.sopro;
      enemy.soproPronto = false;
      const anula = efeitos.findIndex((e) => e.anulaSopro);
      if (anula >= 0) {
        const { nome } = efeitos.splice(anula, 1)[0]!;
        log(`${enemy.name} sopra ${NOME_DO_SOPRO[tipo]}! ${nome}: o sopro não faz nada em você.`, { ...lance, acertou: false, dano: 0, critico: false, hp: hero.hp, sopro: tipo });
        continue;
      }
      const cheio = Math.max(1, roll(state.rng, dano).total);
      const escapou = performCheck(ctx, state, "acrobacia", cd - soma("esquiva"), events);
      const { dano: dmg, nota } = comTipo(escapou ? Math.floor(cheio / 2) : cheio, tipo, protege);
      hero.hp = Math.max(0, hero.hp - dmg);
      log(`${enemy.name} sopra ${NOME_DO_SOPRO[tipo]}! ${escapou ? "Você se joga para o lado e leva metade" : "O sopro pega você em cheio"}: ${dmg} de dano.${nota && " Sua proteção segurou parte."} (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: false, hp: hero.hp, sopro: tipo });
      if (hero.hp === 0) break;
      continue;
    }
    const d20 = rollDie(state.rng, 20);
    const total = d20 + edef.attackBonus;
    if (d20 === 20 || (d20 !== 1 && total >= defesa)) {
      const { dano: dmg, nota } = comTipo(roll(state.rng, edef.damage).total, edef.tipoDano ?? "impacto", protege);
      hero.hp = Math.max(0, hero.hp - dmg);
      log(`${enemy.name} ataca: ${total} contra sua Defesa ${defesa} → ${dmg} de dano.${nota && " Sua proteção segurou parte."} (PV ${hero.hp}/${hero.maxHp})`, { ...lance, acertou: true, dano: dmg, critico: d20 === 20, hp: hero.hp });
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
    return commit(state, events);
  }
  combat.efeitos = efeitos.map((e) => ({ ...e, restam: e.restam - 1 })).filter((e) => {
    if (e.restam <= 0) log(`${e.nome}: o efeito acabou.`);
    return e.restam > 0;
  });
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
