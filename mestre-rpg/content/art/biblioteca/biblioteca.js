/* Le biblioteca.json: item novo na fila aparece aqui sozinho. */
const $ = id => document.getElementById(id), simples = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const TIPOS = [["arma", "Armas"], ["escudo", "Escudos e instrumentos"], ["armadura", "Armaduras de campanha"], ["roupa", "Roupas"], ["item", "Itens"], ["monstro", "Monstros"], ["npc", "NPCs"], ["palco", "Cenas com personagens"], ["cena", "Cenas"], ["cidade", "Cidades"], ["mapa", "Mapas"], ["som", "Sons"]];
const LARGOS = ["palco", "cena", "cidade", "mapa"], TINGE = ["arma", "escudo", "armadura", "roupa"];
let dados, tipo = "monstro";
const el = (tag, props = {}, ...filhos) => { const n = Object.assign(document.createElement(tag), props); n.append(...filhos); return n; };

/* Pinta com o acabamento, mantendo luz e sombra do desenho. */
function tingir(tela, img, cor) {
  tela.width = img.naturalWidth; tela.height = img.naturalHeight;
  const t = tela.getContext("2d"); t.drawImage(img, 0, 0);
  if (!cor) return;
  t.globalCompositeOperation = "color"; t.globalAlpha = .75; t.fillStyle = cor; t.fillRect(0, 0, tela.width, tela.height);
  t.globalCompositeOperation = "destination-in"; t.globalAlpha = 1; t.drawImage(img, 0, 0);
}
function abrir(i) {
  $("nome").textContent = i.nome;
  const corpo = $("corpo"), img = el("img", { src: "../" + i.arquivo, alt: i.nome });
  corpo.replaceChildren(img);
  if (TINGE.includes(i.tipo)) {
    const tela = el("canvas"), op = el("div", { className: "op" });
    tela.setAttribute("role", "img"); tela.setAttribute("aria-label", i.nome);
    img.onload = () => { tingir(tela, img, null); img.replaceWith(tela); };
    for (const a of [{ nome: "Original", cor: null }, ...dados.acabamentos]) {
      const b = el("button", { className: "cor", title: a.nome, onclick: () => { for (const x of op.children) x.setAttribute("aria-pressed", x === b); tingir(tela, img, a.cor); } });
      b.setAttribute("aria-label", a.nome); b.setAttribute("aria-pressed", !a.cor);
      b.style.cssText = a.cor ? `--c:${a.cor};background:${a.cor}` : "--c:conic-gradient(#888,#eee,#888);background:conic-gradient(#888,#eee,#888)";
      op.append(b);
    }
    corpo.append(op);
  }
  if (i.tipo === "monstro") corpo.append(el("button", { textContent: "Ouvir", onclick: () => Sons.tocar("criatura", i.id) }));
  if (LARGOS.includes(i.tipo)) corpo.append(el("button", { textContent: `Ouvir ambiente: ${Sons.AMBIENTES[Sons.ambienteDe(i.id)].nome}`, onclick: () => Sons.ambiente(Sons.ambienteDe(i.id)) }));
  $("ver").showModal();
}
const sons = () => [...Object.entries(Sons.AMBIENTES).map(([id, a]) => ({ nome: "Ambiente: " + a.nome, tocar: () => Sons.ambiente(id) })),
  ...Object.keys(Sons.ACOES).map(id => ({ nome: "Ação: " + id.replaceAll("-", " "), tocar: () => Sons.tocar("acao", id) }))];
function mostrar() {
  for (const b of $("tipos").children) b.setAttribute("aria-pressed", b.dataset.tipo === tipo);
  const q = simples($("busca").value.trim());
  const base = tipo === "som" ? sons() : dados.itens.filter(i => i.tipo === tipo), achados = base.filter(i => simples(i.nome).includes(q));
  $("conta").textContent = `${achados.length} de ${base.length}`; $("nada").hidden = achados.length > 0;
  $("lista").className = LARGOS.includes(tipo) ? "larga" : "";
  $("lista").replaceChildren(...achados.map(i => i.tocar
    ? el("button", { className: "ficha som", onclick: i.tocar }, i.nome)
    : el("button", { className: "ficha", onclick: () => abrir(i) }, el("img", { src: "../" + i.arquivo, alt: "", loading: "lazy" }), i.nome)));
}
$("busca").oninput = mostrar;
$("parar").onclick = Sons.parar;
$("fechar").onclick = () => $("ver").close();
$("ver").onclose = Sons.parar;
fetch("biblioteca.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
  dados = d;
  $("tipos").append(...TIPOS.map(([id, nome]) => { const b = el("button", { textContent: nome, onclick: () => { tipo = id; mostrar(); } }); b.dataset.tipo = id; return b; }));
  mostrar();
}).catch(() => { $("nada").hidden = false; $("nada").textContent = "Não consegui abrir a lista. Sirva a pasta content/art por HTTP e recarregue."; });
