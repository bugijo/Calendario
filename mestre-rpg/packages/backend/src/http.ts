/**
 * Camada HTTP fina sobre o serviço. Sem framework: só node:http.
 *
 * AUTENTICAÇÃO: em desenvolvimento o usuário vem do cabeçalho `x-user-id`.
 * Isso NÃO é seguro. Em produção o id sai do JWT do Supabase Auth (ver docs/BACKEND.md).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Backend } from "./service.ts";
import { atender, HttpError } from "./rotas.ts";

const MAX_BODY = 16 * 1024;

async function lerCorpo(req: IncomingMessage): Promise<Record<string, unknown>> {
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
  return corpo as Record<string, unknown>;
}

function enviar(res: ServerResponse, status: number, corpo: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(corpo));
}

export function criarServidor(backend: Backend) {
  return createServer(async (req, res) => {
    const metodo = req.method ?? "GET", { pathname: caminho } = new URL(req.url ?? "/", "http://local");
    // Saúde: sem identificação, para a plataforma checar se o serviço está de pé.
    if (metodo === "GET" && caminho === "/api/saude") return enviar(res, 200, { ok: true });
    const r = await atender(backend, async () => ({ metodo, caminho, userId: req.headers["x-user-id"], corpo: metodo === "POST" ? await lerCorpo(req) : {} }));
    enviar(res, r.status, r.corpo);
  });
}
