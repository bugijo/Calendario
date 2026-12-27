import type { MestrePrompt } from "./prompt.ts";
import { tokens } from "./matcher.ts";

/**
 * Quem gera o texto. Trocar de IA = trocar o provedor, sem mudar o jogo.
 * Fase 1: API barata (Gemini Flash / Claude Haiku).
 * Fase 2: modelo próprio, treinado só para mestrar, atrás desta mesma interface.
 *
 * IMPORTANTE: em produção, os provedores rodam SÓ NO SERVIDOR. A chave da IA
 * nunca vai para o celular.
 */
export interface MestreProvider {
  name: string;
  /** Não custa nada: não entra no teto diário de gasto. */
  gratis?: boolean;
  complete(prompt: MestrePrompt): Promise<string>;
}

// ───────────────────────── Simulado (offline, sem custo) ─────────────────────────

const SKILL_HINTS: [string, string[]][] = [
  ["furtividade", ["escond", "esgue", "silen", "sorra", "sombr", "furti"]],
  ["atletismo", ["escal", "pular", "empur", "forca", "quebr", "arromb", "nadar"]],
  ["persuasao", ["conve", "pedir", "negoc", "acalm", "promet"]],
  ["enganacao", ["menti", "engan", "fingi", "disfa", "blefa"]],
  ["intimidacao", ["amea", "intim", "grita", "assus"]],
  ["percepcao", ["olhar", "escut", "ouvir", "procu", "obser", "vigia"]],
  ["investigacao", ["exami", "inves", "analis", "estud", "pista"]],
  ["arcanismo", ["magia", "feiti", "runas", "arcan"]],
  ["medicina", ["curar", "ferid", "trata", "bande"]],
];

/** Mestre falso, para testar o caminho da IA sem chave de API e sem gastar nada. O jogo sem IA usa local.ts. */
export class MockProvider implements MestreProvider {
  name = "simulado";
  async complete(prompt: MestrePrompt): Promise<string> {
    const action = /"""([\s\S]*)"""/.exec(prompt.user)?.[1]?.trim() ?? "";
    const words = tokens(action);
    const skill = SKILL_HINTS.find(([, hints]) => words.some((w) => hints.some((h) => w.startsWith(h))))?.[0];
    const proxima = "ficar", tail = " O que você faz agora?";
    if (skill) {
      return JSON.stringify({
        intencao: action.slice(0, 60),
        teste: { pericia: skill, cd: 12 },
        sucesso: { narracao: `[Mestre simulado] Você tenta: "${action}". Funciona melhor do que esperava.${tail}`, proxima },
        falha: { narracao: `[Mestre simulado] Você tenta: "${action}", mas algo sai do controle.${tail}`, efeitos: [{ tipo: "pv", valor: -1 }], proxima },
      });
    }
    return JSON.stringify({
      intencao: action.slice(0, 60),
      teste: null,
      resultado: { narracao: `[Mestre simulado] Você decide: "${action}". O mundo reage em silêncio, atento.${tail}`, proxima },
    });
  }
}

// ───────────────────────── Google Gemini (API REST) ─────────────────────────

export class GeminiProvider implements MestreProvider {
  name = "gemini";
  constructor(
    private apiKey: string,
    /** Nome do modelo conforme a documentação atual do Gemini (configurável por variável de ambiente). */
    private model = process.env.GEMINI_MODEL ?? "gemini-flash-latest",
  ) {}
  async complete(prompt: MestrePrompt): Promise<string> {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt.system }] },
          contents: [{ role: "user", parts: [{ text: prompt.user }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 900, temperature: 0.9 },
        }),
      },
    );
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  }
}

// ───────────────────────── Anthropic Claude (API REST) ─────────────────────────

export class AnthropicProvider implements MestreProvider {
  name = "claude";
  constructor(
    private apiKey: string,
    private model = process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
  ) {}
  async complete(prompt: MestrePrompt): Promise<string> {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 900,
        system: prompt.system,
        messages: [{ role: "user", content: prompt.user }],
      }),
    });
    if (!res.ok) throw new Error(`Claude ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    return data.content?.filter((c) => c.type === "text").map((c) => c.text ?? "").join("") ?? "";
  }
}

// ───────────────────────── OpenRouter (vários modelos, inclusive grátis) ─────────────────────────

/**
 * Fila padrão, só de modelos grátis, na ordem do que respondeu melhor no teste de 27/12/2026.
 * "openrouter/free" escolhe sozinho um modelo grátis que esteja livre.
 * A lista atual fica em openrouter.ai/models (filtro "free").
 */
export const MODELOS_GRATIS = [
  "prime-intellect/intellect-4:free",
  "particle-ai/particle-1:free",
  "z-ai/glm-5.3:free",
  "google/gemma-4-31b-it:free",
  "openrouter/free",
];

const ESPERA_MODELO_MS = 12_000;
const ESPERA_TOTAL_MS = 20_000;
/** Ocupado (429) costuma liberar em segundos; quem deu outro erro ou demorou fica mais tempo fora. */
/** Com a IA local de reserva não compensa esperar tanto. */
const ESPERA_COM_RESERVA_MS = 8_000;
const DESCANSO_OCUPADO_MS = 2_000;
const DESCANSO_ERRO_MS = 60_000;

class ModeloOcupado extends Error {}

/**
 * OpenRouter: uma chave dá acesso a muitos modelos. Os gratuitos terminam em ":free".
 * Modelo grátis vive ocupado (429) e pode sair do ar sem aviso, então a ligação é uma FILA:
 * quem falha descansa um pouco e o próximo tenta. Se nenhum responder a tempo, dá erro e quem
 * chamou usa o Mestre local. O jogador nunca fica travado.
 * Atenção: alguns modelos grátis guardam os textos enviados.
 */
export class OpenRouterProvider implements MestreProvider {
  name = "openrouter";
  readonly gratis: boolean;
  /** Último modelo que respondeu (para diagnóstico). */
  ultimo?: string;
  private descanso = new Map<string, number>();
  constructor(
    private apiKey: string,
    private modelos = process.env.OPENROUTER_MODEL?.split(",").map((m) => m.trim()).filter(Boolean) ?? MODELOS_GRATIS,
    private esperaTotalMs = ESPERA_TOTAL_MS,
  ) {
    if (!modelos.length) throw new Error("OPENROUTER_MODEL está vazio: informe um ou mais modelos, separados por vírgula.");
    this.gratis = modelos.every((m) => m.endsWith(":free") || m === "openrouter/free");
  }

  async complete(prompt: MestrePrompt): Promise<string> {
    const fim = Date.now() + this.esperaTotalMs;
    let erro = "todos os modelos estão descansando";
    // Até três voltas na fila: se alguém estava só ocupado, espera um instante e tenta de novo.
    for (let volta = 0; volta < 3; volta++) {
      let ocupados = false;
      for (const modelo of this.modelos) {
        const agora = Date.now();
        if (agora >= fim) break;
        if ((this.descanso.get(modelo) ?? 0) > agora) continue;
        try {
          const texto = await this.pedir(modelo, prompt, Math.min(ESPERA_MODELO_MS, fim - agora));
          this.ultimo = modelo;
          return texto;
        } catch (e) {
          erro = `${modelo}: ${(e as Error).message}`;
          const ocupado = e instanceof ModeloOcupado;
          ocupados ||= ocupado;
          this.descanso.set(modelo, Date.now() + (ocupado ? DESCANSO_OCUPADO_MS : DESCANSO_ERRO_MS));
        }
      }
      if (!ocupados || Date.now() + DESCANSO_OCUPADO_MS >= fim) break;
      if (volta < 2) await new Promise((ok) => setTimeout(ok, DESCANSO_OCUPADO_MS + 100));
    }
    throw new Error(`OpenRouter: nenhum modelo respondeu (${erro})`);
  }

  private async pedir(model: string, prompt: MestrePrompt, limiteMs: number): Promise<string> {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(limiteMs),
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model,
        // O raciocínio do modelo também conta aqui: com 900 a resposta saía cortada.
        max_tokens: 3000,
        temperature: 0.8,
        reasoning: { effort: "low" },
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      }),
    });
    if (!res.ok) {
      const motivo = `${res.status} ${(await res.text()).slice(0, 200)}`;
      throw res.status === 429 ? new ModeloOcupado(motivo) : new Error(motivo);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const texto = data.choices?.[0]?.message?.content;
    if (!texto) throw new Error("resposta vazia");
    return texto;
  }
}

// ───────────────────────── IA local (llama.cpp no próprio computador) ─────────────────────────

/** Servidor local compatível com a API da OpenAI (llama-server). Sem chave, sem cota; atende um pedido por vez. */
export class IaLocalProvider implements MestreProvider {
  name = "ia-local";
  readonly gratis = true;
  constructor(private url = "http://127.0.0.1:8796") {}
  async complete({ curto }: MestrePrompt): Promise<string> {
    if (!curto) throw new Error("IA local: pedido sem a versão curta.");
    // O llama.cpp só deixa sair JSON neste formato; modelo pequeno erraria sozinho.
    const schema = {
      type: "object",
      properties: Object.fromEntries(curto.campos.map((c) => [c, { type: "string", minLength: 40, maxLength: 320 }])),
      required: curto.campos,
    };
    const res = await fetch(`${this.url}/v1/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(45_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        max_tokens: 400,
        temperature: 0.5,
        response_format: { type: "json_schema", json_schema: { name: "narracao", schema } },
        messages: curto.mensagens,
      }),
    });
    if (!res.ok) throw new Error(`IA local ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return JSON.stringify(curto.montar(JSON.parse(data.choices?.[0]?.message?.content ?? "{}") as Record<string, string>));
  }
}

/** Quanto o próximo da fila espera antes de começar também. */
const VANTAGEM_MS = 3_000;

/** O primeiro sai na frente; se falhar ou demorar, o próximo começa também. Vale a primeira resposta que chegar. */
export class FilaProvider implements MestreProvider {
  readonly name: string;
  readonly gratis: boolean;
  /** Quem deu a última resposta (para diagnóstico). */
  ultimo?: string;
  constructor(private provedores: MestreProvider[]) {
    this.name = provedores.map((p) => p.name).join("+");
    this.gratis = provedores.every((p) => p.gratis);
  }
  async complete(prompt: MestrePrompt): Promise<string> {
    let respondido = false;
    let anterior: Promise<unknown> | undefined;
    const tentativas = this.provedores.map((p) => {
      const vez = anterior;
      const tentativa = (async () => {
        if (vez) {
          // Só libera antes da hora se o anterior falhou.
          await new Promise<void>((ok) => {
            const relogio = setTimeout(ok, VANTAGEM_MS);
            vez.catch(() => { clearTimeout(relogio); ok(); });
          });
          if (respondido) throw new Error("já respondido");
        }
        const texto = await p.complete(prompt);
        if (!respondido) this.ultimo = p.name;
        respondido = true;
        return texto;
      })();
      anterior = tentativa;
      return tentativa;
    });
    return Promise.any(tentativas);
  }
}

/**
 * Escolhe o provedor pelas variáveis de ambiente; sem nenhuma, `undefined`: responde o Mestre local (frases prontas).
 * IA_LOCAL_URL entra como reserva da IA da internet. Ver docs/IA-LOCAL.md.
 */
export function providerFromEnv(): MestreProvider | undefined {
  const { OPENROUTER_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, IA_LOCAL_URL } = process.env;
  const internet = OPENROUTER_API_KEY ? new OpenRouterProvider(OPENROUTER_API_KEY, undefined, IA_LOCAL_URL ? ESPERA_COM_RESERVA_MS : undefined)
    : GEMINI_API_KEY ? new GeminiProvider(GEMINI_API_KEY)
    : ANTHROPIC_API_KEY ? new AnthropicProvider(ANTHROPIC_API_KEY)
    : undefined;
  const local = IA_LOCAL_URL ? new IaLocalProvider(IA_LOCAL_URL) : undefined;
  return internet && local ? new FilaProvider([internet, local]) : internet ?? local;
}
