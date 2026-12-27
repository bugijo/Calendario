import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createHero,
  fantasiaClassica,
  MemoryCache,
  MemoryQuota,
  newGame,
  type GameContext,
  type MestreCache,
  type MestreProvider,
  type QuotaService,
} from "../../engine/src/index.ts";
import { campaigns } from "../../../content/index.ts";
import { createBackend } from "../src/service.ts";
import { MemoryAiUsage, MemoryQuotaComDevolucao, MemorySaveStore } from "../src/memoria.ts";
import { ConflictError, type QuotaRefund, type SaveStore } from "../src/store.ts";

const CAMPANHA = "a-mina-silenciosa";
const reply = (narracao: string) =>
  JSON.stringify({ intencao: "conversar", teste: null, resultado: { narracao, proxima: "ficar" } });

/** Provedor que conta chamadas: prova que a IA foi (ou não) chamada, e quanto. */
class ContaProvider implements MestreProvider {
  name = "conta";
  calls = 0;
  constructor(private resposta = reply("Marta responde com cautela.")) {}
  async complete() {
    this.calls++;
    return this.resposta;
  }
}

function montar(
  opts: {
    provider?: MestreProvider;
    quota?: QuotaService & Partial<QuotaRefund>;
    saves?: SaveStore;
    cache?: MestreCache;
    budgetCents?: number;
    custoCents?: number;
  } = {},
) {
  const quota = opts.quota ?? new MemoryQuota();
  const usage = new MemoryAiUsage();
  const saves = opts.saves ?? new MemorySaveStore();
  const backend = createBackend({
    saves,
    quota,
    cache: opts.cache ?? new MemoryCache(),
    usage,
    provider: opts.provider ?? new ContaProvider(),
    config: { dailyAiBudgetCents: opts.budgetCents ?? 1000, costPerCallCents: opts.custoCents ?? 10 },
    today: () => "2026-12-20",
  });
  return { backend, quota, usage, saves };
}

const criar = (b: ReturnType<typeof montar>["backend"], userId = "u1") =>
  b.criarPartida(userId, { campaignId: CAMPANHA, name: "Lia", classId: "ladino", raceId: "elfo", seed: 7 });

test("criar partida grava versão 1 e não deixa criar de novo", async () => {
  const { backend } = montar();
  const s = await criar(backend);
  assert.equal(s.version, 1);
  assert.equal(s.state.hero.name, "Lia");
  await assert.rejects(criar(backend), ConflictError);
});

test("escolha com versão antiga é recusada (dois dispositivos não se sobrescrevem)", async () => {
  const { backend } = montar();
  const s = await criar(backend);
  const opcao = s.view.options.find((o) => !o.locked)!.id;
  const ok = await backend.escolher("u1", CAMPANHA, opcao, 1);
  assert.equal(ok.version, 2);
  await assert.rejects(backend.escolher("u1", CAMPANHA, opcao, 1), (e: unknown) => e instanceof ConflictError && e.currentVersion === 2);
});

test("o servidor usa o estado do banco: partida de outro usuário não é acessível", async () => {
  const { backend } = montar();
  await criar(backend, "u1");
  await assert.rejects(backend.obterPartida("u2", CAMPANHA), /Nenhuma partida/);
});

test("sem crédito: texto livre que não encaixa não chama a IA e não gasta nada", async () => {
  const provider = new ContaProvider();
  const quota = new MemoryQuota();
  const { backend } = montar({ provider, quota });
  await criar(backend);
  // Zera a cota diária (15) gastando tudo.
  for (let i = 0; i < 15; i++) await quota.consume("u1");
  const r = await backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1);
  assert.equal(r.kind, "recusado");
  assert.match(r.message!, /acabaram/);
  assert.equal(provider.calls, 0, "a IA não pode ser chamada sem crédito");
});

test("com crédito: texto livre chama a IA, grava a partida e gasta 1 crédito", async () => {
  const provider = new ContaProvider();
  const quota = new MemoryQuota();
  const { backend, usage } = montar({ provider, quota });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1);
  assert.equal(r.kind, "mestre");
  assert.equal(provider.calls, 1);
  assert.equal(r.save?.version, 2);
  assert.equal((await quota.status("u1")).dailyLeft, 14);
  assert.equal(await usage.spentToday("u1", "2026-12-20"), 10);
});

test("teto diário de IA: ao atingir, a chamada não acontece e a mensagem explica", async () => {
  const provider = new ContaProvider();
  const { backend, usage } = montar({ provider, budgetCents: 10, custoCents: 10 });
  await criar(backend);
  await usage.reservar("u1", "2026-12-20", 10, 10); // já gastou o teto de hoje
  const r = await backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1);
  assert.equal(r.kind, "recusado");
  assert.match(r.message!, /descansando/);
  assert.equal(provider.calls, 0);
});

test("encaixe: texto que vira opção não usa IA nem cota e grava a partida", async () => {
  const provider = new ContaProvider();
  const quota = new MemoryQuota();
  const { backend, saves } = montar({ provider, quota });
  // Semeia a partida direto na vila, cena do teste do motor (encaixe "ir-mina").
  const ctx: GameContext = { campaign: campaigns[CAMPANHA]!, ruleset: fantasiaClassica };
  const hero = createHero(fantasiaClassica, { name: "Lia", classId: "ladino", raceId: "elfo" });
  const { state } = newGame(ctx, hero, 7);
  await saves.write("u1", CAMPANHA, 0, { ...state, sceneId: "vila" });
  const r = await backend.textoLivre("u1", CAMPANHA, "vou subir até a mina agora", 1);
  assert.equal(r.kind, "encaixe");
  assert.equal(provider.calls, 0);
  assert.equal((await quota.status("u1")).dailyLeft, 15);
  assert.equal(r.save?.version, 2);
});

test("provedor com defeito duas vezes: recusa e não gasta crédito", async () => {
  const provider: MestreProvider = { name: "quebrado", async complete() { throw new Error("503"); } };
  const quota = new MemoryQuota();
  const { backend } = montar({ provider, quota });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1);
  assert.equal(r.kind, "recusado");
  assert.equal((await quota.status("u1")).dailyLeft, 15);
});

test("anúncio aumenta bônus até o teto diário", async () => {
  const { backend } = montar();
  for (let i = 0; i < 5; i++) assert.equal(await backend.anuncio("u1"), true);
  assert.equal(await backend.anuncio("u1"), false);
  assert.equal((await backend.quota("u1")).bonus, 5);
});

test("teto de IA é atômico: 5 pedidos paralelos com teto de 1 chamada chamam o provedor uma vez", async () => {
  const provider = new ContaProvider();
  const { backend } = montar({ provider, budgetCents: 10, custoCents: 10 });
  await criar(backend);
  const outs = await Promise.all(
    Array.from({ length: 5 }, () => backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1)),
  );
  assert.equal(provider.calls, 1, "só uma chamada pode passar pela reserva");
  assert.ok(outs.some((o) => o.kind === "mestre"));
});

test("falha do provedor libera a reserva do teto", async () => {
  let falhas = 1;
  const provider: MestreProvider = {
    name: "instavel",
    async complete() {
      if (falhas-- > 0) throw new Error("503");
      return reply("Marta responde.");
    },
  };
  const { backend, usage } = montar({ provider, budgetCents: 10, custoCents: 10 });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, "pergunto sobre a cantoria estranha", 1);
  assert.equal(r.kind, "mestre", "a segunda tentativa do motor deve funcionar");
  assert.equal(await usage.spentToday("u1", "2026-12-20"), 10, "só a chamada que deu certo fica reservada");
});

// --- Devolução de crédito (tarefa 6): o motor consome a cota antes da gravação ---

/** Store em que, na próxima gravação, "outro dispositivo" grava antes: a nossa dá 409. */
function storeComConflito(inner: MemorySaveStore) {
  let armado = false;
  const store: SaveStore = {
    load: (u, c) => inner.load(u, c),
    async write(u, c, versao, state) {
      if (armado) {
        armado = false;
        const atual = await inner.load(u, c);
        await inner.write(u, c, versao, atual!.state);
      }
      return inner.write(u, c, versao, state);
    },
  };
  return { store, armar: () => (armado = true) };
}

const TEXTO = "pergunto sobre a cantoria estranha";
const HOJE = () => "2026-12-20";

test("409 na gravação devolve o crédito consumido pelo motor", async () => {
  const provider = new ContaProvider();
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const inner = new MemorySaveStore();
  const { store, armar } = storeComConflito(inner);
  const { backend } = montar({ provider, quota, saves: store });
  await criar(backend);
  armar();
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), ConflictError);
  assert.equal(provider.calls, 1, "a IA foi chamada antes da gravação");
  assert.equal((await quota.status("u1")).dailyLeft, 15, "409 não pode deixar crédito gasto");
  assert.equal((await inner.load("u1", CAMPANHA))!.version, 2, "a partida do outro dispositivo fica intacta");
});

test("409 com cota sem refund: o 409 continua sendo o erro e o crédito fica gasto (limite documentado)", async () => {
  const quota = new MemoryQuota();
  const inner = new MemorySaveStore();
  const { store, armar } = storeComConflito(inner);
  const { backend } = montar({ quota, saves: store });
  await criar(backend);
  armar();
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), ConflictError);
  assert.equal((await quota.status("u1")).dailyLeft, 14);
});

test("falha da IA não gasta crédito e não grava", async () => {
  const provider: MestreProvider = { name: "quebrado", async complete() { throw new Error("503"); } };
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const { backend } = montar({ provider, quota });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, TEXTO, 1);
  assert.equal(r.kind, "recusado");
  assert.equal((await quota.status("u1")).dailyLeft, 15);
  assert.equal((await backend.obterPartida("u1", CAMPANHA)).version, 1);
});

test("falha depois do consumo (cache quebrado) devolve o crédito e propaga o erro", async () => {
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const cache: MestreCache = {
    async get() { return undefined; },
    async set() { throw new Error("cache fora"); },
  };
  const { backend } = montar({ quota, cache });
  await criar(backend);
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), /cache fora/);
  assert.equal((await quota.status("u1")).dailyLeft, 15);
});

test("erro de gravação que não é 409 não devolve crédito (resultado incerto)", async () => {
  const inner = new MemorySaveStore();
  const store: SaveStore = {
    load: (u, c) => inner.load(u, c),
    async write(u, c, v, st) {
      if (v === 1) throw new Error("banco fora");
      return inner.write(u, c, v, st);
    },
  };
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const { backend } = montar({ quota, saves: store });
  await criar(backend);
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), /banco fora/);
  assert.equal((await quota.status("u1")).dailyLeft, 14, "não se sabe se gravou: não devolve");
});

test("falha ao devolver não esconde o 409", async () => {
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  quota.refund = async () => { throw new Error("rede"); };
  const inner = new MemorySaveStore();
  const { store, armar } = storeComConflito(inner);
  const { backend } = montar({ quota, saves: store });
  await criar(backend);
  armar();
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), ConflictError);
});

test("gravação bem-sucedida não devolve crédito (crédito continua gasto)", async () => {
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const { backend } = montar({ quota });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, TEXTO, 1);
  assert.equal(r.kind, "mestre");
  assert.equal((await quota.status("u1")).dailyLeft, 14);
});

test("devolução é por usuário: o 409 de u1 não mexe na cota de u2", async () => {
  const quota = new MemoryQuotaComDevolucao(undefined, HOJE);
  const inner = new MemorySaveStore();
  const { store, armar } = storeComConflito(inner);
  const { backend } = montar({ quota, saves: store });
  await criar(backend, "u1");
  await criar(backend, "u2");
  await quota.consume("u2");
  armar();
  await assert.rejects(backend.textoLivre("u1", CAMPANHA, TEXTO, 1), ConflictError);
  assert.equal((await quota.status("u1")).dailyLeft, 15);
  assert.equal((await quota.status("u2")).dailyLeft, 14, "u2 continua com o crédito que gastou");
});

test("jogar de novo: mesmo herói do começo, com o visual inicial, e só com a versão certa", async () => {
  const { backend } = montar();
  const aparencia = { pecas: { roupa: "roupa-ladino", arma: "adaga" } };
  let p = await backend.criarPartida("u1", { campaignId: CAMPANHA, name: "Lia", classId: "ladino", raceId: "elfo", seed: 7, aparencia });
  p = await backend.escolher("u1", CAMPANHA, "aceitar", p.version);
  p = await backend.vestir("u1", CAMPANHA, { pecas: { arma: "rapieira" } }, p.version);
  await assert.rejects(backend.recomecar("u1", CAMPANHA, 8, 1), ConflictError);
  const nova = await backend.recomecar("u1", CAMPANHA, 8, p.version);
  assert.equal(nova.version, p.version + 1);
  assert.deepEqual([nova.state.sceneId, nova.state.turn, nova.state.hero.name, nova.state.hero.aparencia], ["taverna", 0, "Lia", aparencia]);
  const outro = { campaignId: CAMPANHA, name: "Zé", classId: "mago", raceId: "humano", seed: 9 };
  await assert.rejects(backend.criarPartida("u1", outro), ConflictError);
  assert.equal((await backend.criarPartida("u1", { ...outro, substituir: nova.version })).state.hero.name, "Zé");
});
