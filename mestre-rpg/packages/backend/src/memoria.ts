/** Implementações em memória das portas de store.ts. Só para testes e desenvolvimento local. */
import type { GameState, QuotaService, QuotaStatus } from "../../engine/src/index.ts";
import { ConflictError, type AiUsageStore, type QuotaRefund, type SaveRecord, type SaveStore } from "./store.ts";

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

/**
 * Cota em memória COM devolução (para testes do serviço). Carteira por usuário, mesmas regras do
 * `MemoryQuota` do engine (diário primeiro, depois bônus), mais `refund`.
 * O `refund` devolve ao saldo de origem: se o crédito saiu do diário, volta ao diário gasto (usadoHoje--);
 * se saiu do bônus, volta ao bônus. O engine não tem `refund`, por isso esta classe existe aqui.
 */
export class MemoryQuotaComDevolucao implements QuotaService, QuotaRefund {
  private carteiras = new Map<string, { dia: string; usadoHoje: number; anunciosHoje: number; bonus: number }>();

  constructor(
    private config = { dailyFree: 15, adsPerDay: 5 },
    private today: () => string = () => new Date().toISOString().slice(0, 10),
  ) {}

  private carteira(userId: string) {
    const dia = this.today();
    let w = this.carteiras.get(userId);
    if (!w) {
      w = { dia, usadoHoje: 0, anunciosHoje: 0, bonus: 0 };
      this.carteiras.set(userId, w);
    }
    if (w.dia !== dia) Object.assign(w, { dia, usadoHoje: 0, anunciosHoje: 0 });
    return w;
  }

  async status(userId: string): Promise<QuotaStatus> {
    const w = this.carteira(userId);
    return {
      dailyLeft: Math.max(0, this.config.dailyFree - w.usadoHoje),
      bonus: w.bonus,
      adsLeft: Math.max(0, this.config.adsPerDay - w.anunciosHoje),
    };
  }

  async consume(userId: string) {
    const w = this.carteira(userId);
    if (w.usadoHoje < this.config.dailyFree) {
      w.usadoHoje++;
      return true;
    }
    if (w.bonus > 0) {
      w.bonus--;
      return true;
    }
    return false;
  }

  /** Devolve 1 crédito ao saldo de onde saiu: diário (se houve uso hoje) ou bônus. */
  async refund(userId: string) {
    const w = this.carteira(userId);
    if (w.usadoHoje > 0) w.usadoHoje--;
    else w.bonus++;
  }

  async grantAd(userId: string) {
    const w = this.carteira(userId);
    if (w.anunciosHoje >= this.config.adsPerDay) return false;
    w.anunciosHoje++;
    w.bonus++;
    return true;
  }

  async grantPurchase(userId: string, amount: number) {
    this.carteira(userId).bonus += amount;
  }
}
