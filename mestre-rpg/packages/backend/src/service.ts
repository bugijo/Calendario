/**
 * Regras do servidor. Não sabe nada de HTTP nem de banco: recebe as portas por injeção.
 *
 * Regra de ouro (GDD 10): o estado da partida vem SEMPRE do banco, nunca do cliente.
 * O cliente só envia escolhas e a versão que viu.
 */
import {
  chooseOption,
  createHero,
  fantasiaClassica,
  getView,
  handleFreeText,
  newGame,
  type FreeTextOutcome,
  type GameContext,
  type GameState,
  type LogEntry,
  type MestreCache,
  type MestreProvider,
  type MestrePrompt,
  type QuotaService,
} from "../../engine/src/index.ts";
import { campaigns } from "../../../content/index.ts";
import type { AiUsageStore, SaveStore } from "./store.ts";
import { ConflictError } from "./store.ts";

export class NotFoundError extends Error {}
export class BudgetError extends Error {}

export interface BackendConfig {
  /** Teto de gasto de IA por usuário por dia, em centavos (GDD 7.2). */
  dailyAiBudgetCents: number;
  /** Custo estimado de uma chamada ao Mestre, em centavos. ESTIMATIVA: medir com a API real. */
  costPerCallCents: number;
}

export interface BackendDeps {
  saves: SaveStore;
  quota: QuotaService;
  cache: MestreCache;
  usage: AiUsageStore;
  provider: MestreProvider;
  config: BackendConfig;
  /** Dia de referência para o teto de IA (AAAA-MM-DD). Injetável para teste. */
  today?: () => string;
}

export interface SaveView {
  campaignId: string;
  version: number;
  state: GameState;
  view: ReturnType<typeof getView>;
}

export interface MoveResult extends SaveView {
  events: LogEntry[];
}

export interface TextoLivreResult {
  /** "encaixe" e "mestre" gravam a partida; "recusado" não muda nada. */
  kind: FreeTextOutcome["kind"];
  message?: string;
  fromCache?: boolean;
  save?: MoveResult;
}

export function createBackend(deps: BackendDeps) {
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));

  function ctxOf(campaignId: string): GameContext {
    if (!Object.hasOwn(campaigns, campaignId)) throw new NotFoundError(`Campanha desconhecida: ${campaignId}`);
    const campaign = campaigns[campaignId]!;
    return { campaign, ruleset: fantasiaClassica };
  }

  async function mustLoad(userId: string, campaignId: string) {
    const save = await deps.saves.load(userId, campaignId);
    if (!save) throw new NotFoundError("Nenhuma partida salva para esta campanha.");
    return save;
  }

  function toView(ctx: GameContext, campaignId: string, version: number, state: GameState): SaveView {
    return { campaignId, version, state, view: getView(ctx, state) };
  }

  /** Provedor que reserva o teto diário (atômico) antes de cada chamada e libera se falhar. */
  function meteredProvider(userId: string, flags: { budgetHit: boolean }): MestreProvider {
    return {
      name: deps.provider.name,
      async complete(prompt: MestrePrompt) {
        const day = today();
        const custo = deps.config.costPerCallCents;
        const reservou = await deps.usage.reservar(userId, day, custo, deps.config.dailyAiBudgetCents);
        if (!reservou) {
          flags.budgetHit = true;
          throw new BudgetError("Teto diário de IA atingido.");
        }
        try {
          return await deps.provider.complete(prompt);
        } catch (e) {
          await deps.usage.liberar(userId, day, custo);
          throw e;
        }
      },
    };
  }

  return {
    /** Cria a partida do jogador numa campanha. Falha se já existir (use a partida salva). */
    async criarPartida(
      userId: string,
      input: { campaignId: string; name: string; classId: string; raceId: string; seed: number },
    ): Promise<SaveView> {
      const ctx = ctxOf(input.campaignId);
      const existente = await deps.saves.load(userId, input.campaignId);
      if (existente) throw new ConflictError(existente.version);
      const hero = createHero(ctx.ruleset, { name: input.name, classId: input.classId, raceId: input.raceId });
      const { state } = newGame(ctx, hero, input.seed);
      const version = await deps.saves.write(userId, input.campaignId, 0, state);
      return toView(ctx, input.campaignId, version, state);
    },

    async obterPartida(userId: string, campaignId: string): Promise<SaveView> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      return toView(ctx, campaignId, save.version, save.state);
    },

    async escolher(userId: string, campaignId: string, optionId: string, expectedVersion: number): Promise<MoveResult> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      if (save.version !== expectedVersion) throw new ConflictError(save.version);
      const { state, events } = chooseOption(ctx, save.state, optionId);
      const version = await deps.saves.write(userId, campaignId, save.version, state);
      return { ...toView(ctx, campaignId, version, state), events };
    },

    /**
     * Texto livre em 3 degraus (engine). Antes de chamar a IA, confere cota e teto diário,
     * porque o motor só checa a cota DEPOIS da chamada paga.
     */
    async textoLivre(userId: string, campaignId: string, texto: string, expectedVersion: number): Promise<TextoLivreResult> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      if (save.version !== expectedVersion) throw new ConflictError(save.version);

      const flags = { budgetHit: false, semCredito: false };
      const status = await deps.quota.status(userId);
      const temCredito = status.dailyLeft + status.bonus > 0;

      // Sem crédito, o encaixe e o cache continuam de graça; só a chamada à IA é barrada aqui.
      const provider: MestreProvider = temCredito
        ? meteredProvider(userId, flags)
        : {
            name: "sem-credito",
            async complete() {
              flags.semCredito = true;
              throw new BudgetError("Sem crédito.");
            },
          };

      const outcome = await handleFreeText(ctx, save.state, texto, {
        provider,
        quota: deps.quota,
        cache: deps.cache,
        userId,
      });

      if (outcome.kind === "recusado") {
        const message = flags.semCredito
          ? "Suas ações livres de hoje acabaram. Escolha uma das opções."
          : flags.budgetHit
            ? "O Mestre está descansando por hoje. Tente amanhã ou jogue pelas opções."
            : outcome.message;
        return { kind: "recusado", message };
      }

      const version = await deps.saves.write(userId, campaignId, save.version, outcome.result.state);
      const save2 = { ...toView(ctx, campaignId, version, outcome.result.state), events: outcome.result.events };
      return { kind: outcome.kind, fromCache: outcome.kind === "mestre" ? outcome.fromCache : undefined, save: save2 };
    },

    async quota(userId: string) {
      return deps.quota.status(userId);
    },

    async anuncio(userId: string) {
      return deps.quota.grantAd(userId);
    },
  };
}

export type Backend = ReturnType<typeof createBackend>;
