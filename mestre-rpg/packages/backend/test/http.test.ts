import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryCache, MockProvider } from "../../engine/src/index.ts";
import { createBackend } from "../src/service.ts";
import { MemoryAiUsage, MemorySaveStore } from "../src/memoria.ts";
import { criarServidor } from "../src/http.ts";

async function subir() {
  const backend = createBackend({
    saves: new MemorySaveStore(),
    cache: new MemoryCache(),
    usage: new MemoryAiUsage(),
    provider: new MockProvider(),
    config: { dailyAiBudgetCents: 1000, costPerCallCents: 10 },
  });
  const server = criarServidor(backend);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { base, close: () => new Promise<void>((r) => server.close(() => r())) };
}

const pedir = (base: string, metodo: string, rota: string, user: string | null, corpo?: unknown) =>
  fetch(base + rota, {
    method: metodo,
    headers: { "content-type": "application/json", ...(user ? { "x-user-id": user } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });

test("HTTP: sem identificação é 401; rota inexistente é 404", async () => {
  const s = await subir();
  try {
    assert.equal((await pedir(s.base, "GET", "/api/partidas/a-mina-silenciosa", null)).status, 401);
    assert.equal((await pedir(s.base, "GET", "/api/nada", "usuario1")).status, 404);
  } finally {
    await s.close();
  }
});

test("HTTP: criar, jogar, conflito de versão e texto livre", async () => {
  const s = await subir();
  try {
    const c = await pedir(s.base, "POST", "/api/partidas", "usuario1", { campaignId: "a-mina-silenciosa", name: "Lia", classId: "ladino", raceId: "elfo", seed: 7 });
    assert.equal(c.status, 201);
    const partida = (await c.json()) as { version: number; view: { options: { id: string; locked: boolean }[] } };
    assert.equal(partida.version, 1);

    const opcao = partida.view.options.find((o) => !o.locked)!.id;
    const ok = await pedir(s.base, "POST", "/api/partidas/a-mina-silenciosa/escolha", "usuario1", { optionId: opcao, version: 1 });
    assert.equal(ok.status, 200);

    const velha = await pedir(s.base, "POST", "/api/partidas/a-mina-silenciosa/escolha", "usuario1", { optionId: opcao, version: 1 });
    assert.equal(velha.status, 409);
    assert.equal(((await velha.json()) as { versaoAtual: number }).versaoAtual, 2);

    const longo = await pedir(s.base, "POST", "/api/partidas/a-mina-silenciosa/texto-livre", "usuario1", { texto: "x".repeat(401), version: 2 });
    assert.equal(longo.status, 400);

    const livre = await pedir(s.base, "POST", "/api/partidas/a-mina-silenciosa/texto-livre", "usuario1", { texto: "canto uma canção antiga", version: 2 });
    assert.equal(((await livre.json()) as { kind: string }).kind, "mestre");
  } finally {
    await s.close();
  }
});

test("HTTP: corpo inválido é 400 e partida de outro usuário é 404", async () => {
  const s = await subir();
  try {
    const bad = await fetch(s.base + "/api/partidas", { method: "POST", headers: { "x-user-id": "usuario1" }, body: "{nao-json" });
    assert.equal(bad.status, 400);
    assert.equal((await pedir(s.base, "GET", "/api/partidas/a-mina-silenciosa", "usuario2")).status, 404);
  } finally {
    await s.close();
  }
});

test("HTTP: corpo JSON que não é objeto vira 400, não 500", async () => {
  const s = await subir();
  try {
    const r = await fetch(s.base + "/api/partidas", { method: "POST", headers: { "x-user-id": "usuario1" }, body: "null" });
    assert.equal(r.status, 400);
  } finally {
    await s.close();
  }
});

test("HTTP: resposta nunca traz o gerador de dados (rng)", async () => {
  const s = await subir();
  try {
    const c = await pedir(s.base, "POST", "/api/partidas", "usuario1", { campaignId: "a-mina-silenciosa", name: "Lia", classId: "ladino", raceId: "elfo", seed: 1 });
    const texto = await c.text();
    assert.equal(c.status, 201);
    assert.ok(!texto.includes('"rng"'), "rng não pode sair na resposta");
  } finally {
    await s.close();
  }
});

test("HTTP: /api/saude responde sem identificação", async () => {
  const s = await subir();
  try {
    const r = await fetch(s.base + "/api/saude");
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  } finally {
    await s.close();
  }
});

test("HTTP: aparência do criador fica na partida; formato estranho é 400", async () => {
  const s = await subir();
  try {
    const novo = { campaignId: "a-mina-silenciosa", name: "Lia", classId: "ladino", raceId: "elfo" };
    const aparencia = { especie: "elfo", altura: 1.02, orelhas: true, pecas: { arma: "adaga", escudo: null } };
    for (const ruim of ["texto", [1], { a: { b: { c: 1 } } }, { a: "x".repeat(61) }, { "<b>": 1 }]) {
      assert.equal((await pedir(s.base, "POST", "/api/partidas", "usuario1", { ...novo, aparencia: ruim })).status, 400);
    }
    assert.equal((await pedir(s.base, "POST", "/api/partidas", "usuario1", { ...novo, aparencia })).status, 201);
    const lida = (await (await pedir(s.base, "GET", "/api/partidas/a-mina-silenciosa", "usuario1")).json()) as { state: { hero: { aparencia: unknown } } };
    assert.deepEqual(lida.state.hero.aparencia, aparencia);
  } finally {
    await s.close();
  }
});

test("HTTP: combate anda até acabar e recusa ação fora de hora", async () => {
  const s = await subir();
  const rota = "/api/partidas/a-mina-silenciosa";
  type Partida = { version: number; view: { sceneId: string; combat?: { actions: string[] } } };
  try {
    let p = (await (await pedir(s.base, "POST", "/api/partidas", "usuario1", { campaignId: "a-mina-silenciosa", name: "Lia", classId: "guerreiro", raceId: "anao" })).json()) as Partida;
    assert.equal((await pedir(s.base, "POST", rota + "/combate", "usuario1", { acao: "atacar", version: p.version })).status, 400);
    for (const optionId of ["aceitar", "ir-mina", "atacar-sentinela"]) {
      const r = await pedir(s.base, "POST", rota + "/escolha", "usuario1", { optionId, version: p.version });
      assert.equal(r.status, 200, optionId);
      p = (await r.json()) as Partida;
    }
    assert.ok(p.view.combat?.actions.includes("atacar"));
    assert.equal((await pedir(s.base, "POST", rota + "/combate", "usuario1", { acao: "atacar", version: 1 })).status, 409);
    assert.equal((await pedir(s.base, "POST", rota + "/combate", "usuario1", { acao: "voar", version: p.version })).status, 400);
    for (let i = 0; p.view.combat && i < 200; i++) {
      p = (await (await pedir(s.base, "POST", rota + "/combate", "usuario1", { acao: "atacar", version: p.version })).json()) as Partida;
    }
    assert.ok(["tunel", "capturado"].includes(p.view.sceneId), p.view.sceneId);
  } finally {
    await s.close();
  }
});

test("HTTP: troca de roupa só com o que é do herói, e sem mexer no corpo", async () => {
  const s = await subir();
  const rota = "/api/partidas/a-mina-silenciosa";
  type Partida = { version: number; state: { hero: { gold: number; aparencia: Record<string, unknown> } }; view: { defense: number } };
  const mandar = (caminho: string, corpo: unknown) => pedir(s.base, "POST", rota + caminho, "usuario1", corpo);
  try {
    const novo = { campaignId: "a-mina-silenciosa", name: "Lia", classId: "guerreiro", raceId: "anao" };
    const visual = (roupa: string) => ({ especie: "anao", altura: 0.7, pecas: { roupa, cabelo: "c1", arma: "a1" }, cores: { cabelo: "#111111" } });
    assert.equal((await pedir(s.base, "POST", "/api/partidas", "usuario1", { ...novo, aparencia: visual("arm-dragao-azul") })).status, 400, "não começa com armadura de campanha");
    let p = (await (await pedir(s.base, "POST", "/api/partidas", "usuario1", { ...novo, aparencia: visual("roupa-guerreiro") })).json()) as Partida;
    const defesa = p.view.defense;
    assert.equal((await mandar("/roupa", { aparencia: visual("armadura-couro-batido"), version: p.version })).status, 400, "ainda não comprou");
    assert.equal((await mandar("/roupa", { version: p.version })).status, 400);
    assert.equal((await mandar("/roupa", { aparencia: visual("roupa-guerreiro"), version: 99 })).status, 409);

    const mexido = { ...visual("roupa-anao"), especie: "elfo", altura: 1.1, pecas: { roupa: "roupa-anao", cabelo: "c2", arma: null }, cores: { roupa: "#222222", cabelo: "#999999" } };
    p = (await (await mandar("/roupa", { aparencia: mexido, version: p.version })).json()) as Partida;
    assert.deepEqual(p.state.hero.aparencia, { especie: "anao", altura: 0.7, pecas: { roupa: "roupa-anao", cabelo: "c1", arma: null }, cores: { roupa: "#222222", cabelo: "#111111" } });
    assert.equal(p.view.defense, defesa);
  } finally {
    await s.close();
  }
});
