/**
 * Sobe o backend local: `npm run servidor`.
 * Usa memória (dados somem ao reiniciar) e o provedor escolhido pelas variáveis de ambiente.
 * Sem chave de IA, usa o simulado (offline, sem custo).
 */
import { MemoryCache, MemoryQuota, providerFromEnv } from "../../engine/src/index.ts";
import { createBackend } from "./service.ts";
import { MemoryAiUsage, MemorySaveStore } from "./memoria.ts";
import { criarServidor } from "./http.ts";

const porta = Number(process.env.PORT ?? 8787);
const backend = createBackend({
  saves: new MemorySaveStore(),
  quota: new MemoryQuota(),
  cache: new MemoryCache(),
  usage: new MemoryAiUsage(),
  provider: providerFromEnv(),
  config: {
    dailyAiBudgetCents: Number(process.env.AI_BUDGET_DIARIO_CENTAVOS ?? 1000),
    // ESTIMATIVA placeholder: trocar pelo custo medido com a API escolhida.
    costPerCallCents: Number(process.env.AI_CUSTO_CHAMADA_CENTAVOS ?? 10),
  },
});

criarServidor(backend).listen(porta, "127.0.0.1", () => {
  console.log(`mestre-rpg backend em http://127.0.0.1:${porta} (provedor: ${providerFromEnv().name})`);
});
