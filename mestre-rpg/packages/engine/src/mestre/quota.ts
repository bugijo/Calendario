/**
 * Cota de texto livre e cache de respostas.
 *
 * Em produção, ISTO MORA NO SERVIDOR (tabela no banco), nunca no celular,
 * senão qualquer um burla. Aqui ficam a interface e uma versão em memória
 * para o protótipo e os testes.
 */

export interface QuotaStatus {
  /** Grátis restantes hoje. */
  dailyLeft: number;
  /** Comprados ou ganhos (não expiram). */
  bonus: number;
  /** Quantos anúncios recompensados ainda pode ver hoje. */
  adsLeft: number;
}

export interface QuotaService {
  status(userId: string): Promise<QuotaStatus>;
  /** Gasta 1 crédito (primeiro o diário, depois o bônus). Retorna false se não há crédito. */
  consume(userId: string): Promise<boolean>;
  /** +1 crédito por anúncio assistido (com teto diário). */
  grantAd(userId: string): Promise<boolean>;
  grantPurchase(userId: string, amount: number): Promise<void>;
}

export interface QuotaConfig {
  dailyFree: number;
  adsPerDay: number;
}

export const DEFAULT_QUOTA: QuotaConfig = { dailyFree: 15, adsPerDay: 5 };

interface Wallet {
  day: string;
  usedToday: number;
  adsToday: number;
  bonus: number;
}

export class MemoryQuota implements QuotaService {
  private wallets = new Map<string, Wallet>();
  constructor(
    private config: QuotaConfig = DEFAULT_QUOTA,
    private today: () => string = () => new Date().toISOString().slice(0, 10),
  ) {}

  private wallet(userId: string): Wallet {
    const day = this.today();
    let w = this.wallets.get(userId);
    if (!w) {
      w = { day, usedToday: 0, adsToday: 0, bonus: 0 };
      this.wallets.set(userId, w);
    }
    if (w.day !== day) Object.assign(w, { day, usedToday: 0, adsToday: 0 });
    return w;
  }

  async status(userId: string): Promise<QuotaStatus> {
    const w = this.wallet(userId);
    return {
      dailyLeft: Math.max(0, this.config.dailyFree - w.usedToday),
      bonus: w.bonus,
      adsLeft: Math.max(0, this.config.adsPerDay - w.adsToday),
    };
  }

  async consume(userId: string): Promise<boolean> {
    const w = this.wallet(userId);
    if (w.usedToday < this.config.dailyFree) {
      w.usedToday += 1;
      return true;
    }
    if (w.bonus > 0) {
      w.bonus -= 1;
      return true;
    }
    return false;
  }

  async grantAd(userId: string): Promise<boolean> {
    const w = this.wallet(userId);
    if (w.adsToday >= this.config.adsPerDay) return false;
    w.adsToday += 1;
    w.bonus += 1;
    return true;
  }

  async grantPurchase(userId: string, amount: number): Promise<void> {
    this.wallet(userId).bonus += amount;
  }
}

// ───────────────────────── Cache (DEGRAU 2) ─────────────────────────

export interface MestreCache {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}

export class MemoryCache implements MestreCache {
  private map = new Map<string, string>();
  async get(key: string) {
    return this.map.get(key);
  }
  async set(key: string, value: string) {
    this.map.set(key, value);
  }
}
