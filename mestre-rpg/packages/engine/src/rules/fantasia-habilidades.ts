import type { HabilidadeDef } from "../types.ts";

/**
 * Habilidades de combate da Fantasia Clássica. Uma por classe já vem com o herói (`inicial`); as outras se
 * escolhem ao subir de nível. Os usos voltam no começo de cada luta.
 * Habilidade nova = mais uma entrada aqui: motor, telas e simulações leem desta lista.
 * Nomes genéricos ou do SRD (CC-BY-4.0). Nada de outras fontes.
 */
export const habilidadesFantasia: Record<string, HabilidadeDef> = {
  // Guerreiro
  "golpe-poderoso": { nome: "Golpe poderoso", descricao: "Ataque com 1d8 de dano a mais.", classes: ["guerreiro"], inicial: true, usos: 2, golpe: { dano: "1d8" } },
  "retomar-folego": { nome: "Retomar o fôlego", descricao: "Recupera 1d10+2 de vida.", classes: ["guerreiro"], usos: 1, cura: "1d10+2" },
  "surto-de-acao": { nome: "Surto de ação", descricao: "Dois ataques na mesma vez.", classes: ["guerreiro"], usos: 1, golpe: { vezes: 2 } },
  "varredura": { nome: "Varredura", descricao: "Um ataque contra cada inimigo.", classes: ["guerreiro"], usos: 1, golpe: { todos: true } },
  "postura-defensiva": { nome: "Postura defensiva", descricao: "+3 de Defesa por 3 rodadas.", classes: ["guerreiro", "paladino"], usos: 1, efeito: { rodadas: 3, defesa: 3 } },
  // Ladino
  "ataque-furtivo": { nome: "Ataque furtivo", descricao: "Ataque com +2 para acertar e 1d8 de dano a mais.", classes: ["ladino"], inicial: true, usos: 2, golpe: { acerto: 2, dano: "1d8" } },
  "passo-nas-sombras": { nome: "Passo nas sombras", descricao: "+4 de Defesa por 2 rodadas.", classes: ["ladino"], usos: 1, efeito: { rodadas: 2, defesa: 4, esquiva: 4 } },
  "ponto-vital": { nome: "Ponto vital", descricao: "Ataque com +5 para acertar e 2d6 de dano a mais.", classes: ["ladino"], usos: 1, golpe: { acerto: 5, dano: "2d6" } },
  "maos-rapidas": { nome: "Mãos rápidas", descricao: "Dois ataques na mesma vez.", classes: ["ladino", "bardo"], usos: 1, golpe: { vezes: 2 } },
  // Mago
  "misseis-magicos": { nome: "Mísseis mágicos", descricao: "Nunca erram: 3d4 de dano.", classes: ["mago"], inicial: true, usos: 2, dano: "3d4", tipo: "impacto" },
  "armadura-arcana": { nome: "Armadura arcana", descricao: "+3 de Defesa até o fim da luta.", classes: ["mago", "bruxo"], usos: 1, efeito: { rodadas: 99, defesa: 3 } },
  "raio-de-gelo": { nome: "Raio de gelo", descricao: "Nunca erra: 2d8 de dano de gelo.", classes: ["mago"], usos: 1, dano: "2d8", tipo: "gelo" },
  "bola-de-fogo": { nome: "Bola de fogo", descricao: "3d6 de dano de fogo em todos os inimigos.", classes: ["mago"], nivel: 3, usos: 1, dano: "3d6", tipo: "fogo", todos: true },
  // Clérigo
  "curar-ferimentos": { nome: "Curar ferimentos", descricao: "Recupera 1d8+3 de vida.", classes: ["clerigo"], inicial: true, usos: 1, cura: "1d8+3" },
  "chama-sagrada": { nome: "Chama sagrada", descricao: "Nunca erra: 2d6 de dano sagrado.", classes: ["clerigo"], usos: 2, dano: "2d6", tipo: "sagrado" },
  "bencao": { nome: "Bênção", descricao: "+2 para acertar e +2 de dano por 4 rodadas.", classes: ["clerigo", "paladino"], usos: 1, efeito: { rodadas: 4, acerto: 2, dano: 2 } },
  "luz-da-aurora": { nome: "Luz da aurora", descricao: "2d6 de dano sagrado em todos os inimigos.", classes: ["clerigo", "paladino"], nivel: 3, usos: 1, dano: "2d6", tipo: "sagrado", todos: true },
  "escudo-da-fe": { nome: "Escudo da fé", descricao: "+2 de Defesa por 5 rodadas.", classes: ["clerigo"], usos: 1, efeito: { rodadas: 5, defesa: 2 } },
  // Bruxo
  "drenar-vida": { nome: "Drenar vida", descricao: "Nunca erra: 1d8 de dano de sombra, e você recupera 1d6 de vida.", classes: ["bruxo"], inicial: true, usos: 2, dano: "1d8", tipo: "sombra", cura: "1d6" },
  "maldicao": { nome: "Maldição", descricao: "+3 de dano por 4 rodadas.", classes: ["bruxo"], usos: 1, efeito: { rodadas: 4, dano: 3 } },
  "rajada-dupla": { nome: "Rajada dupla", descricao: "Dois ataques na mesma vez.", classes: ["bruxo"], usos: 1, golpe: { vezes: 2 } },
  "chamas-do-pacto": { nome: "Chamas do pacto", descricao: "2d8 de dano de fogo em todos os inimigos.", classes: ["bruxo"], nivel: 3, usos: 1, dano: "2d8", tipo: "fogo", todos: true },
  // Paladino
  "punicao-divina": { nome: "Punição divina", descricao: "Ataque com 2d6 de dano a mais.", classes: ["paladino"], inicial: true, usos: 1, golpe: { dano: "2d6" } },
  "imposicao-das-maos": { nome: "Imposição das mãos", descricao: "Recupera 2d6+2 de vida.", classes: ["paladino"], usos: 1, cura: "2d6+2" },
  // Patrulheiro
  "marca-do-cacador": { nome: "Marca do caçador", descricao: "+2 de dano por 5 rodadas.", classes: ["patrulheiro"], usos: 1, efeito: { rodadas: 5, dano: 2 } },
  "tiro-certeiro": { nome: "Tiro certeiro", descricao: "Ataque com +5 para acertar e 1d8 de dano a mais.", classes: ["patrulheiro"], inicial: true, usos: 1, golpe: { acerto: 5, dano: "1d8" } },
  "tiro-duplo": { nome: "Tiro duplo", descricao: "Dois ataques na mesma vez.", classes: ["patrulheiro"], usos: 1, golpe: { vezes: 2 } },
  "chuva-de-flechas": { nome: "Chuva de flechas", descricao: "2d6 de dano em todos os inimigos.", classes: ["patrulheiro"], nivel: 3, usos: 1, dano: "2d6", tipo: "perfuracao", todos: true },
  "ervas-do-mato": { nome: "Ervas do mato", descricao: "Recupera 1d8+2 de vida.", classes: ["patrulheiro"], usos: 1, cura: "1d8+2" },
  // Bardo
  "palavra-de-cura": { nome: "Palavra de cura", descricao: "Recupera 1d6+3 de vida.", classes: ["bardo"], inicial: true, usos: 2, cura: "1d6+3" },
  "inspiracao": { nome: "Inspiração", descricao: "+2 para acertar e +1 de dano por 5 rodadas.", classes: ["bardo"], usos: 1, efeito: { rodadas: 5, acerto: 2, dano: 1 } },
  "zombaria": { nome: "Zombaria cruel", descricao: "Nunca erra: 2d6 de dano.", classes: ["bardo"], usos: 2, dano: "2d6", tipo: "impacto" },
  "onda-de-trovao": { nome: "Onda de trovão", descricao: "2d8 de dano em todos os inimigos.", classes: ["mago", "bardo"], usos: 1, dano: "2d8", tipo: "impacto", todos: true },
};
