import type { Campaign, Ruleset } from "../packages/engine/src/types.ts";
import { fantasiaClassica } from "../packages/engine/src/rules/fantasia-classica.ts";
import minaSilenciosa from "./campaigns/a-mina-silenciosa.json" with { type: "json" };

/** Catálogo de conteúdo. Tema novo = novo Ruleset aqui; campanha nova = novo JSON aqui. */
export const rulesets: Record<string, Ruleset> = {
  [fantasiaClassica.id]: fantasiaClassica,
};

export const campaigns: Record<string, Campaign> = {
  [minaSilenciosa.id]: minaSilenciosa as Campaign,
};
