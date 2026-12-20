import { interpolate, type GameContext } from "../engine.ts";
import type { FreeTextConfig, GameState } from "../types.ts";
import { LIMITS } from "./protocol.ts";

export interface MestrePrompt {
  system: string;
  user: string;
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
  const remaining = freeText.maxDetour - state.detourCount - 1;

  const system = `Você é o Mestre de um RPG de texto de ${ruleset.name}. Narre em ${language}, em segunda pessoa ("você"), com frases curtas, vivas e concretas. Máximo de ${LIMITS.narrationChars} caracteres por narração.

REGRAS DO MESTRE:
1. O jogador fez uma ação LIVRE fora das opções do roteiro. Resolva-a de forma justa e criativa, coerente com a cena e com o estado abaixo.
2. Você NÃO decide se ações arriscadas dão certo: peça um TESTE (perícia + CD) e escreva os dois resultados, "sucesso" e "falha". O jogo rola o dado. CD: 8 fácil, 12 médio, 15 difícil, 18 muito difícil. Ações sem risco não têm teste: use "resultado".
3. Falha muda a história, não a encerra.
4. Respeite os ACORDOS ativos e as RELAÇÕES. NPCs lembram do que o herói fez.
5. NÃO invente itens, ouro grande, aliados poderosos ou atalhos que pulem a história. NÃO revele segredos das notas do Mestre antes da hora.
6. Recuse com bom humor, dentro da ficção, ações impossíveis ou fora do tom (sem conteúdo explícito).
7. Conduza de volta ao roteiro: em "proxima" use "ficar" (continua nesta cena) ou um destes ids: ${freeText.returnTo.join(", ")}. ${remaining <= 0 ? "Esta é a ÚLTIMA troca livre nesta cena: use um id de retorno." : `Restam ${remaining} trocas livres nesta cena.`}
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
Inventário: ${inventory}.

NPCS:
${npcs}

ACORDOS:
${agreements}

FATOS JÁ ACONTECIDOS (flags): ${flags}

CENA ATUAL:
${interpolate(ctx, state, scene.text)}

NOTAS DO MESTRE (secretas):
${freeText.dmNotes}

ÚLTIMOS ACONTECIMENTOS:
${recent}

AÇÃO LIVRE DO JOGADOR:
"""${input}"""`;

  return { system, user };
}
