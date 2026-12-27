import { combatAction, combatActions, verHabilidades } from "../combate.ts";
import {
  applyEffect,
  chooseOption,
  commit,
  enterScene,
  getScene,
  performCheck,
  type GameContext,
  type TurnResult,
} from "../engine.ts";
import type { FreeTextConfig, GameState, LogEntry } from "../types.ts";
import type { MestreCache } from "./cache.ts";
import { mestreLocal } from "./local.ts";
import { matchOption, normalize, tokens } from "./matcher.ts";
import { buildPrompt, emUso } from "./prompt.ts";
import { parseJson, validateResponse, type ValidatedResponse } from "./protocol.ts";
import type { MestreProvider } from "./providers.ts";

export const MAX_INPUT_CHARS = 400;

export interface FreeTextDeps {
  /** Sem provedor, quem responde é o Mestre local. */
  provider?: MestreProvider;
  cache?: MestreCache;
  language?: string;
}

export type FreeTextOutcome =
  /** Degrau 1: virou uma opção pronta. Sem IA. */
  | { kind: "encaixe"; optionId: string; result: TurnResult }
  /** Em luta, o texto vira a ação mais parecida; sem nenhuma, um ataque. */
  | { kind: "combate"; acao: string; result: TurnResult }
  /** O Mestre resolveu: cache, IA ou, sem ela, as frases locais. */
  | { kind: "mestre"; origem: "cache" | "ia" | "local"; result: TurnResult }
  /** Não executou: motivo para mostrar ao jogador. */
  | { kind: "recusado"; reason: "aventura_terminada" | "texto_vazio" | "texto_longo"; message: string };

/** Passado isso, não vale fazer o jogador esperar outra tentativa: responde o Mestre local. */
const NOVA_TENTATIVA_ATE_MS = 10_000;

/**
 * Texto livre do jogador, sem limite de jogadas, do mais barato ao mais caro:
 *   1. ENCAIXAR numa opção existente (local)
 *   2. REAPROVEITAR resposta do cache (outro jogador já fez algo igual aqui)
 *   3. IMPROVISAR com a IA
 *   4. Sem IA, ou se ela falhar: MESTRE LOCAL. Nunca devolve "tente mais tarde".
 */
export async function handleFreeText(ctx: GameContext, state: GameState, rawInput: string, deps: FreeTextDeps = {}): Promise<FreeTextOutcome> {
  const scene = getScene(ctx, state.sceneId);
  const input = rawInput.replace(/\s+/g, " ").trim();
  if (state.finished) return { kind: "recusado", reason: "aventura_terminada", message: "Esta aventura já terminou." };
  if (!input) return { kind: "recusado", reason: "texto_vazio", message: "Escreva o que seu herói faz." };
  if (input.length > MAX_INPUT_CHARS) {
    return { kind: "recusado", reason: "texto_longo", message: `Seja breve: no máximo ${MAX_INPUT_CHARS} caracteres.` };
  }

  if (state.combat) {
    const { acao, alvo } = lerCombate(ctx, state, input);
    return { kind: "combate", acao, result: combatAction(ctx, state, acao, { alvo, fala: input }) };
  }

  // DEGRAU 1: encaixe.
  const match = matchOption(scene, state, input);
  if (match) {
    return { kind: "encaixe", optionId: match.option.id, result: chooseOption(ctx, state, match.option.id) };
  }

  const freeText: FreeTextConfig = scene.freeText ?? { dmNotes: "nenhuma", returnTo: [] };
  const validateCtx = { campaign: ctx.campaign, ruleset: ctx.ruleset, state, freeText };
  let validated: ValidatedResponse | undefined;
  let raw: string | undefined;
  let origem: "cache" | "ia" | "local" = "local";

  if (deps.provider) {
    // DEGRAU 2: cache.
    const key = cacheKey(ctx, state, input);
    raw = await deps.cache?.get(key);
    if (raw !== undefined) {
      try {
        validated = validateResponse(parseJson(raw), validateCtx);
        origem = "cache";
      } catch {
        // cache estragado: ignora e gera de novo
      }
    }
    // DEGRAU 3: IA (com 1 nova tentativa se vier lixo).
    const prompt = buildPrompt(ctx, state, freeText, input, deps.language);
    const inicio = Date.now();
    for (let attempt = 0; attempt < 2 && !validated && Date.now() - inicio < NOVA_TENTATIVA_ATE_MS; attempt++) {
      try {
        raw = await deps.provider.complete(prompt);
        validated = validateResponse(parseJson(raw), validateCtx);
        origem = "ia";
        await deps.cache?.set(key, raw);
      } catch {
        // resposta inválida ou erro de rede: tenta mais uma vez
      }
    }
  }
  // DEGRAU 4.
  validated ??= mestreLocal(ctx, state, input);

  // Aplica (em cópia do estado: se algo falhar aqui, nada é perdido).
  const next = structuredClone(state);
  next.turn += 1;
  const events: LogEntry[] = [{ turn: next.turn, kind: "acao", text: input }];
  let branch = validated.success;
  if (validated.check) {
    const ok = performCheck(ctx, next, validated.check.skill, validated.check.dc, events);
    branch = ok ? validated.success : validated.failure!;
  }
  events.push({ turn: next.turn, kind: "mestre", text: branch.narration });
  for (const effect of branch.effects) {
    // As jogadas são livres, então ouro de improviso só sai nas primeiras de cada visita à cena.
    if (effect.type === "gold" && effect.amount > 0 && state.detourCount >= 2) continue;
    applyEffect(ctx, next, effect, events);
  }
  next.detourCount += 1;
  if (branch.next && branch.next !== next.sceneId) enterScene(ctx, next, branch.next, events);
  return { kind: "mestre", origem, result: commit(next, events) };
}

/** Que ação de combate o jogador descreveu: habilidade ou item citado, fuga, cura ou ataque. */
function lerCombate(ctx: GameContext, state: GameState, input: string): { acao: string; alvo?: number } {
  const pode = combatActions(ctx, state), texto = normalize(input), ditas = new Set(tokens(input));
  const citado = (nome: string) => { const partes = tokens(nome); return partes.length > 0 && partes.every((t) => ditas.has(t)); };
  const alvo = state.combat!.enemies.findIndex((e) => e.hp > 0 && tokens(e.name).some((t) => ditas.has(t)));
  const acao =
    verHabilidades(ctx, state).find((h) => pode.includes(h.acao) && citado(h.nome))?.acao ??
    pode.find((a) => a.startsWith("item:") && citado(ctx.campaign.items[a.slice(5)]?.name ?? "")) ??
    (/\b(fug|fuj|escap|recu)/.test(texto) && pode.includes("fugir") ? "fugir" : undefined) ??
    (/\b(beb|pocao|me cur)/.test(texto) && pode.includes("pocao") ? "pocao" : undefined) ??
    "atacar";
  return { acao, ...(alvo >= 0 && { alvo }) };
}

/**
 * A chave de cache junta cena + intenção + o que importa do estado.
 * Jogadores no mesmo ponto, com a mesma classe e escrevendo algo equivalente,
 * reaproveitam a mesma resposta. (O prompt pede para a narração não usar
 * o nome do herói, justamente para poder reaproveitar.)
 */
export function cacheKey(ctx: GameContext, state: GameState, input: string): string {
  const intent = [...new Set(tokens(input))].sort().join("+");
  const flags = Object.keys(state.flags).filter((f) => state.flags[f]).sort().join(",");
  const agreements = state.agreements.filter((a) => a.status === "ativo").map((a) => a.id).sort().join(",");
  return [ctx.campaign.id, state.sceneId, state.detourCount, state.hero.classId, state.hero.raceId, emUso(ctx, state.hero), flags, agreements, intent].join("|");
}
