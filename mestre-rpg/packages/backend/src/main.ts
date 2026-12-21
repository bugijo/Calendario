/**
 * Sobe o backend local: `npm run servidor`.
 * Usa memória (dados somem ao reiniciar) e o provedor escolhido pelas variáveis de ambiente.
 * Sem chave de IA, usa o simulado (offline, sem custo).
 */
import { MemoryCache, MemoryQuota, providerFromEnv } from "../../engine/src/index.ts";
import { createBackend } from "./service.ts";
import { MemoryAiUsage, MemorySaveStore } from "./memoria.ts";
import { FileSaveStore } from "./arquivo.ts";
import { criarServidor } from "./http.ts";

const porta = Number(process.env.PORT ?? 8787);
// Local: 127.0.0.1. Na hospedagem: HOST=0.0.0.0 (o proxy da plataforma precisa alcançar o processo).
const host = process.env.HOST ?? "127.0.0.1";
// SAVES_DIR: partidas em disco (sobrevivem a reinício). Sem ela, usa memória e avisa.
const dirPartidas = process.env.SAVES_DIR;
const saves = dirPartidas ? new FileSaveStore(dirPartidas) : new MemorySaveStore();
if (!dirPartidas) console.warn("SAVES_DIR não definido: partidas ficam só em memória e somem ao reiniciar.");
const backend = createBackend({
  saves,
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

criarServidor(backend).listen(porta, host, () => {
  console.log(`mestre-rpg backend em http://${host}:${porta} (provedor: ${providerFromEnv().name})`);
});
