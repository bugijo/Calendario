import type { Campaign, Effect, FreeTextConfig, GameState, Ruleset } from "../types.ts";

/**
 * Formato da resposta do Mestre de IA (JSON).
 *
 * Truque de economia: quando a ação precisa de teste, a IA escreve o sucesso
 * E a falha numa chamada só. O motor rola o dado e mostra uma das duas.
 * Uma chamada em vez de duas.
 */
export interface MestreBranch {
  narracao: string;
  efeitos?: AiEffect[];
  /** "ficar" = continua na cena atual (desvio); ou o id de uma cena de retorno permitida. */
  proxima: string;
}

export interface MestreResponse {
  intencao: string;
  teste?: { pericia: string; cd: number } | null;
  resultado?: MestreBranch;
  sucesso?: MestreBranch;
  falha?: MestreBranch;
}

/** Efeitos que a IA pode pedir. O motor confere e limita cada um. */
export type AiEffect =
  | { tipo: "relacao"; npc: string; delta: number }
  | { tipo: "flag"; flag: string }
  | { tipo: "acordo"; id: string; npc: string; texto: string }
  | { tipo: "resolver_acordo"; id: string; status: "cumprido" | "quebrado" }
  | { tipo: "pv"; valor: number }
  | { tipo: "ouro"; valor: number }
  | { tipo: "usar_item"; item: string };

export const LIMITS = {
  narrationChars: 900,
  relationDelta: 10,
  hpMin: -4,
  hpMax: 0, // a IA pode ferir um pouco, mas não curar (cura é recurso de jogo)
  goldMin: -10,
  goldMax: 5,
  dcMin: 5,
  dcMax: 25,
};

export interface ValidatedBranch {
  narration: string;
  effects: Effect[];
  next: string | null; // null = ficar
}

export interface ValidatedResponse {
  intent: string;
  check: { skill: string; dc: number } | null;
  success: ValidatedBranch;
  failure: ValidatedBranch | null;
}

export class InvalidMestreResponse extends Error {}

/** Extrai JSON mesmo se o modelo cercar com ```json ... ```. */
export function parseJson(raw: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(raw);
  const body = (fenced ? fenced[1]! : raw).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end < start) throw new InvalidMestreResponse("Resposta sem JSON.");
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    throw new InvalidMestreResponse("JSON inválido.");
  }
}

/**
 * A IA NUNCA é fonte da verdade. Tudo que ela devolve passa por aqui:
 * cena de retorno precisa estar na lista, efeitos são limitados,
 * NPCs/flags/itens precisam existir. Assim a IA não "quebra" a campanha.
 */
export function validateResponse(
  raw: unknown,
  ctx: { campaign: Campaign; ruleset: Ruleset; state: GameState; freeText: FreeTextConfig },
): ValidatedResponse {
  if (!raw || typeof raw !== "object") throw new InvalidMestreResponse("Resposta não é objeto.");
  const r = raw as MestreResponse;

  let check: ValidatedResponse["check"] = null;
  if (r.teste && typeof r.teste === "object") {
    const skill = ctx.ruleset.skills.find((s) => s.id === r.teste!.pericia);
    if (skill) {
      const dc = Math.round(Number(r.teste.cd));
      check = {
        skill: skill.id,
        dc: Number.isFinite(dc) ? Math.min(LIMITS.dcMax, Math.max(LIMITS.dcMin, dc)) : 12,
      };
    }
  }

  const branch = (b: MestreBranch | undefined, label: string): ValidatedBranch => {
    if (!b || typeof b.narracao !== "string" || !b.narracao.trim()) {
      throw new InvalidMestreResponse(`Ramo "${label}" sem narração.`);
    }
    let narration = b.narracao.trim();
    if (narration.length > LIMITS.narrationChars) {
      narration = narration.slice(0, LIMITS.narrationChars).replace(/\s+\S*$/, "") + "…";
    }
    const next = b.proxima && ctx.freeText.returnTo.includes(b.proxima) ? b.proxima : null;
    return { narration, effects: convertEffects(b.efeitos ?? [], ctx), next };
  };

  if (check) {
    return {
      intent: String(r.intencao ?? "").slice(0, 120),
      check,
      success: branch(r.sucesso ?? r.resultado, "sucesso"),
      failure: branch(r.falha ?? r.resultado, "falha"),
    };
  }
  return {
    intent: String(r.intencao ?? "").slice(0, 120),
    check: null,
    success: branch(r.resultado ?? r.sucesso, "resultado"),
    failure: null,
  };
}

function convertEffects(
  list: AiEffect[],
  ctx: { campaign: Campaign; state: GameState },
): Effect[] {
  const out: Effect[] = [];
  const clamp = (n: unknown, lo: number, hi: number) => {
    const v = Math.round(Number(n));
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;
  };
  for (const e of Array.isArray(list) ? list.slice(0, 4) : []) {
    if (!e || typeof e !== "object") continue;
    switch (e.tipo) {
      case "relacao":
        if (ctx.campaign.npcs[e.npc]) {
          const delta = clamp(e.delta, -LIMITS.relationDelta, LIMITS.relationDelta);
          if (delta) out.push({ type: "relation", npc: e.npc, delta });
        }
        break;
      case "flag":
        if (ctx.campaign.aiAllowedFlags?.includes(e.flag)) out.push({ type: "flag", flag: e.flag });
        break;
      case "acordo":
        if (ctx.campaign.npcs[e.npc] && typeof e.texto === "string" && e.texto.trim()) {
          const id = `ia-${String(e.id ?? "acordo").replace(/[^a-z0-9-]/gi, "").slice(0, 24)}`;
          out.push({ type: "agreement", id, npc: e.npc, text: e.texto.trim().slice(0, 140) });
        }
        break;
      case "resolver_acordo":
        if (ctx.state.agreements.some((a) => a.id === e.id && a.status === "ativo")) {
          out.push({ type: "resolveAgreement", id: e.id, status: e.status === "quebrado" ? "quebrado" : "cumprido" });
        }
        break;
      case "pv": {
        const v = clamp(e.valor, LIMITS.hpMin, LIMITS.hpMax);
        if (v) out.push({ type: "hp", amount: v });
        break;
      }
      case "ouro": {
        const v = clamp(e.valor, LIMITS.goldMin, LIMITS.goldMax);
        if (v) out.push({ type: "gold", amount: v });
        break;
      }
      case "usar_item":
        // Armadura e arma não se gastam: a IA não pode tirar.
        if (ctx.state.hero.inventory.includes(e.item) && !ctx.campaign.items[e.item]?.veste && !ctx.campaign.items[e.item]?.arma) out.push({ type: "item", item: e.item, remove: true });
        break;
    }
  }
  return out;
}
