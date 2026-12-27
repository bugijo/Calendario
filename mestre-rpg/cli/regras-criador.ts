/** Gera content/art/catalogo/regras.json: a frase de regra de cada arma, escudo e roupa que o criador mostra. `npm run regras` */
import { writeFileSync } from "node:fs";
import { rulesets } from "../content/index.ts";
import { regrasDoCriador } from "../packages/engine/src/index.ts";

const destino = new URL("../content/art/catalogo/regras.json", import.meta.url);
writeFileSync(destino, JSON.stringify(regrasDoCriador(rulesets["fantasia-classica"]!), null, 1) + "\n");
