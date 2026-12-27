/**
 * Tipos centrais do motor.
 *
 * O motor não sabe nada de "fantasia": tudo que é temático (atributos,
 * perícias, classes, raças) vem de um Ruleset. Um tema novo (ex.: paranormal)
 * é um Ruleset novo + campanhas novas, com o mesmo motor.
 */

// ───────────────────────── Ruleset (pacote de regras/tema) ─────────────────────────

export interface Ruleset {
  id: string;
  name: string;
  /** Atributos base, ex.: FOR, DES... (paranormal poderia ter "Sanidade"). */
  attributes: { id: string; name: string }[];
  /** Cada perícia usa um atributo. */
  skills: { id: string; name: string; attribute: string }[];
  classes: ClassDef[];
  races: RaceDef[];
  /** Bônus de proficiência para perícias treinadas. */
  proficiencyBonus: number;
}

export interface ClassDef {
  id: string;
  name: string;
  /** "free" = disponível para todos; "premium" = desbloqueio pago. */
  tier: Tier;
  hitDie: number;
  skills: string[];
  /** Ataque padrão no combate. */
  attack: { name: string; attribute: string; damage: string };
  description: string;
}

export interface RaceDef {
  id: string;
  name: string;
  tier: Tier;
  attributeBonus: Record<string, number>;
  skills?: string[];
  description: string;
}

export type Tier = "free" | "premium";

// ───────────────────────── Herói ─────────────────────────

export interface Hero {
  name: string;
  classId: string;
  raceId: string;
  level: number;
  xp: number;
  /** Valores finais dos atributos (com bônus de raça). */
  attributes: Record<string, number>;
  /** Perícias treinadas. */
  skills: string[];
  maxHp: number;
  hp: number;
  defense: number;
  gold: number;
  inventory: string[];
  /** Visual do criador. A IA não lê; o motor só olha a roupa, para o bônus da armadura (defesaTotal). */
  aparencia?: Aparencia;
}

type ValorVisual = string | number | boolean | null;
export type Aparencia = Record<string, ValorVisual | Record<string, ValorVisual>>;

// ───────────────────────── Campanha (grafo de cenas) ─────────────────────────

export interface ItemDef {
  name: string;
  description: string;
  /** Armadura: id da roupa de campanha no catálogo do criador. Só veste quem tem o item. */
  veste?: string;
  /** Armadura: soma na Defesa enquanto estiver vestida. */
  defesa?: number;
}

export interface Campaign {
  id: string;
  title: string;
  rulesetId: string;
  tier: Tier;
  summary: string;
  /** Tempo estimado em minutos (campanhas grátis: curtas). */
  estimatedMinutes: number;
  start: string;
  /** NPCs com nome e descrição, enviados ao Mestre de IA como contexto. */
  npcs: Record<string, { name: string; description: string }>;
  /** Itens possíveis nesta campanha (a IA só pode dar itens desta lista). */
  items: Record<string, ItemDef>;
  /** Flags que a IA tem permissão de ligar em desvios. */
  aiAllowedFlags?: string[];
  enemies: Record<string, EnemyDef>;
  scenes: Record<string, Scene>;
}

export interface EnemyDef {
  name: string;
  hp: number;
  defense: number;
  attackBonus: number;
  damage: string;
  /** Ataque de sopro (dragões e afins). Sem isso: só golpe comum. */
  sopro?: SoproDef;
}

export const TIPOS_DE_SOPRO = ["fogo", "gelo", "raio", "veneno", "acido", "sombra"] as const;
export type TipoDeSopro = (typeof TIPOS_DE_SOPRO)[number];

/**
 * Regra do sopro: o inimigo enche o peito numa rodada (aviso) e sopra na seguinte, no lugar do golpe.
 * Não olha a Defesa: o herói testa Acrobacia contra `cd` e, se passar, leva metade.
 * Enche o peito na 1ª rodada; depois de soprar, só quando tirar 5 ou 6 no d6.
 */
export interface SoproDef {
  tipo: TipoDeSopro;
  dano: string;
  cd: number;
}

export interface Scene {
  /** Texto da cena. Aceita {heroi}, {classe}, {raca}. */
  text: string;
  onEnter?: Effect[];
  options?: Option[];
  /** Configuração do texto livre nesta cena. Sem isso: texto livre desligado. */
  freeText?: FreeTextConfig;
  combat?: CombatDef;
  ending?: { kind: "vitoria" | "derrota" | "neutro"; title: string };
}

export interface FreeTextConfig {
  /** Notas do Mestre: o que a IA precisa saber e o que não pode revelar. */
  dmNotes: string;
  /** Para onde a IA pode devolver o jogador. */
  returnTo: string[];
  /** Máximo de trocas de texto livre antes de forçar a volta ao roteiro. */
  maxDetour: number;
}

export interface Option {
  id: string;
  label: string;
  /** Palavras que ajudam o "encaixe" de texto livre nesta opção. */
  keywords?: string[];
  requires?: Condition;
  /** Se true, a opção bloqueada não aparece. Se false, aparece com cadeado (vitrine do premium). */
  hideIfLocked?: boolean;
  check?: Check;
  outcome?: Outcome;
}

export interface Check {
  skill: string;
  dc: number;
  success: Outcome;
  failure: Outcome;
}

export interface Outcome {
  text?: string;
  effects?: Effect[];
  goto: string;
}

export interface CombatDef {
  enemies: string[];
  intro?: string;
  onWin: Outcome;
  onLose: Outcome;
  /** Fugir: opcional. */
  onFlee?: Outcome;
}

export type Effect =
  | { type: "flag"; flag: string; value?: boolean }
  | { type: "item"; item: string; remove?: boolean }
  | { type: "gold"; amount: number }
  | { type: "xp"; amount: number }
  | { type: "hp"; amount: number }
  | { type: "relation"; npc: string; delta: number }
  | { type: "agreement"; id: string; npc: string; text: string }
  | { type: "resolveAgreement"; id: string; status: "cumprido" | "quebrado" };

export type Condition =
  | { flag: string }
  | { notFlag: string }
  | { item: string }
  | { classIs: string }
  | { raceIs: string }
  | { relationAtLeast: { npc: string; value: number } }
  | { goldAtLeast: number }
  | { all: Condition[] }
  | { any: Condition[] };

// ───────────────────────── Estado do jogo (salvo a cada jogada) ─────────────────────────

export interface Agreement {
  id: string;
  npc: string;
  text: string;
  status: "ativo" | "cumprido" | "quebrado";
  /** Turno em que foi feito, para a IA saber há quanto tempo. */
  turn: number;
}

export interface GameState {
  version: 1;
  campaignId: string;
  hero: Hero;
  sceneId: string;
  turn: number;
  flags: Record<string, boolean>;
  /** -100 a +100 por NPC. */
  relations: Record<string, number>;
  agreements: Agreement[];
  /** Quantas trocas de texto livre seguidas na cena atual. */
  detourCount: number;
  combat?: CombatState;
  /** Semente + contador: dados reproduzíveis (anti-trapaça e depuração). */
  rng: { seed: number; calls: number };
  /** Histórico curto para a IA e para o jogador reler. */
  log: LogEntry[];
  finished?: { kind: string; title: string };
}

export interface CombatState {
  enemies: { id: string; name: string; hp: number; maxHp: number; /** Encheu o peito: sopra na próxima vez dele. */ soproPronto?: boolean }[];
  round: number;
}

/** O que aconteceu no combate, em dados, para a tela animar. "heroi" ou a posição do inimigo na lista. */
export type Lance =
  | { tipo: "golpe"; de: "heroi" | number; em: "heroi" | number; acertou: boolean; dano: number; critico: boolean; hp: number; sopro?: TipoDeSopro }
  | { tipo: "folego"; de: number; sopro: TipoDeSopro }
  | { tipo: "cura"; quanto: number; hp: number }
  | { tipo: "fuga"; ok: boolean };

export interface LogEntry {
  lance?: Lance;
  turn: number;
  kind: "cena" | "acao" | "rolagem" | "mestre" | "combate" | "sistema";
  text: string;
}

// ───────────────────────── O que a interface mostra ─────────────────────────

export interface SceneView {
  sceneId: string;
  text: string;
  options: { id: string; label: string; locked: boolean; lockReason?: string; check?: string }[];
  freeTextAvailable: boolean;
  /** Defesa do herói já com a armadura vestida. */
  defense: number;
  combat?: { enemies: { name: string; hp: number; maxHp: number }[]; actions: string[] };
  ending?: { kind: string; title: string };
}
