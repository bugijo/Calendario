import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPrompt,
  createHero,
  fantasiaClassica,
  getView,
  handleFreeText,
  matchOption,
  MemoryCache,
  newGame,
  chooseOption,
  type GameContext,
  type GameState,
  FilaProvider,
  IaLocalProvider,
  OpenRouterProvider,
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

const deps = (provider: MestreProvider, cache = new MemoryCache()) => ({ provider, cache });

test("degrau 1: texto livre que equivale a uma opção vira a opção, sem IA", async () => {
  const provider = new StubProvider(["{}"]);
  const out = await handleFreeText(ctx, start("vila"), "vou subir até a mina agora", deps(provider));
  assert.equal(out.kind, "encaixe");
  assert.equal(out.kind === "encaixe" && out.optionId, "ir-mina");
  assert.equal(provider.calls, 0);
});

test("matcher: negação não vira a ação negada", () => {
  assert.equal(matchOption(campaign.scenes["entrada-mina"]!, start("entrada-mina"), "roubo o caixote do goblin sem acordar ele"), null);
});

test("quem está longe não responde nem aparece como presente", async () => {
  const { curto } = buildPrompt(ctx, start(), { dmNotes: "", returnTo: [] }, "chamo o Tomé para beber");
  const pedido = curto!.mensagens.at(-1)!.content;
  assert.match(pedido, /LONGE DAQUI.*Tomé/);
  assert.doesNotMatch(pedido, /Tomé: Mineiro/);
  const saida = await handleFreeText(ctx, start(), "converso com o Tomé");
  assert.ok(saida.kind === "mestre" && !saida.result.events.some((e) => e.text.includes("Tomé ouve") || e.text.includes("Tomé balança")));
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

test("IA com defeito: tenta 2 vezes, depois responde o Mestre local", async () => {
  const provider = new StubProvider(["isso não é json", "nem isso"]);
  const out = await handleFreeText(ctx, start("entrada-mina"), "faço uma dança estranha para distrair o goblin", deps(provider));
  assert.equal(out.kind === "mestre" && out.origem, "local");
  assert.equal(provider.calls, 2);
});

test("degrau 2: a mesma ação no mesmo ponto reaproveita o cache (IA chamada 1 vez)", async () => {
  const provider = new StubProvider([JSON.stringify({ intencao: "x", teste: null, resultado: { narracao: "Marta conta tudo.", proxima: "ficar" } })]);
  const cache = new MemoryCache();
  const a = await handleFreeText(ctx, start(), "pergunto sobre a cantoria estranha", deps(provider, cache));
  const b = await handleFreeText(ctx, start(), "Pergunto sobre a cantoria ESTRANHA!", deps(provider, cache));
  assert.equal(provider.calls, 1);
  assert.equal(a.kind === "mestre" && a.origem, "ia");
  assert.equal(b.kind === "mestre" && b.origem, "cache");
});

test("sem limite: texto livre em todas as cenas, quantas vezes quiser, sem ser empurrado para fora", async () => {
  for (const [id, cena] of Object.entries(campaign.scenes)) {
    if (cena.combat || cena.ending) continue;
    let s = start(id);
    for (let i = 0; i < 25; i++) {
      const out = await handleFreeText(ctx, s, `olho as nuvens pela ${i}a vez`);
      assert.equal(out.kind === "mestre" && out.origem, "local", id);
      if (out.kind === "mestre") s = out.result.state;
    }
    assert.equal(s.sceneId, id);
    assert.ok(s.hero.xp <= 4, "o prêmio por improviso acaba nas primeiras");
    assert.ok(getView(ctx, s).freeTextAvailable && getView(ctx, s).options.length > 0);
  }
});

test("Mestre local: reconhece a ação, pede teste e conversa com quem está na cena", async () => {
  const falar = await handleFreeText(ctx, start("taverna"), "tento acalmar Marta com uma promessa");
  assert.ok(falar.kind === "mestre");
  assert.equal(falar.result.events.find((e) => e.dado)?.dado?.titulo, "Persuasão");
  assert.match(falar.result.events.find((e) => e.kind === "mestre")!.text, /Marta/);
  assert.notEqual(falar.result.state.relations.marta ?? 0, 0);
  const danca = await handleFreeText(ctx, start("taverna"), "danço uma valsa sozinho");
  assert.ok(danca.kind === "mestre" && !danca.result.events.some((e) => e.dado));
});

test("em luta, o que o jogador escreve vira a ação mais parecida", async () => {
  const luta = (seed: number) => {
    const hero = createHero(fantasiaClassica, { name: "Lia", classId: "ladino", raceId: "elfo" });
    hero.inventory.push("pocao-cura");
    return chooseOption(ctx, { ...newGame(ctx, hero, seed).state, sceneId: "entrada-mina" }, "atacar-sentinela").state;
  };
  const acao = async (texto: string) => { const out = await handleFreeText(ctx, luta(3), texto); assert.ok(out.kind === "combate"); assert.ok(out.result.events.some((e) => e.kind === "acao" && e.text === texto)); return out.acao; };
  assert.equal(await acao("chuto areia nos olhos dele e avanço"), "atacar");
  assert.equal(await acao("uso meu ataque furtivo pelas costas"), "hab:ataque-furtivo");
  assert.equal(await acao("fujo para dentro do mato"), "fugir");
  assert.equal(await acao("bebo a poção"), "pocao");
});

test("recusas: só texto vazio, longo demais ou aventura terminada", async () => {
  const p = new StubProvider(["{}"]);
  const motivo = async (s: GameState, t: string) => { const o = await handleFreeText(ctx, s, t, deps(p)); return o.kind === "recusado" && o.reason; };
  assert.equal(await motivo(start(), "a".repeat(401)), "texto_longo");
  assert.equal(await motivo(start(), "   "), "texto_vazio");
  assert.equal(await motivo({ ...start(), finished: { kind: "vitoria", title: "x" } }, "olho em volta"), "aventura_terminada");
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

test("o prompt diz o que o herói tem na mão", () => {
  const state = start();
  state.hero.aparencia = { pecas: { arma: Object.keys(fantasiaClassica.acervo!.armas).find((a) => !fantasiaClassica.acervo!.armas[a]!.duasMaos)!, escudo: Object.keys(fantasiaClassica.acervo!.escudos)[0]! } };
  const escudo = Object.values(fantasiaClassica.acervo!.escudos)[0]!.nome;
  assert.ok(buildPrompt(ctx, state, { dmNotes: "", returnTo: [] }, "olho em volta").user.includes(escudo));
});

test("OpenRouter: modelo ocupado passa a vez e descansa; sem ninguém, dá erro (e entra o Mestre local)", async () => {
  const original = globalThis.fetch;
  const pedidos: string[] = [];
  let livre = "b:free";
  globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
    const { model } = JSON.parse(init.body) as { model: string };
    pedidos.push(model);
    return model === livre
      ? new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }))
      : new Response("ocupado", { status: 429 });
  }) as unknown as typeof fetch;
  try {
    const p = new OpenRouterProvider("chave", ["a:free", "b:free"]);
    assert.equal(p.gratis, true);
    assert.equal(await p.complete({ system: "", user: "" }), "{}");
    await p.complete({ system: "", user: "" });
    assert.deepEqual(pedidos, ["a:free", "b:free", "b:free"]);
    livre = "";
    await assert.rejects(p.complete({ system: "", user: "" }));
    assert.equal(new OpenRouterProvider("chave", ["pago"]).gratis, false);
  } finally {
    globalThis.fetch = original;
  }
});

test("IA local: o jogo decide o teste, a IA só escreve; entra quando a da internet falha", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
    const { required } = (JSON.parse(init.body) as { response_format: { json_schema: { schema: { required: string[] } } } }).response_format.json_schema.schema;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(Object.fromEntries(required.map((c) => [c, `Texto de ${c}.`]))) } }] }));
  }) as unknown as typeof fetch;
  try {
    const caida: MestreProvider = { name: "caida", complete: () => Promise.reject(new Error("fora do ar")) };
    const saida = await handleFreeText(ctx, start(), "tento escutar a conversa dos homens no canto", deps(new FilaProvider([caida, new IaLocalProvider()])));
    assert.ok(saida.kind === "mestre" && saida.origem === "ia");
    const textos = saida.result.events.map((e) => e.text);
    assert.ok(textos.some((t) => t.includes("CD 12")));
    assert.ok(textos.some((t) => /^Texto de (sucesso|falha)\.$/.test(t)));
  } finally {
    globalThis.fetch = original;
  }
});
