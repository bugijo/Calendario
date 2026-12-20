/**
 * Portas de persistência do backend. Cada uma tem uma implementação em memória
 * (testes e desenvolvimento) e uma implementação Supabase (a fazer, ver docs/BACKEND.md).
 */
import type { GameState } from "../../engine/src/index.ts";

export interface SaveRecord {
  userId: string;
  campaignId: string;
  /** 0 = ainda não existe. Sobe 1 a cada gravação. */
  version: number;
  state: GameState;
}

/** A versão enviada pelo cliente não é a atual: outra gravação chegou antes. */
export class ConflictError extends Error {
  constructor(public currentVersion: number) {
    super(`Versão desatualizada (atual: ${currentVersion}).`);
  }
}

export interface SaveStore {
  load(userId: string, campaignId: string): Promise<SaveRecord | undefined>;
  /**
   * Grava o estado somente se a versão atual for `expectedVersion` (controle otimista).
   * Retorna a nova versão. Lança ConflictError se a versão mudou.
   */
  write(userId: string, campaignId: string, expectedVersion: number, state: GameState): Promise<number>;
}

export interface AiUsageStore {
  /** Centavos de IA já gastos pelo usuário no dia (AAAA-MM-DD). */
  spentToday(userId: string, day: string): Promise<number>;
  /**
   * Reserva `cents` ANTES da chamada paga, de forma atômica: só reserva se o total
   * ficar até `teto`. Retorna false se não couber. Evita que N chamadas paralelas
   * passem todas pela checagem.
   */
  reservar(userId: string, day: string, cents: number, teto: number): Promise<boolean>;
  /** Desfaz uma reserva quando a chamada falha. */
  liberar(userId: string, day: string, cents: number): Promise<void>;
}

/**
 * Compensação de cota: devolve 1 crédito que o motor consumiu, quando a partida não foi gravada.
 * Não é transação: se a devolução falhar, o crédito fica gasto (o serviço registra e segue).
 * O `QuotaService` do engine ainda não tem este método; a implementação Supabase deve ter (`refund_quota`).
 */
export interface QuotaRefund {
  refund(userId: string): Promise<void>;
}
