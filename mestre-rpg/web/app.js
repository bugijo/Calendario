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
const CLASSES = [["guerreiro", "Guerreiro"], ["ladino", "Ladino"], ["mago", "Mago"], ["clerigo", "Clérigo"]];
const RACAS = [["humano", "Humano"], ["anao", "Anão"], ["elfo", "Elfo"], ["halfling", "Halfling"]];

const ARTE = "/arte/";
const CHAVE_SOM = "mestre-rpg.som";
const CHAVE_FOTO = "mestre-rpg.foto";
const ACOES_COMBATE = { atacar: "Atacar", pocao: "Beber poção de cura", fugir: "Fugir" };
const SOM_ATAQUE = { mago: "magia-fogo", clerigo: "impacto", bruxo: "magia-raio", patrulheiro: "flecha" }; // resto: espada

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
  el("sec-identificacao").hidden = nome !== "identificacao";
  el("sec-criar").hidden = nome !== "criar";
  el("sec-jogo").hidden = nome !== "jogo";
  document.body.classList.toggle("criando", nome === "criar");
  if (nome !== "jogo") ambiente(null);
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
  for (const b of el("combate-acoes").children) b.disabled = flag;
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
  el("mapa-fechar").addEventListener("click", () => el("mapa").close());
  try {
    const r = await fetch(`${ARTE}campanhas/${CAMPANHA}.json`);
    if (!r.ok) throw new Error(r.status);
    estado.arte = await r.json();
    el("capa").src = figura(estado.arte.capa);
  } catch {
    aviso("As imagens não carregaram. Abra pelo web/dev-proxy.py (npm run jogo).", "erro");
  }
  el("form-identificacao").addEventListener("submit", enviarIdentificacao);
  el("form-criar").addEventListener("submit", enviarCriacao);
  el("form-livre").addEventListener("submit", enviarTextoLivre);
  el("botao-recarregar").addEventListener("click", () => carregarPartida());
  el("botao-trocar").addEventListener("click", trocarIdentificacao);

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
    });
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

const escolher = (op) => jogar("escolha", { optionId: op.id }, op.label);
const combater = (acao) => jogar("combate", { acao });

async function jogar(rota, corpo, fala) {
  ocupado(true);
  try {
    if (fala) falar(fala);
    const resposta = await api("POST", `/partidas/${CAMPANHA}/${rota}`, { ...corpo, version: estado.version });
    estado.version = resposta.version;
    registrar(resposta.events);
    renderCena(resposta, resposta.events);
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

function renderCena({ view, state }, eventos = []) {
  const chegou = estado.cena !== view.sceneId;
  estado.cena = view.sceneId;
  el("cena-texto").textContent = view.text;
  // O que a última jogada causou (dados, golpes, ganhos), sem repetir a ação e o texto da cena.
  const jogada = eventos.filter((ev) => ev.kind !== "acao" && ev.text !== view.text).map((ev) => ev.text);
  el("jogada").textContent = jogada.join("\n");
  el("jogada").hidden = !jogada.length;
  renderImagem(view, state);
  renderHeroi(state.hero);
  sonsDaJogada(view, state, eventos, chegou);

  const fim = !!view.ending;
  const emCombate = !!view.combat;

  el("final").hidden = !fim;
  if (fim) el("final-titulo").textContent = view.ending.title;

  el("combate").hidden = !emCombate;
  if (emCombate) {
    el("inimigos").replaceChildren(
      ...[...state.combat.enemies, state.hero].map((quem) => {
        const li = document.createElement("li");
        li.append(vida(quem.name, quem.hp, quem.maxHp));
        return li;
      }),
    );
    el("combate-acoes").replaceChildren(
      ...view.combat.actions.map((acao) => {
        const botao = document.createElement("button");
        botao.type = "button";
        botao.className = acao === "atacar" ? "botao primario" : "botao";
        botao.textContent = ACOES_COMBATE[acao] ?? acao;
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

/** Barra de vida com o número escrito. */
function vida(nome, hp, max) {
  const div = document.createElement("div");
  div.className = "vida";
  const texto = document.createElement("span");
  texto.textContent = `${nome}: ${hp} de ${max}`;
  const barra = document.createElement("meter");
  Object.assign(barra, { min: 0, max, low: max * 0.34, high: max * 0.67, optimum: max, value: hp });
  barra.setAttribute("aria-hidden", "true");
  div.append(texto, barra);
  return div;
}

const figura = ([tipo, id]) => `${ARTE}biblioteca/${tipo}/${id}.webp`;

function renderImagem(view, state) {
  const cena = estado.arte?.scenes[view.sceneId];
  if (!cena) return;
  const { arte } = estado;
  el("cena-fundo").src = figura(cena.imagem);
  // Em combate aparecem os inimigos vivos; fora dele, quem está na cena.
  const ids = state.combat ? state.combat.enemies.filter((i) => i.hp > 0).map((i) => i.id) : (cena.pessoas ?? []);
  el("cena-pessoas").replaceChildren(
    ...ids.map((id) => {
      const ref = arte.enemies[id] ?? arte.npcs[id];
      const img = new Image();
      img.src = figura(ref);
      img.alt = arte.nomes[id];
      img.className = `pessoa ${ref[0]}`;
      return img;
    }),
  );
  el("botao-mapa").hidden = !cena.mapa;
  if (cena.mapa) el("mapa-imagem").src = figura(["mapa", cena.mapa]);
}

function renderHeroi(heroi) {
  estado.heroi = heroi;
  const nome = (lista, id) => lista.find(([x]) => x === id)?.[1] ?? id;
  el("heroi-nome").textContent = heroi.name;
  el("heroi-tipo").textContent = `${nome(RACAS, heroi.raceId)} · ${nome(CLASSES, heroi.classId)} · nível ${heroi.level}`;
  el("heroi-vida").replaceChildren(vida("Vida", heroi.hp, heroi.maxHp));
  el("heroi-ouro").textContent = `Ouro: ${heroi.gold}`;
  el("heroi-itens").replaceChildren(
    ...heroi.inventory.map((id) => {
      const li = document.createElement("li");
      const ref = estado.arte?.items[id];
      if (ref) li.append(Object.assign(new Image(), { src: figura(ref), alt: "" }));
      li.append(estado.arte?.nomes[id] ?? id);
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

async function mostrarFoto(heroi) {
  const aparencia = heroi.aparencia ?? { basico: true, especie: heroi.raceId, classe: heroi.classId };
  const chave = chaveFoto(aparencia);
  if (estado.foto?.chave !== chave) {
    try {
      estado.foto = JSON.parse(localStorage.getItem(CHAVE_FOTO));
    } catch {
      estado.foto = null;
    }
  }
  if (estado.foto?.chave !== chave) {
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
  el("cena-heroi").src = estado.foto.corpo;
  el("cena-heroi").style.height = `${Math.min(80 * estado.foto.tamanho, 96)}%`; // anão e halfling ficam menores que humano
  el("cena-heroi").alt = heroi.name;
  el("cena-heroi").hidden = false;
}

/** Abre o criador fora da tela só para desenhar (outro aparelho, ou partida antiga sem visual). */
async function desenharHeroi(aparencia) {
  const quadro = document.createElement("iframe");
  quadro.className = "fora-da-tela";
  quadro.setAttribute("aria-hidden", "true");
  quadro.tabIndex = -1;
  quadro.src = `${ARTE}prototipo-camadas/?modo=foto`;
  const carregou = new Promise((ok) => quadro.addEventListener("load", ok, { once: true }));
  document.body.append(quadro);
  try {
    await carregou;
    const { Criador } = quadro.contentWindow;
    if (!Criador) throw new Error("criador não abriu");
    await Criador.pronto;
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
  if (!comSom() || typeof Vozes === "undefined") return;
  const { voz = 0, tom = 1, ritmo = 1 } = estado.heroi?.aparencia ?? {};
  Vozes.falar(texto.slice(0, 40), Vozes.LISTA[voz] ?? Vozes.LISTA[0], tom, ritmo, () => {}).catch(() => {});
}

/** Que som cada linha do registro faz. A ordem importa: vale a primeira que combinar. */
function somDoEvento(ev, classe) {
  const ataque = SOM_ATAQUE[classe] ?? "espada";
  const regras = {
    rolagem: [[/./, "dado"]],
    combate: [[/ ataca: .*você desvia/, "bloqueio"], [/ ataca: /, "impacto"], [/ACERTO|errou/, ataque], [/bebe a poção/, "pocao"]],
    sistema: [[/^\+?-?\d+ de ouro/, "moedas"], [/^\+\d+ PV/, "cura"], [/Subiu para o nível/, "subir-nivel"], [/^\+ /, "bau"]],
  };
  return regras[ev.kind]?.find(([r]) => r.test(ev.text))?.[1];
}

function sonsDaJogada(view, state, eventos, chegou) {
  const cena = estado.arte?.scenes[view.sceneId];
  if (!cena || typeof Sons === "undefined") return;
  ambiente(cena.som ?? Sons.ambienteDe(cena.imagem[1]));
  if (!eventos.length) return; // recarregou a página: só o ambiente
  let espera = 0;
  const tocar = (tipo, id, passo = 0.55) => { efeito(tipo, id, espera); espera += passo; };
  const bicho = (id) => { const ref = estado.arte.enemies[id]; if (ref) tocar("criatura", ref[1], 0.8); };
  for (const ev of eventos) {
    const som = somDoEvento(ev, state.hero.classId);
    if (som) tocar("acao", som);
    const caiu = ev.kind === "combate" && /^(.+) cai\.$/.exec(ev.text)?.[1];
    if (caiu) bicho(Object.keys(estado.arte.enemies).find((id) => estado.arte.nomes[id] === caiu));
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
