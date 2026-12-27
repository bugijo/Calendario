import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { combatAction, combatActions, createHero, equipamento, fantasiaClassica, getView, montarCampanha, regrasDoCriador, roll, newGame, TIPOS_DE_DANO, validateCampaign, type Campaign, type CampanhaCrua, type GameContext, type GameState } from "../src/index.ts";
import { armadurasDeCampanha, campaigns } from "../../../content/index.ts";

const arte = new URL("../../../content/art/", import.meta.url);
const ids = (tipo: string) => readdirSync(new URL(`biblioteca/${tipo}/`, arte)).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)).sort();
const pecas = (tipo: string) => (JSON.parse(readFileSync(new URL("catalogo/catalogo.json", arte), "utf8")).pecas as { id: string; tipo: string }[]).filter((p) => p.tipo === tipo).map((p) => p.id).sort();
const acervo = fantasiaClassica.acervo!;

test("acervo: todo monstro, arma, escudo e armadura com desenho tem regra, e o contrário", () => {
  assert.deepEqual(Object.keys(acervo.monstros).sort(), ids("monstro"));
  assert.deepEqual(Object.keys(acervo.armas).sort(), pecas("arma"));
  assert.deepEqual(Object.keys(acervo.escudos).sort(), pecas("escudo"));
  assert.deepEqual(Object.values(acervo.itens).flatMap((i) => i.veste ?? []).sort(), [...armadurasDeCampanha].sort());
  const desenhos = new Set(ids("item"));
  for (const [id, item] of Object.entries(acervo.itens)) if (item.uso) assert.ok(desenhos.has(id), `item sem desenho: ${id}`);
  for (const id of desenhos) if (id.startsWith("pocao-")) assert.ok(acervo.itens[id]?.uso, `poção sem efeito: ${id}`);
});

test("acervo: quem sopra na arte sopra na regra, com o mesmo tipo", () => {
  const figuras = JSON.parse(readFileSync(new URL("animacoes/figuras.json", arte), "utf8")).monstro as Record<string, { sopro?: string }>;
  for (const [id, m] of Object.entries(acervo.monstros)) assert.equal(m.sopro?.tipo, figuras[id]?.sopro, id);
});

test("acervo: dados e tipos são válidos", () => {
  const rng = { seed: 1, calls: 0 };
  for (const m of Object.values(acervo.monstros)) {
    roll(rng, m.damage);
    for (const t of [m.tipoDano!, ...(m.fraco ?? []), ...(m.resiste ?? [])]) assert.ok(TIPOS_DE_DANO.includes(t), `${m.name}: ${t}`);
    assert.ok(!m.fraco?.some((t) => m.resiste?.includes(t)), `${m.name}: fraco e resistente ao mesmo tipo`);
  }
  for (const a of Object.values(acervo.armas)) { roll(rng, a.dano); assert.ok(TIPOS_DE_DANO.includes(a.tipo), a.nome); }
});

test("regras.json do criador está em dia (npm run regras)", () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL("catalogo/regras.json", arte), "utf8")), regrasDoCriador(fantasiaClassica));
});

/** Campanha com uma luta só, montada com fichas do acervo. */
function luta(inimigos: string[], itens: string[] = [], mao: Record<string, string | null> = { arma: "espada-longa", escudo: null }, classId = "guerreiro", extra: CampanhaCrua["items"] = {}, seed = 3) {
  const mina = campaigns["a-mina-silenciosa"]!;
  const crua = {
    ...mina, start: "luta",
    enemies: Object.fromEntries(inimigos.map((id) => [id, { base: id }])),
    items: { ...Object.fromEntries(itens.map((id) => [id, { base: id }])), ...extra },
    scenes: { luta: { text: "Luta", combat: { enemies: inimigos, onWin: { goto: "fim" }, onLose: { goto: "fim" } } }, fim: { text: "Fim", ending: { kind: "vitoria", title: "Fim" } } },
  } as unknown as CampanhaCrua;
  const campaign: Campaign = montarCampanha(crua, fantasiaClassica);
  const ctx: GameContext = { campaign, ruleset: fantasiaClassica };
  const hero = createHero(fantasiaClassica, { name: "Teste", classId, raceId: "humano", aparencia: { pecas: mao } });
  hero.inventory.push(...itens, ...Object.keys(extra));
  const state: GameState = newGame(ctx, hero, seed).state;
  return { ctx, state };
}

test("campanha usa ficha pronta, troca só o que quer, e id errado é recusado", () => {
  const { ctx } = luta(["orc"], ["pocao-forca"]);
  assert.deepEqual(validateCampaign(ctx.campaign, fantasiaClassica).errors, []);
  assert.equal(ctx.campaign.enemies.orc!.hp, acervo.monstros.orc!.hp);
  const crua = { ...ctx.campaign, enemies: { chefe: { base: "orc", name: "Urgh", hp: 40 } } } as CampanhaCrua;
  const { chefe } = montarCampanha(crua, fantasiaClassica).enemies;
  assert.deepEqual([chefe!.name, chefe!.hp, chefe!.damage], ["Urgh", 40, acervo.monstros.orc!.damage]);
  assert.throws(() => montarCampanha({ ...crua, enemies: { x: { base: "nao-existe" } } } as CampanhaCrua, fantasiaClassica), /não existe no acervo/);
});

test("arma, escudo e foco mudam o ataque e a Defesa", () => {
  const eq = (classId: string, arma: string | null, escudo: string | null = null) => {
    const { ctx, state } = luta(["orc"], [], { arma, escudo }, classId);
    return equipamento(ctx.campaign, fantasiaClassica, state.hero);
  };
  assert.equal(eq("guerreiro", "espada-longa", "escudo-heater").defesa, 16);
  assert.equal(eq("guerreiro", "espada-longa").defesa, 15);
  assert.equal(eq("guerreiro", "montante", "escudo-heater").defesa, 15, "duas mãos: o escudo não conta");
  assert.equal(eq("guerreiro", "espada-longa", "alaude").acerto, eq("guerreiro", "espada-longa").acerto, "instrumento só ajuda bardo");
  assert.deepEqual([eq("guerreiro", null).nome, eq("guerreiro", null).dano], ["Soco", "1d4"]);
  const [cajado, espada] = [eq("mago", "cajado-gelo"), eq("mago", "espada-longa")];
  assert.deepEqual([cajado.nome, cajado.dano, cajado.tipo, cajado.maisDano], ["Magia (gelo)", "1d10", "gelo", 1]);
  assert.deepEqual([espada.dano, espada.tipo, espada.maisDano], ["1d10", "fogo", 0]);
});

test("partida antiga, sem visual guardado, ataca com o golpe da classe", () => {
  const { ctx, state } = luta(["orc"]);
  delete state.hero.aparencia;
  const eq = equipamento(ctx.campaign, fantasiaClassica, state.hero);
  assert.deepEqual([eq.nome, eq.dano, eq.defesa], ["Golpe de espada", "1d8", state.hero.defense]);
});

test("arma especial só dá bônus para quem tem o item", () => {
  const { ctx, state } = luta(["orc"], [], { arma: "espada-fogo" }, "guerreiro", { lamina: { name: "Lâmina", description: "", arma: "espada-fogo", bonus: 2 } });
  const com = equipamento(ctx.campaign, fantasiaClassica, state.hero);
  const sem = equipamento(ctx.campaign, fantasiaClassica, { ...state.hero, inventory: [] });
  assert.deepEqual([com.acerto - sem.acerto, com.maisDano - sem.maisDano], [2, 2]);
});

test("fraqueza dá uma vez e meia, resistência dá metade", () => {
  const jogar = (inimigo: string) => {
    const { ctx, state } = luta([inimigo], ["fogo-alquimico"]);
    return combatAction(ctx, state, "item:fogo-alquimico").events.find((e) => e.lance?.tipo === "golpe" && e.lance.de === "heroi")!;
  };
  const dano = (id: string) => { const { lance } = jogar(id); return lance?.tipo === "golpe" ? lance.dano : 0; };
  const cheio = dano("orc");
  assert.equal(dano("zumbi"), Math.ceil(cheio * 1.5));
  assert.equal(dano("elemental-fogo"), Math.max(1, Math.floor(cheio / 2)));
  assert.match(jogar("zumbi").text, /Ponto fraco/);
});

test("poções: gasta o item, vale pelas rodadas certas e avisa quando acaba", () => {
  const { ctx, state } = luta(["tita-ancestral"], ["pocao-velocidade", "pocao-resistencia"]);
  state.hero.hp = state.hero.maxHp = 999;
  let r = combatAction(ctx, state, "item:pocao-velocidade");
  assert.deepEqual(r.state.hero.inventory, ["pocao-resistencia"]);
  assert.deepEqual(getView(ctx, r.state).combat!.efeitos, ["Poção de velocidade (3 rodadas)"]);
  const golpes = [];
  for (let i = 0; i < 4; i++) {
    r = combatAction(ctx, r.state, "atacar");
    golpes.push(r.events.filter((e) => e.lance?.tipo === "golpe" && e.lance.de === "heroi").length);
  }
  assert.deepEqual(golpes, [2, 2, 2, 1]);
  assert.ok(!combatActions(ctx, r.state).includes("item:pocao-velocidade"));
  assert.throws(() => combatAction(ctx, r.state, "item:pocao-velocidade"), /inválida/);
});

test("poção de mana só aparece para quem usa magia; poção de respirar anula um sopro", () => {
  assert.ok(!combatActions(...Object.values(luta(["orc"], ["pocao-mana"])) as [GameContext, GameState]).includes("item:pocao-mana"));
  assert.ok(combatActions(...Object.values(luta(["orc"], ["pocao-mana"], { arma: "varinha" }, "mago")) as [GameContext, GameState]).includes("item:pocao-mana"));
  const { ctx, state } = luta(["filhote-dragao"], ["pocao-respirar"]);
  state.hero.hp = state.hero.maxHp = 999;
  state.combat!.enemies[0]!.hp = 999;
  const r1 = combatAction(ctx, state, "item:pocao-respirar"); // rodada 1: enche o peito
  const r2 = combatAction(ctx, r1.state, "atacar");
  const sopro = r2.events.find((e) => e.lance?.tipo === "golpe" && e.lance.sopro)!;
  assert.match(sopro.text, /não faz nada/);
  assert.equal(r2.state.hero.hp, r1.state.hero.hp);
  assert.deepEqual(r2.state.combat!.efeitos, []);
});
