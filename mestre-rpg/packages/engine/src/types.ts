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
  /** Fichas prontas do tema: monstros, armas, escudos e itens. Os ids são os mesmos da arte. */
  acervo?: Acervo;
  /** Habilidades de combate do tema, por id. */
  habilidades?: Record<string, HabilidadeDef>;
}

export interface Acervo {
  monstros: Record<string, EnemyDef>;
  armas: Record<string, ArmaDef>;
  escudos: Record<string, EscudoDef>;
  itens: Record<string, ItemDef>;
}

export interface ArmaDef {
  nome: string;
  dano: string;
  tipo: TipoDano;
  acerto?: number;
  /** Crítico a partir deste número no d20 (padrão 20). */
  critico?: number;
  /** Soma no acerto contra Defesa 15 ou mais. */
  furaDefesa?: number;
  /** Soma na Defesa de quem segura. */
  defesa?: number;
  /** Ocupa as duas mãos: o que estiver na esquerda não conta. */
  duasMaos?: boolean;
  longe?: boolean;
  /** Bônus na mão de quem usa magia; aí o dano é o da classe e o tipo é o da arma. */
  foco?: { acerto?: number; dano?: number };
  nota: string;
}

/** Mão esquerda: escudo, instrumento, orbe, símbolo ou luz. */
export interface EscudoDef {
  nome: string;
  defesa: number;
  acerto?: number;
  resiste?: TipoDano[];
  /** Só estas classes ganham o bônus. */
  classes?: string[];
}

export interface ClassDef {
  id: string;
  name: string;
  /** "free" = disponível para todos; "premium" = desbloqueio pago. */
  tier: Tier;
  hitDie: number;
  skills: string[];
  /** Ataque padrão no combate. */
  attack: { name: string; attribute: string; damage: string; /** Usa magia: o golpe é da classe, e a arma serve de foco. */ magico?: boolean; tipo?: TipoDano };
  description: string;
}

/** Habilidade de combate: gasta a vez e um uso. Pode juntar golpe, dano certo, cura e efeito. */
export interface HabilidadeDef {
  nome: string;
  descricao: string;
  /** Classes que podem ter. */
  classes: string[];
  /** Já vem com o herói novo. */
  inicial?: boolean;
  /** A partir de que nível dá para escolher (padrão 1). */
  nivel?: number;
  /** Usos por luta. */
  usos: number;
  /** Ataque com a arma: dano e acerto a mais, mais de uma vez, ou um contra cada inimigo. */
  golpe?: { dano?: string; acerto?: number; vezes?: number; todos?: boolean };
  /** Dano que não precisa acertar. */
  dano?: string;
  tipo?: TipoDano;
  /** O dano pega todos os inimigos. */
  todos?: boolean;
  cura?: string;
  efeito?: EfeitoDef;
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
  /** Habilidades de combate. Partida antiga não tem: valem as iniciais da classe. */
  habilidades?: string[];
  /** Níveis que subiu e ainda não escolheu o que ganhar. */
  pontos?: number;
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
  /** Armadura: corta pela metade o dano destes tipos enquanto estiver vestida. */
  resiste?: TipoDano[];
  /** Arma especial da campanha: id da arma. Na mão de quem tem o item, soma `bonus` no acerto e no dano. */
  arma?: string;
  bonus?: number;
  /** Dá para usar no combate; gasta o item e a vez. */
  uso?: UsoDef;
}

export interface UsoDef {
  verbo: "beber" | "usar" | "jogar" | "passar" | "ler";
  cura?: string;
  dano?: string;
  tipo?: TipoDano;
  /** O dano pega todos os inimigos. */
  todos?: boolean;
  efeito?: EfeitoDef;
  soMagia?: boolean;
}

export interface EfeitoDef {
  rodadas: number;
  acerto?: number;
  dano?: number;
  defesa?: number;
  /** Ataques a mais por rodada. */
  golpes?: number;
  /** Soma no teste de Acrobacia contra sopro. */
  esquiva?: number;
  resiste?: TipoDano[] | "tudo";
  anulaSopro?: boolean;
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
  /** Força do bicho: um herói deste nível, sozinho, costuma vencer. */
  nivel?: number;
  tipoDano?: TipoDano;
  /** Sofre uma vez e meia o dano destes tipos. */
  fraco?: TipoDano[];
  /** Sofre metade do dano destes tipos. */
  resiste?: TipoDano[];
  /** Ataque de sopro (dragões e afins). Sem isso: só golpe comum. */
  sopro?: SoproDef;
}

export const TIPOS_DE_SOPRO = ["fogo", "gelo", "raio", "veneno", "acido", "sombra"] as const;
export type TipoDeSopro = (typeof TIPOS_DE_SOPRO)[number];
export const TIPOS_DE_DANO = [...TIPOS_DE_SOPRO, "corte", "perfuracao", "impacto", "sagrado"] as const;
export type TipoDano = (typeof TIPOS_DE_DANO)[number];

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
  /** Parágrafos que só aparecem quando a condição vale: é assim que a cena lembra do que o herói fez. */
  variacoes?: { requires: Condition; text: string }[];
  /** Ids de quem o texto cita, mas não está aqui: o Mestre não pode fazer a pessoa falar nem aparecer. */
  longe?: string[];
  onEnter?: Effect[];
  options?: Option[];
  /** O que o Mestre de IA sabe desta cena. Sem isso ele improvisa só com o texto dela. */
  freeText?: FreeTextConfig;
  combat?: CombatDef;
  ending?: { kind: "vitoria" | "derrota" | "neutro"; title: string };
}

export interface FreeTextConfig {
  /** Notas do Mestre: o que a IA precisa saber e o que não pode revelar. */
  dmNotes: string;
  /** Para onde a IA pode devolver o jogador. */
  returnTo: string[];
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
  /** Vale o primeiro desvio cuja condição bater, já com os efeitos aplicados; sem nenhum, vai para `goto`. */
  desvios?: { requires: Condition; goto: string }[];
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
  /** Quantas trocas de texto livre seguidas na cena atual. Só conta: não limita. */
  detourCount: number;
  combat?: CombatState;
  /** Semente + contador: dados reproduzíveis (anti-trapaça e depuração). */
  rng: { seed: number; calls: number };
  /** Histórico curto para a IA e para o jogador reler. */
  log: LogEntry[];
  finished?: { kind: string; title: string };
  /** Cenas por onde passou e lutas vencidas, para o resumo do final. Partida antiga pode não ter. */
  visitadas?: string[];
  vitorias?: number;
  /** Visual com que o herói foi criado, para jogar de novo com ele. */
  visualInicial?: Aparencia;
}

/** O que a tela final conta da partida. */
export interface ResumoDaAventura {
  numeros: [string, string][];
  promessas: { texto: string; situacao: string }[];
  opinioes: string[];
  totalDeFinais: number;
}

export interface CombatState {
  enemies: { id: string; name: string; hp: number; maxHp: number; /** Encheu o peito: sopra na próxima vez dele. */ soproPronto?: boolean }[];
  round: number;
  /** Quem age antes, do maior para o menor. Partida antiga não tem: o herói começa. */
  ordem?: { quem: "heroi" | number; valor: number }[];
  /** Há inimigo mais rápido que o herói e ele ainda não agiu. */
  espera?: boolean;
  /** Usos gastos de cada habilidade nesta luta. */
  usos?: Record<string, number>;
  /** Dano que o herói causou e sofreu, para o resumo. */
  causado?: number;
  sofrido?: number;
  /** O que o herói bebeu ou usou e ainda vale. */
  efeitos?: (EfeitoDef & { nome: string; restam: number })[];
}

/** O que aconteceu no combate, em dados, para a tela animar. "heroi" ou a posição do inimigo na lista. */
export type Lance =
  | { tipo: "golpe"; de: "heroi" | number; em: "heroi" | number; acertou: boolean; dano: number; critico: boolean; hp: number; sopro?: TipoDeSopro; /** Tipo do dano. */ dor?: TipoDano; longe?: boolean }
  | { tipo: "item"; item: string; verbo: UsoDef["verbo"] }
  | { tipo: "folego"; de: number; sopro: TipoDeSopro }
  | { tipo: "cura"; quanto: number; hp: number }
  | { tipo: "fuga"; ok: boolean };

/** Rolagem de d20 do herói, em dados, para a tela mostrar o dado. */
export interface Dado {
  titulo: string;
  d20: number;
  bonus: number;
  total: number;
  /** Número a alcançar e o que ele é. */
  alvo: number;
  contra: string;
  ok: boolean;
  critico?: boolean;
}

/** Resumo de uma luta vencida. */
export interface ResumoDaLuta {
  inimigos: string[];
  rodadas: number;
  causado: number;
  sofrido: number;
  ganhos: string[];
}

export interface LogEntry {
  lance?: Lance;
  dado?: Dado;
  luta?: ResumoDaLuta;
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
  /** Defesa do herói já com armadura, arma e escudo. */
  defense: number;
  combat?: {
    enemies: { name: string; hp: number; maxHp: number; fraco?: TipoDano[]; resiste?: TipoDano[] }[];
    actions: string[];
    /** Itens que dá para usar agora (a ação também está em `actions`). */
    itens: { acao: string; nome: string; descricao: string; quantos: number }[];
    efeitos: string[];
    ordem: { quem: "heroi" | number; valor: number }[];
    /** Os inimigos mais rápidos agem primeiro: a única ação é `iniciar`. */
    espera: boolean;
  };
  habilidades: { id: string; acao: string; nome: string; descricao: string; usos: number; restam: number }[];
  /** Subiu de nível e ainda não escolheu. */
  nivel?: { escolhas: number; atributos: { id: string; nome: string; antes: number; depois: number }[]; habilidades: { id: string; nome: string; descricao: string }[] };
  /** Itens do herói, na ordem do inventário. `veste` e `arma` são peças do criador. */
  inventario: { id: string; nome: string; descricao: string; veste?: string; arma?: string }[];
  /** O golpe do herói com o que está na mão. */
  ataque: { nome: string; dano: string; /** Do menor ao maior dano sem crítico. */ faixa: [number, number]; acerto: number; tipo: TipoDano; nota?: string };
  ending?: { kind: string; title: string; resumo: ResumoDaAventura };
}
