import { attributeModifier } from "./dice.ts";
import type { Aparencia, Campaign, Hero, Ruleset } from "./types.ts";

/** Distribuição padrão de atributos (sem rolagem: nada de herói "azarado" na criação). */
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

/** Ordem de prioridade de atributos por classe, para montar o herói automaticamente. */
const PRIORITY: Record<string, string[]> = {
  guerreiro: ["FOR", "CON", "DES", "SAB", "CAR", "INT"],
  ladino: ["DES", "INT", "CAR", "CON", "SAB", "FOR"],
  mago: ["INT", "CON", "DES", "SAB", "CAR", "FOR"],
  clerigo: ["SAB", "CON", "FOR", "CAR", "INT", "DES"],
  bruxo: ["CAR", "CON", "DES", "INT", "SAB", "FOR"],
  paladino: ["FOR", "CAR", "CON", "SAB", "DES", "INT"],
  patrulheiro: ["DES", "SAB", "CON", "FOR", "INT", "CAR"],
  bardo: ["CAR", "DES", "CON", "INT", "SAB", "FOR"],
};

export interface HeroInput {
  name: string;
  classId: string;
  raceId: string;
  /** Desbloqueios que o jogador possui (classes/raças premium). */
  unlocks?: string[];
  aparencia?: Aparencia;
}

export function createHero(ruleset: Ruleset, input: HeroInput): Hero {
  const cls = ruleset.classes.find((c) => c.id === input.classId);
  const race = ruleset.races.find((r) => r.id === input.raceId);
  if (!cls) throw new Error(`Classe desconhecida: ${input.classId}`);
  if (!race) throw new Error(`Raça desconhecida: ${input.raceId}`);
  const unlocks = new Set(input.unlocks ?? []);
  if (cls.tier === "premium" && !unlocks.has(`classe:${cls.id}`)) {
    throw new Error(`A classe ${cls.name} precisa ser desbloqueada.`);
  }
  if (race.tier === "premium" && !unlocks.has(`raca:${race.id}`)) {
    throw new Error(`A raça ${race.name} precisa ser desbloqueada.`);
  }
  const name = input.name.trim().slice(0, 24);
  if (!name) throw new Error("O herói precisa de um nome.");

  const order = PRIORITY[cls.id] ?? ruleset.attributes.map((a) => a.id);
  const attributes: Record<string, number> = {};
  order.forEach((attr, i) => {
    attributes[attr] = (STANDARD_ARRAY[i] ?? 10) + (race.attributeBonus[attr] ?? 0);
  });
  for (const a of ruleset.attributes) attributes[a.id] ??= 10;

  const con = attributeModifier(attributes.CON ?? 10);
  const maxHp = cls.hitDie + con + 4; // um pouco mais de vida no nível 1: menos frustração no início
  const des = attributeModifier(attributes.DES ?? 10);
  const armor = cls.id === "guerreiro" || cls.id === "paladino" ? 16 : 12;

  return {
    name,
    classId: cls.id,
    raceId: race.id,
    level: 1,
    xp: 0,
    attributes,
    skills: [...new Set([...cls.skills, ...(race.skills ?? [])])],
    maxHp,
    hp: maxHp,
    defense: armor + (armor === 16 ? 0 : des),
    gold: 10,
    inventory: [],
    ...(input.aparencia ? { aparencia: input.aparencia } : {}),
  };
}

/** Id da roupa que o herói está usando, se o visual disser. */
export function roupaDe(aparencia: Aparencia | undefined): string | undefined {
  const pecas = aparencia?.pecas;
  const roupa = pecas && typeof pecas === "object" ? pecas.roupa : undefined;
  return typeof roupa === "string" ? roupa : undefined;
}

/** Defesa com o bônus da armadura de campanha vestida (precisa estar no inventário). */
export function defesaTotal(campaign: Campaign, hero: Hero): number {
  const roupa = roupaDe(hero.aparencia);
  const item = roupa && hero.inventory.map((i) => campaign.items[i]).find((d) => d?.veste === roupa);
  return hero.defense + ((item && item.defesa) || 0);
}

/** Bônus total de uma perícia: modificador do atributo + proficiência (se treinada). */
export function skillBonus(ruleset: Ruleset, hero: Hero, skillId: string): number {
  const skill = ruleset.skills.find((s) => s.id === skillId);
  if (!skill) throw new Error(`Perícia desconhecida: ${skillId}`);
  const mod = attributeModifier(hero.attributes[skill.attribute] ?? 10);
  return mod + (hero.skills.includes(skillId) ? ruleset.proficiencyBonus : 0);
}

/** XP necessário para cada nível (curto: campanhas grátis já sobem 1 nível). */
export const XP_TABLE = [0, 100, 300, 600, 1000, 1500];

export function levelForXp(xp: number): number {
  let level = 1;
  XP_TABLE.forEach((need, i) => {
    if (xp >= need) level = i + 1;
  });
  return level;
}
