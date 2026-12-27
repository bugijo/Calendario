import { getScene, textoDaCena, type GameContext } from "../engine.ts";
import type { Effect, GameState } from "../types.ts";
import { normalize, tokens } from "./matcher.ts";
import type { ValidatedResponse } from "./protocol.ts";

/**
 * Mestre sem IA: responde a qualquer ação livre com frases prontas, de graça e sem internet.
 * Entra quando não há IA ligada, quando ela falha e quando o teto de gasto do dia acaba, para o jogador nunca ficar parado.
 * Limite: reconhece o tipo da ação por palavras-chave. Não entende detalhes nem inventa fatos da história.
 */

interface Jeito {
  /** Começos de palavra que indicam este tipo de ação. */
  pistas: string[];
  /** Sem perícia: acontece sem teste. */
  pericia?: string;
  /** Falhar machuca um pouco. */
  arriscado?: boolean;
  sucesso: string[];
  falha: string[];
}

// Usadas quando há alguém citado e presente na cena. {npc} vira o nome.
const CONVERSA: Record<string, { sucesso: string[]; falha: string[] }> = {
  persuasao: {
    sucesso: ["{npc} ouve até o fim, coça o queixo e concorda com um aceno. Você ganhou um pouco de confiança.", "Suas palavras acertam o ponto. {npc} relaxa os ombros e passa a falar mais baixo, como quem fala com amigo."],
    falha: ["{npc} ouve, mas o rosto se fecha. Hoje não.", "{npc} balança a cabeça antes de você terminar. É melhor tentar de outro jeito."],
  },
  enganacao: {
    sucesso: ["{npc} engole a história inteira, sem piscar."],
    falha: ["{npc} estreita os olhos. A história não colou."],
  },
  intimidacao: {
    sucesso: ["{npc} dá um passo para trás e mede você de novo, agora com respeito."],
    falha: ["{npc} não se mexe. O silêncio que vem depois é pior do que uma resposta."],
  },
};

const JEITOS: Jeito[] = [
  { pistas: ["mata", "atac", "golpe", "bate", "soco", "luta", "chuta"], sucesso: ["Você leva a mão à arma e mede a distância. Ninguém pede briga agora, e você guarda o golpe para a hora certa."], falha: [] },
  { pistas: ["escond", "esgue", "silen", "sorra", "sombr", "furti"], pericia: "furtividade", sucesso: ["Você some no canto mais escuro. Quem olhasse agora não veria ninguém.", "Pé ante pé, você muda de lugar sem um ruído."], falha: ["Algo estala debaixo do seu pé. Você congela, e o silêncio demora a voltar."] },
  { pistas: ["escal", "pular", "pulo", "salt", "empur", "forca", "quebr", "arromb", "nada", "corre", "levant"], pericia: "atletismo", arriscado: true, sucesso: ["Você firma o corpo, solta o ar e consegue. Os músculos ardem, mas valeu.", "No impulso certo, dá certo de primeira."], falha: ["Você calcula mal e cai de mau jeito. Dói mais no orgulho, mas também dói.", "Não cede. Você sai com o ombro latejando."] },
  { pistas: ["ment", "mint", "engan", "fing", "disfa", "blefa", "blefo"], pericia: "enganacao", sucesso: ["Você sustenta a farsa sem tremer a voz."], falha: ["A farsa desmancha no meio da frase."] },
  { pistas: ["amea", "intim", "grita", "grito", "assus"], pericia: "intimidacao", sucesso: ["Sua voz enche o lugar, e tudo em volta parece encolher."], falha: ["Sua voz ecoa e volta sozinha. Não assustou nem a poeira."] },
  { pistas: ["conve", "pedir", "peco", "negoc", "acalm", "prome", "pergu", "falar", "falo", "digo", "dizer", "cumpr", "agrad"], pericia: "persuasao", sucesso: ["Você escolhe bem as palavras, e elas caem bem."], falha: ["As palavras saem tortas. Melhor recomeçar de outro jeito."] },
  { pistas: ["exami", "inves", "analis", "estud", "pista", "revist", "vascu", "abrir", "abro"], pericia: "investigacao", sucesso: ["Você olha com calma, canto por canto. Nada de escondido escapou: o que importa aqui está à vista.", "Você junta os detalhes e fica com uma ideia clara do lugar."], falha: ["Você revira tudo e só acha poeira. Se há algo aqui, não quer ser achado."] },
  { pistas: ["olha", "olho", "escut", "ouvir", "ouco", "procu", "obser", "vigia", "espio", "espia"], pericia: "percepcao", sucesso: ["Você para e presta atenção. Agora conhece os sons do lugar, e saberia se algum mudasse.", "Seus olhos se acostumam, e o lugar perde um pouco do mistério."], falha: ["Você se concentra, mas só ouve a própria respiração."] },
  { pistas: ["magia", "feiti", "runa", "arcan", "encan", "conju"], pericia: "arcanismo", sucesso: ["O ar formiga entre os seus dedos e responde. Há magia velha por perto, e ela notou você."], falha: ["Uma faísca, um cheiro de queimado e mais nada."] },
  { pistas: ["curar", "curo", "ferid", "trata", "bande"], pericia: "medicina", sucesso: ["Você limpa, aperta e amarra com mão firme. Vai aguentar até a próxima parada."], falha: ["O curativo escorrega. Vai ter de servir assim mesmo."] },
  { pistas: ["rezar", "rezo", "orar", "ora", "deus", "prece"], pericia: "religiao", sucesso: ["Você fecha os olhos por um instante, e o peso no peito diminui."], falha: ["Você reza, mas a cabeça está em outro lugar."] },
  { pistas: ["canta", "canto", "danca", "danco", "tocar", "toco", "brinc", "piada"], sucesso: ["Por um momento a aventura espera. Você se diverte, e isso também conta.", "Não resolve nada, mas o clima fica mais leve."], falha: [] },
  { pistas: ["desca", "dormi", "durmo", "senta", "sento", "espera", "comer", "como", "beber", "bebo"], sucesso: ["Você se permite um instante de pausa. O mundo continua ali quando você levanta a cabeça."], falha: [] },
];
const QUALQUER = ["Você faz isso. O lugar segue o mesmo, e a decisão importante continua nas suas mãos.", "Feito. Nada muda por enquanto, mas foi do seu jeito.", "Você tenta. O mundo repara, anota e espera o próximo passo."];

/** Prêmio pequeno por tentar coisas novas; só nas primeiras de cada visita, para não virar fonte sem fim. */
const PREMIADAS = 2;

export function mestreLocal(ctx: GameContext, state: GameState, input: string): ValidatedResponse {
  const palavras = normalize(input).split(" ");
  const cena = getScene(ctx, state.sceneId);
  const texto = normalize(textoDaCena(ctx, state, cena));
  const [npc, pessoa] = Object.entries(ctx.campaign.npcs).find(([id, { name }]) => { if (cena.longe?.includes(id)) return false; const [primeiro] = normalize(name).split(" "); return palavras.includes(primeiro!) && texto.includes(primeiro!); }) ?? [];
  const jeito = JEITOS.find((j) => palavras.some((p) => j.pistas.some((pista) => p.startsWith(pista))));
  const escolher = (frases: string[]) => frases[(state.turn + input.length) % frases.length]!;
  const premia = state.detourCount < PREMIADAS;
  const ramo = (frases: string[], effects: Effect[]) => ({ narration: escolher(frases).replaceAll("{npc}", pessoa?.name ?? ""), effects: premia ? effects : [], next: null });

  const base = { intent: tokens(input).join(" ").slice(0, 120) };
  if (!jeito?.pericia) return { ...base, check: null, success: ramo(jeito?.sucesso ?? QUALQUER, []), failure: null };
  const conversa = pessoa && CONVERSA[jeito.pericia];
  const relacao = (delta: number): Effect[] => (conversa ? [{ type: "relation", npc: npc!, delta }] : []);
  return {
    ...base,
    check: { skill: jeito.pericia, dc: 12 },
    success: ramo(conversa ? conversa.sucesso : jeito.sucesso, [{ type: "xp", amount: 2 }, ...relacao(3)]),
    failure: ramo(conversa ? conversa.falha : jeito.falha, [...(jeito.arriscado ? [{ type: "hp", amount: -1 } as const] : []), ...relacao(-2)]),
  };
}
