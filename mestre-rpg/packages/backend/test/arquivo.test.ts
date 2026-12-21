import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHero, fantasiaClassica, newGame, type GameState } from "../../engine/src/index.ts";
import { campaigns } from "../../../content/index.ts";
import { FileSaveStore } from "../src/arquivo.ts";
import { ConflictError } from "../src/store.ts";

const CAMPANHA = "a-mina-silenciosa";

function estadoInicial(): GameState {
  const ctx = { campaign: campaigns[CAMPANHA]!, ruleset: fantasiaClassica };
  const hero = createHero(fantasiaClassica, { name: "Teste", classId: "guerreiro", raceId: "elfo" });
  return newGame(ctx, hero, 42).state;
}

function pastaTemporaria() {
  return mkdtempSync(join(tmpdir(), "mestre-rpg-teste-"));
}

test("grava e lê a partida do disco com versão 1", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    const estado = estadoInicial();
    assert.equal(await store.load("u1", CAMPANHA), undefined);
    assert.equal(await store.write("u1", CAMPANHA, 0, estado), 1);
    const lido = await store.load("u1", CAMPANHA);
    assert.equal(lido?.version, 1);
    assert.deepEqual(lido?.state, JSON.parse(JSON.stringify(estado)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a partida sobrevive a uma nova instância (simula reinício)", async () => {
  const dir = pastaTemporaria();
  try {
    await new FileSaveStore(dir).write("u1", CAMPANHA, 0, estadoInicial());
    await new FileSaveStore(dir).write("u1", CAMPANHA, 1, estadoInicial());
    const depois = await new FileSaveStore(dir).load("u1", CAMPANHA);
    assert.equal(depois?.version, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("versão desatualizada lança ConflictError e não grava", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    await store.write("u1", CAMPANHA, 0, estadoInicial());
    await assert.rejects(store.write("u1", CAMPANHA, 0, estadoInicial()), (e: unknown) => {
      assert.ok(e instanceof ConflictError);
      assert.equal((e as ConflictError).currentVersion, 1);
      return true;
    });
    assert.equal((await store.load("u1", CAMPANHA))?.version, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("gravações paralelas na mesma partida: uma vence, a outra recebe conflito", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    await store.write("u1", CAMPANHA, 0, estadoInicial());
    const resultados = await Promise.allSettled([
      store.write("u1", CAMPANHA, 1, estadoInicial()),
      store.write("u1", CAMPANHA, 1, estadoInicial()),
    ]);
    const ok = resultados.filter((r) => r.status === "fulfilled");
    const falhas = resultados.filter((r) => r.status === "rejected");
    assert.equal(ok.length, 1);
    assert.equal(falhas.length, 1);
    assert.ok((falhas[0] as PromiseRejectedResult).reason instanceof ConflictError);
    assert.equal((await store.load("u1", CAMPANHA))?.version, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("usuários diferentes não se misturam", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    await store.write("u1", CAMPANHA, 0, estadoInicial());
    assert.equal(await store.load("u2", CAMPANHA), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("id com caracteres perigosos fica dentro do diretório", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    await store.write("../fora", CAMPANHA, 0, estadoInicial());
    const arquivos = readdirSync(dir);
    assert.equal(arquivos.length, 1);
    assert.ok(arquivos[0]!.endsWith(".json"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("arquivo corrompido estoura em vez de virar 'sem partida'", async () => {
  const dir = pastaTemporaria();
  try {
    const store = new FileSaveStore(dir);
    writeFileSync(join(dir, `u1__${CAMPANHA}.json`), "{ isto não é json");
    await assert.rejects(store.load("u1", CAMPANHA));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
