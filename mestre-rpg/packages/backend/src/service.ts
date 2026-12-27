/**
 * Regras do servidor. Não sabe nada de HTTP nem de banco: recebe as portas por injeção.
 *
 * Regra de ouro (GDD 10): o estado da partida vem SEMPRE do banco, nunca do cliente.
 * O cliente só envia escolhas e a versão que viu.
 */
import {
  chooseOption,
  combatAction,
  createHero,
  fantasiaClassica,
  getView,
  handleFreeText,
  newGame,
  roupaDe,
  type Aparencia,
  type FreeTextOutcome,
  type GameContext,
  type GameState,
  type LogEntry,
  type MestreCache,
  type MestreProvider,
  type MestrePrompt,
  type QuotaService,
} from "../../engine/src/index.ts";
import { armadurasDeCampanha, campaigns } from "../../../content/index.ts";
import type { AiUsageStore, QuotaRefund, SaveStore } from "./store.ts";
import { ConflictError } from "./store.ts";

export class NotFoundError extends Error {}
/** Pedido que as regras não permitem: vira 400. */
export class RegraError extends Error {}
export class BudgetError extends Error {}

/** Tipos de peça do criador que dá para trocar durante a partida. */
const TROCAVEL = ["roupa", "arma", "escudo"];

export interface BackendConfig {
  /** Teto de gasto de IA por usuário por dia, em centavos (GDD 7.2). */
  dailyAiBudgetCents: number;
  /** Custo estimado de uma chamada ao Mestre, em centavos. ESTIMATIVA: medir com a API real. */
  costPerCallCents: number;
}

export interface BackendDeps {
  saves: SaveStore;
  /** `refund` é opcional: sem ele, a devolução de crédito após 409 não acontece (ver docs/BACKEND.md). */
  quota: QuotaService & Partial<QuotaRefund>;
  cache: MestreCache;
  usage: AiUsageStore;
  provider: MestreProvider;
  config: BackendConfig;
  /** Classes e raças pagas liberadas para todos (só a versão de teste usa). Ex.: "classe:bardo". */
  unlocks?: string[];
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
    /** Cria a partida do jogador numa campanha. Se já existir uma, só troca quando vier a versão dela em `substituir`. */
    async criarPartida(
      userId: string,
      input: { campaignId: string; name: string; classId: string; raceId: string; seed: number; aparencia?: Aparencia; substituir?: number },
    ): Promise<SaveView> {
      const ctx = ctxOf(input.campaignId);
      const existente = await deps.saves.load(userId, input.campaignId);
      if ((existente?.version ?? 0) !== (input.substituir ?? 0)) throw new ConflictError(existente?.version ?? 0);
      if (armadurasDeCampanha.has(roupaDe(input.aparencia) ?? "")) throw new RegraError("Essa armadura só se ganha na campanha.");
      const hero = createHero(ctx.ruleset, { name: input.name, classId: input.classId, raceId: input.raceId, aparencia: input.aparencia, unlocks: deps.unlocks });
      const { state } = newGame(ctx, hero, input.seed);
      const version = await deps.saves.write(userId, input.campaignId, existente?.version ?? 0, state);
      return toView(ctx, input.campaignId, version, state);
    },

    /** Joga de novo com o mesmo herói, do começo: nível 1, sem os itens, com o visual em que foi criado. */
    async recomecar(userId: string, campaignId: string, seed: number, expectedVersion: number): Promise<SaveView> {
      const { state: { hero, visualInicial } } = await mustLoad(userId, campaignId);
      if (hero.aparencia && !visualInicial) throw new RegraError("Esta partida é antiga e não guardou o visual inicial. Crie outro herói.");
      return this.criarPartida(userId, { campaignId, name: hero.name, classId: hero.classId, raceId: hero.raceId, seed, aparencia: visualInicial, substituir: expectedVersion });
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

    async combater(userId: string, campaignId: string, acao: string, expectedVersion: number): Promise<MoveResult> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      if (save.version !== expectedVersion) throw new ConflictError(save.version);
      const { state, events } = combatAction(ctx, save.state, acao);
      const version = await deps.saves.write(userId, campaignId, save.version, state);
      return { ...toView(ctx, campaignId, version, state), events };
    },

    /**
     * Troca roupa, arma e escudo (e as cores deles) no meio da partida. O corpo e o rosto ficam como estavam,
     * e armadura de campanha só entra se o item estiver no inventário.
     */
    async vestir(userId: string, campaignId: string, visual: Aparencia, expectedVersion: number): Promise<SaveView> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      if (save.version !== expectedVersion) throw new ConflictError(save.version);
      if (save.state.combat) throw new RegraError("Não dá para trocar de roupa no meio do combate.");
      const { hero } = save.state;
      const roupa = roupaDe(visual);
      if (roupa && armadurasDeCampanha.has(roupa) && !hero.inventory.some((i) => ctx.campaign.items[i]?.veste === roupa)) {
        throw new RegraError("Você ainda não tem essa armadura.");
      }
      // Partida antiga não tem visual guardado: aceita o que veio, com a espécie e a classe do herói.
      const base = hero.aparencia ?? { ...visual, especie: hero.raceId, classe: hero.classId };
      const aparencia: Aparencia = { ...base };
      for (const grupo of ["pecas", "cores"]) {
        const [antes, novo] = [base[grupo], visual[grupo]];
        const junto = { ...(antes && typeof antes === "object" ? antes : {}) };
        if (novo && typeof novo === "object") for (const tipo of TROCAVEL) if (tipo in novo) junto[tipo] = novo[tipo]!;
        aparencia[grupo] = junto;
      }
      const state: GameState = { ...save.state, hero: { ...hero, aparencia } };
      const version = await deps.saves.write(userId, campaignId, save.version, state);
      return toView(ctx, campaignId, version, state);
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

      // O motor consome a cota ANTES da gravação. Contamos o consumo para devolver se a partida não for gravada.
      let consumidos = 0;
      const quota: QuotaService = {
        status: (u) => deps.quota.status(u),
        consume: async (u) => {
          const ok = await deps.quota.consume(u);
          if (ok) consumidos++;
          return ok;
        },
        grantAd: (u) => deps.quota.grantAd(u),
        grantPurchase: (u, n) => deps.quota.grantPurchase(u, n),
      };
      const devolverCreditos = async () => {
        const n = consumidos;
        consumidos = 0;
        const refund = deps.quota.refund?.bind(deps.quota);
        if (!refund) {
          console.error("[backend] crédito não devolvido: a cota não tem refund");
          return;
        }
        for (let i = 0; i < n; i++) {
          try {
            await refund(userId);
          } catch {
            console.error("[backend] falha ao devolver crédito; revisar manualmente");
          }
        }
      };

      let outcome: FreeTextOutcome;
      try {
        outcome = await handleFreeText(ctx, save.state, texto, {
          provider,
          quota,
          cache: deps.cache,
          userId,
        });
      } catch (e) {
        // Falhou depois do consumo (ex.: cache): nada foi gravado, então devolve.
        await devolverCreditos();
        throw e;
      }

      if (outcome.kind === "recusado") {
        const message = flags.semCredito
          ? "Suas ações livres de hoje acabaram. Escolha uma das opções."
          : flags.budgetHit
            ? "O Mestre está descansando por hoje. Tente amanhã ou jogue pelas opções."
            : outcome.message;
        return { kind: "recusado", message };
      }

      let version: number;
      try {
        version = await deps.saves.write(userId, campaignId, save.version, outcome.result.state);
      } catch (e) {
        // Só o conflito garante que a gravação NÃO aconteceu. Outros erros podem ter gravado
        // (resultado incerto): nesses casos o crédito não é devolvido.
        if (e instanceof ConflictError) await devolverCreditos();
        throw e;
      }
      consumidos = 0; // gravou: o crédito fica gasto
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
