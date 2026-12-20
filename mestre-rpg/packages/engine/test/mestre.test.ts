import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPrompt,
  createHero,
  fantasiaClassica,
  handleFreeText,
  matchOption,
  MemoryCache,
  MemoryQuota,
  MockProvider,
  newGame,
  chooseOption,
  type GameContext,
  type GameState,
  type MestreProvider,
} from "../src/index.ts";
import { campaigns } from "../../../content/index.ts";

const campaign = campaigns["a-mina-silenciosa"]!;
const ctx: GameContext = { campaign, ruleset: fantasiaClassica };

function start(sceneId = "taverna"): GameState {
  const hero = createHero(fantasiaClassica, { name: "Lia", classId: "ladino", raceId: "elfo" });
  const { state } = newGame(ctx, hero, 7);
  return { ...state, sceneId };
}

/** Provedor de teste: devolve respostas prontas e conta chamadas. */
class StubProvider implements MestreProvider {
  name = "stub";
  calls = 0;
  constructor(private replies: string[]) {}
  async complete() {
    this.calls++;
    return this.replies[Math.min(this.calls - 1, this.replies.length - 1)]!;
  }
}

const deps = (provider: MestreProvider, quota = new MemoryQuota(), cache = new MemoryCache()) => ({
  provider,
  quota,
  cache,
  userId: "u1",
});

test("degrau 1: texto livre que equivale a uma opção vira a opção, sem IA e sem gastar crédito", async () => {
  const provider = new StubProvider(["{}"]);
  const quota = new MemoryQuota();
  const out = await handleFreeText(ctx, start("vila"), "vou subir até a mina agora", deps(provider, quota));
  assert.equal(out.kind, "encaixe");
  assert.equal(out.kind === "encaixe" && out.optionId, "ir-mina");
  assert.equal(provider.calls, 0);
  assert.equal((await quota.status("u1")).dailyLeft, 15);
});

test("matcher: ambíguo ou sem relação não encaixa", () => {
  const scene = campaign.scenes["tunel"]!;
  assert.equal(matchOption(scene, start("tunel"), "danço uma valsa com a sombra"), null);
  assert.equal(matchOption(scene, start("tunel"), "sigo pela direita atrás do brilho")?.option.id, "direita");
});

test("degrau 3: a IA é validada (cena proibida, efeitos acima do limite, flag não permitida)", async () => {
  const reply = JSON.stringify({
    intencao: "subornar",
    teste: null,
    resultado: {
      narracao: "O goblin aceita o pão e aponta o túnel.",
      efeitos: [
        { tipo: "relacao", npc: "grakk", delta: 80 },
        { tipo: "flag", flag: "sabe_da_criatura" },
        { tipo: "flag", flag: "venceu_o_jogo" },
        { tipo: "ouro", valor: 999 },
        { tipo: "relacao", npc: "dragao-inventado", delta: 5 },
      ],
      proxima: "final-heroico",
    },
  });
  const out = await handleFreeText(ctx, start("entrada-mina"), "dou meu pão ao goblin para ele me deixar entrar", deps(new StubProvider([reply])));
  assert.equal(out.kind, "mestre");
  if (out.kind !== "mestre") return;
  const s = out.result.state;
  assert.equal(s.sceneId, "entrada-mina", "não pode pular para o final: fica na cena");
  assert.equal(s.relations.grakk, 10, "relação limitada a ±10");
  assert.equal(s.flags.sabe_da_criatura, true, "flag permitida");
  assert.equal(s.flags.venceu_o_jogo, undefined, "flag não permitida é ignorada");
  assert.equal(s.hero.gold, 10 + 5, "ouro limitado a +5");
  assert.equal(s.detourCount, 1);
});

test("teste pedido pela IA: o motor rola e escolhe o ramo (uma chamada só)", async () => {
  const reply = JSON.stringify({
    intencao: "escalar",
    teste: { pericia: "atletismo", cd: 99 },
    sucesso: { narracao: "SUCESSO", proxima: "tunel" },
    falha: { narracao: "FALHA", efeitos: [{ tipo: "pv", valor: -3 }], proxima: "ficar" },
  });
  const provider = new StubProvider([reply]);
  const out = await handleFreeText(ctx, start("entrada-mina"), "escalo a parede da encosta por cima da entrada", deps(provider));
  assert.equal(provider.calls, 1);
  assert.equal(out.kind, "mestre");
  if (out.kind !== "mestre") return;
  // CD 99 é limitada a 25: possível, mas difícil. Qualquer ramo é válido; conferimos coerência.
  const narr = out.result.events.find((e) => e.kind === "mestre")!.text;
  if (narr === "SUCESSO") assert.equal(out.result.state.sceneId, "tunel");
  else assert.equal(out.result.state.hero.hp, out.result.state.hero.maxHp - 3);
  assert.match(out.result.events.find((e) => e.kind === "rolagem")!.text, /CD 25/);
});

test("IA com defeito: tenta 2 vezes, depois recusa SEM gastar crédito", async () => {
  const provider = new StubProvider(["isso não é json", "nem isso"]);
  const quota = new MemoryQuota();
  const out = await handleFreeText(ctx, start("entrada-mina"), "faço uma dança estranha para distrair o goblin", deps(provider, quota));
  assert.equal(out.kind, "recusado");
  assert.equal(out.kind === "recusado" && out.reason, "mestre_indisponivel");
  assert.equal(provider.calls, 2);
  assert.equal((await quota.status("u1")).dailyLeft, 15);
});

test("cota: acaba, anúncio dá +1 com teto diário, e volta no dia seguinte", async () => {
  let day = "2026-12-20";
  const quota = new MemoryQuota({ dailyFree: 2, adsPerDay: 1 }, () => day);
  const provider = new MockProvider();
  const d = deps(provider, quota, undefined as never);
  delete (d as { cache?: unknown }).cache;
  const say = (s: GameState, t: string) => handleFreeText(ctx, s, t, d);
  let s = start("taverna");
  for (const t of ["pergunto sobre a cantoria estranha", "pergunto se ela tem um mapa"]) {
    const out = await say(s, t);
    assert.equal(out.kind, "mestre");
    if (out.kind === "mestre") s = out.result.state;
  }
  s = { ...s, detourCount: 0 };
  const blocked = await say(s, "pergunto sobre os vizinhos dela");
  assert.equal(blocked.kind === "recusado" && blocked.reason, "sem_creditos");
  assert.match(blocked.kind === "recusado" ? blocked.message : "", /anúncio/);
  assert.equal(await quota.grantAd("u1"), true);
  assert.equal(await quota.grantAd("u1"), false, "teto de anúncios");
  assert.equal((await say(s, "pergunto sobre os vizinhos dela")).kind, "mestre");
  day = "2026-12-21";
  assert.equal((await quota.status("u1")).dailyLeft, 2);
});

test("degrau 2: a mesma ação no mesmo ponto reaproveita o cache (IA chamada 1 vez)", async () => {
  const provider = new StubProvider([JSON.stringify({ intencao: "x", teste: null, resultado: { narracao: "Marta conta tudo.", proxima: "ficar" } })]);
  const cache = new MemoryCache();
  const a = await handleFreeText(ctx, start(), "pergunto sobre a cantoria estranha", deps(provider, new MemoryQuota(), cache));
  const b = await handleFreeText(ctx, start(), "Pergunto sobre a cantoria ESTRANHA!", deps(provider, new MemoryQuota(), cache));
  assert.equal(provider.calls, 1);
  assert.equal(a.kind === "mestre" && a.fromCache, false);
  assert.equal(b.kind === "mestre" && b.fromCache, true);
});

test("desvio estourado: a IA não devolveu, o motor força a volta ao roteiro", async () => {
  const stay = JSON.stringify({ intencao: "x", teste: null, resultado: { narracao: "Você enrola mais um pouco.", proxima: "ficar" } });
  const provider = new StubProvider([stay]);
  let s = start("entrada-mina"); // maxDetour = 2
  for (let i = 0; i < 2; i++) {
    const out = await handleFreeText(ctx, s, `observo as nuvens pela ${i}a vez`, deps(provider));
    assert.equal(out.kind, "mestre");
    if (out.kind === "mestre") s = out.result.state;
  }
  assert.equal(s.sceneId, "tunel", "voltou para o primeiro retorno permitido");
});

test("recusas baratas: texto longo, cena sem texto livre", async () => {
  const p = new StubProvider(["{}"]);
  const long = await handleFreeText(ctx, start(), "a".repeat(201), deps(p));
  assert.equal(long.kind === "recusado" && long.reason, "texto_longo");
  const noFree = await handleFreeText(ctx, start("libertacao"), "olho em volta", deps(p));
  assert.equal(noFree.kind === "recusado" && noFree.reason, "sem_texto_livre");
  assert.equal(p.calls, 0);
});

test("o prompt leva o ESTADO (acordos, relações) e esconde nada do que importa", () => {
  const s = chooseOption(ctx, start(), "aceitar").state;
  const p = buildPrompt(ctx, s, campaign.scenes["vila"]!.freeText!, "pergunto ao ferreiro sobre pegadas");
  assert.match(p.user, /\[ativo\] \(trazer-tome\) com marta: Trazer Tomé vivo/);
  assert.match(p.user, /Marta.*relação com o herói: 15/);
  assert.match(p.system, /entrada-mina/);
  assert.match(p.user, /pergunto ao ferreiro sobre pegadas/);
});
