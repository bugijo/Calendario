import { evaluate } from "../engine.ts";
import type { GameState, Option, Scene } from "../types.ts";

/**
 * DEGRAU 1: "encaixar" o texto livre numa opção já escrita.
 * Custo zero de IA.
 *
 * Esta versão é local (palavras + radicais). Em produção, dá para trocar por
 * embeddings (vetores) sem mudar quem chama: a interface é a mesma.
 */

const STOPWORDS = new Set(
  ("a o as os um uma uns umas de do da dos das em no na nos nas por pelo pela para pra com sem e ou que " +
    "eu me meu minha mim voce ele ela isso esse essa este esta aquele aquela ao aos la lo vou quero tento " +
    "tentar vai ir fazer faco entao depois agora ja muito mais bem so tambem se seu sua nao sim aqui ali")
    .split(" "),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Radical simples: os 5 primeiros caracteres ("conversar", "converso" → "conve"). */
function stem(word: string): string {
  return word.length > 5 ? word.slice(0, 5) : word;
}

export function tokens(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map(stem);
}

export interface MatchResult {
  option: Option;
  score: number;
}

export function matchOption(scene: Scene, state: GameState, input: string): MatchResult | null {
  // "sem acordar o goblin" não é pedir para acordar o goblin.
  const inputTokens = [...new Set(tokens(normalize(input).replace(/\b(sem|nao) \w+/g, "")))];
  if (inputTokens.length === 0) return null;

  const scored: MatchResult[] = [];
  for (const option of scene.options ?? []) {
    if (option.requires && !evaluate(state, option.requires)) continue;
    // "converso com o Tomé" não é "prometer trazer Tomé": o nome de quem está longe só vale se for palavra-chave.
    const longe = new Set((scene.longe ?? []).flatMap(tokens));
    const vocab = new Set([...tokens(option.label).filter((t) => !longe.has(t)), ...tokens((option.keywords ?? []).join(" "))]);
    const hits = inputTokens.filter((t) => vocab.has(t)).length;
    if (hits === 0) continue;
    // Quanto do que o jogador escreveu é explicado pela opção.
    const score = hits / Math.min(inputTokens.length, 4);
    scored.push({ option, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best || best.score < 0.5) return null;
  // Empate: ambíguo. Melhor deixar o Mestre decidir.
  if (second && best.score - second.score < 0.2) return null;
  return best;
}
