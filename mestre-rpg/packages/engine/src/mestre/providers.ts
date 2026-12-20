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

/** Mestre falso, para testar o fluxo sem chave de API e sem gastar nada. */
export class MockProvider implements MestreProvider {
  name = "simulado";
  async complete(prompt: MestrePrompt): Promise<string> {
    const action = /"""([\s\S]*)"""/.exec(prompt.user)?.[1]?.trim() ?? "";
    const returnIds = /ou um destes ids: ([^.]+)\./.exec(prompt.system)?.[1]?.split(",").map((s) => s.trim()) ?? [];
    const last = prompt.system.includes("ÚLTIMA troca livre");
    const words = tokens(action);
    const skill = SKILL_HINTS.find(([, hints]) => words.some((w) => hints.some((h) => w.startsWith(h))))?.[0];
    const proxima = last && returnIds[0] ? returnIds[0] : "ficar";
    const tail = proxima === "ficar" ? " O que você faz agora?" : " A cena muda ao seu redor.";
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
 * OpenRouter: uma chave dá acesso a muitos modelos. Os gratuitos terminam em ":free".
 * Atenção: modelos grátis têm limite de pedidos por minuto/dia, podem sair do ar
 * sem aviso e alguns guardam os textos enviados. Bom para TESTE, não para produção.
 * A lista atual de modelos grátis fica em openrouter.ai/models (filtro "free").
 */
export class OpenRouterProvider implements MestreProvider {
  name = "openrouter";
  constructor(
    private apiKey: string,
    private model = process.env.OPENROUTER_MODEL ?? "",
  ) {
    if (!this.model) {
      throw new Error("Defina OPENROUTER_MODEL com o id de um modelo (ex.: um terminado em ':free' em openrouter.ai/models).");
    }
  }
  async complete(prompt: MestrePrompt): Promise<string> {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
        "X-Title": "mestre-rpg (teste)",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 900,
        temperature: 0.9,
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? "";
  }
}

/** Escolhe o provedor pelas variáveis de ambiente; sem chave, usa o simulado. */
export function providerFromEnv(): MestreProvider {
  if (process.env.OPENROUTER_API_KEY) return new OpenRouterProvider(process.env.OPENROUTER_API_KEY);
  if (process.env.GEMINI_API_KEY) return new GeminiProvider(process.env.GEMINI_API_KEY);
  if (process.env.ANTHROPIC_API_KEY) return new AnthropicProvider(process.env.ANTHROPIC_API_KEY);
  return new MockProvider();
}
