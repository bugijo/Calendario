import { textoDaCena, type GameContext } from "../engine.ts";
import { equipamento, pecaDe } from "../hero.ts";
import type { FreeTextConfig, GameState } from "../types.ts";
import { mestreLocal } from "./local.ts";
import { normalize } from "./matcher.ts";
import { LIMITS, type AiEffect, type MestreBranch, type MestreResponse } from "./protocol.ts";

export interface MestrePrompt {
  system: string;
  user: string;
  /** Versão para modelo pequeno (IA no próprio computador). */
  curto?: PromptCurto;
}

/**
 * Modelo pequeno não dá conta de narrar, escolher teste e guardar segredo ao mesmo tempo.
 * Aqui o jogo decide o teste e só conta o que o herói já pode saber; a IA só narra.
 */
export interface PromptCurto {
  mensagens: { role: "system" | "user" | "assistant"; content: string }[];
  /** Textos que a IA precisa escrever. */
  campos: ("resultado" | "sucesso" | "falha")[];
  /** Junta os textos da IA com o que o jogo decidiu, no formato de sempre. */
  montar(textos: Record<string, string>): MestreResponse;
}

/** Golpe, escudo e armadura que o herói está usando, pelo nome. */
export function emUso({ campaign, ruleset }: GameContext, hero: GameState["hero"]): string {
  const roupa = pecaDe(hero.aparencia, "roupa");
  const armadura = roupa && Object.entries(campaign.items).find(([id, d]) => d.veste === roupa && hero.inventory.includes(id))?.[1].name;
  const duasMaos = ruleset.acervo?.armas[pecaDe(hero.aparencia, "arma") ?? ""]?.duasMaos;
  const escudo = duasMaos ? undefined : ruleset.acervo?.escudos[pecaDe(hero.aparencia, "escudo") ?? ""]?.nome;
  return [`ataque com ${equipamento(campaign, ruleset, hero).nome}`, escudo ?? "sem escudo", armadura].filter(Boolean).join(", ");
}

/**
 * Monta o pedido ao Mestre de IA.
 *
 * O ponto que resolve "o narrador esquece": a memória NÃO é o histórico do chat.
 * A cada jogada mandamos o ESTADO estruturado (acordos, relações, flags,
 * inventário), que vem do banco e nunca se perde. O histórico vai curto.
 */
export function buildPrompt(
  ctx: GameContext,
  state: GameState,
  freeText: FreeTextConfig,
  input: string,
  language = "português do Brasil",
): MestrePrompt {
  const { campaign, ruleset } = ctx;
  const hero = state.hero;
  const cls = ruleset.classes.find((c) => c.id === hero.classId);
  const race = ruleset.races.find((r) => r.id === hero.raceId);
  const scene = campaign.scenes[state.sceneId]!;

  const system = `Você é o Mestre de um RPG de texto de ${ruleset.name}. Narre em ${language}, em segunda pessoa ("você"), com frases curtas, vivas e concretas. Máximo de ${LIMITS.narrationChars} caracteres por narração.

REGRAS DO MESTRE:
1. O jogador fez uma ação LIVRE fora das opções do roteiro. Resolva-a de forma justa e criativa, coerente com a cena e com o estado abaixo.
2. Você NÃO decide se ações arriscadas dão certo: peça um TESTE (perícia + CD) e escreva os dois resultados, "sucesso" e "falha". O jogo rola o dado. CD: 8 fácil, 12 médio, 15 difícil, 18 muito difícil. Ações sem risco não têm teste: use "resultado".
3. Falha muda a história, não a encerra.
4. Respeite os ACORDOS ativos e as RELAÇÕES. NPCs lembram do que o herói fez.
5. O herói só tem o que está em "Em uso" e no inventário, e o que está em uso não muda de dono: se o jogador quiser dar ou vender, quem recebe recusa de um jeito que combine com a cena. NÃO invente itens, ouro grande, aliados poderosos ou atalhos que pulem a história. NÃO revele segredos das notas do Mestre antes da hora.
6. Recuse com bom humor, dentro da ficção, ações impossíveis ou fora do tom (sem conteúdo explícito).
7. Em "proxima" use "ficar" (continua nesta cena)${freeText.returnTo.length ? ` ou, quando a ação levar para lá, um destes ids: ${freeText.returnTo.join(", ")}` : ""}. O jogador pode agir quantas vezes quiser: não o apresse, mas dê pistas do caminho da história.
8. Termine a narração deixando claro o que o herói pode fazer em seguida.
9. Não escreva o nome do herói na narração: use sempre "você".

Responda SOMENTE com JSON neste formato:
{"intencao":"resumo curto do que o jogador quer",
 "teste":{"pericia":"<id>","cd":12} ou null,
 "resultado":{"narracao":"...","efeitos":[],"proxima":"ficar"}   (quando NÃO há teste)
 "sucesso":{...}, "falha":{...}                                  (quando HÁ teste)
}
Efeitos permitidos (opcionais, no máximo 4): {"tipo":"relacao","npc":"<id>","delta":-10..10}, {"tipo":"acordo","id":"curto","npc":"<id>","texto":"..."}, {"tipo":"resolver_acordo","id":"<id>","status":"cumprido|quebrado"}, {"tipo":"pv","valor":-4..0}, {"tipo":"ouro","valor":-10..5}, {"tipo":"usar_item","item":"<id do inventário>"}${campaign.aiAllowedFlags?.length ? `, {"tipo":"flag","flag":"${campaign.aiAllowedFlags.join("|")}"}` : ""}.
Perícias (id): ${ruleset.skills.map((s) => s.id).join(", ")}.`;

  const npcs = Object.entries(campaign.npcs)
    .map(([id, n]) => `- ${id}: ${n.name}. ${n.description} (relação com o herói: ${state.relations[id] ?? 0})`)
    .join("\n");
  const agreements = state.agreements.length
    ? state.agreements.map((a) => `- [${a.status}] (${a.id}) com ${a.npc}: ${a.text}`).join("\n")
    : "- nenhum";
  const inventory = hero.inventory.length
    ? hero.inventory.map((i) => `${i} (${campaign.items[i]?.name ?? i})`).join(", ")
    : "vazio";
  const flags = Object.entries(state.flags).filter(([, v]) => v).map(([k]) => k).join(", ") || "nenhuma";
  const recent = state.log
    .filter((l) => l.kind !== "sistema")
    .slice(-6)
    .map((l) => `${l.kind === "acao" ? "JOGADOR" : "NARRAÇÃO"}: ${l.text}`)
    .join("\n");

  const user = `CAMPANHA: ${campaign.title}. ${campaign.summary}

HERÓI: ${hero.name}, ${race?.name} ${cls?.name}, nível ${hero.level}. PV ${hero.hp}/${hero.maxHp}. Ouro ${hero.gold}.
Perícias treinadas: ${hero.skills.join(", ")}.
Em uso: ${emUso(ctx, hero)}.
Inventário: ${inventory}.

NPCS:
${npcs}

ACORDOS:
${agreements}

FATOS JÁ ACONTECIDOS (flags): ${flags}

CENA ATUAL:
${textoDaCena(ctx, state, scene)}
${linhaLonge(ctx, state)}
NOTAS DO MESTRE (secretas):
${freeText.dmNotes}

ÚLTIMOS ACONTECIMENTOS:
${recent}

AÇÃO LIVRE DO JOGADOR:
"""${input}"""`;

  return { system, user, curto: promptCurto(ctx, state, input) };
}

/** Quem é citado na cena, mas não está nela. */
function linhaLonge(ctx: GameContext, state: GameState): string {
  const nomes = ctx.campaign.scenes[state.sceneId]!.longe?.map((id) => ctx.campaign.npcs[id]!.name);
  return nomes?.length ? `LONGE DAQUI (não aparecem, não falam, não respondem): ${nomes.join(", ")}.\n` : "";
}

const EXEMPLOS: [string, string][] = [
  ["Ação do herói: pulo do telhado batendo os braços para voar\nEscreva: resultado", '{"resultado":"Você salta, bate os braços duas vezes e despenca em cima de um monte de feno. As galinhas saem correndo. Um velho tira o cachimbo da boca: — Bonito. De novo. Você cospe a palha e se levanta, com os pés bem firmes no chão."}'],
  ["Ação do herói: ofereço minha espada como pagamento\nEscreva: resultado", '{"resultado":"Você põe a espada em cima da mesa. O homem olha para a lâmina, depois para você, e a empurra de volta com um dedo. — E vai lutar com o quê, com a colher? Guarde isso. A dívida pode esperar."}'],
  ["Ação do herói: tento ouvir atrás da porta\nEscreva: sucesso, falha", '{"sucesso":"Você encosta o ouvido na madeira fria e prende a respiração. Duas vozes discutem baixinho, e uma cadeira arrasta. Ninguém percebeu você.","falha":"Você encosta o ouvido na porta e a dobradiça geme. As vozes param na mesma hora. Quem estava falando agora escuta você."}'],
];

function promptCurto(ctx: GameContext, state: GameState, input: string): PromptCurto {
  const { check, success, failure } = mestreLocal(ctx, state, input);
  const cena = textoDaCena(ctx, state, ctx.campaign.scenes[state.sceneId]!);
  const lida = normalize(cena).split(" ");
  const { longe = [] } = ctx.campaign.scenes[state.sceneId]!;
  const presentes = Object.entries(ctx.campaign.npcs).filter(([id]) => !longe.includes(id)).map(([, n]) => n).filter((n) => lida.includes(normalize(n.name).split(" ")[0]!)).map((n) => `${n.name}: ${n.description}`).join("\n");
  const campos: PromptCurto["campos"] = check ? ["sucesso", "falha"] : ["resultado"];
  const antes = state.log.filter((l) => l.kind === "mestre").slice(-1).map((l) => l.text.slice(0, 300)).join("");
  const system = `Você narra um RPG de fantasia em português do Brasil. Conte o que acontece logo depois da ação do herói.
- Fale com o jogador por "você". Use 2 ou 3 frases curtas: o que o herói faz e como alguém da cena reage.
- O mundo é realista: ninguém voa nem faz o impossível. O herói não ganha nem perde objetos: se ele oferecer o que usa, a pessoa recusa e devolve.
- Ninguém sai da cena e nada importante da história se resolve agora.
- Só aparecem as PESSOAS listadas e gente sem nome. Não invente monstros, parentes, segredos nem fatos: se perguntarem algo que não está na CENA, a pessoa diz que não sabe.
- Responda à ação escrita, com detalhes dela, sem repetir frases nem gestos anteriores (nada de balançar a cabeça ou suspirar).`;
  const user = `CENA:
${cena}

PESSOAS:
${presentes || "ninguém importante"}
${linhaLonge(ctx, state)}
O herói usa: ${emUso(ctx, state.hero)}.
${antes && `Já foi narrado (não repita): ${antes}\n`}
Ação do herói: ${input}
Escreva: ${campos.join(", ")}`;
  const ramo = (texto: string | undefined, efeitos: typeof success.effects): MestreBranch => ({
    narracao: texto ?? "",
    proxima: "ficar",
    efeitos: efeitos.flatMap((e): AiEffect[] => (e.type === "relation" ? [{ tipo: "relacao", npc: e.npc, delta: e.delta }] : e.type === "hp" ? [{ tipo: "pv", valor: e.amount }] : [])),
  });
  return {
    campos,
    mensagens: [
      { role: "system", content: system },
      ...EXEMPLOS.flatMap(([u, a]) => [{ role: "user" as const, content: u }, { role: "assistant" as const, content: a }]),
      { role: "user", content: user },
    ],
    montar: (t) =>
      check
        ? { intencao: input, teste: { pericia: check.skill, cd: check.dc }, sucesso: ramo(t.sucesso, success.effects), falha: ramo(t.falha, failure?.effects ?? []) }
        : { intencao: input, teste: null, resultado: ramo(t.resultado, success.effects) },
  };
}
