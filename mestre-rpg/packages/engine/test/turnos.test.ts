import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEffect, chooseOption, combatAction, createHero, fantasiaClassica, getView, newGame, subirNivel, type GameContext, type GameState, type LogEntry } from "../src/index.ts";
import { campaigns } from "../../../content/index.ts";

const ctx: GameContext = { campaign: campaigns["a-mina-silenciosa"]!, ruleset: fantasiaClassica };
const unlocks = fantasiaClassica.classes.map((c) => `classe:${c.id}`);
const novo = (classId: string, seed = 1) => newGame(ctx, createHero(fantasiaClassica, { name: "Teste", classId, raceId: "humano", unlocks }), seed).state;
/** Luta contra dois ratos (ou outra cena de luta do depósito em diante). */
function luta(classId: string, seed: number, cena = "santuario", opcao = "lutar"): GameState {
  return chooseOption(ctx, { ...novo(classId, seed), sceneId: cena }, opcao).state;
}
const golpesDe = (events: LogEntry[]) => events.flatMap((e) => (e.lance?.tipo === "golpe" ? [e.lance.de] : []));

test("iniciativa: quem é mais rápido age antes do herói, uma vez só", () => {
  let antes = 0, depois = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = luta("guerreiro", seed);
    const { ordem } = s.combat!;
    assert.deepEqual(ordem!.map((o) => o.valor), ordem!.map((o) => o.valor).sort((a, b) => b - a));
    if (ordem![0]!.quem === "heroi") {
      depois++;
      assert.ok(!getView(ctx, s).combat!.actions.includes("iniciar"));
      assert.equal(golpesDe(combatAction(ctx, s, "atacar").events)[0], "heroi");
      continue;
    }
    antes++;
    assert.ok(getView(ctx, s).combat!.espera);
    const r = combatAction(ctx, s, "iniciar");
    assert.deepEqual(golpesDe(r.events), [0]);
    assert.equal(r.state.turn, s.turn, "abrir a luta não é uma jogada");
    assert.throws(() => combatAction(ctx, r.state, "iniciar"), /inválida/);
    assert.deepEqual(golpesDe(combatAction(ctx, r.state, "atacar").events), ["heroi", 0]);
  }
  assert.ok(antes > 10 && depois > 10, `${antes} x ${depois}`);
});

test("partida antiga no meio da luta: sem ordem nem habilidades guardadas, continua como era", () => {
  const s = luta("mago", 5);
  delete s.combat!.ordem;
  delete s.combat!.espera;
  delete s.hero.habilidades;
  assert.deepEqual(golpesDe(combatAction(ctx, s, "atacar").events), ["heroi", 0]);
  assert.deepEqual(getView(ctx, s).habilidades.map((h) => h.id), ["misseis-magicos"]);
});

test("toda classe começa com uma habilidade e tem o que escolher até o último nível", () => {
  for (const { id } of fantasiaClassica.classes) {
    let s = novo(id);
    assert.equal(s.hero.habilidades!.length, 1, id);
    applyEffect(ctx, s, { type: "xp", amount: 9999 }, []);
    while (s.hero.pontos) {
      const { atributos, habilidades } = getView(ctx, s).nivel!;
      s = subirNivel(ctx, s, { atributo: atributos.find((a) => a.depois > a.antes)!.id, habilidade: habilidades[0]?.id }).state;
    }
    assert.ok(s.hero.habilidades!.length >= 4, `${id}: ${s.hero.habilidades}`);
  }
});

test("toda habilidade funciona na luta, gasta o uso e volta na luta seguinte", () => {
  for (const [id, h] of Object.entries(fantasiaClassica.habilidades!)) {
    let s = luta(h.classes[0]!, 11);
    s.hero.habilidades = [id];
    s.hero.maxHp = 500;
    s.hero.hp = 300;
    s.combat!.enemies[0]!.hp = 900;
    for (let i = 0; i < h.usos; i++) {
      const r = combatAction(ctx, s, `hab:${id}`);
      const { golpe } = h, meus = r.events.filter((e) => e.lance?.tipo === "golpe" && e.lance.de === "heroi");
      if (golpe) assert.equal(meus.length, golpe.vezes ?? 1, id);
      if (h.dano) assert.ok(meus.length === 1 && !meus[0]!.dado, `${id} não rola para acertar`);
      if (h.cura) assert.ok(r.events.some((e) => e.lance?.tipo === "cura" && e.lance.quanto > 0), id);
      if (h.efeito) assert.ok(getView(ctx, r.state).combat!.efeitos.some((e) => e.startsWith(h.nome)), id);
      s = r.state;
    }
    assert.throws(() => combatAction(ctx, s, `hab:${id}`), /inválida/, `${id} acabou`);
  }
});

test("dá para escolher o alvo, e a vitória traz o resumo da luta", () => {
  for (let seed = 1; seed <= 20; seed++) {
    let s = { ...novo("guerreiro", seed), sceneId: "acampamento" };
    s.hero.hp = s.hero.maxHp = 400;
    s = chooseOption(ctx, s, "atacar-grakk").state;
    const r = combatAction(ctx, s, "atacar", { alvo: 1 });
    assert.equal(r.events.flatMap((e) => (e.lance?.tipo === "golpe" && e.lance.de === "heroi" ? [e.lance.em] : []))[0], 1);
    let fim = r;
    while (fim.state.combat) fim = combatAction(ctx, fim.state, "atacar");
    const { luta } = fim.events.find((e) => e.luta)!;
    assert.equal(luta!.inimigos.length, 2);
    assert.equal(luta!.causado, 22, "7 do goblin e 15 de Grakk");
    assert.ok(luta!.sofrido >= 0);
    assert.ok(luta!.ganhos.some((g) => /XP/.test(g)));
  }
});

test("subir de nível: avisa, guarda a escolha e aplica no herói", () => {
  const s = novo("ladino");
  const events: LogEntry[] = [];
  applyEffect(ctx, s, { type: "xp", amount: 40 }, events);
  assert.deepEqual([s.hero.level, s.hero.pontos], [2, 1]);
  const { atributos, habilidades } = getView(ctx, s).nivel!;
  assert.equal(atributos.length, 6);
  assert.ok(!habilidades.some((h) => h.id === "ataque-furtivo"), "não repete a que já tem");
  assert.throws(() => subirNivel(ctx, s, { atributo: "XYZ", habilidade: habilidades[0]!.id }));
  assert.throws(() => subirNivel(ctx, s, { atributo: "DES" }), /habilidade/);
  assert.throws(() => subirNivel(ctx, s, { atributo: "DES", habilidade: "bola-de-fogo" }), /habilidade/);
  const r = subirNivel(ctx, s, { atributo: "DES", habilidade: habilidades[0]!.id }).state.hero;
  assert.deepEqual([r.attributes.DES, r.defense, r.pontos], [s.hero.attributes.DES! + 2, s.hero.defense + 1, 0]);
  const con = subirNivel(ctx, s, { atributo: "CON", habilidade: habilidades[0]!.id }).state.hero;
  assert.equal(con.maxHp, s.hero.maxHp + 2, "+1 por nível");
  assert.equal(getView(ctx, { ...s, hero: r }).nivel, undefined);
  assert.throws(() => subirNivel(ctx, { ...s, hero: r }, { atributo: "DES", habilidade: habilidades[1]!.id }), /Não há nível/);
});

test("todo teste e todo golpe do herói trazem o dado para a tela", () => {
  const r = chooseOption(ctx, novo("guerreiro", 9), "cobrar");
  const { dado } = r.events.find((e) => e.kind === "rolagem")!;
  assert.equal(dado!.total, dado!.d20 + dado!.bonus);
  assert.equal(dado!.ok, dado!.d20 === 20 || (dado!.d20 !== 1 && dado!.total >= dado!.alvo));
});
