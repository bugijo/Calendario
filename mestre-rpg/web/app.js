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
const SOM_SOPRO = { gelo: "magia-gelo", raio: "magia-raio" };
const ACOES_COMBATE = { atacar: "Atacar", fugir: "Fugir" };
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
const estado = { userId: null, version: null, quota: null, registro: [], arte: null, heroi: null, ambiente: null };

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
}

function ocupado(flag) {
  el("acoes").disabled = flag;
  el("botao-comecar").disabled = flag;
  for (const b of [...el("combate-acoes").children, el("botao-de-novo"), el("botao-outro-heroi"), el("botao-novo-heroi"), el("botao-recomecar"), el("botao-jogar")]) b.disabled = flag;
  el("botao-recarregar").disabled = flag;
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
  el("botao-recarregar").addEventListener("click", () => carregarPartida());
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
    await atualizarCota();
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
    guardarFoto(aparencia, await criador.fotos());
    aplicarPartida(partida);
    aviso("");
    await atualizarCota();
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

/** Mesmo herói, do começo. Partida antiga não guardou o visual inicial: aí vai para o criador. */
async function jogarDeNovo() {
  ocupado(true);
  try {
    const partida = await api("POST", `/partidas/${CAMPANHA}/recomecar`, { version: estado.version });
    estado.registro = [];
    estado.cena = undefined;
    aplicarPartida(partida);
    aviso("");
    scrollTo(0, 0);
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
const combater = (acao) => jogar("combate", { acao });

async function jogar(rota, corpo, fala) {
  ocupado(true);
  try {
    if (fala) falar(fala);
    const resposta = await api("POST", `/partidas/${CAMPANHA}/${rota}`, { ...corpo, version: estado.version });
    estado.version = resposta.version;
    registrar(resposta.events);
    renderCena(resposta, resposta.events, await animarLances(resposta.events));
    aviso("");
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

async function enviarTextoLivre(evento) {
  evento.preventDefault();
  const texto = el("texto-livre").value.trim();
  if (!texto) {
    aviso("Escreva a ação antes de enviar.", "erro");
    return;
  }
  ocupado(true);
  try {
    const resposta = await api("POST", `/partidas/${CAMPANHA}/texto-livre`, {
      texto,
      version: estado.version,
    });
    if (resposta.kind === "recusado") {
      // Sem crédito, ou teto diário, ou texto não entendido: a partida não muda.
      aviso(resposta.message || "Essa ação não foi aceita. Tente outra forma de escrever.", "erro");
    } else {
      estado.version = resposta.save.version;
      registrar(resposta.save.events);
      renderCena(resposta.save, resposta.save.events);
      el("texto-livre").value = "";
      aviso(resposta.kind === "mestre" ? "O Mestre respondeu à sua ação." : "Ação registrada.");
    }
    await atualizarCota();
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

// ───────── Cota ─────────

async function atualizarCota() {
  try {
    estado.quota = await api("GET", "/quota");
  } catch (e) {
    estado.quota = null;
    el("cota").textContent = "Não foi possível ler a cota agora.";
    return;
  }
  const q = estado.quota;
  el("cota").textContent =
    `Ações livres de hoje: ${q.dailyLeft} · bônus: ${q.bonus} · anúncios restantes: ${q.adsLeft}`;
  ajustarTextoLivre();
}

function semCredito() {
  return !!estado.quota && estado.quota.dailyLeft + estado.quota.bonus <= 0;
}

// ───────── Renderização ─────────

function renderCena({ view, state }, eventos = [], animou = false) {
  const chegou = estado.cena !== view.sceneId;
  const antes = estado.cena ?? view.sceneId;
  estado.cena = view.sceneId;
  el("cena-texto").textContent = view.text;
  // O que a última jogada causou (dados, golpes, ganhos), sem repetir a ação e o texto da cena.
  const jogada = eventos.filter((ev) => ev.kind !== "acao" && ev.text !== view.text).map((ev) => ev.text);
  el("jogada").textContent = jogada.join("\n");
  el("jogada").hidden = !jogada.length;
  renderImagem(view, state);
  if (!view.combat) mostrarFala([[jogada.join("\n"), antes], [view.text, view.sceneId]]);
  estado.emCombate = !!view.combat;
  renderHeroi(state.hero, view);
  sonsDaJogada(view, state, animou ? eventos.filter((ev) => ev.kind !== "combate") : eventos, chegou, eventos.length > 0);

  const fim = !!view.ending;
  const emCombate = !!view.combat;

  el("final").hidden = !fim;
  if (fim) renderFinal(view.ending, state.hero);

  el("combate").hidden = !emCombate;
  if (emCombate) {
    el("inimigos").replaceChildren(
      ...[...state.combat.enemies, state.hero].map((quem, i) => {
        const li = document.createElement("li");
        li.append(vida(quem.name, quem.hp, quem.maxHp));
        if (quem.soproPronto && quem.hp > 0) li.append(Object.assign(document.createElement("strong"), { className: "aviso-sopro", textContent: "Encheu o peito: vai soprar!" }));
        const { fraco, resiste } = view.combat.enemies[i] ?? {};
        const dicas = quem === state.hero ? view.combat.efeitos : [fraco && `Fraco contra ${tiposDeDano(fraco)}`, resiste && `Resiste a ${tiposDeDano(resiste)}`].filter(Boolean);
        if (dicas.length) li.append(Object.assign(document.createElement("p"), { className: "ajuda", textContent: dicas.join(". ") + "." }));
        return li;
      }),
    );
    el("combate-acoes").replaceChildren(
      ...view.combat.actions.map((acao) => {
        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = acao === "atacar" ? "botao primario" : "botao";
        const item = view.combat.itens.find((i) => i.acao === acao);
        if (item) {
          const id = acao === "pocao" ? "pocao-cura" : acao.slice("item:".length);
          const ref = estado.arte?.items[id] ?? ["item", id]; // o acervo e a arte usam o mesmo id
          botao.classList.add("usar-item");
          const texto = document.createElement("span");
          texto.append(item.quantos > 1 ? `${item.nome} (${item.quantos})` : item.nome, Object.assign(document.createElement("small"), { textContent: item.descricao }));
          botao.append(Object.assign(new Image(), { src: figura(ref), alt: "" }), texto);
        } else botao.textContent = ACOES_COMBATE[acao] ?? acao;
        botao.addEventListener("click", () => combater(acao));
        return botao;
      }),
    );
  }

  el("bloco-opcoes").hidden = fim || emCombate;
  renderOpcoes(fim || emCombate ? [] : view.options);

  el("bloco-livre").hidden = fim || emCombate || !view.freeTextAvailable;
  ajustarTextoLivre();
  renderRegistro();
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
  el("final-numeros").replaceChildren(...[...resumo.numeros, ["Finais descobertos", `${vistos.size} de ${resumo.totalDeFinais}`]].map(([nome, valor]) => {
    const div = document.createElement("div");
    div.append(linha("dt", nome), linha("dd", valor));
    return div;
  }));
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
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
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

/** Mostra os golpes da rodada, um por um, antes de escrever o resultado. Devolve false se não deu para animar. */
async function animarLances(eventos) {
  const lances = eventos.flatMap((ev) => ev.lance ?? []);
  const anim = lances.length ? await animador() : null;
  if (!anim?.ativo) return false;
  const quem = (q) => (q === "heroi" ? q : `inimigo-${q}`);
  const barras = el("inimigos").children;
  const barra = (q, hp) => barras[q === "heroi" ? barras.length - 1 : q]?.firstChild.mudar(hp);
  estado.lutando = true;
  try {
    for (const l of lances) {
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
        if (l.hp === 0 && l.de === "heroi" && barras.length > 1 && [...barras].slice(0, -1).every((b) => b.firstChild.hp === 0)) await anim.agir("heroi", "vence");
      }
    }
    return true;
  } catch (e) {
    console.error("[animação]", e);
    return true;
  } finally {
    estado.lutando = false;
    anim.pressa(false);
  }
}

function renderHeroi(heroi, { defense: defesa, ataque, inventario }) {
  Object.assign(estado, { heroi, inventario });
  const nome = (lista, id) => lista.find(([x]) => x === id)?.[1] ?? id;
  el("heroi-nome").textContent = heroi.name;
  el("heroi-tipo").textContent = `${nome(RACAS, heroi.raceId)} · ${nome(CLASSES, heroi.classId)} · nível ${heroi.level}`;
  el("heroi-vida").replaceChildren(vida("Vida", heroi.hp, heroi.maxHp));
  el("heroi-ouro").textContent = `Ouro: ${heroi.gold}`;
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
  el("heroi-rosto").src = estado.foto.busto;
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
    rolagem: [[/./, "dado"]],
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
  const lista = el("opcoes");
  lista.replaceChildren(
    ...opcoes.map((op) => {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "botao opcao";
      botao.disabled = op.locked;

      const texto = document.createElement("span");
      texto.textContent = op.label;
      botao.append(texto);

      const extras = [];
      if (op.check) extras.push(`Teste: ${op.check}`);
      if (op.locked && op.lockReason) extras.push(`Indisponível: ${op.lockReason}`);
      for (const extra of extras) {
        const span = document.createElement("span");
        span.className = "opcao-extra";
        span.textContent = extra;
        botao.append(span);
      }

      botao.addEventListener("click", () => escolher(op));
      return botao;
    }),
  );
  if (!opcoes.length && !el("bloco-opcoes").hidden) {
    const p = document.createElement("p");
    p.className = "ajuda";
    p.textContent = "Nenhuma opção disponível agora.";
    lista.append(p);
  }
}

function ajustarTextoLivre() {
  const bloqueado = semCredito();
  const campo = el("texto-livre");
  campo.disabled = bloqueado;
  el("botao-livre").disabled = bloqueado;
  el("ajuda-livre").textContent = bloqueado
    ? "Suas ações livres de hoje acabaram. Escolha uma das opções acima."
    : "O Mestre responde ao que você escrever e volta ao roteiro.";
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
