/**
 * O jogo inteiro dentro do aparelho: as mesmas rotas e regras do servidor, sem rede.
 * Só entra no aplicativo de teste (tools/apk/montar.sh compila isto para local.js).
 *
 * Aqui a regra "o estado vem sempre do servidor" não vale: quem tem o aparelho pode mexer na partida.
 * Serve para testar. A versão da loja precisa do servidor para compras, cota e IA.
 */
import { MemoryCache, MemoryQuota, MockProvider, fantasiaClassica, type GameState } from "../packages/engine/src/index.ts";
import { MemoryAiUsage } from "../packages/backend/src/memoria.ts";
import { atender } from "../packages/backend/src/rotas.ts";
import { createBackend } from "../packages/backend/src/service.ts";
import { ConflictError, type SaveRecord, type SaveStore } from "../packages/backend/src/store.ts";

const FOTO = "mestre-rpg.foto"; // refeita pelo app.js quando falta

class LocalSaveStore implements SaveStore {
  private chave = (userId: string, campaignId: string) => `mestre-rpg.partida.${userId}.${campaignId}`;

  async load(userId: string, campaignId: string) {
    const texto = localStorage.getItem(this.chave(userId, campaignId));
    return texto ? (JSON.parse(texto) as SaveRecord) : undefined;
  }

  async write(userId: string, campaignId: string, expectedVersion: number, state: GameState) {
    const atual = (await this.load(userId, campaignId))?.version ?? 0;
    if (atual !== expectedVersion) throw new ConflictError(atual);
    const version = atual + 1, texto = JSON.stringify({ userId, campaignId, version, state } satisfies SaveRecord);
    try {
      localStorage.setItem(this.chave(userId, campaignId), texto);
    } catch {
      localStorage.removeItem(FOTO); // sem espaço: a partida vale mais que o desenho guardado
      localStorage.setItem(this.chave(userId, campaignId), texto);
    }
    return version;
  }
}

const { classes, races } = fantasiaClassica;
const backend = createBackend({
  saves: new LocalSaveStore(),
  quota: new MemoryQuota(),
  cache: new MemoryCache(),
  usage: new MemoryAiUsage(),
  provider: new MockProvider(),
  config: { dailyAiBudgetCents: 0, costPerCallCents: 0 },
  unlocks: [...classes.map((c) => `classe:${c.id}`), ...races.map((r) => `raca:${r.id}`)],
});

const nomes = (lista: { id: string; name: string }[]) => lista.map(({ id, name }) => [id, name]);
(globalThis as { MESTRE_LOCAL?: unknown }).MESTRE_LOCAL = {
  classes: nomes(classes),
  racas: nomes(races),
  atender: (metodo: string, caminho: string, corpo?: Record<string, unknown>) => atender(backend, { metodo, caminho, userId: "jogador", corpo: JSON.parse(JSON.stringify(corpo ?? {})) }),
};
