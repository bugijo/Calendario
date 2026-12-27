import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createHero,
  fantasiaClassica,
  MemoryCache,
  newGame,
  type GameContext,
  type MestreCache,
  type MestreProvider,
} from "../../engine/src/index.ts";
import { campaigns } from "../../../content/index.ts";
import { createBackend } from "../src/service.ts";
import { MemoryAiUsage, MemorySaveStore } from "../src/memoria.ts";
import { ConflictError, type SaveStore } from "../src/store.ts";

const CAMPANHA = "a-mina-silenciosa";
const TEXTO = "pergunto sobre a cantoria estranha";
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
    saves?: SaveStore;
    cache?: MestreCache;
    budgetCents?: number;
    custoCents?: number;
  } = {},
) {
  const usage = new MemoryAiUsage();
  const saves = opts.saves ?? new MemorySaveStore();
  const backend = createBackend({
    saves,
    cache: opts.cache ?? new MemoryCache(),
    usage,
    provider: opts.provider ?? new ContaProvider(),
    config: { dailyAiBudgetCents: opts.budgetCents ?? 1000, costPerCallCents: opts.custoCents ?? 10 },
    today: () => "2026-12-20",
  });
  return { backend, usage, saves };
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

test("texto livre chama a IA, grava a partida e reserva o custo", async () => {
  const provider = new ContaProvider();
  const { backend, usage } = montar({ provider });
  await criar(backend);
  const r = await backend.textoLivre("u1", CAMPANHA, TEXTO, 1);
  assert.deepEqual([r.kind, provider.calls, r.save?.version], ["mestre", 1, 2]);
  assert.equal(await usage.spentToday("u1", "2026-12-20"), 10);
});

test("não há limite de jogadas: 60 ações livres seguidas, com IA fora do ar, e todas valem", async () => {
  const provider: MestreProvider = { name: "quebrado", async complete() { throw new Error("503"); } };
  const { backend } = montar({ provider });
  let { version } = await criar(backend);
  for (let i = 0; i < 60; i++) {
    const r = await backend.textoLivre("u1", CAMPANHA, `conto a história número ${i} para o gato`, version);
    assert.equal(r.kind, "mestre");
    version = r.save!.version;
  }
  assert.equal(version, 61);
});

test("teto diário de IA: ao atingir, a IA não é chamada e o Mestre local responde", async () => {
  const provider = new ContaProvider();
  const { backend, usage } = montar({ provider, budgetCents: 10, custoCents: 10 });
  await criar(backend);
  await usage.reservar("u1", "2026-12-20", 10, 10); // já gastou o teto de hoje
  const r = await backend.textoLivre("u1", CAMPANHA, TEXTO, 1);
  assert.equal(r.kind, "mestre");
  assert.equal(provider.calls, 0);
});

test("encaixe: texto que vira opção não usa IA e grava a partida", async () => {
  const provider = new ContaProvider();
  const { backend, saves } = montar({ provider });
  // Semeia a partida direto na vila, cena do teste do motor (encaixe "ir-mina").
  const ctx: GameContext = { campaign: campaigns[CAMPANHA]!, ruleset: fantasiaClassica };
  const hero = createHero(fantasiaClassica, { name: "Lia", classId: "ladino", raceId: "elfo" });
  const { state } = newGame(ctx, hero, 7);
  await saves.write("u1", CAMPANHA, 0, { ...state, sceneId: "vila" });
  const r = await backend.textoLivre("u1", CAMPANHA, "vou subir até a mina agora", 1);
  assert.equal(r.kind, "encaixe");
  assert.equal(provider.calls, 0);
  assert.equal(r.save?.version, 2);
});

test("teto de IA é atômico: 5 pedidos paralelos com teto de 1 chamada chamam o provedor uma vez", async () => {
  const provider = new ContaProvider();
  const { backend } = montar({ provider, budgetCents: 10, custoCents: 10 });
  await criar(backend);
  const outs = await Promise.allSettled(
    Array.from({ length: 5 }, () => backend.textoLivre("u1", CAMPANHA, TEXTO, 1)),
  );
  assert.equal(provider.calls, 1, "só uma chamada pode passar pela reserva");
  assert.ok(outs.some((o) => o.status === "fulfilled" && o.value.kind === "mestre"));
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
  const r = await backend.textoLivre("u1", CAMPANHA, TEXTO, 1);
  assert.equal(r.kind, "mestre", "a segunda tentativa do motor deve funcionar");
  assert.equal(await usage.spentToday("u1", "2026-12-20"), 10, "só a chamada que deu certo fica reservada");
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

test("nível: a escolha grava e pede a versão certa", async () => {
  const { backend, saves } = montar();
  const { state } = await criar(backend);
  await saves.write("u1", CAMPANHA, 1, { ...state, hero: { ...state.hero, level: 2, pontos: 1 } } as never);
  const { view } = await backend.obterPartida("u1", CAMPANHA);
  const escolha = { atributo: "DES", habilidade: view.nivel!.habilidades[0]!.id };
  await assert.rejects(backend.subirNivel("u1", CAMPANHA, escolha, 1), ConflictError);
  const r = await backend.subirNivel("u1", CAMPANHA, escolha, 2);
  assert.equal(r.view.nivel, undefined);
  assert.ok(r.view.habilidades.some((h) => h.id === escolha.habilidade));
});
