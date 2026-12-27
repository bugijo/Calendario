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
  subirNivel,
  type Aparencia,
  type FreeTextOutcome,
  type GameContext,
  type GameState,
  type LogEntry,
  type MestreCache,
  type MestreProvider,
  type MestrePrompt,
  type TurnResult,
} from "../../engine/src/index.ts";
import { armadurasDeCampanha, campaigns } from "../../../content/index.ts";
import type { AiUsageStore, SaveStore } from "./store.ts";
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
  cache: MestreCache;
  usage: AiUsageStore;
  /** IA do Mestre. Sem ela, o texto livre usa as frases locais do motor. */
  provider?: MestreProvider;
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
  /** Só "recusado" não muda a partida. */
  kind: FreeTextOutcome["kind"];
  message?: string;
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
  function meteredProvider(userId: string, provider: MestreProvider): MestreProvider {
    return {
      name: provider.name,
      async complete(prompt: MestrePrompt) {
        const day = today();
        const custo = deps.config.costPerCallCents;
        const reservou = await deps.usage.reservar(userId, day, custo, deps.config.dailyAiBudgetCents);
        if (!reservou) throw new BudgetError("Teto diário de IA atingido.");
        try {
          return await provider.complete(prompt);
        } catch (e) {
          await deps.usage.liberar(userId, day, custo);
          throw e;
        }
      },
    };
  }

  /** Uma jogada: confere a versão, aplica a regra e grava. */
  async function jogada(userId: string, campaignId: string, expectedVersion: number, regra: (ctx: GameContext, state: GameState) => TurnResult): Promise<MoveResult> {
    const ctx = ctxOf(campaignId);
    const save = await mustLoad(userId, campaignId);
    if (save.version !== expectedVersion) throw new ConflictError(save.version);
    const { state, events } = regra(ctx, save.state);
    const version = await deps.saves.write(userId, campaignId, save.version, state);
    return { ...toView(ctx, campaignId, version, state), events };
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
      return jogada(userId, campaignId, expectedVersion, (ctx, state) => chooseOption(ctx, state, optionId));
    },

    async combater(userId: string, campaignId: string, acao: string, expectedVersion: number, alvo?: number): Promise<MoveResult> {
      return jogada(userId, campaignId, expectedVersion, (ctx, state) => combatAction(ctx, state, acao, { alvo }));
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

    /** O jogador escolhe o que ganhou ao subir de nível. */
    async subirNivel(userId: string, campaignId: string, escolha: { atributo: string; habilidade?: string }, expectedVersion: number): Promise<MoveResult> {
      return jogada(userId, campaignId, expectedVersion, (ctx, state) => subirNivel(ctx, state, escolha));
    },

    /** Texto livre, sem limite de jogadas. O teto diário só protege o gasto com IA: acabou, responde o Mestre local. */
    async textoLivre(userId: string, campaignId: string, texto: string, expectedVersion: number): Promise<TextoLivreResult> {
      const ctx = ctxOf(campaignId);
      const save = await mustLoad(userId, campaignId);
      if (save.version !== expectedVersion) throw new ConflictError(save.version);
      const outcome = await handleFreeText(ctx, save.state, texto, { provider: deps.provider && meteredProvider(userId, deps.provider), cache: deps.cache });
      if (outcome.kind === "recusado") return { kind: "recusado", message: outcome.message };
      const { state, events } = outcome.result;
      const version = await deps.saves.write(userId, campaignId, save.version, state);
      return { kind: outcome.kind, save: { ...toView(ctx, campaignId, version, state), events } };
    },
  };
}

export type Backend = ReturnType<typeof createBackend>;
