import { NOME_DO_DANO } from "./acervo.ts";
import { attributeModifier } from "./dice.ts";
import type { Aparencia, ArmaDef, Campaign, EscudoDef, Hero, Ruleset, TipoDano } from "./types.ts";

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

/** Armadura de saída: placas, malha do clérigo ou, para os outros, roupa leve (12 + Destreza). */
const ARMADURA_PESADA: Record<string, number> = { guerreiro: 15, paladino: 15, clerigo: 13 };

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
  // O escudo soma por fora, em equipamento().
  const armadura = ARMADURA_PESADA[cls.id];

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
    defense: armadura ?? 12 + des,
    gold: 10,
    inventory: [],
    habilidades: habilidadesIniciais(ruleset, cls.id),
    ...(input.aparencia ? { aparencia: input.aparencia } : {}),
  };
}

/** Id da peça que o herói está usando, se o visual disser. */
export function pecaDe(aparencia: Aparencia | undefined, tipo: "roupa" | "arma" | "escudo"): string | undefined {
  const pecas = aparencia?.pecas;
  const peca = pecas && typeof pecas === "object" ? pecas[tipo] : undefined;
  return typeof peca === "string" ? peca : undefined;
}
export const roupaDe = (aparencia: Aparencia | undefined) => pecaDe(aparencia, "roupa");

export interface Equipamento {
  /** Nome do golpe e números já somados (menos o modificador do atributo no dano). */
  nome: string;
  dano: string;
  maisDano: number;
  acerto: number;
  tipo: TipoDano;
  critico: number;
  furaDefesa: number;
  longe?: boolean;
  nota?: string;
  defesa: number;
  resiste: TipoDano[];
}

/** Tudo que o herói tem na mão e no corpo, em números. Sem visual (partida antiga), vale o golpe padrão da classe. */
export function equipamento(campaign: Campaign, ruleset: Ruleset, hero: Hero): Equipamento {
  const { attack } = ruleset.classes.find((c) => c.id === hero.classId)!;
  const idArma = pecaDe(hero.aparencia, "arma");
  const arma: ArmaDef | undefined = ruleset.acervo?.armas[idArma ?? ""];
  const naEsquerda: EscudoDef | undefined = arma?.duasMaos ? undefined : ruleset.acervo?.escudos[pecaDe(hero.aparencia, "escudo") ?? ""];
  const escudo = naEsquerda?.classes && !naEsquerda.classes.includes(hero.classId) ? undefined : naEsquerda;
  const itens = hero.inventory.map((i) => campaign.items[i]);
  const roupa = roupaDe(hero.aparencia);
  const armadura = roupa ? itens.find((d) => d?.veste === roupa) : undefined;
  const especial = (idArma && itens.find((d) => d?.arma === idArma)?.bonus) || 0;
  const foco = attack.magico ? arma?.foco : undefined;
  // Quem usa magia ataca com a magia da classe, segure o que segurar; o cajado ou a varinha muda o tipo e dá bônus.
  const daArma = !attack.magico && arma;
  const maoVazia = !arma && !!hero.aparencia && !attack.magico;
  const tipoDoFoco = foco && arma!.tipo !== attack.tipo ? arma!.tipo : undefined;
  return {
    nome: daArma ? daArma.nome : maoVazia ? "Soco" : tipoDoFoco ? `Magia (${NOME_DO_DANO[tipoDoFoco]})` : attack.name,
    dano: daArma ? daArma.dano : maoVazia ? "1d4" : attack.damage,
    maisDano: especial + (foco?.dano ?? 0),
    acerto: attributeModifier(hero.attributes[attack.attribute] ?? 10) + ruleset.proficiencyBonus + especial + ((daArma ? daArma.acerto : foco?.acerto) ?? 0) + (escudo?.acerto ?? 0),
    tipo: (daArma || foco ? arma?.tipo : undefined) ?? (maoVazia ? "impacto" : attack.tipo ?? "corte"),
    critico: (daArma && daArma.critico) || 20,
    furaDefesa: (daArma && daArma.furaDefesa) || 0,
    ...((attack.magico || arma?.longe) && { longe: true }),
    ...((daArma || foco) && arma && { nota: arma.nota }),
    defesa: hero.defense + (armadura?.defesa ?? 0) + (arma?.defesa ?? 0) + (escudo?.defesa ?? 0),
    resiste: [...(armadura?.resiste ?? []), ...(escudo?.resiste ?? [])],
  };
}

/** Defesa com armadura de campanha (precisa estar no inventário), arma e escudo. */
export const defesaTotal = (campaign: Campaign, ruleset: Ruleset, hero: Hero): number => equipamento(campaign, ruleset, hero).defesa;

/** Bônus total de uma perícia: modificador do atributo + proficiência (se treinada). */
export function skillBonus(ruleset: Ruleset, hero: Hero, skillId: string): number {
  const skill = ruleset.skills.find((s) => s.id === skillId);
  if (!skill) throw new Error(`Perícia desconhecida: ${skillId}`);
  const mod = attributeModifier(hero.attributes[skill.attribute] ?? 10);
  return mod + (hero.skills.includes(skillId) ? ruleset.proficiencyBonus : 0);
}

/** XP necessário para cada nível. O primeiro vem cedo de propósito. */
export const XP_TABLE = [0, 40, 120, 240, 400, 600];

export function levelForXp(xp: number): number {
  let level = 1;
  XP_TABLE.forEach((need, i) => {
    if (xp >= need) level = i + 1;
  });
  return level;
}

// ───────────────────────── Habilidades e subida de nível ─────────────────────────

const habilidadesIniciais = (ruleset: Ruleset, classId: string) =>
  Object.entries(ruleset.habilidades ?? {}).filter(([, h]) => h.inicial && h.classes.includes(classId)).map(([id]) => id);

export const habilidadesDe = (ruleset: Ruleset, hero: Hero): string[] => hero.habilidades ?? habilidadesIniciais(ruleset, hero.classId);

/** Cada nível dá +2 num atributo, para o modificador sempre subir. */
const AUMENTO = 2, ATRIBUTO_MAXIMO = 20;

/** O que o herói pode escolher agora. `undefined` quando não subiu de nível. */
export function escolhasDeNivel(ruleset: Ruleset, hero: Hero) {
  if (!hero.pontos) return undefined;
  const tem = habilidadesDe(ruleset, hero);
  return {
    escolhas: hero.pontos,
    atributos: ruleset.attributes.map(({ id, name }) => {
      const antes = hero.attributes[id] ?? 10;
      return { id, nome: name, antes, depois: Math.max(antes, Math.min(ATRIBUTO_MAXIMO, antes + AUMENTO)) };
    }),
    habilidades: Object.entries(ruleset.habilidades ?? {})
      .filter(([id, h]) => h.classes.includes(hero.classId) && !tem.includes(id) && (h.nivel ?? 1) <= hero.level)
      .map(([id, { nome, descricao }]) => ({ id, nome, descricao })),
  };
}

/** Aplica a escolha no herói recebido. Lança se a escolha não existir. */
export function aplicarNivel(ruleset: Ruleset, hero: Hero, escolha: { atributo: string; habilidade?: string }): void {
  const pode = escolhasDeNivel(ruleset, hero);
  if (!pode) throw new Error("Não há nível para escolher.");
  const atributo = pode.atributos.find((a) => a.id === escolha.atributo);
  if (!atributo || (atributo.depois === atributo.antes && pode.atributos.some((a) => a.depois > a.antes))) throw new Error("Escolha um atributo que ainda possa subir.");
  if (pode.habilidades.length ? !pode.habilidades.some((h) => h.id === escolha.habilidade) : escolha.habilidade) throw new Error("Escolha uma habilidade da lista.");
  const subiu = attributeModifier(atributo.depois) - attributeModifier(atributo.antes);
  hero.attributes[atributo.id] = atributo.depois;
  // Constituição vale para todos os níveis; Destreza só defende quem usa roupa leve.
  if (atributo.id === "CON") {
    hero.maxHp += subiu * hero.level;
    hero.hp += subiu * hero.level;
  }
  if (atributo.id === "DES" && !ARMADURA_PESADA[hero.classId]) hero.defense += subiu;
  if (escolha.habilidade) hero.habilidades = [...habilidadesDe(ruleset, hero), escolha.habilidade];
  hero.pontos = hero.pontos! - 1;
}
