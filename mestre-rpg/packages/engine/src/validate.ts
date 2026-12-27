import { roll } from "./dice.ts";
import { TIPOS_DE_DANO, TIPOS_DE_SOPRO, type Campaign, type Condition, type Effect, type Outcome, type Ruleset } from "./types.ts";

/**
 * Validador de campanha: roda ANTES de publicar. Pega na hora do build os
 * erros que viram bug na mão do jogador: cena que não existe, beco sem saída,
 * opção que trava, inimigo/item/perícia com nome errado, final inalcançável.
 */
export interface ValidationReport {
  errors: string[];
  warnings: string[];
  stats: { scenes: number; endings: number; options: number; checks: number; freeTextScenes: number };
}

export function validateCampaign(c: Campaign, r: Ruleset): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const skills = new Set(r.skills.map((s) => s.id));
  const classes = new Set(r.classes.map((x) => x.id));
  const races = new Set(r.races.map((x) => x.id));
  const sceneIds = new Set(Object.keys(c.scenes));
  const edges = new Map<string, Set<string>>();
  let options = 0;
  let checks = 0;
  let endings = 0;
  let freeTextScenes = 0;

  if (c.rulesetId !== r.id) errors.push(`Campanha usa o tema "${c.rulesetId}", validada com "${r.id}".`);
  if (!sceneIds.has(c.start)) errors.push(`Cena inicial inexistente: ${c.start}`);

  const dado = (onde: string, notacao: string) => { try { roll({ seed: 1, calls: 0 }, notacao); } catch { errors.push(`${onde} inválido "${notacao}"`); } };
  const tipos = (onde: string, lista: readonly string[]) => lista.forEach((t) => (TIPOS_DE_DANO as readonly string[]).includes(t) || errors.push(`${onde}: tipo de dano desconhecido "${t}"`));
  for (const [id, { sopro, damage, tipoDano, fraco = [], resiste = [] }] of Object.entries(c.enemies)) {
    dado(`inimigo ${id}: dano`, damage);
    tipos(`inimigo ${id}`, [...(tipoDano ? [tipoDano] : []), ...fraco, ...resiste]);
    if (!sopro) continue;
    dado(`inimigo ${id}: dano do sopro`, sopro.dano);
    if (!TIPOS_DE_SOPRO.includes(sopro.tipo)) errors.push(`inimigo ${id}: tipo de sopro desconhecido "${sopro.tipo}"`);
    if (!(sopro.cd >= 5 && sopro.cd <= 25)) errors.push(`inimigo ${id}: CD do sopro precisa ficar entre 5 e 25.`);
    if (!skills.has("acrobacia")) errors.push(`inimigo ${id}: o sopro pede a perícia "acrobacia" no tema.`);
  }

  const checkEffect = (where: string, e: Effect) => {
    if (e.type === "item" && !c.items[e.item]) errors.push(`${where}: item desconhecido "${e.item}"`);
    if ((e.type === "relation" || e.type === "agreement") && !c.npcs[e.npc]) errors.push(`${where}: NPC desconhecido "${e.npc}"`);
  };
  const checkCondition = (where: string, cond: Condition) => {
    if ("item" in cond && !c.items[cond.item]) errors.push(`${where}: condição com item desconhecido "${cond.item}"`);
    if ("classIs" in cond && !classes.has(cond.classIs)) errors.push(`${where}: classe desconhecida "${cond.classIs}"`);
    if ("raceIs" in cond && !races.has(cond.raceIs)) errors.push(`${where}: raça desconhecida "${cond.raceIs}"`);
    if ("relationAtLeast" in cond && !c.npcs[cond.relationAtLeast.npc]) errors.push(`${where}: NPC desconhecido`);
    if ("all" in cond) cond.all.forEach((x) => checkCondition(where, x));
    if ("any" in cond) cond.any.forEach((x) => checkCondition(where, x));
  };
  const link = (from: string, where: string, o: Outcome) => {
    if (!sceneIds.has(o.goto)) errors.push(`${where}: vai para cena inexistente "${o.goto}"`);
    edges.get(from)!.add(o.goto);
    o.effects?.forEach((e) => checkEffect(where, e));
    for (const d of o.desvios ?? []) {
      if (!sceneIds.has(d.goto)) errors.push(`${where}: desvio para cena inexistente "${d.goto}"`);
      edges.get(from)!.add(d.goto);
      checkCondition(where, d.requires);
    }
  };

  for (const [id, h] of Object.entries(r.habilidades ?? {})) {
    for (const n of [h.golpe?.dano, h.dano, h.cura]) if (n) dado(`habilidade ${id}: dado`, n);
    if (h.tipo) tipos(`habilidade ${id}`, [h.tipo]);
    h.classes.forEach((k) => classes.has(k) || errors.push(`habilidade ${id}: classe desconhecida "${k}"`));
    if (!(h.usos >= 1)) errors.push(`habilidade ${id}: precisa de pelo menos 1 uso.`);
    if (!h.golpe && !h.dano && !h.cura && !h.efeito) errors.push(`habilidade ${id}: não faz nada.`);
  }

  for (const [id, i] of Object.entries(c.items)) {
    if (i.uso?.cura) dado(`item ${id}: cura`, i.uso.cura);
    if (i.uso?.dano) dado(`item ${id}: dano`, i.uso.dano);
    tipos(`item ${id}`, [...(i.resiste ?? []), ...(i.uso?.tipo ? [i.uso.tipo] : []), ...(Array.isArray(i.uso?.efeito?.resiste) ? i.uso.efeito.resiste : [])]);
    if (i.arma && !r.acervo?.armas[i.arma]) errors.push(`item ${id}: arma "${i.arma}" não existe no acervo.`);
    if (i.uso && !i.uso.cura && !i.uso.dano && !i.uso.efeito) errors.push(`item ${id}: uso sem efeito.`);
  }

  for (const [id, s] of Object.entries(c.scenes)) {
    edges.set(id, new Set());
    s.onEnter?.forEach((e) => checkEffect(`${id}.onEnter`, e));
    s.variacoes?.forEach((v) => checkCondition(`${id}.variacoes`, v.requires));
    if (s.ending) {
      endings++;
      if (s.options?.length || s.combat) warnings.push(`${id}: final com opções/combate (serão ignorados).`);
      continue;
    }
    if (s.combat) {
      s.combat.enemies.forEach((e) => c.enemies[e] || errors.push(`${id}: inimigo desconhecido "${e}"`));
      link(id, `${id}.combate.vitoria`, s.combat.onWin);
      link(id, `${id}.combate.derrota`, s.combat.onLose);
      if (s.combat.onFlee) link(id, `${id}.combate.fuga`, s.combat.onFlee);
      continue;
    }
    const opts = s.options ?? [];
    if (opts.length === 0) errors.push(`${id}: beco sem saída (sem opções, combate ou final).`);
    // Anti-trava: sempre precisa existir ao menos uma opção sem requisito.
    if (opts.length && opts.every((o) => o.requires)) {
      errors.push(`${id}: todas as opções têm requisito; o jogador pode ficar preso.`);
    }
    const optIds = new Set<string>();
    for (const o of opts) {
      options++;
      const where = `${id}.${o.id}`;
      if (optIds.has(o.id)) errors.push(`${where}: id de opção repetido`);
      optIds.add(o.id);
      if (o.requires) checkCondition(where, o.requires);
      if (o.check) {
        checks++;
        if (!skills.has(o.check.skill)) errors.push(`${where}: perícia desconhecida "${o.check.skill}"`);
        if (o.check.dc < 5 || o.check.dc > 25) warnings.push(`${where}: CD ${o.check.dc} fora do comum (5 a 25).`);
        link(id, `${where}.sucesso`, o.check.success);
        link(id, `${where}.falha`, o.check.failure);
      } else if (o.outcome) {
        link(id, where, o.outcome);
      } else {
        errors.push(`${where}: opção sem resultado.`);
      }
    }
    s.longe?.forEach((n) => { if (!c.npcs[n]) errors.push(`${id}: longe cita NPC inexistente "${n}".`); });
    if (s.freeText) {
      freeTextScenes++;
      if (!s.freeText.returnTo.length) errors.push(`${id}: texto livre sem cena de retorno.`);
      s.freeText.returnTo.forEach((t) => {
        if (!sceneIds.has(t)) errors.push(`${id}: retorno de texto livre inexistente "${t}"`);
        edges.get(id)!.add(t);
      });
    }
  }

  // Alcance a partir do início.
  const seen = new Set<string>();
  const stack = [c.start];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur) || !sceneIds.has(cur)) continue;
    seen.add(cur);
    edges.get(cur)?.forEach((n) => stack.push(n));
  }
  for (const id of sceneIds) if (!seen.has(id)) warnings.push(`${id}: cena inalcançável a partir do início.`);
  if (endings === 0) errors.push("Campanha sem nenhum final.");

  // Toda cena alcançável precisa conseguir chegar a um final.
  const canEnd = new Set(Object.entries(c.scenes).filter(([, s]) => s.ending).map(([id]) => id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, outs] of edges) {
      if (!canEnd.has(id) && [...outs].some((o) => canEnd.has(o))) {
        canEnd.add(id);
        changed = true;
      }
    }
  }
  for (const id of seen) if (!canEnd.has(id)) errors.push(`${id}: daqui não há caminho até nenhum final (loop sem saída).`);

  return { errors, warnings, stats: { scenes: sceneIds.size, endings, options, checks, freeTextScenes } };
}
