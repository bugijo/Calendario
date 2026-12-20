/** Implementações em memória das portas de store.ts. Só para testes e desenvolvimento local. */
import type { GameState } from "../../engine/src/index.ts";
import { ConflictError, type AiUsageStore, type SaveRecord, type SaveStore } from "./store.ts";

export class MemorySaveStore implements SaveStore {
  private rows = new Map<string, SaveRecord>();

  private key(userId: string, campaignId: string) {
    return `${userId}::${campaignId}`;
  }

  async load(userId: string, campaignId: string) {
    const row = this.rows.get(this.key(userId, campaignId));
    // Cópia para o chamador não mexer no estado guardado.
    return row && structuredClone(row);
  }

  async write(userId: string, campaignId: string, expectedVersion: number, state: GameState) {
    const k = this.key(userId, campaignId);
    const current = this.rows.get(k)?.version ?? 0;
    if (current !== expectedVersion) throw new ConflictError(current);
    const next = current + 1;
    this.rows.set(k, { userId, campaignId, version: next, state: structuredClone(state) });
    return next;
  }
}

export class MemoryAiUsage implements AiUsageStore {
  private map = new Map<string, number>();

  async spentToday(userId: string, day: string) {
    return this.map.get(`${userId}::${day}`) ?? 0;
  }

  async reservar(userId: string, day: string, cents: number, teto: number) {
    // Sem await entre ler e gravar: no event loop, a operação é atômica.
    const k = `${userId}::${day}`;
    const atual = this.map.get(k) ?? 0;
    if (atual + cents > teto) return false;
    this.map.set(k, atual + cents);
    return true;
  }

  async liberar(userId: string, day: string, cents: number) {
    const k = `${userId}::${day}`;
    this.map.set(k, Math.max(0, (this.map.get(k) ?? 0) - cents));
  }
}
