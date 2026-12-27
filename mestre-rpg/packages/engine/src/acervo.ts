import type { Campaign, EnemyDef, ItemDef, Ruleset, TipoDano } from "./types.ts";

type ComBase<T> = Partial<T> & { base?: string };
/** Campanha como está no JSON: inimigo e item podem ser só `{ "base": "<id do acervo>" }`, trocando o que quiserem. */
export type CampanhaCrua = Omit<Campaign, "enemies" | "items"> & { enemies: Record<string, ComBase<EnemyDef>>; items: Record<string, ComBase<ItemDef>> };

/** Junta a ficha do acervo com o que a campanha mudou. */
export function montarCampanha(crua: CampanhaCrua, ruleset: Ruleset): Campaign {
  const juntar = <T extends object>(lista: Record<string, ComBase<T>>, fichas: Record<string, T> | undefined, tipo: string) =>
    Object.fromEntries(
      Object.entries(lista).map(([id, { base, ...proprio }]) => {
        if (base && !fichas?.[base]) throw new Error(`Campanha ${crua.id}: ${tipo} "${id}" usa a base "${base}", que não existe no acervo.`);
        return [id, { ...(base ? fichas![base] : undefined), ...proprio } as T];
      }),
    );
  return { ...crua, enemies: juntar<EnemyDef>(crua.enemies, ruleset.acervo?.monstros, "inimigo"), items: juntar<ItemDef>(crua.items, ruleset.acervo?.itens, "item") };
}

export const NOME_DO_DANO: Record<TipoDano, string> = {
  corte: "corte", perfuracao: "perfuração", impacto: "impacto", fogo: "fogo", gelo: "gelo", raio: "raio", acido: "ácido", veneno: "veneno", sombra: "sombra", sagrado: "sagrado",
};

/** Uma frase por arma e por peça da mão esquerda, para o criador e o guarda-roupa. */
export function regrasDoCriador(ruleset: Ruleset): Record<string, string> {
  const { armas = {}, escudos = {} } = ruleset.acervo ?? {};
  const classe = (id: string) => ruleset.classes.find((c) => c.id === id)?.name ?? id;
  const frases: Record<string, string> = {};
  for (const [id, a] of Object.entries(armas)) frases[id] = `Dano ${a.dano} de ${NOME_DO_DANO[a.tipo]}${a.acerto ? `, ${a.acerto > 0 ? "+" : ""}${a.acerto} no acerto` : ""}. ${a.nota}`;
  for (const [id, e] of Object.entries(escudos)) {
    const partes = [e.defesa && `+${e.defesa} de Defesa`, e.acerto && `${e.acerto > 0 ? "+" : ""}${e.acerto} no acerto`, e.resiste && `metade do dano de ${e.resiste.map((t) => NOME_DO_DANO[t]).join(" e ")}`].filter(Boolean);
    frases[id] = partes.length ? `${partes.join(", ")}${e.classes ? ` (só para ${e.classes.map(classe).join(" e ")})` : ""}.`.replace(/^./, (l) => l.toUpperCase()) : "Só visual.";
  }
  return frases;
}
