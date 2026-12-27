/*
 * Front de teste do Mestre RPG. HTML + CSS + JS puro, sem build e sem framework.
 * Imagens, sons e criador vêm de /arte/ (content/art). O que cada cena mostra está em
 * content/art/campanhas/<campanha>.json: mudar lá não exige mexer aqui.
 *
 * SEGURANÇA / DESENVOLVIMENTO:
 * - A identificação é só o cabeçalho x-user-id, digitado pela pessoa. NÃO é login:
 *   qualquer um pode usar o id de outro. Em produção o id sai do JWT do Supabase Auth (docs/BACKEND.md).
 * - O parâmetro ?uid=... na URL também identifica, só para testes locais. Remover antes de produção.
 * - Nenhuma chave, token ou URL de IA fica aqui. Quem fala com a IA é o backend.
 * - A API é chamada em /api (mesma origem). Em dev, use web/dev-proxy.py (ver web/README.md).
 * - Conteúdo vindo da API (texto de cena, mensagens, registro) entra só por textContent.
 */

const API = "/api";
const CAMPANHA = "a-mina-silenciosa";
const CHAVE_ID = "mestre-rpg.userId";
const REGEX_ID = /^[\w-]{3,64}$/;
const MAX_REGISTRO = 30;

// Só classes e raças grátis (ruleset fantasia-classica, tier "free").
/** Só no aplicativo (web/local.ts): o jogo inteiro roda no aparelho, sem servidor, com todas as classes e raças abertas para teste. */
const LOCAL = window.MESTRE_LOCAL;
const CLASSES = LOCAL?.classes ?? [["guerreiro", "Guerreiro"], ["ladino", "Ladino"], ["mago", "Mago"], ["clerigo", "Clérigo"]];
const RACAS = LOCAL?.racas ?? [["humano", "Humano"], ["anao", "Anão"], ["elfo", "Elfo"], ["halfling", "Halfling"]];

const ARTE = "/arte/";
const CHAVE_SOM = "mestre-rpg.som";
const CHAVE_FOTO = "mestre-rpg.foto";
const CHAVE_DADO = "mestre-rpg.dado";
const SOM_SOPRO = { gelo: "magia-gelo", raio: "magia-raio" };
// Tipo do dano: nome na tela, som do golpe e cor de quem ataca de longe.
const DANO = {
  corte: ["corte", "espada", "#e8d9a8"], perfuracao: ["perfuração", "espada", "#e8d9a8"], impacto: ["impacto", "impacto", "#d8c7ff"],
  fogo: ["fogo", "magia-fogo", "#ff8a3c"], gelo: ["gelo", "magia-gelo", "#8fdcff"], raio: ["raio", "magia-raio", "#ffe76a"],
  acido: ["ácido", "magia-gelo", "#b6e34a"], veneno: ["veneno", "magia-gelo", "#7fce5a"], sombra: ["sombra", "magia-raio", "#9a7cff"], sagrado: ["sagrado", "magia-raio", "#fff0b0"],
};
const somDoGolpe = ({ dor, longe }) => (longe && (dor === "perfuracao" || dor === "corte") ? "flecha" : DANO[dor]?.[1] ?? "espada");
const tiposDeDano = (lista) => lista.map((t) => DANO[t]?.[0] ?? t).join(", ");

const HUMANO = 1.75; // metros: altura de um humano em pé
const PALCO_COMUM = { horizonte: 40, chao: [[[4, 86], [96, 86], [98, 98], [2, 98]]], luz: ["esquerda", "#fff", "#b5aca6"] };

const el = (id) => document.getElementById(id);
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Cria um elemento com propriedades e filhos. Texto entra sempre como texto, nunca como HTML. */
const novo = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const estado = { userId: null, version: null, registro: [], arte: null, heroi: null, ambiente: null };

class ErroApi extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

// ───────── Comunicação com a API ─────────

async function api(metodo, caminho, corpo) {
  if (LOCAL) {
    const r = await LOCAL.atender(metodo, API + caminho, corpo);
    if (r.status >= 400) throw new ErroApi(r.status, r.corpo.erro);
    return r.corpo;
  }
  const cabecalhos = { "x-user-id": estado.userId };
  const init = { method: metodo, headers: cabecalhos, cache: "no-store" };
  if (corpo !== undefined) {
    cabecalhos["content-type"] = "application/json";
    init.body = JSON.stringify(corpo);
  }
  let resp;
  try {
    resp = await fetch(API + caminho, init);
  } catch {
    throw new ErroApi(0, "Não foi possível falar com o servidor. Confira se o backend está rodando.");
  }
  let dados = null;
  try {
    dados = await resp.json();
  } catch {
    /* resposta sem JSON */
  }
  if (!resp.ok) {
    throw new ErroApi(resp.status, (dados && dados.erro) || `Erro ${resp.status} na API.`);
  }
  return dados;
}

// ───────── Telas e avisos ─────────

function mostrarTela(nome) {
  el("sec-inicio").hidden = nome !== "inicio";
  el("sec-identificacao").hidden = nome !== "identificacao";
  el("sec-criar").hidden = nome !== "criar";
  el("sec-jogo").hidden = nome !== "jogo";
  document.body.classList.toggle("criando", nome === "criar");
  document.body.classList.toggle("jogando", nome === "jogo");
  if (nome !== "jogo") fecharJanelas();
  if (nome !== "jogo") ambiente(null);
  el("botao-desistir").hidden = !estado.substituir;
  if (nome === "criar" && !el("criador").src) {
    const ids = (lista) => lista.map(([id]) => id).join(",");
    el("criador").src = `${ARTE}prototipo-camadas/?modo=jogo&especies=${ids(RACAS)}&classes=${ids(CLASSES)}`;
  }
}

function aviso(texto, tipo = "info") {
  const p = el("aviso");
  p.textContent = texto || "";
  p.hidden = !texto;
  p.classList.toggle("erro", tipo === "erro");
  p.setAttribute("role", tipo === "erro" ? "alert" : "status");
  clearTimeout(estado.avisoSome);
  if (texto && !el("sec-jogo").hidden) estado.avisoSome = setTimeout(() => aviso(""), 6000);
}

/** Janela aberta cobre o aviso: em erro, fecha antes. */
const fecharJanelas = () => document.querySelectorAll("dialog[open]").forEach((d) => d.close());

/** Abre uma janela e espera fecharem. */
const abrirJanela = (id) => new Promise((ok) => {
  el(id).addEventListener("close", ok, { once: true });
  el(id).showModal();
});

function ocupado(flag) {
  el("doca").inert = el("opcoes").inert = flag;
  document.body.classList.toggle("ocupado", flag);
  for (const id of ["botao-comecar", "botao-de-novo", "botao-outro-heroi", "botao-novo-heroi", "botao-recomecar", "botao-jogar", "botao-recarregar", "botao-nivel", "botao-menu", "botao-ficha"]) el(id).disabled = flag;
}

function pedirIdentificacao(mensagem) {
  estado.userId = null;
  mostrarTela("identificacao");
  aviso(mensagem || "", "erro");
  el("usuario").focus();
}

// ───────── Fluxo ─────────

async function iniciar() {
  prepararSom();
  prepararDado();
  for (const [botao, janela] of [["botao-ficha", "ficha"], ["botao-menu", "menu"], ["botao-nivel", "nivel"]]) el(botao).addEventListener("click", () => el(janela).showModal());
  for (const b of document.querySelectorAll("[data-fechar]")) b.addEventListener("click", () => b.closest("dialog").close());
  el("form-nivel").addEventListener("submit", enviarNivel);
  el("narrativa").addEventListener("click", () => el("narrativa").classList.add("inteira"));
  el("botao-mapa").addEventListener("click", () => el("mapa").showModal());
  el("botao-roupa").addEventListener("click", abrirGuardaRoupa);
  el("roupa-cancelar").addEventListener("click", () => el("guarda-roupa").close());
  el("roupa-salvar").addEventListener("click", vestirDoGuardaRoupa);
  el("mapa-fechar").addEventListener("click", () => el("mapa").close());
  try {
    const r = await fetch(`${ARTE}campanhas/${CAMPANHA}.json`);
    if (!r.ok) throw new Error(r.status);
    estado.arte = await r.json();
    [estado.figuras, { palcos: estado.palcos }] = await Promise.all(["figuras", "palcos"].map(async (n) => (await fetch(`${ARTE}animacoes/${n}.json`)).json()));
    el("capa").src = el("capa-inicio").src = figura(estado.arte.capa);
  } catch {
    aviso("As imagens não carregaram. Abra pelo web/dev-proxy.py (npm run jogo).", "erro");
  }
  el("form-identificacao").addEventListener("submit", enviarIdentificacao);
  el("form-criar").addEventListener("submit", enviarCriacao);
  el("form-livre").addEventListener("submit", enviarTextoLivre);
  el("botao-recarregar").addEventListener("click", () => { fecharJanelas(); carregarPartida(); });
  el("botao-trocar").addEventListener("click", trocarIdentificacao);

  el("botao-de-novo").addEventListener("click", jogarDeNovo);
  el("botao-recomecar").addEventListener("click", () => confirm("Recomeçar a aventura do zero com o mesmo herói? A partida atual será apagada.") && jogarDeNovo());
  for (const id of ["botao-outro-heroi", "botao-novo-heroi"]) el(id).addEventListener("click", criarOutro);
  el("botao-desistir").addEventListener("click", () => { estado.substituir = null; carregarPartida(); });
  if (LOCAL) {
    // No aparelho não há contas: tela de início (o toque também libera o som) e direto para o jogo.
    estado.userId = "jogador";
    el("botao-trocar").hidden = true;
    el("botao-jogar").addEventListener("click", () => carregarPartida());
    mostrarTela("inicio");
    return;
  }

  // Dev: ?uid=... identifica direto (ver comentário no topo).
  const uidUrl = new URLSearchParams(location.search).get("uid");
  const salvo = uidUrl || localStorage.getItem(CHAVE_ID);
  if (salvo && REGEX_ID.test(salvo)) {
    definirUsuario(salvo);
    await carregarPartida();
  } else {
    pedirIdentificacao();
  }
}

function definirUsuario(id) {
  estado.userId = id;
  localStorage.setItem(CHAVE_ID, id);
}

function trocarIdentificacao() {
  localStorage.removeItem(CHAVE_ID);
  estado.registro = [];
  estado.cena = undefined;
  pedirIdentificacao("Informe o identificador de teste.");
}

function enviarIdentificacao(evento) {
  evento.preventDefault();
  const id = el("usuario").value.trim();
  if (!REGEX_ID.test(id)) {
    aviso("Use de 3 a 64 caracteres: letras, números, _ ou -.", "erro");
    return;
  }
  definirUsuario(id);
  carregarPartida();
}

async function carregarPartida() {
  ocupado(true);
  try {
    const partida = await api("GET", `/partidas/${CAMPANHA}`);
    aplicarPartida(partida);
  } catch (e) {
    tratarErro(e, "criar");
  } finally {
    ocupado(false);
  }
}

function aplicarPartida(partida) {
  estado.version = partida.version;
  mostrarTela("jogo");
  renderCena(partida);
}

/** Erro comum: 401 pede identificação; 409 recarrega a partida; 404 leva à criação. */
function tratarErro(e, telaSem404 = null) {
  fecharJanelas();
  if (e.status === 401) {
    pedirIdentificacao("Identificação recusada. Informe um identificador válido.");
    return;
  }
  if (e.status === 409) {
    aviso("A partida mudou em outro lugar (outra aba ou dispositivo). Recarregando a versão atual.", "erro");
    carregarPartida();
    return;
  }
  if (e.status === 404 && telaSem404) {
    mostrarTela(telaSem404);
    aviso("");
    return;
  }
  aviso(e.message, "erro");
}

async function enviarCriacao(evento) {
  evento.preventDefault();
  const nome = el("nome-heroi").value.trim();
  if (!nome) {
    aviso("Informe o nome do herói.", "erro");
    return;
  }
  const criador = el("criador").contentWindow.Criador;
  if (!criador) {
    aviso("O criador ainda está carregando. Tente de novo em instantes.", "erro");
    return;
  }
  ocupado(true);
  try {
    await criador.pronto;
    const aparencia = JSON.parse(JSON.stringify(criador.estado));
    const partida = await api("POST", "/partidas", {
      campaignId: CAMPANHA,
      name: nome,
      classId: aparencia.classe,
      raceId: aparencia.especie,
      aparencia,
      ...(estado.substituir && { version: estado.substituir }),
    });
    estado.substituir = null;
    estado.registro = [];
    estado.cena = undefined;
    guardarFoto(aparencia, await criador.fotos());
    aplicarPartida(partida);
    aviso("");
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

/** Mesmo herói, do começo. Partida antiga não guardou o visual inicial: aí vai para o criador. */
async function jogarDeNovo() {
  fecharJanelas();
  ocupado(true);
  try {
    const partida = await api("POST", `/partidas/${CAMPANHA}/recomecar`, { version: estado.version });
    estado.registro = [];
    estado.cena = undefined;
    aplicarPartida(partida);
    aviso("");
  } catch (e) {
    if (e.status === 400) criarOutro();
    else tratarErro(e);
  } finally {
    ocupado(false);
  }
}

/** A partida atual só é trocada quando o herói novo fica pronto. */
function criarOutro() {
  estado.substituir = estado.version;
  mostrarTela("criar");
  scrollTo(0, 0);
}

const escolher = (op) => jogar("escolha", { optionId: op.id }, op.label);
const combater = (acao) => jogar("combate", { acao, ...(estado.alvo !== undefined && { alvo: estado.alvo }) });

/** Uma jogada: manda, mostra dado e golpes na ordem e só então a cena nova. Devolve se valeu. */
async function jogar(rota, corpo, fala, aoResponder) {
  ocupado(true);
  try {
    if (fala) falar(fala);
    const resposta = await api("POST", `/partidas/${CAMPANHA}/${rota}`, { ...corpo, version: estado.version });
    aoResponder?.();
    if (resposta.kind === "recusado") {
      aviso(resposta.message || "Essa ação não foi aceita. Tente outra forma de escrever.", "erro");
      return false;
    }
    const partida = resposta.save ?? resposta;
    estado.version = partida.version;
    aviso("");
    registrar(partida.events);
    const animou = await mostrarEventos(partida.events);
    const { luta } = partida.events.find((ev) => ev.luta) ?? {};
    if (luta) await mostrarVitoria(luta);
    const tinha = estado.pontos ?? 0;
    renderCena(partida, partida.events, animou);
    if (partida.view.nivel?.escolhas > tinha && !partida.view.combat) el("nivel").showModal();
    return true;
  } catch (e) {
    tratarErro(e);
    return false;
  } finally {
    ocupado(false);
  }
}

async function enviarTextoLivre(evento) {
  evento.preventDefault();
  const campo = el("texto-livre"), texto = campo.value.trim();
  if (!texto || document.body.classList.contains("ocupado")) return;
  campo.blur(); // o teclado do celular sai da frente da cena
  // Com IA a resposta pode demorar; a local sai antes disso e nem mostra o aviso.
  const espera = setTimeout(() => { aviso("O Mestre está pensando…"); clearTimeout(estado.avisoSome); }, 700);
  const jogada = jogar("texto-livre", { texto }, texto, () => clearTimeout(espera));
  if (await jogada) campo.value = "";
  clearTimeout(espera);
}

// ───────── Dado ─────────

const dadoSozinho = () => localStorage.getItem(CHAVE_DADO) === "sozinho";
const semMovimento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function prepararDado() {
  const botao = el("botao-dado");
  const pintar = () => {
    botao.setAttribute("aria-pressed", dadoSozinho());
    botao.textContent = dadoSozinho() ? "Dado: rola sozinho" : "Dado: eu rolo";
  };
  botao.addEventListener("click", () => {
    localStorage.setItem(CHAVE_DADO, dadoSozinho() ? "eu" : "sozinho");
    pintar();
  });
  el("dado").addEventListener("cancel", (ev) => ev.preventDefault()); // Esc não pula: o toque rola
  pintar();
}

/** O resultado já veio das regras. O toque só revela. */
async function mostrarDado({ titulo, d20, bonus, total, alvo, contra, ok, critico }) {
  const janela = el("dado"), numero = el("dado-numero");
  const toque = () => new Promise((pronto) => janela.addEventListener("click", pronto, { once: true }));
  janela.className = "dado";
  el("dado-titulo").textContent = titulo;
  el("dado-alvo").textContent = `${contra}: ${alvo}. Precisa de ${Math.min(20, Math.max(2, alvo - bonus))} ou mais no dado.`;
  numero.textContent = "?";
  el("dado-conta").textContent = dadoSozinho() ? "" : "Toque para rolar";
  janela.showModal();
  if (!dadoSozinho()) await toque();
  efeito("acao", "dado", 0);
  el("dado-conta").textContent = "";
  janela.classList.add("rolando");
  for (let i = 0; i < 9 && !semMovimento(); i++) {
    numero.textContent = 1 + Math.floor(Math.random() * 20);
    await esperar(70);
  }
  numero.textContent = d20;
  janela.classList.remove("rolando");
  janela.classList.add(ok ? "deu-certo" : "deu-errado");
  el("dado-conta").textContent = `${d20} ${bonus < 0 ? "−" : "+"} ${Math.abs(bonus)} = ${total}. ${critico && contra === "Defesa" ? "Acerto crítico!" : contra === "Defesa" ? (ok ? "Acertou!" : "Errou.") : ok ? "Sucesso!" : "Falhou."}`;
  await Promise.race([toque(), esperar(dadoSozinho() ? 900 : 1500)]);
  janela.close();
}

/** Resumo da luta: a história só continua no botão. */
async function mostrarVitoria({ inimigos, rodadas, causado, sofrido, ganhos }) {
  el("vitoria-quem").textContent = `Você venceu: ${inimigos.join(", ")}.`;
  el("vitoria-numeros").replaceChildren(...numeros([["Rodadas", rodadas], ["Dano causado", causado], ["Dano sofrido", sofrido]]));
  el("vitoria-ganhos").replaceChildren(...ganhos.map((g) => novo("span", { className: "chip", textContent: g })));
  await abrirJanela("vitoria");
}

const numeros = (pares) => pares.map(([nome, valor]) => novo("div", {}, novo("dt", { textContent: nome }), novo("dd", { textContent: valor })));

// ───────── Subir de nível ─────────

function renderNivel(nivel, heroi) {
  estado.pontos = nivel?.escolhas ?? 0;
  el("botao-nivel").hidden = !nivel || estado.emCombate;
  if (!nivel) return;
  el("nivel-titulo").textContent = `${heroi.name} chegou ao nível ${heroi.level}!`;
  const opcao = (name, value, disabled, ...conteudo) => novo("label", { className: "escolha" }, novo("input", { type: "radio", name, value, required: true, disabled }), novo("span", {}, ...conteudo));
  el("nivel-atributos").replaceChildren(...nivel.atributos.map((a) => opcao("atributo", a.id, a.depois === a.antes, novo("strong", { textContent: a.nome }), ` ${a.antes} → ${a.depois}`)));
  el("nivel-bloco").hidden = !nivel.habilidades.length;
  el("nivel-habilidades").replaceChildren(...nivel.habilidades.map((h) => opcao("habilidade", h.id, false, novo("strong", { textContent: h.nome }), novo("small", { textContent: h.descricao }))));
}

async function enviarNivel(evento) {
  evento.preventDefault();
  const dados = Object.fromEntries(new FormData(el("form-nivel")));
  el("nivel").close();
  efeito("acao", "subir-nivel", 0);
  if (await jogar("nivel", dados) && estado.pontos) el("nivel").showModal(); // subiu dois de uma vez
}

// ───────── Renderização ─────────

/** Blocos do texto: fala do jogador, resposta do Mestre, cena, golpes e ganhos. */
function blocoDe({ kind, text, dado }) {
  if (kind === "sistema") return novo("p", { className: "chip", textContent: text });
  if (kind === "combate" || dado) return novo("p", { className: `lance ${dado ? (dado.ok ? "certo" : "errado") : ""}`, textContent: text });
  if (kind === "acao") return novo("p", { className: "dito", textContent: text });
  // Palavra por palavra. O atraso tem teto para texto longo não demorar.
  const palavras = text.split(/(\s+)/), passo = Math.min(45, 4500 / palavras.length);
  return novo("p", { className: "prosa" }, ...palavras.map((p, i) => {
    if (!p.trim()) return p;
    const span = novo("span", { textContent: p });
    span.style.animationDelay = `${Math.round(i * passo)}ms`;
    return span;
  }));
}

/** Na mesma cena o texto se acumula, como conversa. Cena nova começa limpa, com o que levou a ela. */
function renderNarrativa(view, eventos, chegou) {
  const caixa = el("narrativa"), rolagem = el("rolagem");
  const lista = eventos.filter((ev) => !ev.luta && !(chegou && ev.kind === "combate" && ev.lance));
  if (chegou && !lista.some((ev) => ev.text === view.text)) lista.push({ kind: "cena", text: view.text });
  if (!lista.length) return;
  caixa.classList.remove("inteira");
  for (const velho of caixa.querySelectorAll(".prosa")) velho.classList.add("lida");
  const blocos = lista.map(blocoDe);
  if (chegou) caixa.replaceChildren(...blocos);
  else caixa.append(...blocos);
  rolagem.scrollTop = chegou ? 0 : blocos[0].offsetTop - caixa.offsetTop;
}

function renderCena({ view, state }, eventos = [], animou = false) {
  const chegou = estado.cena !== view.sceneId;
  const antes = estado.cena ?? view.sceneId;
  estado.cena = view.sceneId;
  estado.emCombate = !!view.combat;
  if (!view.combat || chegou) estado.alvo = undefined;
  renderNarrativa(view, eventos, chegou);
  renderImagem(view, state);
  const jogada = eventos.filter((ev) => ev.kind !== "acao" && ev.text !== view.text).map((ev) => ev.text);
  if (!view.combat) mostrarFala([[jogada.join("\n"), antes], [chegou ? view.text : "", view.sceneId]]);
  renderHeroi(state.hero, view);
  renderNivel(view.nivel, state.hero);
  sonsDaJogada(view, state, animou ? eventos.filter((ev) => ev.kind !== "combate") : eventos, chegou, eventos.length > 0);

  el("final").hidden = !view.ending;
  if (view.ending) renderFinal(view.ending, state.hero);
  el("doca").hidden = !!view.ending;
  el("combate").hidden = el("iniciativa").hidden = !view.combat;
  estado.barras = { heroi: el("hud-vida").firstChild };
  if (view.combat) renderCombate(view, state);
  renderOpcoes(view.ending || view.combat ? [] : view.options);
  renderRegistro();
}

// ───────── Combate ─────────

function renderCombate(view, state) {
  const { combat } = view, inimigos = state.combat.enemies;
  const vivo = (i) => inimigos[i]?.hp > 0;
  if (!vivo(estado.alvo)) estado.alvo = inimigos.findIndex((e) => e.hp > 0);
  el("iniciativa").replaceChildren(...combat.ordem.filter(({ quem }) => quem === "heroi" || vivo(quem)).map(({ quem, valor }) => novo("li", { className: quem === "heroi" ? "eu" : "" }, quem === "heroi" ? "Você" : inimigos[quem].name, novo("small", { textContent: valor }))));

  const varios = inimigos.filter((e) => e.hp > 0).length > 1;
  el("inimigos").replaceChildren(...inimigos.map((e, i) => {
    const barra = (estado.barras[i] = vida(e.name, e.hp, e.maxHp));
    const { fraco, resiste } = combat.enemies[i] ?? {};
    const dicas = [fraco && `Fraco contra ${tiposDeDano(fraco)}`, resiste && `Resiste a ${tiposDeDano(resiste)}`].filter(Boolean);
    const cartao = novo("button", { type: "button", className: "inimigo", disabled: e.hp <= 0 }, barra);
    if (dicas.length) cartao.append(novo("small", { textContent: `${dicas.join(". ")}.` }));
    if (e.soproPronto && e.hp > 0) cartao.append(novo("strong", { className: "aviso-sopro", textContent: "Encheu o peito: vai soprar!" }));
    if (varios) cartao.setAttribute("aria-pressed", i === estado.alvo);
    cartao.addEventListener("click", () => {
      estado.alvo = i;
      [...el("inimigos").querySelectorAll("button")].forEach((b, j) => varios && b.setAttribute("aria-pressed", j === i));
    });
    return novo("li", {}, cartao);
  }));
  el("combate-efeitos").textContent = combat.efeitos.join(" · ");
  el("combate-efeitos").hidden = !combat.efeitos.length;
  renderAcoes(view, state);
}

/** Botão de luta: nome em cima, explicação embaixo. */
function botaoDeLuta(nome, detalhe, aoTocar, { classe = "", imagem, desligado = false } = {}) {
  const botao = novo("button", { type: "button", className: `botao ${classe}`, disabled: desligado });
  if (imagem) botao.append(novo("img", { src: imagem, alt: "" }));
  botao.append(novo("span", {}, nome, ...(detalhe ? [novo("small", { textContent: detalhe })] : [])));
  botao.addEventListener("click", aoTocar);
  return botao;
}

/** gaveta: nada (ações principais), "habilidades" ou "itens". */
function renderAcoes(view, state, gaveta) {
  const { combat, habilidades, ataque } = view, caixa = el("combate-acoes");
  const abrir = (qual) => () => { renderAcoes(view, state, qual); caixa.querySelector("button")?.focus(); };
  caixa.classList.toggle("gaveta", !!gaveta);
  if (combat.espera) {
    const rapidos = combat.ordem.slice(0, combat.ordem.findIndex((o) => o.quem === "heroi")).map((o) => state.combat.enemies[o.quem].name);
    caixa.replaceChildren(botaoDeLuta("Continuar", `${rapidos.join(" e ")} ${rapidos.length > 1 ? "agem" : "age"} primeiro`, () => combater("iniciar"), { classe: "primario inteiro" }));
    return;
  }
  if (gaveta) {
    const lista = gaveta === "habilidades"
      ? habilidades.map((h) => botaoDeLuta(`${h.nome} (${h.restam} de ${h.usos})`, h.descricao, () => combater(h.acao), { desligado: h.restam <= 0 }))
      : combat.itens.map((i) => {
        const id = i.acao === "pocao" ? "pocao-cura" : i.acao.slice("item:".length);
        return botaoDeLuta(i.quantos > 1 ? `${i.nome} (${i.quantos})` : i.nome, i.descricao, () => combater(i.acao), { imagem: figura(estado.arte?.items[id] ?? ["item", id]) }); // o acervo e a arte usam o mesmo id
      });
    caixa.replaceChildren(botaoDeLuta("‹ Voltar", "", abrir()), ...lista);
    return;
  }
  const usos = habilidades.reduce((t, h) => t + h.restam, 0), itens = combat.itens.reduce((t, i) => t + i.quantos, 0);
  caixa.replaceChildren(
    botaoDeLuta("Atacar", `${ataque.faixa.join(" a ")} de dano`, () => combater("atacar"), { classe: "primario" }),
    botaoDeLuta("Habilidades", usos ? `${usos} ${usos === 1 ? "uso" : "usos"}` : "sem usos", abrir("habilidades"), { desligado: !habilidades.length }),
    botaoDeLuta("Itens", itens || "nenhum", abrir("itens"), { desligado: !itens }),
    botaoDeLuta("Fugir", combat.actions.includes("fugir") ? "teste de Acrobacia" : "sem saída", () => combater("fugir"), { desligado: !combat.actions.includes("fugir") }),
  );
}

/** Resumo da aventura, com os finais já vistos neste aparelho. */
function renderFinal({ title, resumo }, heroi) {
  const chave = `mestre-rpg.finais.${CAMPANHA}`;
  const vistos = new Set(JSON.parse(localStorage.getItem(chave) ?? "[]")).add(title);
  try {
    localStorage.setItem(chave, JSON.stringify([...vistos]));
  } catch {
    /* sem espaço: só não lembra */
  }
  el("final-titulo").textContent = `Fim: ${title}`;
  const linha = (tag, texto) => Object.assign(document.createElement(tag), { textContent: texto });
  el("final-numeros").replaceChildren(...numeros([...resumo.numeros, ["Finais descobertos", `${vistos.size} de ${resumo.totalDeFinais}`]]));
  el("final-historia").replaceChildren(...resumo.promessas.map((p) => linha("li", `Promessa ${p.situacao}: ${p.texto}`)), ...resumo.opinioes.map((o) => linha("li", o)));
  el("botao-de-novo").textContent = `Jogar de novo com ${heroi.name}`;
}

/** Barra de vida com o número escrito. */
function vida(nome, hp, max) {
  const div = document.createElement("div");
  div.className = "vida";
  const texto = document.createElement("span");
  const barra = document.createElement("meter");
  Object.assign(barra, { min: 0, max, low: max * 0.34, high: max * 0.67, optimum: max });
  div.mudar = (agora) => {
    div.hp = barra.value = agora;
    texto.textContent = `${nome}: ${agora} de ${max}`;
  };
  div.mudar(hp);
  barra.setAttribute("aria-hidden", "true");
  div.append(texto, barra);
  return div;
}

// Armadura é peça do criador: a figura dela é a miniatura do catálogo.
const figura = ([tipo, id]) => (tipo === "armadura" ? `${ARTE}catalogo/mini/${id}.webp` : `${ARTE}biblioteca/${tipo}/${id}.webp`);

function renderImagem(view, state) {
  const cena = estado.arte?.scenes[view.sceneId];
  if (!cena) return;
  const { arte } = estado;
  estado.palco = estado.palcos?.[cena.imagem.join("/")] ?? PALCO_COMUM;
  el("cena-fundo").src = figura(cena.imagem);
  el("fundo-tela").style.backgroundImage = `url("${figura(cena.imagem)}")`;
  el("hud-lugar").textContent = Object.entries(arte.lugares ?? {}).find(([, cenas]) => cenas.includes(view.sceneId))?.[0] ?? "";
  // Em combate aparecem os inimigos vivos, cada um no seu lugar; fora dele, quem a imagem não traz desenhado.
  const quem = state.combat ? state.combat.enemies : (cena.pessoas ?? []).map((id) => ({ id, hp: 1 }));
  estado.pessoas = quem.flatMap(({ id, hp, name }, i) => {
    if (hp <= 0) return [];
    const ref = arte.enemies[id] ?? arte.npcs[id] ?? ["monstro", id];
    return [{ id: `${state.combat ? "inimigo" : id}-${i}`, molde: ref[1], src: figura(ref), nome: arte.nomes[id] ?? name, figura: estado.figuras?.[ref[0]]?.[ref[1]], corpo: arte.metros?.[id], inimigo: !!state.combat }];
  });
  estado.montagem = Promise.all([montarCena(), cenario().then((c) => c?.mostrar(cena.imagem.join("/")))]).catch((e) => console.error("[cena]", e));
  el("botao-mapa").hidden = !cena.mapa;
  if (cena.mapa) el("mapa-imagem").src = figura(["mapa", cena.mapa]);
}

/** Fundo vivo: fogo, luz, poeira e gente pintada que se mexe. Sem WebGL2 fica só a imagem. */
function cenario() {
  return (estado.cenario ??= (async () => (typeof Cenario === "undefined" ? null : Cenario.abrir(el("cena-fundo"), `${ARTE}animacoes/`)))().catch((e) => {
    console.error("[cenário]", e);
    return null;
  }));
}

/**
 * Quem fala (travessão no texto) gesticula com um balão e resmunga pelo tempo de leitura; o texto se lê na página.
 * partes: [texto, cena de onde veio]; a resposta da jogada ainda é de quem estava na cena anterior.
 * Quem já não está na tela só faz barulho, sem balão.
 */
async function mostrarFala(partes) {
  const vez = (estado.vezDaFala = {});
  const [fundo, anim] = await Promise.all([cenario(), animador()]);
  await estado.montagem;
  const falta = ((estado.heroiFalaAte ?? 0) - performance.now()) / 1000;
  if (falta > 0.4) anim?.falar("heroi", falta, "."); // a cena trocou no meio da frase dele
  await esperar(Math.max(300, (estado.heroiFalaAte ?? 0) - performance.now())); // a imagem nova entra e o herói termina
  for (const [texto, cena] of partes) {
    const dito = texto.split(/(?=— )/).slice(1).join(" ");
    const quem = estado.arte?.scenes[cena]?.fala;
    if (!dito || !quem) continue;
    if (vez !== estado.vezDaFala) return; // já tem fala mais nova
    const segundos = Math.min(9, Math.max(2, dito.length / 14));
    const pessoa = (estado.pessoas ?? []).find((p) => p.id.replace(/-\d+$/, "") === quem);
    if (pessoa) anim?.falar(pessoa.id, segundos, dito);
    else {
      const alto = fundo?.falar(quem, segundos);
      if (alto) anim?.balao(alto, segundos, dito);
    }
    resmungar(quem, dito, segundos);
    await esperar(segundos * 1000 + 300);
  }
}

/**
 * Põe uma figura em pé no chão da cena. Pela perspectiva, a cabeça de quem tem altura de humano fica
 * sempre perto do horizonte: por isso o tamanho sai da distância entre os pés e ele.
 * A luz do lugar tinge a figura e a sombra cai para o lado oposto.
 */
function boneco(src, alt, altura, [x, y]) {
  const { luz: [lado, claro, escuro] } = estado.palco;
  const div = document.createElement("div");
  div.className = `boneco ${lado}`;
  Object.assign(div.style, { left: `${x}%`, bottom: `${100 - y}%`, height: `${altura}%`, zIndex: Math.round(y) });
  div.style.setProperty("--figura", `url("${src}")`);
  div.style.setProperty("--claro", claro);
  div.style.setProperty("--escuro", escuro);
  div.append(Object.assign(new Image(), { src, alt }));
  return div;
}

/** Figuras da cena: animadas quando o navegador deixa, paradas quando não. */
async function montarCena() {
  const { palco, pessoas, foto, heroi } = estado;
  if (!palco || !pessoas) return;
  const anim = await animador();
  if (palco !== estado.palco || pessoas !== estado.pessoas || foto !== estado.foto) return; // já tem cena mais nova
  const noLugar = foto && heroi;
  if (anim) {
    try {
      const eu = noLugar && { id: "heroi", nome: heroi.name, src: foto.animado.corpo, molde: foto.animado.molde, escudo: foto.animado.escudo, metros: HUMANO * foto.tamanho, luta: pessoas.some((p) => p.inimigo) };
      await anim.cena(palco, eu ? [eu, ...pessoas] : pessoas);
      return;
    } catch (e) {
      console.error("[animação]", e);
      estado.animador = Promise.resolve(null);
      el("cena-animada").hidden = true;
    }
  }
  const eu = noLugar ? [{ id: "heroi", src: foto.corpo, nome: heroi.name, metros: HUMANO * foto.tamanho }] : [], todos = [...eu, ...pessoas];
  const altura = (p) => (p.figura ? Animador.metros(p.figura, p.corpo) : p.metros ?? HUMANO), lugares = Animador.distribuir(palco, todos);
  const figuras = todos.map((p, i) => boneco(p.src, p.nome, altura(p) * lugares[i][1] * 100, lugares[i][0]));
  el("cena-heroi").replaceChildren(...figuras.slice(0, eu.length));
  el("cena-pessoas").replaceChildren(...figuras.slice(eu.length));
}

function animador() {
  return (estado.animador ??= (async () => {
    if (typeof Animador === "undefined") return null;
    const tela = el("cena-animada");
    tela.hidden = false;
    try {
      const anim = await Animador.abrir(tela, `${ARTE}animacoes/`);
      if (anim) el("imagem").addEventListener("click", () => anim.pressa(estado.lutando));
      tela.hidden = !anim;
      return anim;
    } catch (e) {
      console.error("[animação]", e);
      tela.hidden = true;
      return null;
    }
  })());
}

/** Passa os eventos na ordem: dado do herói, golpe, linha no texto. Devolve false se não deu para animar os golpes. */
async function mostrarEventos(eventos) {
  const lances = eventos.some((ev) => ev.lance);
  const anim = lances ? await animador() : null, ativo = !!anim?.ativo;
  const quem = (q) => (q === "heroi" ? q : `inimigo-${q}`);
  const barras = estado.barras ?? {};
  const barra = (q, hp) => barras[q]?.mudar(hp);
  const caidos = () => Object.entries(barras).every(([q, b]) => q === "heroi" || b.hp === 0);
  estado.lutando = ativo;
  try {
    for (const { dado, lance: l } of eventos) {
      if (dado) await mostrarDado(dado);
      if (!l || !ativo) continue;
      if (l.tipo === "cura") {
        efeito("acao", "pocao", 0);
        barra("heroi", l.hp);
        await anim.agir("heroi", "cura", `+${l.quanto}`);
      } else if (l.tipo === "item") {
        // Jogar e ler viram golpe no lance seguinte; o resto é bebido ou passado na arma.
        if (l.verbo === "jogar" || l.verbo === "ler") continue;
        efeito("acao", "pocao", 0);
        await anim.agir("heroi", "cura");
      } else if (l.tipo === "fuga") {
        if (l.ok) await anim.agir("heroi", "foge");
      } else if (l.tipo === "folego") {
        const bicho = estado.pessoas.find((p) => p.id === quem(l.de));
        if (bicho) efeito("criatura", bicho.molde, 0);
        anim.falar(quem(l.de), 1.5, "!");
        await anim.agir(quem(l.de), "gesto-ameaca");
      } else {
        const alvo = estado.pessoas.find((p) => p.id === quem(l.em));
        if (l.sopro) efeito("acao", SOM_SOPRO[l.sopro] ?? "magia-fogo", 0.75);
        await anim.golpe({ ...l, de: quem(l.de), em: quem(l.em), caiu: l.hp === 0, magia: l.de === "heroi" && l.longe ? DANO[l.dor]?.[2] ?? "#e8d9a8" : undefined }, (som) => {
          if (som === "ataque" && l.de === "heroi") efeito("acao", somDoGolpe(l), 0);
          if (som === "dano") { efeito("acao", "impacto", 0); barra(l.em, l.hp); }
          if (som === "erro" && l.em === "heroi") efeito("acao", "bloqueio", 0);
          if (som === "cai" && alvo) efeito("criatura", alvo.molde, 0);
        });
        if (l.hp === 0 && l.de === "heroi" && caidos()) await anim.agir("heroi", "vence");
      }
    }
    return ativo;
  } catch (e) {
    console.error("[animação]", e);
    return ativo;
  } finally {
    estado.lutando = false;
    if (el("dado").open) el("dado").close();
    anim?.pressa(false);
  }
}

function renderHeroi(heroi, { defense: defesa, ataque, inventario, habilidades }) {
  Object.assign(estado, { heroi, inventario });
  const nome = (lista, id) => lista.find(([x]) => x === id)?.[1] ?? id;
  el("heroi-nome").textContent = heroi.name;
  el("heroi-tipo").textContent = `${nome(RACAS, heroi.raceId)} · ${nome(CLASSES, heroi.classId)} · nível ${heroi.level}`;
  el("heroi-vida").replaceChildren(vida("Vida", heroi.hp, heroi.maxHp));
  el("heroi-xp").textContent = `${heroi.xp} XP`;
  el("hud-vida").replaceChildren(vida("Vida", heroi.hp, heroi.maxHp));
  el("hud-nivel").textContent = heroi.level;
  el("hud-ouro").textContent = `${heroi.gold} ouro`;
  const SIGLAS = { FOR: "Força", DES: "Destreza", CON: "Constituição", INT: "Inteligência", SAB: "Sabedoria", CAR: "Carisma" };
  el("heroi-atributos").replaceChildren(...numeros(Object.entries(heroi.attributes).map(([id, v]) => [SIGLAS[id] ?? id, v])));
  el("heroi-habilidades").replaceChildren(...habilidades.map((h) => novo("li", {}, novo("strong", { textContent: h.nome }), ` ${h.descricao} ${h.usos} por luta.`)));
  const bonus = defesa - heroi.defense;
  el("heroi-defesa").textContent = `Defesa: ${defesa}${bonus ? ` (+${bonus} de armadura, arma e escudo)` : ""}`;
  el("heroi-ataque").textContent = `Ataque: ${ataque.nome}, ${ataque.dano} de ${tiposDeDano([ataque.tipo])}, +${ataque.acerto} para acertar`;
  el("heroi-ataque").title = ataque.nota ?? "";
  el("botao-roupa").disabled = estado.emCombate;
  el("heroi-itens").replaceChildren(
    ...inventario.map(({ id, nome: nomeDoItem, descricao, veste, arma }) => {
      const li = document.createElement("li");
      const ref = estado.arte?.items[id] ?? (veste ? ["armadura", veste] : arma ? ["arma", arma] : ["item", id]); // o acervo e a arte usam o mesmo id
      const desenho = Object.assign(new Image(), { src: figura(ref), alt: "" });
      desenho.addEventListener("error", () => desenho.remove());
      li.title = descricao;
      li.append(desenho, nomeDoItem);
      const peca = { armadura: "roupa", arma: "arma", escudo: "escudo" }[ref[0]];
      if (peca) {
        const vestida = heroi.aparencia?.pecas?.[peca] === ref[1];
        const botao = Object.assign(document.createElement("button"), {
          type: "button", className: "botao", textContent: peca === "roupa" ? (vestida ? "Vestida" : "Vestir") : vestida ? "Na mão" : "Usar", disabled: vestida || estado.emCombate,
        });
        botao.setAttribute("aria-label", `${botao.textContent}: ${nomeDoItem}`);
        botao.addEventListener("click", () => vestirPeca(peca, ref[1]));
        li.append(botao);
      }
      return li;
    }),
  );
  mostrarFoto(heroi).catch((e) => console.error("[foto do herói]", e));
}

// ───────── Foto do herói ─────────
// O servidor guarda só as escolhas (hero.aparencia). O desenho é feito aqui e fica em cache neste aparelho.

function guardarFoto(aparencia, fotos) {
  estado.foto = { chave: chaveFoto(aparencia), ...fotos };
  try {
    localStorage.setItem(CHAVE_FOTO, JSON.stringify(estado.foto));
  } catch {
    /* sem espaço: redesenha na próxima vez */
  }
}
/** Mesma chave para o mesmo visual, em qualquer ordem de campos (o banco pode reordenar o JSON). */
const chaveFoto = (a) => JSON.stringify(Object.entries(a).map(([k, v]) => [k, v && typeof v === "object" ? Object.entries(v).sort() : v]).sort());

const fotoDe = (chave) => estado.foto?.chave === chave && !!estado.foto.animado?.molde.rosto; // foto guardada antes da animação é refeita

async function mostrarFoto(heroi) {
  const aparencia = heroi.aparencia ?? { basico: true, especie: heroi.raceId, classe: heroi.classId };
  const chave = chaveFoto(aparencia);
  if (!fotoDe(chave)) {
    try {
      estado.foto = JSON.parse(localStorage.getItem(CHAVE_FOTO));
    } catch {
      estado.foto = null;
    }
  }
  if (!fotoDe(chave)) {
    if (estado.desenhando === chave) return;
    estado.desenhando = chave;
    try {
      guardarFoto(aparencia, await desenharHeroi(aparencia));
    } finally {
      estado.desenhando = null;
    }
    if (estado.heroi !== heroi) return mostrarFoto(estado.heroi);
  }
  el("heroi-rosto").src = el("hud-rosto").src = estado.foto.busto;
  el("heroi-rosto").alt = `Rosto de ${heroi.name}`;
  montarCena();
}

// ───────── Guarda-roupa ─────────

const armadurasGanhas = () => estado.inventario.flatMap(({ veste }) => veste ?? []);
const visualDe = (Criador, heroi) => heroi.aparencia ?? Criador.basico(heroi.raceId, heroi.classId);

async function abrirGuardaRoupa() {
  const quadro = el("roupeiro");
  el("roupa-aviso").hidden = true;
  el("roupa-salvar").disabled = true;
  el("guarda-roupa").showModal();
  try {
    const Criador = await abrirCriador(quadro, `modo=roupa&armaduras=${armadurasGanhas().join(",")}`);
    await Criador.usar(visualDe(Criador, estado.heroi));
    el("roupa-salvar").disabled = false;
  } catch (e) {
    console.error("[guarda-roupa]", e);
    erroNaRoupa("O guarda-roupa não abriu. Feche e tente de novo.");
  }
}

function erroNaRoupa(texto) {
  el("roupa-aviso").textContent = texto;
  el("roupa-aviso").hidden = false;
}

async function vestirDoGuardaRoupa() {
  const { Criador } = el("roupeiro").contentWindow;
  el("roupa-salvar").disabled = true;
  try {
    const partida = await salvarRoupa(JSON.parse(JSON.stringify(Criador.estado)));
    guardarFoto(partida.state.hero.aparencia, await Criador.fotos());
    mostrarRoupa(partida);
    el("guarda-roupa").close();
  } catch (e) {
    if (e.status === 401 || e.status === 409) {
      el("guarda-roupa").close();
      tratarErro(e);
    } else erroNaRoupa(e.message);
  } finally {
    el("roupa-salvar").disabled = false;
  }
}

/** Botão ao lado do item: veste ou empunha direto, com a cor original da peça. */
async function vestirPeca(peca, id) {
  const { aparencia } = estado.heroi;
  if (!aparencia) return abrirGuardaRoupa(); // partida antiga: o visual nasce no guarda-roupa
  ocupado(true);
  try {
    mostrarRoupa(await salvarRoupa({ pecas: { [peca]: id }, cores: { [peca]: null } }));
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

const salvarRoupa = (aparencia) => api("POST", `/partidas/${CAMPANHA}/roupa`, { aparencia, version: estado.version });

function mostrarRoupa({ version, state, view }) {
  estado.version = version;
  renderHeroi(state.hero, view);
  efeito("acao", "bau", 0);
}

/** Carrega a página do criador num iframe e devolve o Criador pronto. */
async function abrirCriador(quadro, busca) {
  const carregou = new Promise((ok) => quadro.addEventListener("load", ok, { once: true }));
  quadro.src = `${ARTE}prototipo-camadas/?${busca}`;
  if (!quadro.isConnected) document.body.append(quadro);
  await carregou;
  const { Criador } = quadro.contentWindow;
  if (!Criador) throw new Error("criador não abriu");
  await Criador.pronto;
  return Criador;
}

/** Abre o criador fora da tela só para desenhar (outro aparelho, ou partida antiga sem visual). */
async function desenharHeroi(aparencia) {
  const quadro = document.createElement("iframe");
  quadro.className = "fora-da-tela";
  quadro.setAttribute("aria-hidden", "true");
  quadro.tabIndex = -1;
  try {
    const Criador = await abrirCriador(quadro, "modo=foto");
    await Criador.usar(aparencia.basico ? Criador.basico(aparencia.especie, aparencia.classe) : aparencia);
    return await Criador.fotos();
  } finally {
    quadro.remove();
  }
}

// ───────── Sons ─────────

const comSom = () => typeof Sons !== "undefined" && localStorage.getItem(CHAVE_SOM) !== "nao";

function prepararSom() {
  const botao = el("botao-som");
  const pintar = () => {
    botao.setAttribute("aria-pressed", comSom());
    botao.textContent = comSom() ? "Som ligado" : "Som desligado";
  };
  botao.addEventListener("click", () => {
    const id = estado.ambiente;
    localStorage.setItem(CHAVE_SOM, comSom() ? "nao" : "sim");
    pintar();
    if (comSom()) tocarAmbiente(id);
    else if (typeof Sons !== "undefined") Sons.parar();
  });
  // O navegador só libera som depois de um toque: ao recarregar a página, o ambiente começa no primeiro.
  document.addEventListener("click", (ev) => {
    if (!estado.tocando && ev.target !== botao) tocarAmbiente(estado.ambiente);
  }, { capture: true });
  pintar();
}

function tocarAmbiente(id) {
  if (!id || !comSom() || !navigator.userActivation?.hasBeenActive) return;
  estado.tocando = true;
  Sons.ambiente(id).catch((e) => console.error("[som]", e));
}

/** Troca o ambiente só quando ele muda, para não recomeçar a cada jogada. */
function ambiente(id) {
  if (id === estado.ambiente) return;
  estado.ambiente = id;
  if (!id && typeof Sons !== "undefined") Sons.parar();
  estado.tocando = false;
  tocarAmbiente(id);
}

function efeito(tipo, id, espera) {
  if (comSom()) Sons.efeito(tipo, id, espera).catch((e) => console.error("[som]", e));
}

/** O herói "fala" a ação escolhida com a voz do criador. */
function falar(texto) {
  const segundos = Math.min(2.6, 1 + texto.length / 18);
  if (texto && !estado.emCombate) {
    estado.heroiFalaAte = performance.now() + segundos * 1000;
    animador().then((a) => a?.falar("heroi", segundos, texto));
  }
  if (!comSom() || typeof Vozes === "undefined") return;
  const { voz = 0, tom = 1, ritmo = 1 } = estado.heroi?.aparencia ?? {};
  Vozes.falar(texto.slice(0, 40), Vozes.LISTA[voz] ?? Vozes.LISTA[0], tom, ritmo, () => {}).catch(() => {});
}

/** Voz de quem não é o herói: só ruído, no tom dele; o texto se lê na tela. */
function resmungar(id, texto, segundos) {
  if (!comSom() || typeof Vozes === "undefined" || !navigator.userActivation?.hasBeenActive) return;
  const [voz, tom] = estado.arte.vozes?.[id] ?? [1, 1];
  Vozes.falar(texto.slice(0, Math.round(segundos * 14)), Vozes.LISTA[voz], tom, 1, () => {}).catch(() => {});
}

/** Que som cada linha do registro faz. A ordem importa: vale a primeira que combinar. */
function somDoEvento(ev) {
  const ataque = ev.lance?.de === "heroi" ? somDoGolpe(ev.lance) : "espada";
  const regras = {
    combate: [[/ ataca: .*você desvia/, "bloqueio"], [/ ataca: /, "impacto"], [/ACERTO|errou/, ataque], [/^Você (bebe|usa|passa)/, "pocao"]],
    sistema: [[/^\+?-?\d+ de ouro/, "moedas"], [/^\+\d+ PV/, "cura"], [/Subiu para o nível/, "subir-nivel"], [/^\+ /, "bau"]],
  };
  return regras[ev.kind]?.find(([r]) => r.test(ev.text))?.[1];
}

function sonsDaJogada(view, state, eventos, chegou, jogou) {
  const cena = estado.arte?.scenes[view.sceneId];
  if (!cena || typeof Sons === "undefined") return;
  ambiente(cena.som ?? Sons.ambienteDe(cena.imagem[1]));
  if (!jogou) return; // recarregou a página: só o ambiente
  let espera = 0;
  const tocar = (tipo, id, passo = 0.55) => { efeito(tipo, id, espera); espera += passo; };
  const bicho = (id) => { tocar("criatura", estado.arte.enemies[id]?.[1] ?? id, 0.8); };
  for (const ev of eventos) {
    const som = somDoEvento(ev);
    if (som) tocar("acao", som);
    const caiu = ev.kind === "combate" && /^(.+) cai\.$/.exec(ev.text)?.[1];
    const quemCaiu = caiu && (Object.keys(estado.arte.enemies).find((id) => estado.arte.nomes[id] === caiu));
    if (quemCaiu) bicho(quemCaiu);
  }
  if (chegou && state.combat) state.combat.enemies.forEach((i) => bicho(i.id));
  if (view.ending) tocar("acao", view.ending.kind === "derrota" ? "derrota" : "vitoria");
}

function renderOpcoes(opcoes) {
  el("opcoes").replaceChildren(...opcoes.map((op) => {
    const extras = [op.check && `Teste: ${op.check}`, op.locked && op.lockReason && `Indisponível: ${op.lockReason}`].filter(Boolean);
    const botao = novo("button", { type: "button", className: "botao opcao", disabled: op.locked }, novo("span", { textContent: op.label }), ...extras.map((t) => novo("small", { textContent: t })));
    botao.addEventListener("click", () => escolher(op));
    return botao;
  }));
}

function registrar(eventos) {
  for (const ev of eventos || []) {
    estado.registro.push(`${ev.text}`);
  }
  estado.registro = estado.registro.slice(-MAX_REGISTRO);
}

function renderRegistro() {
  el("registro").replaceChildren(
    ...estado.registro.map((texto) => {
      const li = document.createElement("li");
      li.textContent = texto;
      return li;
    }),
  );
}

// Inicia quando o HTML estiver pronto (o script é "defer").
iniciar();
