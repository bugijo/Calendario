/**
 * Camada HTTP fina sobre o serviço. Sem framework: só node:http.
 *
 * AUTENTICAÇÃO: em desenvolvimento o usuário vem do cabeçalho `x-user-id`.
 * Isso NÃO é seguro. Em produção o id sai do JWT do Supabase Auth (ver docs/BACKEND.md).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomInt } from "node:crypto";
import { GameError } from "../../engine/src/index.ts";
import { NotFoundError, type Backend } from "./service.ts";
import { ConflictError } from "./store.ts";

const MAX_BODY = 16 * 1024;

async function lerCorpo(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let tamanho = 0;
  for await (const c of req) {
    tamanho += (c as Buffer).length;
    if (tamanho > MAX_BODY) throw new HttpError(413, "Corpo grande demais.");
    chunks.push(c as Buffer);
  }
  if (!chunks.length) return {};
  let corpo: unknown;
  try {
    corpo = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
  if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) {
    throw new HttpError(400, "O corpo deve ser um objeto JSON.");
  }
  return corpo;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Tira o gerador de dados (semente e contador) de qualquer resposta ao cliente. */
function publico<T extends { state?: { rng?: unknown } }>(corpo: T): T {
  if (!corpo.state) return corpo;
  const { rng: _rng, ...resto } = corpo.state as Record<string, unknown>;
  return { ...corpo, state: resto } as T;
}

function enviar(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(corpo));
}

const num = (v: unknown, nome: string) => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw new HttpError(400, `${nome} inválido.`);
  return v;
};
const str = (v: unknown, nome: string, max = 200) => {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new HttpError(400, `${nome} inválido.`);
  return v;
};

export function criarServidor(backend: Backend) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://local");
      const partes = url.pathname.split("/").filter(Boolean); // ["api", ...]
      // Saúde: sem identificação, para a plataforma checar se o serviço está de pé.
      if (req.method === "GET" && url.pathname === "/api/saude") return enviar(res, 200, { ok: true });
      const userId = req.headers["x-user-id"];
      if (partes[0] !== "api") throw new HttpError(404, "Rota inexistente.");
      if (typeof userId !== "string" || !/^[\w-]{3,64}$/.test(userId)) throw new HttpError(401, "Usuário não identificado.");

      const m = req.method ?? "GET";
      // POST /api/partidas
      if (m === "POST" && partes.length === 2 && partes[1] === "partidas") {
        const b = (await lerCorpo(req)) as Record<string, unknown>;
        // A semente é do servidor: o cliente não escolhe as rolagens (achado de segurança).
        const out = await backend.criarPartida(userId, {
          campaignId: str(b.campaignId, "campaignId"),
          name: str(b.name, "name", 40),
          classId: str(b.classId, "classId", 30),
          raceId: str(b.raceId, "raceId", 30),
          seed: randomInt(1, 2 ** 31 - 1),
        });
        return enviar(res, 201, publico(out));
      }
      // GET /api/partidas/:campanha
      if (m === "GET" && partes.length === 3 && partes[1] === "partidas") {
        return enviar(res, 200, publico(await backend.obterPartida(userId, partes[2]!)));
      }
      // POST /api/partidas/:campanha/escolha   { optionId, version }
      if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "escolha") {
        const b = (await lerCorpo(req)) as Record<string, unknown>;
        return enviar(res, 200, publico(await backend.escolher(userId, partes[2]!, str(b.optionId, "optionId", 60), num(b.version, "version"))));
      }
      // POST /api/partidas/:campanha/texto-livre   { texto, version }
      if (m === "POST" && partes.length === 4 && partes[1] === "partidas" && partes[3] === "texto-livre") {
        const b = (await lerCorpo(req)) as Record<string, unknown>;
        const r = await backend.textoLivre(userId, partes[2]!, str(b.texto, "texto", 400), num(b.version, "version"));
        return enviar(res, 200, r.save ? { ...r, save: publico(r.save) } : r);
      }
      // GET /api/quota  e  POST /api/anuncio
      if (m === "GET" && partes.length === 2 && partes[1] === "quota") {
        return enviar(res, 200, await backend.quota(userId));
      }
      if (m === "POST" && partes.length === 2 && partes[1] === "anuncio") {
        return enviar(res, 200, { concedido: await backend.anuncio(userId) });
      }
      throw new HttpError(404, "Rota inexistente.");
    } catch (e) {
      if (e instanceof HttpError) return enviar(res, e.status, { erro: e.message });
      if (e instanceof ConflictError) return enviar(res, 409, { erro: e.message, versaoAtual: e.currentVersion });
      if (e instanceof NotFoundError) return enviar(res, 404, { erro: e.message });
      if (e instanceof GameError) return enviar(res, 400, { erro: e.message });
      console.error("[backend]", e);
      return enviar(res, 500, { erro: "Erro interno." });
    }
  });
}
