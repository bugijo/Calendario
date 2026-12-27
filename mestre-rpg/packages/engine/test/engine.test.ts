import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chooseOption,
  combatAction,
  createHero,
  fantasiaClassica,
  getView,
  newGame,
  roll,
  skillBonus,
  validateCampaign,
  type Campaign,
  type GameContext,
  type GameState,
} from "../src/index.ts";
import { campaigns } from "../../../content/index.ts";

const campaign = campaigns["a-mina-silenciosa"]!;
const ctx: GameContext = { campaign, ruleset: fantasiaClassica };
const hero = (classId = "guerreiro", raceId = "humano") =>
  createHero(fantasiaClassica, { name: "Teste", classId, raceId, unlocks: ["classe:bardo", "classe:paladino", "classe:bruxo", "classe:patrulheiro"] });

test("dados com semente são reproduzíveis e respeitam limites", () => {
  const a = { seed: 42, calls: 0 };
  const b = { seed: 42, calls: 0 };
  const ra = Array.from({ length: 200 }, () => roll(a, "1d20").total);
  const rb = Array.from({ length: 200 }, () => roll(b, "1d20").total);
  assert.deepEqual(ra, rb);
  assert.ok(ra.every((n) => n >= 1 && n <= 20));
  assert.ok(new Set(ra).size === 20, "todas as faces aparecem em 200 rolagens");
  assert.equal(roll({ seed: 1, calls: 0 }, "2d6+3").rolls.length, 2);
  assert.throws(() => roll(a, "abc"));
});

test("criação de herói: atributos, perícias e bloqueio premium", () => {
  const h = hero("guerreiro", "anao");
  assert.equal(h.attributes.FOR, 16); // 15 + 1 (anão)
  assert.equal(h.attributes.CON, 16); // 14 + 2
  assert.ok(h.skills.includes("historia"), "perícia racial do anão");
  assert.equal(skillBonus(fantasiaClassica, h, "atletismo"), 3 + 2);
  assert.throws(() => createHero(fantasiaClassica, { name: "X", classId: "bruxo", raceId: "humano" }), /desbloqueada/);
  assert.throws(() => createHero(fantasiaClassica, { name: "X", classId: "guerreiro", raceId: "tiefling" }), /desbloqueada/);
  assert.throws(() => createHero(fantasiaClassica, { name: "  ", classId: "guerreiro", raceId: "humano" }));
});

test("a campanha de exemplo passa no validador", () => {
  const r = validateCampaign(campaign, fantasiaClassica);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.stats.endings, 7);
});

test("o validador pega erros que virariam bug", () => {
  const broken: Campaign = {
    ...structuredClone(campaign),
    scenes: {
      taverna: {
        text: "x",
        options: [
          { id: "a", label: "a", requires: { flag: "nunca" }, outcome: { goto: "nao-existe" } },
          { id: "b", label: "b", check: { skill: "voar", dc: 12, success: { goto: "taverna" }, failure: { goto: "taverna" } } },
        ],
      },
    },
  };
  const r = validateCampaign(broken, fantasiaClassica);
  const all = r.errors.join("\n");
  assert.match(all, /cena inexistente "nao-existe"/);
  assert.match(all, /perícia desconhecida "voar"/);
  assert.match(all, /sem nenhum final/);
  assert.match(all, /caminho até nenhum final/);
});

test("opções: vitrine premium com cadeado, opções escondidas, estado imutável", () => {
  const { state } = newGame(ctx, hero("guerreiro"), 1);
  const view = getView(ctx, state);
  const bless = view.options.find((o) => o.id === "abencoar")!;
  assert.equal(bless.locked, true);
  assert.match(bless.lockReason!, /Clérigo ou Paladino/);
  assert.throws(() => chooseOption(ctx, state, "abencoar"), /bloqueada/);

  const before = JSON.stringify(state);
  const r = chooseOption(ctx, state, "aceitar");
  assert.equal(JSON.stringify(state), before, "o estado original não muda");
  assert.equal(r.state.sceneId, "vila");
  assert.equal(r.state.agreements[0]!.id, "trazer-tome");
  assert.equal(r.state.relations.marta, 15);

  // Mapa é opção escondida (hideIfLocked) até ter o item.
  const atMine = { ...r.state, sceneId: "entrada-mina" } as GameState;
  assert.ok(!getView(ctx, atMine).options.some((o) => o.id === "ventilacao"));
  const withMap = structuredClone(atMine);
  withMap.hero.inventory.push("mapa-mina");
  assert.ok(getView(ctx, withMap).options.some((o) => o.id === "ventilacao"));
});

test("teste de perícia escolhe sucesso ou falha conforme o dado", () => {
  const outcomes = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    const { state } = newGame(ctx, hero(), seed);
    outcomes.add(chooseOption(ctx, state, "cobrar").state.hero.gold > 10 ? "sucesso" : "falha");
  }
  assert.deepEqual([...outcomes].sort(), ["falha", "sucesso"]);
});

test("combate sempre termina; derrota continua a história (não é game over)", () => {
  for (let seed = 1; seed <= 40; seed++) {
    let { state } = newGame(ctx, hero("mago", "halfling"), seed);
    state = { ...state, sceneId: "santuario" };
    state = chooseOption(ctx, state, "lutar").state;
    let guard = 0;
    while (state.combat && guard++ < 100) state = combatAction(ctx, state, "atacar").state;
    assert.ok(!state.combat, "combate terminou");
    assert.ok(state.hero.hp >= 1);
    assert.ok(["cristal-escuro", "final-sombrio"].includes(state.sceneId));
  }
});

test("cada golpe do combate vem também em dados (lance), batendo com a vida real", () => {
  for (let seed = 1; seed <= 20; seed++) {
    let { state } = newGame(ctx, hero("guerreiro", "humano"), seed);
    state = chooseOption(ctx, { ...state, sceneId: "santuario" }, "lutar").state;
    while (state.combat) {
      const antes = { heroi: state.hero.hp, inimigos: state.combat.enemies.map((e) => e.hp) };
      const r = combatAction(ctx, state, "atacar");
      const lances = r.events.flatMap((e) => e.lance ?? []);
      assert.equal(lances[0]?.tipo, "golpe");
      for (const l of lances) {
        if (l.tipo !== "golpe") continue;
        const vida = l.em === "heroi" ? antes.heroi : antes.inimigos[l.em]!;
        assert.equal(l.hp, Math.max(0, vida - l.dano));
        assert.equal(l.acertou, l.dano > 0);
        if (l.em === "heroi") antes.heroi = l.hp;
        else antes.inimigos[l.em] = l.hp;
      }
      state = r.state;
    }
  }
});

test("ESTRESSE: 400 partidas aleatórias, todas as classes e raças, nunca travam", () => {
  const classes = fantasiaClassica.classes.map((c) => c.id);
  const races = fantasiaClassica.races.filter((r) => r.tier === "free").map((r) => r.id);
  const endings = new Map<string, number>();
  for (let i = 0; i < 400; i++) {
    const h = createHero(fantasiaClassica, {
      name: "Fuzz",
      classId: classes[i % classes.length]!,
      raceId: races[i % races.length]!,
      unlocks: classes.map((c) => `classe:${c}`),
    });
    let { state } = newGame(ctx, h, 1000 + i);
    let pick = (i * 7919) >>> 0;
    let turns = 0;
    while (!state.finished) {
      assert.ok(++turns < 3000, `partida ${i} não terminou (cena ${state.sceneId})`);
      const view = getView(ctx, state);
      if (view.combat) {
        const actions = view.combat.actions;
        state = combatAction(ctx, state, actions[pick++ % actions.length]!).state;
        continue;
      }
      const open = view.options.filter((o) => !o.locked);
      assert.ok(open.length > 0, `sem opção livre na cena ${state.sceneId}`);
      // Bits altos: os baixos deste gerador só alternam par e ímpar e deixariam opções sem sortear.
      pick = (Math.imul(pick, 1103515245) + 12345) >>> 0;
      state = chooseOption(ctx, state, open[(pick >>> 16) % open.length]!.id).state;
    }
    endings.set(state.finished.title, (endings.get(state.finished.title) ?? 0) + 1);
    assert.ok(JSON.parse(JSON.stringify(state)), "estado continua serializável");
  }
  assert.ok(endings.size >= 6, `quase todos os finais alcançados: ${[...endings.keys()].join(", ")}`);
});

test("armadura de campanha soma na Defesa só quando está no inventário e vestida", () => {
  const nova = (roupa: string) =>
    newGame(ctx, createHero(fantasiaClassica, { name: "Lia", classId: "ladino", raceId: "elfo", aparencia: { pecas: { roupa } } }), 7).state;
  const semItem = nova("armadura-couro-batido");
  const base = semItem.hero.defense;
  assert.equal(getView(ctx, semItem).defense, base);
  semItem.hero.inventory.push("couro-batido");
  assert.equal(getView(ctx, semItem).defense, base + 1);
  const comOutraRoupa = nova("roupa-ladino");
  comOutraRoupa.hero.inventory.push("couro-batido");
  assert.equal(getView(ctx, comOutraRoupa).defense, base);
});

test("sopro: avisa numa rodada, sopra na seguinte e o teste de Acrobacia corta o dano pela metade", () => {
  const campanha = structuredClone(ctx.campaign);
  campanha.enemies["rastejante"] = { name: "Dragão", hp: 300, defense: 12, attackBonus: -20, damage: "1d4", sopro: { tipo: "fogo", dano: "1d2+7", cd: 12 } };
  assert.deepEqual(validateCampaign(campanha, fantasiaClassica).errors, []);
  const comDragao = { ...ctx, campaign: campanha };
  const danos = new Set<number>();
  for (let seed = 1; seed <= 30; seed++) {
    let { state } = newGame(comDragao, { ...hero("guerreiro", "humano"), hp: 500, maxHp: 500 }, seed);
    state = chooseOption(comDragao, { ...state, sceneId: "santuario" }, "lutar").state;
    // Dragão mais rápido que o herói abre a luta enchendo o peito.
    let avisado = !!state.combat!.espera;
    if (avisado) {
      const r = combatAction(comDragao, state, "iniciar");
      assert.ok(r.events.some((e) => e.lance?.tipo === "folego"));
      state = r.state;
    }
    const abriu = avisado;
    for (let rodada = 1; rodada <= 12 && state.combat; rodada++) {
      const r = combatAction(comDragao, state, "atacar");
      const lances = r.events.flatMap((e) => e.lance ?? []);
      const sopros = lances.filter((l) => l.tipo === "golpe" && l.sopro);
      assert.equal(sopros.length, avisado ? 1 : 0, "só sopra depois do aviso");
      for (const l of sopros) if (l.tipo === "golpe") danos.add(l.dano);
      avisado = lances.some((l) => l.tipo === "folego");
      if (rodada === 1 && !abriu) assert.ok(avisado, "a primeira rodada sempre avisa");
      assert.ok(!(avisado && sopros.length), "não enche o peito na mesma rodada em que sopra");
      state = r.state;
    }
  }
  assert.deepEqual([...danos].sort((a, b) => a - b), [4, 8, 9]);
  campanha.enemies["rastejante"]!.sopro = { tipo: "lava" as never, dano: "muito", cd: 40 };
  assert.equal(validateCampaign(campanha, fantasiaClassica).errors.length, 3);
});

/** Segue um roteiro de opções, lutando quando precisa; tenta sementes até os testes de perícia darem certo. */
function seguir(roteiro: string[], classId = "paladino"): GameState {
  for (let seed = 1; seed < 6000; seed++) {
    let { state } = newGame(ctx, hero(classId), seed);
    const falta = [...roteiro];
    try {
      while (falta.length) {
        if (state.combat) throw new Error("caiu em luta");
        state = chooseOption(ctx, state, falta.shift()!).state;
        for (let i = 0; falta[0] === "LUTA" && state.combat && i < 60; i++) state = combatAction(ctx, state, "atacar").state;
        if (falta[0] === "LUTA") falta.shift();
      }
      if (state.finished) return state;
    } catch { /* um teste falhou nesta semente: a opção seguinte não existe na cena em que caiu */ }
  }
  throw new Error(`roteiro impossível: ${roteiro.join(" > ")}`);
}

test("a Mina: cada final tem um caminho, e o final lembra do que o herói fez", () => {
  const ateOLago = ["aceitar", "menina", "prometer", "bater-capataz", "pressionar", "levar", "ir-mina", "subornar"];
  const paz = seguir([...ateOLago, "esquerda", "propor-acordo", "preparar", "direita", "apitar", "conversar", "teias", "lutar", "LUTA", "mandar", "cripta", "porta", "senha", "encaixar", "partir", "vila"]);
  assert.equal(paz.sceneId, "final-paz");
  const v = getView(ctx, paz);
  assert.match(v.text, /Chico ergue Lia no colo/);
  assert.match(v.text, /Osório sobe numa mesa/);
  assert.doesNotMatch(v.text, /Osório deixou a vila/);
  assert.deepEqual(v.ending!.resumo.promessas.map((p) => p.situacao), ["cumprida", "cumprida", "cumprida"]);
  assert.equal(v.ending!.resumo.totalDeFinais, 7);
  assert.ok(v.ending!.resumo.opinioes.includes("Lia daria a vida por você."));
  assert.ok(Number(v.ending!.resumo.numeros.find(([n]) => n === "Lutas vencidas")![1]) >= 1);

  assert.equal(seguir([...ateOLago, "direita", "apitar", "cripta", "porta", "lutar", "LUTA", "encaixar", "partir", "vila"]).sceneId, "final-so-um");
  assert.equal(seguir([...ateOLago, "direita", "apitar", "cripta", "porta", "lutar", "LUTA", "encaixar", "partir", "mineiros", "soltar", "vila"]).sceneId, "final-paz");
  assert.equal(seguir([...ateOLago, "direita", "apitar", "cripta", "porta", "lutar", "LUTA", "encaixar", "roubar", "correr", "vila"]).sceneId, "final-ganancia");
  assert.equal(seguir([...ateOLago, "esquerda", "negociar", "descer-tome", "direita", "apitar", "cripta", "porta", "lutar", "LUTA", "puxar-tome", "correr", "vila"]).sceneId, "final-fuga");
  assert.equal(seguir([...ateOLago, "esquerda", "negociar", "descer-tome", "direita", "apitar", "cripta", "porta", "lutar", "LUTA", "lutar", "LUTA", "acender", "vila"]).sceneId, "final-heroico");
  assert.equal(seguir([...ateOLago, "esquerda", "negociar", "voltar"]).sceneId, "final-incompleto");
});

test("a Mina: a lasca vira arma ou conserta o cristal, nunca os dois", () => {
  const s = newGame(ctx, hero("guerreiro"), 3).state;
  s.hero.inventory.push("cristal-azul");
  const feito = chooseOption(ctx, chooseOption(ctx, { ...s, sceneId: "forja-ana" }, "cristal").state, "martelo").state;
  assert.deepEqual(feito.hero.inventory, ["martelo-cristal"]);
  assert.ok(!getView(ctx, { ...feito, sceneId: "santuario" }).options.some((o) => o.id === "encaixar"));
  assert.ok(!getView(ctx, feito).options.some((o) => o.id === "forja"), "Borin forja uma vez só");
  feito.hero.aparencia = { pecas: { arma: "martelo-trovao" } };
  const comum = structuredClone(feito);
  comum.hero.inventory = [];
  assert.equal(getView(ctx, feito).ataque.acerto, getView(ctx, comum).ataque.acerto + 2);
});
