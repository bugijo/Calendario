/*
 * Front de teste do Mestre RPG. HTML + CSS + JS puro, sem build e sem framework.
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

// Formato das imagens (docs/GUIA-ARTE.md): cenas e finais 16:9.
// content/art/manifesto.json define os caminhos; o front não lê esse arquivo (fica fora de web/).
const FORMATO_CENA = "16:9";

const el = (id) => document.getElementById(id);
const estado = { userId: null, version: null, quota: null, registro: [] };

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
  preencherSelects();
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
  renderCena(partida.view);
  mostrarTela("jogo");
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
    aviso(e.message);
    return;
  }
  aviso(e.message, "erro");
}

function preencherSelects() {
  const preencher = (select, lista) => {
    select.replaceChildren(...lista.map(([valor, nome]) => new Option(nome, valor)));
  };
  preencher(el("classe"), CLASSES);
  preencher(el("raca"), RACAS);
}

async function enviarCriacao(evento) {
  evento.preventDefault();
  const nome = el("nome-heroi").value.trim();
  if (!nome) {
    aviso("Informe o nome do herói.", "erro");
    return;
  }
  ocupado(true);
  try {
    const partida = await api("POST", "/partidas", {
      campaignId: CAMPANHA,
      name: nome,
      classId: el("classe").value,
      raceId: el("raca").value,
    });
    aplicarPartida(partida);
    aviso("");
    await atualizarCota();
  } catch (e) {
    tratarErro(e);
  } finally {
    ocupado(false);
  }
}

async function escolher(opcaoId) {
  ocupado(true);
  try {
    const resposta = await api("POST", `/partidas/${CAMPANHA}/escolha`, {
      optionId: opcaoId,
      version: estado.version,
    });
    estado.version = resposta.version;
    registrar(resposta.events);
    renderCena(resposta.view);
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
      renderCena(resposta.save.view);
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

function renderCena(view) {
  el("cena-texto").textContent = view.text;

  const imagem = el("imagem");
  imagem.dataset.formato = FORMATO_CENA;
  imagem.setAttribute("aria-label", `Imagem pendente da cena ${view.sceneId}`);
  el("imagem-rotulo").textContent = `Imagem pendente · cena ${view.sceneId} · ${FORMATO_CENA}`;

  const fim = !!view.ending;
  const emCombate = !!view.combat;

  el("final").hidden = !fim;
  if (fim) el("final-titulo").textContent = view.ending.title;

  el("combate").hidden = !emCombate;
  if (emCombate) {
    el("inimigos").replaceChildren(
      ...view.combat.enemies.map((inimigo) => {
        const li = document.createElement("li");
        li.textContent = `${inimigo.name}: ${inimigo.hp} de ${inimigo.maxHp} PV`;
        return li;
      }),
    );
    el("combate-aviso").textContent =
      "Combate: esta versão ainda não tem rota na API para ações de combate. A partida fica parada aqui.";
    el("combate-aviso").hidden = false;
  }

  el("bloco-opcoes").hidden = fim || emCombate;
  renderOpcoes(fim || emCombate ? [] : view.options);

  el("bloco-livre").hidden = fim || emCombate || !view.freeTextAvailable;
  ajustarTextoLivre();
  renderRegistro();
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

      botao.addEventListener("click", () => escolher(op.id));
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
