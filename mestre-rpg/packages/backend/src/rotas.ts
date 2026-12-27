/**
 * As rotas do jogo, sem saber de rede: recebem o pedido já lido e devolvem o que responder.
 * Quem usa: http.ts (servidor) e web/local.ts (aplicativo, com o jogo inteiro dentro do celular).
 */
import { GameError, MAX_INPUT_CHARS, type Aparencia } from "../../engine/src/index.ts";
import { NotFoundError, RegraError, type Backend } from "./service.ts";
import { ConflictError } from "./store.ts";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface Pedido {
  metodo: string;
  /** Caminho com /api na frente, sem a busca. */
  caminho: string;
  userId: unknown;
  corpo: Record<string, unknown>;
}
export interface Resposta {
  status: number;
  corpo: unknown;
}

/** A semente é sorteada aqui: quem joga não escolhe as rolagens (achado de segurança). */
const semente = () => 1 + (crypto.getRandomValues(new Uint32Array(1))[0]! % (2 ** 31 - 2));

/** Tira o gerador de dados (semente e contador) de qualquer resposta ao cliente. */
function publico<T extends { state?: { rng?: unknown } }>(corpo: T): T {
  if (!corpo.state) return corpo;
  const { rng: _rng, ...resto } = corpo.state as Record<string, unknown>;
  return { ...corpo, state: resto } as T;
}

const num = (v: unknown, nome: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new HttpError(400, `${nome} inválido.`);
  return v;
};
const str = (v: unknown, nome: string, max = 200) => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new HttpError(400, `${nome} inválido.`);
  return v;
};

/** Visual do herói: só valores simples, com no máximo um nível de objeto (pecas, cores). */
function lerAparencia(v: unknown): Aparencia | undefined {
  if (v === undefined) return undefined;
  const objeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
  const simples = (x: unknown) =>
    x === null || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 60);
  const valido = (x: unknown, dentro: boolean): boolean =>
    objeto(x) && Object.keys(x).length <= 60 &&
    Object.entries(x).every(([k, y]) => /^[a-z][\w-]{0,39}$/i.test(k) && (simples(y) || (!dentro && valido(y, true))));
  if (!valido(v, false)) throw new HttpError(400, "aparencia inválida.");
  return v as Aparencia;
}

async function rotear(backend: Backend, { metodo: m, caminho, userId, corpo }: Pedido): Promise<Resposta> {
  const partes = caminho.split("/").filter(Boolean); // ["api", ...]
  if (partes[0] !== "api") throw new HttpError(404, "Rota inexistente.");
  if (typeof userId !== "string" || !/^[\w-]{3,64}$/.test(userId)) throw new HttpError(401, "Usuário não identificado.");
  // POST /api/partidas
  if (m === "POST" && partes.length === 2 && partes[1] === "partidas") {
    // A semente é do servidor: o cliente não escolhe as rolagens (achado de segurança).
    const out = await backend.criarPartida(userId, {
      campaignId: str(corpo.campaignId, "campaignId"),
      name: str(corpo.name, "name", 40),
      classId: str(corpo.classId, "classId", 30),
      raceId: str(corpo.raceId, "raceId", 30),
      seed: semente(),
      aparencia: lerAparencia(corpo.aparencia),
      ...(corpo.version !== undefined && { substituir: num(corpo.version, "version") }),
    });
    return { status: 201, corpo: publico(out) };
  }
  // GET /api/partidas/:campanha
  if (m === "GET" && partes.length === 3 && partes[1] === "partidas") {
    return { status: 200, corpo: publico(await backend.obterPartida(userId, partes[2]!)) };
  }
  // POST /api/partidas/:campanha/escolha   { optionId, version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "escolha") {
    return { status: 200, corpo: publico(await backend.escolher(userId, partes[2]!, str(corpo.optionId, "optionId", 60), num(corpo.version, "version"))) };
  }
  // POST /api/partidas/:campanha/combate   { acao, alvo?, version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "combate") {
    return { status: 200, corpo: publico(await backend.combater(userId, partes[2]!, str(corpo.acao, "acao", 60), num(corpo.version, "version"), corpo.alvo === undefined ? undefined : num(corpo.alvo, "alvo"))) };
  }
  // POST /api/partidas/:campanha/roupa   { aparencia, version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "roupa") {
    const visual = lerAparencia(corpo.aparencia);
    if (!visual) throw new HttpError(400, "aparencia inválida.");
    return { status: 200, corpo: publico(await backend.vestir(userId, partes[2]!, visual, num(corpo.version, "version"))) };
  }
  // POST /api/partidas/:campanha/texto-livre   { texto, version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "texto-livre") {
    const r = await backend.textoLivre(userId, partes[2]!, str(corpo.texto, "texto", MAX_INPUT_CHARS), num(corpo.version, "version"));
    return { status: 200, corpo: r.save ? { ...r, save: publico(r.save) } : r };
  }
  // POST /api/partidas/:campanha/recomecar   { version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "recomecar") {
    return { status: 201, corpo: publico(await backend.recomecar(userId, partes[2]!, semente(), num(corpo.version, "version"))) };
  }
  // POST /api/partidas/:campanha/nivel   { atributo, habilidade?, version }
  if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "nivel") {
    const escolha = { atributo: str(corpo.atributo, "atributo", 20), ...(corpo.habilidade !== undefined && { habilidade: str(corpo.habilidade, "habilidade", 60) }) };
    return { status: 200, corpo: publico(await backend.subirNivel(userId, partes[2]!, escolha, num(corpo.version, "version"))) };
  }
  throw new HttpError(404, "Rota inexistente.");
}

/** Nunca lança: erro de regra vira 4xx e erro inesperado vira 500, sem vazar detalhe. */
export async function atender(backend: Backend, pedido: Pedido | (() => Promise<Pedido>)): Promise<Resposta> {
  try {
    return await rotear(backend, typeof pedido === "function" ? await pedido() : pedido);
  } catch (e) {
    const erro = (status: number, extra = {}) => ({ status, corpo: { erro: (e as Error).message, ...extra } });
    if (e instanceof HttpError) return erro(e.status);
    if (e instanceof ConflictError) return erro(409, { versaoAtual: e.currentVersion });
    if (e instanceof NotFoundError) return erro(404);
    if (e instanceof GameError || e instanceof RegraError) return erro(400);
    console.error("[backend]", e);
    return { status: 500, corpo: { erro: "Erro interno." } };
  }
}
