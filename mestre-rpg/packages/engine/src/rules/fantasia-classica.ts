import type { Ruleset } from "../types.ts";
import { acervoFantasia } from "./fantasia-acervo.ts";
import { habilidadesFantasia } from "./fantasia-habilidades.ts";

/**
 * Tema 1: Fantasia Clássica. Compatível com o SRD 5.x (CC-BY-4.0).
 * Não use nomes ou conteúdos fora do SRD (ver docs/GDD.md, seção Jurídico).
 *
 * Um tema futuro (ex.: "paranormal") é outro arquivo como este, com seus
 * próprios atributos/perícias/classes, e o motor continua o mesmo.
 */
export const fantasiaClassica: Ruleset = {
  id: "fantasia-classica",
  name: "Fantasia Clássica",
  proficiencyBonus: 2,
  acervo: acervoFantasia,
  habilidades: habilidadesFantasia,
  attributes: [
    { id: "FOR", name: "Força" },
    { id: "DES", name: "Destreza" },
    { id: "CON", name: "Constituição" },
    { id: "INT", name: "Inteligência" },
    { id: "SAB", name: "Sabedoria" },
    { id: "CAR", name: "Carisma" },
  ],
  skills: [
    { id: "atletismo", name: "Atletismo", attribute: "FOR" },
    { id: "acrobacia", name: "Acrobacia", attribute: "DES" },
    { id: "furtividade", name: "Furtividade", attribute: "DES" },
    { id: "ladinagem", name: "Ladinagem", attribute: "DES" },
    { id: "arcanismo", name: "Arcanismo", attribute: "INT" },
    { id: "investigacao", name: "Investigação", attribute: "INT" },
    { id: "historia", name: "História", attribute: "INT" },
    { id: "religiao", name: "Religião", attribute: "INT" },
    { id: "percepcao", name: "Percepção", attribute: "SAB" },
    { id: "intuicao", name: "Intuição", attribute: "SAB" },
    { id: "sobrevivencia", name: "Sobrevivência", attribute: "SAB" },
    { id: "medicina", name: "Medicina", attribute: "SAB" },
    { id: "persuasao", name: "Persuasão", attribute: "CAR" },
    { id: "enganacao", name: "Enganação", attribute: "CAR" },
    { id: "intimidacao", name: "Intimidação", attribute: "CAR" },
  ],
  classes: [
    {
      id: "guerreiro", name: "Guerreiro", tier: "free", hitDie: 10,
      skills: ["atletismo", "intimidacao", "percepcao"],
      attack: { name: "Golpe de espada", attribute: "FOR", damage: "1d8" },
      description: "Treinado em armas e armaduras. Aguenta mais e bate mais forte.",
    },
    {
      id: "ladino", name: "Ladino", tier: "free", hitDie: 8,
      skills: ["furtividade", "ladinagem", "enganacao", "acrobacia"],
      attack: { name: "Punhal certeiro", attribute: "DES", damage: "1d6" },
      description: "Ágil e esperto. Abre fechaduras, desarma armadilhas e ataca nas sombras.",
    },
    {
      id: "mago", name: "Mago", tier: "free", hitDie: 6,
      skills: ["arcanismo", "historia", "investigacao"],
      attack: { name: "Raio de fogo", attribute: "INT", damage: "1d10", magico: true, tipo: "fogo" },
      description: "Estudioso das artes arcanas. Frágil, mas resolve problemas que espadas não resolvem.",
    },
    {
      id: "clerigo", name: "Clérigo", tier: "free", hitDie: 8,
      skills: ["religiao", "medicina", "intuicao", "persuasao"],
      attack: { name: "Maça abençoada", attribute: "SAB", damage: "1d8" },
      description: "Servo de uma divindade. Cura, protege e enfrenta os mortos-vivos.",
    },
    {
      id: "bruxo", name: "Bruxo", tier: "premium", hitDie: 8,
      skills: ["arcanismo", "enganacao", "intimidacao"],
      attack: { name: "Rajada sombria", attribute: "CAR", damage: "1d10", magico: true, tipo: "sombra" },
      description: "Fez um pacto com um patrono. Poder em troca de favores e consequências.",
    },
    {
      id: "paladino", name: "Paladino", tier: "premium", hitDie: 10,
      skills: ["atletismo", "persuasao", "religiao"],
      attack: { name: "Golpe sagrado", attribute: "FOR", damage: "1d8" },
      description: "Guerreiro sagrado preso a um juramento. Seus votos abrem e fecham caminhos.",
    },
    {
      id: "patrulheiro", name: "Patrulheiro", tier: "premium", hitDie: 10,
      skills: ["sobrevivencia", "percepcao", "furtividade"],
      attack: { name: "Flecha precisa", attribute: "DES", damage: "1d8" },
      description: "Caçador das terras selvagens. Rastreia, doma feras e conhece cada trilha.",
    },
    {
      id: "bardo", name: "Bardo", tier: "premium", hitDie: 8,
      skills: ["persuasao", "enganacao", "historia", "intuicao"],
      attack: { name: "Nota cortante", attribute: "CAR", damage: "1d8", magico: true, tipo: "impacto" },
      description: "Artista e contador de histórias. Convence qualquer um de quase qualquer coisa.",
    },
  ],
  races: [
    { id: "humano", name: "Humano", tier: "free", attributeBonus: { FOR: 1, DES: 1, CON: 1, INT: 1, SAB: 1, CAR: 1 }, description: "Versáteis e ambiciosos." },
    { id: "anao", name: "Anão", tier: "free", attributeBonus: { CON: 2, FOR: 1 }, skills: ["historia"], description: "Robustos, teimosos e mestres da pedra." },
    { id: "elfo", name: "Elfo", tier: "free", attributeBonus: { DES: 2, INT: 1 }, skills: ["percepcao"], description: "Graciosos, de sentidos aguçados e memória longa." },
    { id: "halfling", name: "Halfling", tier: "free", attributeBonus: { DES: 2, CAR: 1 }, skills: ["furtividade"], description: "Pequenos, sortudos e difíceis de notar." },
    { id: "draconato", name: "Draconato", tier: "premium", attributeBonus: { FOR: 2, CAR: 1 }, skills: ["intimidacao"], description: "Descendentes de dragões, com sopro elemental." },
    { id: "tiefling", name: "Tiefling", tier: "premium", attributeBonus: { CAR: 2, INT: 1 }, skills: ["enganacao"], description: "Marcados por uma herança infernal. Desconfiança por onde passam." },
    { id: "meio-orc", name: "Meio-Orc", tier: "premium", attributeBonus: { FOR: 2, CON: 1 }, skills: ["intimidacao"], description: "Fortes e resistentes. Difíceis de derrubar." },
  ],
};
