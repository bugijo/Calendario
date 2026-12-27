import type { Campaign, Ruleset } from "../packages/engine/src/types.ts";
import { montarCampanha, type CampanhaCrua } from "../packages/engine/src/acervo.ts";
import { fantasiaClassica } from "../packages/engine/src/rules/fantasia-classica.ts";
import minaSilenciosa from "./campaigns/a-mina-silenciosa.json" with { type: "json" };

import listaArmaduras from "./armaduras-campanha.json" with { type: "json" };

/** Roupas que só a campanha entrega (gerado por tools/arte/biblioteca.py). */
export const armadurasDeCampanha: ReadonlySet<string> = new Set(listaArmaduras);

/** Catálogo de conteúdo. Tema novo = novo Ruleset aqui; campanha nova = novo JSON aqui. */
export const rulesets: Record<string, Ruleset> = {
  [fantasiaClassica.id]: fantasiaClassica,
};

export const campaigns: Record<string, Campaign> = {
  [minaSilenciosa.id]: montarCampanha(minaSilenciosa as CampanhaCrua, fantasiaClassica),
};
