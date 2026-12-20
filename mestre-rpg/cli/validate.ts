import { validateCampaign } from "../packages/engine/src/validate.ts";
import { campaigns, rulesets } from "../content/index.ts";

let failed = false;
for (const c of Object.values(campaigns)) {
  const ruleset = rulesets[c.rulesetId];
  if (!ruleset) {
    console.log(`✗ ${c.id}: tema "${c.rulesetId}" não existe`);
    failed = true;
    continue;
  }
  const r = validateCampaign(c, ruleset);
  const s = r.stats;
  console.log(`${r.errors.length ? "✗" : "✓"} ${c.title} (${c.id}): ${s.scenes} cenas, ${s.endings} finais, ${s.options} opções, ${s.checks} testes, ${s.freeTextScenes} cenas com texto livre`);
  r.errors.forEach((e) => console.log(`   ERRO  ${e}`));
  r.warnings.forEach((w) => console.log(`   aviso ${w}`));
  if (r.errors.length) failed = true;
}
process.exit(failed ? 1 : 0);
