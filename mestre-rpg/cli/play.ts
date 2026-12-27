/**
 * Protótipo jogável no terminal.
 *
 *   npm run jogar                      → novo jogo
 *   npm run jogar -- --continuar       → continua o último save
 *   npm run jogar -- --desbloquear     → libera classes/raças premium (teste)
 *
 * Sem chave de API, o texto livre usa o Mestre SIMULADO (grátis).
 * Com GEMINI_API_KEY ou ANTHROPIC_API_KEY no ambiente, usa a IA de verdade.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";
import {
  chooseOption,
  combatAction,
  createHero,
  getView,
  handleFreeText,
  subirNivel,
  MAX_INPUT_CHARS,
  MemoryCache,
  newGame,
  providerFromEnv,
  type GameContext,
  type GameState,
  type LogEntry,
} from "../packages/engine/src/index.ts";
import { campaigns, rulesets } from "../content/index.ts";

const SAVE_DIR = new URL("../.saves/", import.meta.url);
const SAVE_FILE = new URL("ultimo.json", SAVE_DIR);
const args = new Set(process.argv.slice(2));

const c = {
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  gold: (s: string) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
};

// Fila de linhas: funciona digitando e também com entrada por arquivo (testes automáticos).
const rl = createInterface({ input: stdin, terminal: stdin.isTTY });
const queue: string[] = [];
const waiting: ((line: string | null) => void)[] = [];
let closed = false;
rl.on("line", (line) => (waiting.length ? waiting.shift()!(line) : queue.push(line)));
rl.on("close", () => {
  closed = true;
  waiting.splice(0).forEach((w) => w(null));
});
async function ask(q: string): Promise<string> {
  stdout.write(q);
  const line = queue.length ? queue.shift()! : closed ? null : await new Promise<string | null>((r) => waiting.push(r));
  if (line === null) process.exit(0);
  if (!stdin.isTTY) stdout.write(line + "\n");
  return line.trim();
}

function printEvents(events: LogEntry[]) {
  for (const e of events) {
    if (e.kind === "cena") console.log(`\n${e.text}`);
    else if (e.kind === "acao") console.log(c.cyan(`\n› ${e.text}`));
    else if (e.kind === "rolagem") console.log(c.gold(e.text));
    else if (e.kind === "mestre") console.log(c.magenta(`\n${e.text}`));
    else if (e.kind === "combate") console.log(c.red(e.text));
    else console.log(c.dim(`  ${e.text}`));
  }
}

function save(state: GameState) {
  mkdirSync(SAVE_DIR, { recursive: true });
  writeFileSync(SAVE_FILE, JSON.stringify(state, null, 2));
}

async function pick<T extends { id: string; name: string; tier: string; description: string }>(
  title: string,
  list: T[],
  unlockAll: boolean,
): Promise<T> {
  console.log(c.bold(`\n${title}`));
  list.forEach((x, i) => {
    const lock = x.tier === "premium" && !unlockAll ? c.gold(" 🔒 premium") : "";
    console.log(`  ${i + 1}. ${x.name}${lock} ${c.dim(`· ${x.description}`)}`);
  });
  for (;;) {
    const n = Number(await ask("> ")) - 1;
    const choice = list[n];
    if (!choice) continue;
    if (choice.tier === "premium" && !unlockAll) {
      console.log(c.gold("Esta opção é premium (na loja do app). Rode com --desbloquear para testar."));
      continue;
    }
    return choice;
  }
}

async function main() {
  const campaign = Object.values(campaigns)[0]!;
  const ruleset = rulesets[campaign.rulesetId]!;
  const ctx: GameContext = { campaign, ruleset };
  const cache = new MemoryCache();
  const provider = providerFromEnv();

  let state: GameState;
  if (args.has("--continuar") && existsSync(SAVE_FILE)) {
    state = JSON.parse(readFileSync(SAVE_FILE, "utf8"));
    console.log(c.dim("(jogo carregado)"));
    console.log(`\n${getView(ctx, state).text}`);
  } else {
    console.log(c.bold(`\n═══ ${campaign.title} ═══`));
    console.log(c.dim(`${campaign.summary}\n~${campaign.estimatedMinutes} min · campanha ${campaign.tier === "free" ? "gratuita" : "premium"}`));
    const unlockAll = args.has("--desbloquear");
    const name = (await ask("\nNome do herói: ")) || "Aren";
    const race = await pick("Escolha a raça:", ruleset.races, unlockAll);
    const cls = await pick("Escolha a classe:", ruleset.classes, unlockAll);
    const unlocks = unlockAll ? [...ruleset.classes.map((x) => `classe:${x.id}`), ...ruleset.races.map((x) => `raca:${x.id}`)] : [];
    const hero = createHero(ruleset, { name, classId: cls.id, raceId: race.id, unlocks });
    const started = newGame(ctx, hero, Date.now());
    state = started.state;
    printEvents(started.events);
  }
  console.log(c.dim(`\n(Mestre: ${provider?.name ?? "local"}. Comandos: /ficha /acordos /sair. Texto livre: escreva o que quiser, até ${MAX_INPUT_CHARS} caracteres.)`));

  for (;;) {
    save(state);
    const view = getView(ctx, state);
    if (view.ending) {
      const h = state.hero;
      console.log(c.green(c.bold(`\n🏁 ${view.ending.title}`)));
      console.log(c.dim(`${h.name} · nível ${h.level} · ${h.xp} XP · ${h.gold} de ouro · itens: ${h.inventory.join(", ") || "nenhum"}`));
      break;
    }

    if (view.nivel && !view.combat) {
      const { atributos, habilidades } = view.nivel;
      console.log(c.gold(`\n⭐ Você subiu de nível! Escolha um atributo:`));
      atributos.forEach((a, i) => console.log(`  ${i + 1}. ${a.nome} ${a.antes} → ${a.depois}`));
      const atributo = atributos[Number(await ask("> ")) - 1]?.id ?? "";
      if (habilidades.length) console.log(c.gold("E uma habilidade:"));
      habilidades.forEach((h, i) => console.log(`  ${i + 1}. ${h.nome}: ${h.descricao}`));
      const habilidade = habilidades.length ? habilidades[Number(await ask("> ")) - 1]?.id ?? "" : undefined;
      try {
        const r = subirNivel(ctx, state, { atributo, habilidade });
        state = r.state;
        printEvents(r.events);
      } catch (e) {
        console.log(c.gold((e as Error).message));
      }
      continue;
    }

    if (view.combat) {
      console.log(c.red(`\n${view.combat.enemies.map((e) => `${e.name} [${"█".repeat(Math.ceil((e.hp / e.maxHp) * 10)).padEnd(10, "░")}] ${e.hp}/${e.maxHp}`).join("   ")}`));
      console.log(`Você: ${state.hero.hp}/${state.hero.maxHp} PV`);
      view.combat.actions.forEach((a, i) => console.log(`  ${i + 1}. ${{ atacar: "⚔️  Atacar", pocao: "🧪 Beber poção", fugir: "🏃 Fugir", iniciar: "⏩ Deixar os mais rápidos agirem" }[a] ?? view.habilidades.filter((h) => h.acao === a).map((h) => `✨ ${h.nome} (${h.restam}): ${h.descricao}`)[0] ?? `🎒 ${view.combat!.itens.find((i) => i.acao === a)?.nome ?? a}`}`));
    } else {
      console.log("");
      view.options.forEach((o, i) => {
        const extra = o.locked ? c.gold(` 🔒 ${o.lockReason}`) : o.check ? c.dim(` 🎲 ${o.check}`) : "";
        console.log(`  ${i + 1}. ${o.locked ? c.dim(o.label) : o.label}${extra}`);
      });
      console.log(c.dim("  ✍️  ou escreva sua própria ação"));
    }

    const input = await ask("\n> ");
    if (!input) continue;
    if (input === "/sair") break;
    if (input === "/ficha") {
      const h = state.hero;
      console.log(c.dim(JSON.stringify({ nome: h.name, classe: h.classId, raca: h.raceId, nivel: h.level, xp: h.xp, pv: `${h.hp}/${h.maxHp}`, defesa: h.defense, ouro: h.gold, atributos: h.attributes, pericias: h.skills, itens: h.inventory }, null, 1)));
      continue;
    }
    if (input === "/acordos") {
      console.log(state.agreements.length ? state.agreements.map((a) => `📜 [${a.status}] ${a.text}`).join("\n") : c.dim("Nenhum acordo."));
      continue;
    }

    try {
      const n = Number(input);
      if (Number.isInteger(n) && n >= 1) {
        if (view.combat) {
          const action = view.combat.actions[n - 1];
          if (!action) continue;
          const r = combatAction(ctx, state, action);
          state = r.state;
          printEvents(r.events);
        } else {
          const opt = view.options[n - 1];
          if (!opt) continue;
          if (opt.locked) {
            console.log(c.gold(`🔒 ${opt.lockReason}. (No app: desbloqueie na loja.)`));
            continue;
          }
          const r = chooseOption(ctx, state, opt.id);
          state = r.state;
          printEvents(r.events);
        }
        continue;
      }
      // Texto livre.
      const out = await handleFreeText(ctx, state, input, { provider, cache });
      if (out.kind === "recusado") {
        console.log(c.gold(out.message));
        continue;
      }
      if (out.kind === "encaixe") console.log(c.dim("(o Mestre entendeu como uma das opções)"));
      if (out.kind === "mestre" && out.origem === "cache") console.log(c.dim("(resposta reaproveitada do cache)"));
      state = out.result.state;
      printEvents(out.result.events);
    } catch (err) {
      // Nenhum erro derruba o jogo: o estado anterior continua salvo.
      console.log(c.red(`Ops: ${(err as Error).message}`));
    }
  }
  rl.close();
}

main();
