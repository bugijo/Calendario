import { test } from "node:test";
import assert from "node:assert/strict";
import { createHero, fantasiaClassica, MemoryCache, MemoryQuota, newGame, type GameContext, type MestreProvider } from "../../engine/src/index.ts";
import { campaigns } from "../../../content/index.ts";
import { createBackend } from "../src/service.ts";
import { MemoryAiUsage, MemorySaveStore } from "../src/memoria.ts";
import { ConflictError } from "../src/store.ts";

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

function montar(opts: { provider?: MestreProvider; quota?: MemoryQuota; budgetCents?: number; custoCents?: number } = {}) {
  const quota = opts.quota ?? new MemoryQuota();
  const usage = new MemoryAiUsage();
  const saves = new MemorySaveStore();
  const backend = createBackend({
    saves,
    quota,
    cache: new MemoryCache(),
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
