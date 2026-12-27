/**
 * Sobe o backend local: `npm run servidor`.
 * Usa memória (dados somem ao reiniciar) e o provedor escolhido pelas variáveis de ambiente.
 * Sem chave de IA, o texto livre usa as frases locais do motor (offline, sem custo).
 */
import { MemoryCache, providerFromEnv } from "../../engine/src/index.ts";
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
const provider = providerFromEnv();
const backend = createBackend({
  saves,
  cache: new MemoryCache(),
  usage: new MemoryAiUsage(),
  provider,
  config: {
    dailyAiBudgetCents: Number(process.env.AI_BUDGET_DIARIO_CENTAVOS ?? 1000),
    // ESTIMATIVA placeholder: trocar pelo custo medido com a API escolhida.
    costPerCallCents: Number(process.env.AI_CUSTO_CHAMADA_CENTAVOS ?? (provider?.gratis ? 0 : 10)),
  },
});

criarServidor(backend).listen(porta, host, () => {
  console.log(`mestre-rpg backend em http://${host}:${porta} (provedor: ${provider?.name ?? "local"})`);
});
