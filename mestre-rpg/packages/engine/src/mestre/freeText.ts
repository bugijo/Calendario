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
import type { GameState, LogEntry } from "../types.ts";
import { matchOption, tokens } from "./matcher.ts";
import { buildPrompt } from "./prompt.ts";
import { parseJson, validateResponse, type ValidatedResponse } from "./protocol.ts";
import type { MestreProvider } from "./providers.ts";
import type { MestreCache, QuotaService } from "./quota.ts";

export const MAX_INPUT_CHARS = 200;

export interface FreeTextDeps {
  provider: MestreProvider;
  quota: QuotaService;
  cache?: MestreCache;
  userId: string;
  language?: string;
}

export type FreeTextOutcome =
  /** Degrau 1: virou uma opção pronta. Sem IA, sem gastar crédito. */
  | { kind: "encaixe"; optionId: string; result: TurnResult }
  /** Degraus 2 e 3: o Mestre resolveu (do cache ou da IA). Gastou 1 crédito. */
  | { kind: "mestre"; fromCache: boolean; result: TurnResult }
  /** Não executou: motivo para mostrar ao jogador. Nada foi gasto. */
  | { kind: "recusado"; reason: "sem_texto_livre" | "texto_vazio" | "texto_longo" | "limite_da_cena" | "sem_creditos" | "mestre_indisponivel"; message: string };

/**
 * Texto livre do jogador, em 3 degraus (do mais barato ao mais caro):
 *   1. ENCAIXAR numa opção existente (local, grátis)
 *   2. REAPROVEITAR resposta do cache (outro jogador já fez algo igual aqui)
 *   3. IMPROVISAR com a IA, que devolve o jogador ao roteiro
 *
 * O crédito só é gasto se a jogada der certo. Erro da IA nunca custa crédito.
 */
export async function handleFreeText(
  ctx: GameContext,
  state: GameState,
  rawInput: string,
  deps: FreeTextDeps,
): Promise<FreeTextOutcome> {
  const scene = getScene(ctx, state.sceneId);
  const input = rawInput.replace(/\s+/g, " ").trim();
  if (!scene.freeText || state.combat || state.finished) {
    return { kind: "recusado", reason: "sem_texto_livre", message: "Aqui não dá para escrever uma ação livre. Escolha uma das opções." };
  }
  if (!input) return { kind: "recusado", reason: "texto_vazio", message: "Escreva o que seu herói faz." };
  if (input.length > MAX_INPUT_CHARS) {
    return { kind: "recusado", reason: "texto_longo", message: `Seja breve: no máximo ${MAX_INPUT_CHARS} caracteres.` };
  }

  // DEGRAU 1: encaixe.
  const match = matchOption(scene, state, input);
  if (match) {
    return { kind: "encaixe", optionId: match.option.id, result: chooseOption(ctx, state, match.option.id) };
  }

  // Limite de desvio: a cena pede uma decisão do roteiro (sem custo).
  if (state.detourCount >= scene.freeText.maxDetour) {
    return {
      kind: "recusado",
      reason: "limite_da_cena",
      message: "O Mestre aguarda sua decisão: escolha um dos caminhos para a história seguir.",
    };
  }

  const status = await deps.quota.status(deps.userId);
  if (status.dailyLeft + status.bonus <= 0) {
    return {
      kind: "recusado",
      reason: "sem_creditos",
      message: status.adsLeft > 0
        ? "Suas ações livres de hoje acabaram. Assista a um anúncio para ganhar +1, ou use as opções rápidas (ilimitadas)."
        : "Suas ações livres de hoje acabaram. Elas voltam amanhã. As opções rápidas continuam ilimitadas.",
    };
  }

  // DEGRAU 2: cache.
  const key = cacheKey(ctx, state, input);
  let raw = deps.cache ? await deps.cache.get(key) : undefined;
  const fromCache = raw !== undefined;
  const freeText = scene.freeText;
  let validated: ValidatedResponse | undefined;
  const validateCtx = { campaign: ctx.campaign, ruleset: ctx.ruleset, state, freeText };

  if (raw !== undefined) {
    try {
      validated = validateResponse(parseJson(raw), validateCtx);
    } catch {
      raw = undefined; // cache estragado: ignora e gera de novo
    }
  }

  // DEGRAU 3: IA (com 1 nova tentativa se vier lixo).
  if (!validated) {
    const prompt = buildPrompt(ctx, state, freeText, input, deps.language);
    for (let attempt = 0; attempt < 2 && !validated; attempt++) {
      try {
        raw = await deps.provider.complete(prompt);
        validated = validateResponse(parseJson(raw), validateCtx);
      } catch {
        // resposta inválida ou erro de rede: tenta mais uma vez
      }
    }
  }
  if (!validated || raw === undefined) {
    return {
      kind: "recusado",
      reason: "mestre_indisponivel",
      message: "O Mestre se distraiu por um instante. Tente de novo. Nenhum crédito foi gasto.",
    };
  }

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
  for (const effect of branch.effects) applyEffect(ctx, next, effect, events);

  // Volta ao roteiro: pela IA, ou à força quando o desvio estoura.
  next.detourCount += 1;
  const forced = !branch.next && next.detourCount >= freeText.maxDetour ? freeText.returnTo[0] : undefined;
  const goto = branch.next ?? forced;
  if (goto && goto !== next.sceneId) enterScene(ctx, next, goto, events);

  if (!(await deps.quota.consume(deps.userId))) {
    return { kind: "recusado", reason: "sem_creditos", message: "Suas ações livres de hoje acabaram." };
  }
  if (deps.cache && !fromCache) await deps.cache.set(key, raw);
  return { kind: "mestre", fromCache, result: commit(next, events) };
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
  return [ctx.campaign.id, state.sceneId, state.detourCount, state.hero.classId, state.hero.raceId, flags, agreements, intent].join("|");
}
