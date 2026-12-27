/**
 * Dados com semente (mulberry32). O estado é só {seed, calls}, então qualquer
 * rolagem pode ser reproduzida no servidor para conferir (anti-trapaça) e
 * para depurar bugs relatados por jogadores.
 */

export interface RngState {
  seed: number;
  calls: number;
}

/** Número em [0, 1). Avança o contador. */
export function nextRandom(rng: RngState): number {
  // mulberry32: o estado interno após n chamadas é seed + n * 0x6D2B79F5.
  let t = (rng.seed + Math.imul(rng.calls + 1, 0x6d2b79f5)) | 0;
  rng.calls += 1;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function rollDie(rng: RngState, sides: number): number {
  return Math.floor(nextRandom(rng) * sides) + 1;
}

export interface DiceRoll {
  notation: string;
  rolls: number[];
  modifier: number;
  total: number;
}

function ler(notation: string) {
  const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(notation);
  if (!m) throw new Error(`Notação de dado inválida: "${notation}"`);
  const count = m[1] ? Number(m[1]) : 1;
  const sides = Number(m[2]);
  const modifier = m[3] ? Number(m[3].replace(/\s/g, "")) : 0;
  if (count < 1 || count > 100 || sides < 2) throw new Error(`Dado fora do limite: "${notation}"`);
  return { count, sides, modifier };
}

/** Menor e maior resultado possível. */
export function limites(notation: string): [number, number] {
  const { count, sides, modifier } = ler(notation);
  return [count + modifier, count * sides + modifier];
}

/** Aceita "d20", "1d8", "2d6+3", "1d4-1". */
export function roll(rng: RngState, notation: string): DiceRoll {
  const { count, sides, modifier } = ler(notation);
  const rolls = Array.from({ length: count }, () => rollDie(rng, sides));
  return { notation, rolls, modifier, total: rolls.reduce((a, b) => a + b, 0) + modifier };
}

/** Modificador de atributo no estilo d20: (valor - 10) / 2, arredondado para baixo. */
export function attributeModifier(value: number): number {
  return Math.floor((value - 10) / 2);
}

export function formatModifier(n: number): string {
  return n >= 0 ? `+${n}` : `${n}`;
}
