/* Criador de personagem. Espécies, classes, corpos, tipos de camada e peças vêm de ../catalogo/catalogo.json
   (feito por tools/arte/catalogar.py). Item novo = linha no pacote; este arquivo não muda. */
{
const $ = id => document.getElementById(id);
const RAIZ = "../";
/* Dentro do jogo (web/): ?modo=jogo&especies=a,b&classes=c,d tranca o resto e esconde armaduras de campanha; ?modo=foto só desenha;
   ?modo=roupa&armaduras=x,y é o guarda-roupa da partida: só roupa e armas, com as armaduras de campanha que o herói já ganhou. */
const ENDERECO = new URLSearchParams(location.search), MODO = ENDERECO.get("modo"), SO_ROUPA = MODO === "roupa", JOGO = MODO === "jogo" || SO_ROUPA;
const GANHAS = (ENDERECO.get("armaduras") ?? "").split(",").filter(Boolean);
const livre = (campo, id) => !ENDERECO.has(campo) || ENDERECO.get(campo).split(",").includes(id);
const CHAVE = "criador-personagem-v2" + (MODO ? "-" + MODO : "");
const PRESETS = [["Muito magro", -1.3, 0], ["Magro", -1, 0], ["Seco", -.6, .5], ["Esguio", -.5, 0], ["Leve", -.25, 0],
  ["Médio", 0, 0], ["Tonificado", 0, .3], ["Atlético", 0, .6], ["Forte", 0, 1], ["Muito forte", 0, 1.3], ["Ágil", -.3, .4],
  ["Cheinho", .25, 0], ["Encorpado", .5, 0], ["Robusto", .75, 0], ["Gordo", 1, 0], ["Muito gordo", 1.25, 0],
  ["Troncudo", .3, .6], ["Parrudo", .5, .8], ["Pesado", .8, .5], ["Brutamontes", 1, 1.2]];
const OLHOS = ["#6b4a2b", "#3b2a1e", "#4c8a55", "#3f7fb5", "#8a949e", "#c08a2a", "#e0b030", "#b03030", "#8a55c0"];
const ABAS = [["origem", "Espécie e classe"], ["corpo", "Corpo"], ["rosto", "Rosto"], ["cabelo", "Cabelo"], ["roupa", "Roupa"], ["arma", "Armas"], ["voz", "Voz"]].filter(([id]) => !SO_ROUPA || id === "roupa" || id === "arma");
// campo: [rótulo, mínimo, máximo, valor padrão]
const FAIXAS = {
  altura: ["Altura", .5, 1.1, 1], peso: ["Peso", -1.3, 1.25, 0], musculo: ["Músculos", 0, 1.3, 0],
  cabeca: ["Tamanho da cabeça", .85, 1.2, 1], ombros: ["Ombros", .88, 1.14, 1], quadril: ["Quadril", .88, 1.14, 1], pernas: ["Pernas", .85, 1.12, 1],
  rostoLarg: ["Largura do rosto", .88, 1.14, 1],
  olhoDist: ["Afastar olhos", -5, 6, 0], olhoY: ["Altura dos olhos", -8, 8, 0], olhoTam: ["Tamanho dos olhos", .75, 1.35, 1], sobrY: ["Altura da sobrancelha", -6, 4, 0],
  narizY: ["Altura do nariz", -7, 7, 0], narizTam: ["Tamanho do nariz", .7, 1.45, 1], bocaY: ["Altura da boca", -6, 8, 0], bocaTam: ["Largura da boca", .7, 1.4, 1],
  tom: ["Tom", .6, 1.7, 1], ritmo: ["Velocidade", .6, 1.7, 1] };
const PARTES = [ // parte do rosto, rótulo, opções, controles que aparecem junto
  ["olhos", "Olhos", Rosto.OLHOS, ["olhoDist", "olhoY", "olhoTam"]], ["sobrancelha", "Sobrancelhas", Rosto.SOBRANCELHAS, ["sobrY"]],
  ["nariz", "Nariz", Rosto.NARIZES, ["narizY", "narizTam"]], ["boca", "Boca", Rosto.BOCAS, ["bocaY", "bocaTam"]],
  ["presas", "Presas", Rosto.PRESAS, []], ["barba", "Barba", Rosto.BARBAS, []]];
const MARGEM = 170, LT = 1000, MAO = 838, METRO = 760;  // folga em cima (altos e chifrudos) e largura da tela do corpo
let cat, L, A, PASSO, conjuntos = {}, e, aba = ABAS[0][0], filtroRoupa = "todas", agendado = false, quadro = 0, linhas = [];
let regras = {};  // frase de regra por peça; sem o arquivo, o criador segue sem elas
let passado = [], futuro = [], ultimo = "";

const por = (lista, id) => cat[lista].find(x => x.id === id);
const esp = () => por("especies", e.especie), peca = id => por("pecas", id);
const FILTROS = { todas: () => true, classe: p => p.classes?.includes(e.classe), raca: p => p.racas?.includes(e.especie), campanha: p => p.campanha };
const visiveis = t => doTipo(t.id).filter(t.id === "roupa" ? FILTROS[filtroRoupa] : FILTROS.todas);
const serve = (p, s = esp()) => (!p.especies || p.especies.includes(s.id)) && !(s.semCabelo && p.tipo === "cabelo");
const doTipo = t => cat.pecas.filter(p => p.tipo === t && serve(p) && !(JOGO && p.campanha && !GANHAS.includes(p.id)));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const carregar = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(src); i.src = RAIZ + src; });
const nova = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const limitar = (v, a, b) => Math.min(Math.max(v, a), b);

/* ---------- imagens: só carrega o que está em uso (o catálogo pode ter milhares de peças) ---------- */
const guardados = new Map(), MAX = 60;
function guardar(chave, fazer) {
  if (guardados.has(chave)) { const v = guardados.get(chave); guardados.delete(chave); guardados.set(chave, v); return v; }
  const v = fazer(); guardados.set(chave, v);
  if (guardados.size > MAX) guardados.delete(guardados.keys().next().value);
  return v;
}
const pixels = arquivo => guardar("px:" + arquivo, async () => {
  const i = await carregar(arquivo), c = nova(i.width, i.height), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height);
});
const tela = img => { const c = nova(img.width, img.height); c.getContext("2d").putImageData(img, 0, 0); return c; };
const copia = img => new ImageData(img.data.slice(), img.width, img.height);

/* ---------- corpo: mistura as marcas dos 4 corpos e estica cada linha ---------- */
function pesos() {
  const p = e.peso, m = e.musculo * (1 - Math.min(Math.abs(p), 1) * .5);
  const w = { magro: Math.max(-p, 0), gordo: Math.max(p, 0), forte: 0 };
  w.magro *= 1 - m; w.gordo *= 1 - m * .4; w.forte = m;
  w.medio = 1 - w.magro - w.gordo - w.forte;
  return w;
}
function alvo(w, marcas) {
  return marcas.medio.map((l, i) => {
    const r = l.map((_, k) => marcas.magro[i][k] * w.magro + marcas.medio[i][k] * w.medio + marcas.forte[i][k] * w.forte + marcas.gordo[i][k] * w.gordo);
    for (let k = 1; k < 8; k++) r[k] = Math.max(r[k], r[k - 1] + .5);
    return r;
  });
}
function esticar(img, de, para) {
  const o = new ImageData(L, A), s = img.data, d = o.data, P = new Float64Array(10), O = new Float64Array(10);
  for (let y = 0; y < A; y++) {
    const f = y / PASSO, i = Math.min(Math.floor(f), de.length - 1), j = Math.min(i + 1, de.length - 1), t = f - i;
    for (let k = 0; k < 8; k++) {
      P[k + 1] = para[i][k] * (1 - t) + para[j][k] * t;
      O[k + 1] = de[i][k] * (1 - t) + de[j][k] * t;
      if (k) O[k + 1] = Math.max(O[k + 1], O[k] + .5);
    }
    P[0] = P[1] - 60; O[0] = O[1] - 60; P[9] = P[8] + 60; O[9] = O[8] + 60;
    let k = 0;
    for (let x = 0; x < L; x++) {
      while (k < 8 && x > P[k + 1]) k++;
      const u = x <= P[0] ? x + O[0] - P[0] : x >= P[9] ? x + O[9] - P[9] : O[k] + (x - P[k]) * (O[k + 1] - O[k]) / (P[k + 1] - P[k]);
      if (u < 0 || u >= L - 1) continue;
      const q = u | 0, v = u - q, a = (y * L + q) * 4, b = a + 4, n = (y * L + x) * 4;
      const wa = s[a + 3] * (1 - v), wb = s[b + 3] * v, sm = wa + wb;
      if (sm < 1) continue;
      d[n] = (s[a] * wa + s[b] * wb) / sm; d[n + 1] = (s[a + 1] * wa + s[b + 1] * wb) / sm;
      d[n + 2] = (s[a + 2] * wa + s[b + 2] * wb) / sm; d[n + 3] = sm;
    }
  }
  return o;
}
/** Apaga a cabeça do corpo (ela é uma camada própria) e, sob roupa fechada, tudo menos pescoço e mãos. */
function recortarCorpo(img, para, coberto) {
  const d = img.data, entre = (f, y) => f && y >= f[0] && y <= f[1], { bracos, pernas } = coberto?.pele ?? {};  // pele que esta roupa deixa à mostra
  for (let y = 0; y < A; y++) {
    const m = para[Math.min(Math.round(y / PASSO), para.length - 1)], maos = y > 740 && y < 960 || entre(bracos, y), solta = entre(pernas, y);
    const e1 = (m[1] + m[2]) / 2, d1 = (m[5] + m[6]) / 2;
    for (let x = 0; x < L; x++) {
      const dx = Math.abs(x - L / 2);
      if (y < 300 || y < 322 && dx > 40 || coberto && !solta && y >= 330 && !(y < 430 && dx < 100 || maos && (x < e1 || x > d1))) d[(y * L + x) * 4 + 3] = 0;
    }
  }
  return img;
}
/* ---------- cores ---------- */
function pintarPele(img, cor, osso) {  // osso: chifres e garras beges ficam da cor original
  const c = rgb(cor), d = img.data, m = [c[0] / 241, c[1] / 191, c[2] / 155];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const t = limitar(osso ? (d[i] - d[i + 1] - 20) / 14 : (d[i] - d[i + 2] - 8) / 30, 0, 1);
    for (let k = 0; k < 3; k++) d[i + k] *= 1 + (m[k] - 1) * t;
  }
  return img;
}
function tingir(img, cor, ganho, mistura) {
  if (!cor) return img;
  const c = rgb(cor), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = Math.min((d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255 * ganho, 1.5);
    for (let k = 0; k < 3; k++) {
      const v = l < 1 ? c[k] * l : c[k] + (255 - c[k]) * (l - 1);
      d[i + k] += (v - d[i + k]) * mistura;
    }
  }
  return img;
}
/* ---------- montagem ---------- */
const escolhidas = () => cat.tipos.map(t => [t, peca(e.pecas[t.id])]).filter(([, p]) => p && serve(p)).sort((a, b) => a[0].ordem - b[0].ordem);
function pintar(img, t, p) {
  return t.pele ? pintarPele(img, e.pele, p.osso) : tingir(img, e.cores[t.id], p.ganho ?? 1.3, p.mistura ?? t.mistura ?? .8);
}
/** Carrega e pinta tudo que o personagem usa; devolve as camadas prontas para desenhar. */
async function montar() {
  const marcas = conjuntos[e.corpo], w = pesos(), para = alvo(w, marcas), usadas = escolhidas();
  const corpo = por("corpos", e.corpo), base = Object.keys(w).reduce((a, b) => w[b] > w[a] ? b : a);
  const forma = [e.corpo, e.peso, e.musculo].join(), coberto = usadas.map(([, p]) => p).find(p => p.cobre);
  const camadas = [{ ordem: 0, img: await guardar(["corpo", forma, e.pele, coberto ? JSON.stringify(coberto.pele ?? 1) : 0].join(), async () =>
    tela(recortarCorpo(pintarPele(esticar(await pixels(`${corpo.pasta}corpo-${base}.webp`), marcas[base], para), e.pele), para, coberto))) }];
  const naMao = [];
  for (const [t, p] of usadas) {
    if (t.ajuste === "mao") {
      const m = para[Math.round(MAO / PASSO)], [a, b, c] = t.lado < 0 ? [m[0], m[1], m[2]] : [m[7], m[6], m[5]];
      naMao.push({ p, lado: t.lado, x: (a + b) / 2, fora: a, dentro: (b + c) / 2,
        img: await guardar([p.id, e.cores[t.id]].join(), async () => tela(pintar(copia(await pixels(p.arquivo)), t, p))) });
      continue;
    }
    const cor = t.pele ? e.pele : e.cores[t.id], c = { ordem: t.ordem, tipo: t, peca: p };
    c.img = await guardar([p.id, cor, t.ajuste === "corpo" ? forma : ""].join(), async () => {
      const px = await pixels(p.arquivo);
      return tela(pintar(t.ajuste === "corpo" ? esticar(px, conjuntos.feminino.medio, para) : copia(px), t, p));
    });
    if (p.grande) c.grande = await guardar(["g", p.id, cor].join(), async () => tela(pintar(copia(await pixels(p.grande.arquivo)), t, p)));
    camadas.push(c);
  }
  return { camadas, naMao, gordo: w.gordo, para };
}
function empilhar(c, { camadas }, nitido) {
  const cabelo = camadas.find(x => x.tipo?.id === "cabelo")?.peca, cab = camadas.find(x => x.tipo?.id === "cabeca");
  const pelo = e.cores.cabelo || cabelo?.pelo || "#2b2624", r = cab?.peca.rosto;
  const por1 = x => nitido && x.grande ? c.drawImage(x.grande, ...x.peca.grande.caixa) : c.drawImage(x.img, 0, 0);
  const itens = camadas.map(x => [x.ordem, () => por1(x)]);
  itens.push([30, () => {
    c.save(); c.translate(L / 2, 236);
    const f = r ? { ...e, olhoDist: e.olhoDist * .5 + (r.olhoDist || 0), olhoY: e.olhoY * .5 + (r.olhoY || 0) } : e;
    Rosto.desenhar(c, esp().partes?.includes("presas") ? f : { ...f, presas: 0 }, pelo, r?.partes); c.restore();
  }]);
  if (e.orelhas && cab) itens.push([45, () => {  // orelhas pontudas saindo por cima do cabelo
    c.save(); c.beginPath(); c.rect(0, 150, L / 2 - 63, 150); c.rect(L / 2 + 63, 150, L, 150); c.clip(); por1(cab); c.restore();
  }]);
  itens.sort((a, b) => a[0] - b[0]).forEach(i => i[1]());
}
/** Proporções: para cada linha do desenho, quanto ela estica na largura (x) e na altura (y). */
function proporcao(gordo, q = e, s = esp()) {
  const p = { cabeca: 1, largura: 1, ombros: 1, pernas: 1, ...s.proporcao }, h = q.altura, w = h ** .6 * p.largura;
  const c = h * p.cabeca * q.cabeca, cx = c * q.rostoLarg * (1 + gordo * .07), pn = h * p.pernas * q.pernas;
  const X = [[0, cx], [325, cx], [410, (cx + w * q.ombros) / 2], [470, w * q.ombros * p.ombros], [640, w], [800, w * q.quadril], [1000, w], [1530, w]];
  const Y = [[0, c], [325, c], [400, h], [860, h], [960, pn], [1380, pn], [1450, h], [1530, h]];
  const em = (T, y) => { let i = 1; while (i < T.length - 1 && y > T[i][0]) i++; const [a, u] = T[i - 1], [b, v] = T[i]; return u + (v - u) * limitar((y - a) / (b - a), 0, 1); };
  return { x: y => em(X, y), y: y => em(Y, y), cx };
}
async function desenhar() {
  agendado = false;
  const vez = ++quadro, m = await montar(), m0 = m;
  if (vez !== quadro) return;  // chegou mudança mais nova enquanto a imagem carregava
  const inteiro = nova(L, A), pr = proporcao(m.gordo); empilhar(inteiro.getContext("2d"), m);
  const alt = [0]; for (let y = 0; y < A; y++) alt.push(alt[y] + pr.y(y));
  const chao = A + MARGEM - 60, topo = chao - alt[1470], t = $("tela").getContext("2d");
  t.clearRect(0, 0, LT, A + MARGEM); t.imageSmoothingQuality = "high";
  linhas = new Array(A + MARGEM).fill(null);
  const linha = y => { const [src, k] = linhas[y]; t.drawImage(inteiro, 0, Math.min(src, A - 1), L, Math.min(1 / pr.y(src), A - src), LT / 2 - L / 2 * k, y, L * k, 1); };
  for (let y = Math.max(0, Math.ceil(topo)), s = 0; y < A + MARGEM; y++) {
    while (s < A - 1 && alt[s + 1] <= y - topo) s++;
    if (s >= A - 1) break;
    const src = s + (y - topo - alt[s]) / (alt[s + 1] - alt[s]), k = pr.x(src);
    linhas[y] = [src, k];
    linha(y);
  }
  // Quem segura alguma coisa fecha a mão: os dedos abertos saem do desenho e o punho entra por cima do cabo.
  for (const q of m0.naMao) if (!q.p.frente) q.punho = fecharMao(t, q, y => topo + alt[y], pr.x(MAO));
  if (semArma) { semArma.getContext("2d").drawImage($("tela"), 0, 0); semArma.medidas = { ...m, pr, alt, topo }; semArma = null; }
  for (const m of m0.naMao) empunhar(t, m, y => topo + alt[y], pr.x(MAO));
  const b = $("busto"), h = b.getContext("2d"), z = b.width / 290, lx = pr.cx / (e.altura * (esp().proporcao?.cabeca ?? 1) * e.cabeca);
  h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, b.width, b.height); h.imageSmoothingQuality = "high";
  h.setTransform(z * lx, 0, 0, z, b.width / 2 - L / 2 * z * lx, -80 * z);
  b.escala = [z * lx, z]; empilhar(h, m, true);
}
const tamanhoArma = p => p.metros * METRO * e.altura ** .7;
/** Arma ou escudo: entra reto (não estica com o corpo), com a pega no punho; depois o punho fechado por cima. */
function empunhar(t, { p, img, lado, x, punho }, emY, k) {
  const h = tamanhoArma(p), w = h * img.width / img.height, X = v => LT / 2 + (v - L / 2) * k;
  t.save(); t.translate(X(x), emY(MAO)); t.rotate(lado * (p.giro ?? 0) * Math.PI / 180);
  if (p.espelho) t.scale(-1, 1);  // corda do arco e lâmina da foice para fora, longe do rosto
  t.drawImage(img, -p.pega[0] * w, -p.pega[1] * h, w, h); t.restore();
  if (!punho) return;
  t.save(); t.translate(X(x), emY(MAO)); t.rotate(lado * (p.giro ?? 0) * Math.PI / 180); t.drawImage(punho, -punho.width / 2, -punho.height / 2); t.restore();
}
/** Apaga os dedos abertos e devolve o punho fechado, na cor da pele ou da luva. O cabo passa na vertical, no meio da imagem. */
function fecharMao(t, { lado, fora, x, dentro }, emY, k) {
  const X = v => Math.round(LT / 2 + (v - L / 2) * k), larg = Math.max(30, Math.abs(x - fora) * 2 * k), y0 = Math.round(emY(MAO - 30)), y1 = Math.round(emY(MAO + 100));
  const a = Math.min(X(fora + lado * 40), X(dentro)), b = Math.max(X(fora + lado * 40), X(dentro)), px = t.getImageData(a, y0, b - a, y1 - y0), d = px.data, w = px.width, cores = [];
  const meio = X(x) - a, ym = Math.round(emY(MAO)) - y0, cor = i => [d[i], d[i + 1], d[i + 2]], luz = c => c[0] + c[1] + c[2];
  for (let v = 0; v < ym; v += 2) for (let u = -larg * .3; u < larg * .3; u += 2) { const i = (v * w + Math.round(meio + u)) * 4; if (d[i + 3] > 240) cores.push(cor(i)); }
  cores.sort((p, q) => luz(p) - luz(q)); const base = cores[Math.floor(cores.length * .62)] ?? [214, 160, 120];
  // tira só a mão: caminha a partir do punho e não passa do contorno para a roupa
  const visto = new Uint8Array(w * px.height), fila = [];
  for (let u = Math.round(-larg * .35); u < larg * .35; u++) { const q = ym * w + meio + u; if (q >= 0 && d[q * 4 + 3] > 20) { visto[q] = 1; fila.push(q); } }
  while (fila.length) { const q = fila.pop(), i = q % w, j = (q / w) | 0; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + u, J = j + v, z = J * w + I; if (I < 0 || I >= w || J < ym || J >= px.height || visto[z] || d[z * 4 + 3] <= 20) continue; visto[z] = 1; fila.push(z); } }
  visto.forEach((sim, q) => { if (sim) d[q * 4 + 3] = 0; }); t.putImageData(px, a, y0);
  const s = larg * 1.32, h = s * 1.12, m = Math.ceil(s * .3), c = nova(Math.ceil(s) + m * 2, Math.ceil(h) + m * 2), g = c.getContext("2d"), tom = f => `rgb(${base.map(v => Math.min(255, v * f) | 0)})`, traco = Math.max(3, s * .055);
  g.translate(c.width / 2, c.height / 2); g.scale(lado, 1); g.lineJoin = g.lineCap = "round"; g.strokeStyle = "#22140f"; g.lineWidth = traco;  // daqui em diante, x positivo é o lado de fora
  g.beginPath(); g.moveTo(-s * .2, -h * .5); g.quadraticCurveTo(s * .5, -h * .62, s * .52, -h * .12); g.quadraticCurveTo(s * .55, h * .42, s * .2, h * .5); g.lineTo(-s * .28, h * .44); g.closePath(); g.fillStyle = tom(.86); g.fill(); g.stroke();
  for (let i = 0; i < 4; i++) {  // quatro dedos dando a volta no cabo
    const y = -h * .47 + i * h * .235, r = i === 3 ? .42 : i === 1 ? .52 : .49; g.beginPath(); g.roundRect(-s * r, y, s * (r + .3 - i * .02), h * .25, h * .115); g.fillStyle = tom(1); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-s * (r - .12), y + h * .185); g.lineTo(s * .14, y + h * .185); g.lineWidth = traco * .9; g.strokeStyle = tom(.8); g.stroke(); g.strokeStyle = "#22140f"; g.lineWidth = traco;
  }
  g.beginPath(); g.moveTo(s * .3, -h * .5); g.quadraticCurveTo(-s * .05, -h * .56, -s * .3, -h * .3); g.quadraticCurveTo(-s * .36, -h * .16, -s * .2, -h * .14); g.quadraticCurveTo(s * .05, -h * .2, s * .34, -h * .14); g.fillStyle = tom(1.05); g.fill(); g.stroke();  // polegar por cima
  return c;
}
const pedir = () => { if (!agendado) { agendado = true; requestAnimationFrame(() => desenhar().catch(falhou)); } };
const falhou = x => { console.error(x); $("dica").textContent = "Não consegui carregar uma imagem. Recarregue a página."; };

/* ---------- arrastar direto no personagem ---------- */
// zona: nome, teste(dx, y) no desenho, campo ↔ e valor por pixel, campo ↕ e valor por pixel (positivo = para baixo)
const NO_ROSTO = [
  ["Sobrancelhas", (x, y) => x < 52 && y > 200 + e.sobrY && y < 224 + e.sobrY, "olhoDist", 1, "sobrY", 1, "sobrancelha"],
  ["Olhos", (x, y) => x > 10 && x < 52 && y >= 220 && y < 252, "olhoDist", 1, "olhoY", 1, "olhos"],
  ["Nariz", (x, y) => x < 18 && y >= 225 && y < 283 + e.narizY, "narizTam", .025, "narizY", 1, "nariz"],
  ["Boca", (x, y) => x < 28 && y >= 283 && y < 315 + e.bocaY, "bocaTam", .02, "bocaY", 1, "boca"],
  ["Rosto", (x, y) => y > 130 && y < 335 && x < 85, "rostoLarg", .004, null, 0]];
const NO_CORPO = [
  ["Cabeça", (x, y) => y < 335, "rostoLarg", .003, "cabeca", -.002], ["Ombros", (x, y) => y < 520, "ombros", .0015, "altura", -.0012],
  ["Braços", (x, y) => y < 960 && x > 125, "musculo", .006, null, 0], ["Barriga", (x, y) => y < 740, "peso", .008, null, 0],
  ["Quadril", (x, y) => y < 900, "quadril", .0015, null, 0], ["Pernas", () => true, "quadril", .0008, "pernas", .001]];
const NOMES = { olhoDist: "afastar", olhoY: "altura", sobrY: "altura", narizTam: "tamanho", narizY: "altura", bocaTam: "largura", bocaY: "altura", rostoLarg: "largura",
  cabeca: "tamanho", ombros: "largura", altura: "altura", musculo: "músculos", peso: "peso", quadril: "largura", pernas: "comprimento" };
function arrastavel(cv, zonas, local) {
  let pega = null;
  const achar = ev => {
    const r = cv.getBoundingClientRect(), k = Math.min(r.width / cv.width, r.height / cv.height);  // object-fit: contain
    const p = local((ev.clientX - r.left - (r.width - cv.width * k) / 2) / k, (ev.clientY - r.top - (r.height - cv.height * k) / 2) / k);
    if (!p) return null;
    const so = peca(e.pecas.cabeca)?.rosto?.partes;
    const z = zonas.find(z => z[1](Math.abs(p[0]), p[1]) && !(z[6] && so && !so.includes(z[6])));
    return z && { z, x: p[0], y: p[1], lado: p[0] < 0 ? -1 : 1, k };
  };
  const dizer = z => { $("dica").textContent = `${z[0]}: ↔ ${NOMES[z[2]]}${z[4] ? `, ↕ ${NOMES[z[4]]}` : ""}`; };
  cv.onpointerdown = ev => {
    pega = achar(ev); if (!pega) return;
    cv.setPointerCapture(ev.pointerId); cv.classList.add("pega"); dizer(pega.z);
    Object.assign(pega, { cx: ev.clientX, cy: ev.clientY, v1: e[pega.z[2]], v2: e[pega.z[4]] });
  };
  cv.onpointermove = ev => {
    if (!pega) { const a = achar(ev); if (a) dizer(a.z); return; }
    const [, , c1, g1, c2, g2] = pega.z, f = cv.id === "busto" ? cv.escala[1] : 1;
    const ajustar = (c, v) => { const [a, b] = limites(c); e[c] = limitar(v, a, b); };
    ajustar(c1, pega.v1 + (ev.clientX - pega.cx) / pega.k / f * g1 * pega.lado);
    if (c2) ajustar(c2, pega.v2 + (ev.clientY - pega.cy) / pega.k / f * g2);
    faixasNaTela(); pedir();
  };
  cv.onpointerup = cv.onpointercancel = () => { if (pega) { pega = null; cv.classList.remove("pega"); registrar(); } };
}

/* ---------- histórico ---------- */
function registrar() {
  const s = JSON.stringify(e);
  if (s !== ultimo) { passado.push(ultimo); if (passado.length > 100) passado.shift(); futuro = []; ultimo = s; }
  try { localStorage.setItem(CHAVE, s); } catch { /* sem armazenamento: segue sem salvar */ }
  $("desfazer").disabled = !passado.length; $("refazer").disabled = !futuro.length;
}
function voltar(de, para) {
  if (!de.length) return;
  para.push(ultimo); ultimo = de.pop(); e = JSON.parse(ultimo);
  try { localStorage.setItem(CHAVE, ultimo); } catch { /* idem */ }
  $("desfazer").disabled = !passado.length; $("refazer").disabled = !futuro.length;
  painel(); pedir();
}
const mudou = () => { registrar(); painel(); pedir(); };

/* ---------- estado ---------- */
const limites = f => f === "altura" ? esp().altura : [FAIXAS[f][1], FAIXAS[f][2]];
function padrao(especie) {
  const s = por("especies", especie), novo = { especie, classe: "guerreiro", corpo: "feminino", pele: s.peles[1], olho: OLHOS[0], orelhas: false, voz: 0,
    sobrancelha: 1, olhos: 1, nariz: 1, boca: 0, barba: 0, presas: 0, pecas: { roupa: "roupa-guerreiro", cabelo: "cabelo-rabo-alto" }, cores: { cabelo: "#7b4a2a" } };
  Object.assign(novo.pecas, por("classes", novo.classe).kit);
  for (const f in FAIXAS) novo[f] = FAIXAS[f][3];
  novo.altura = s.altura[2];
  return comEspecie(novo, especie, true);
}
function comEspecie(de, id, inicio) {
  const s = por("especies", id), n = { ...de, especie: id, pecas: { ...de.pecas }, cores: { ...de.cores }, altura: s.altura[2] };
  if (!s.peles.includes(n.pele)) n.pele = s.peles[Math.min(1, s.peles.length - 1)];
  if (!inicio) Object.assign(n, { orelhas: false, presas: 0, barba: 0, peso: 0, musculo: 0 });
  for (const [k, v] of Object.entries(s.padrao)) if (por("tipos", k)) n.pecas[k] = v; else n[k] = v;
  if (id === "anao" && n.corpo === "feminino") n.barba = 0;
  for (const t of cat.tipos) { const p = peca(n.pecas[t.id]); if (p && !serve(p, s)) n.pecas[t.id] = s.padrao[t.id] ?? null; }
  return n;
}
/** Personagem salvo pode citar peça que saiu do catálogo ou não ter campo novo. */
function consertar(s) {
  if (!s || !por("especies", s.especie)) return padrao("humano");
  const p = padrao(s.especie), n = { ...p, ...s, pecas: { ...p.pecas, ...s.pecas }, cores: { ...s.cores } };
  if (!por("corpos", n.corpo)) n.corpo = p.corpo;
  if (!por("classes", n.classe)) n.classe = p.classe;
  for (const t of cat.tipos) if (n.pecas[t.id] && !peca(n.pecas[t.id])) n.pecas[t.id] = p.pecas[t.id] ?? null;
  for (const [k, , l] of PARTES) if (!(n[k] < l.length)) n[k] = 0;
  return n;
}

/* ---------- painel ---------- */
const el = (tag, props = {}, ...filhos) => { const x = Object.assign(document.createElement(tag), props); x.append(...filhos); return x; };
const botao = (texto, ligado, acao, props) => { const b = el("button", { type: "button", textContent: texto, ...props, onclick: acao }); if (ligado !== null) b.setAttribute("aria-pressed", ligado); return b; };
const titulo = t => el("h2", { textContent: t });
function cores(rotulo, lista, atual, acao, original, nomes) {
  const d = el("div", { className: "op" });
  for (const c of original ? [null, ...lista] : lista) {
    const nome = nomes?.[lista.indexOf(c)] ?? c;
    const b = botao("", (atual ?? null) === c, () => { acao(c); mudou(); }, { className: "cor" });
    b.setAttribute("aria-label", c ? `${rotulo} ${nome}` : `${rotulo}: original`); b.title = nome ?? "Cor original";
    b.style.background = c || "conic-gradient(#c0392b,#f1c40f,#27ae60,#2980b9,#8e44ad,#c0392b)"; d.append(b);
  }
  return d;
}
function faixa(f) {
  const [a, b] = limites(f), i = el("input", { type: "range", min: a, max: b, step: (b - a) / 200, id: "f-" + f });
  i.value = e[f]; i.oninput = () => { e[f] = +i.value; pedir(); }; i.onchange = registrar;
  return el("label", { textContent: FAIXAS[f][0] }, i);
}
const faixasNaTela = () => { for (const f in FAIXAS) { const i = $("f-" + f); if (i) i.value = e[f]; } };
function pecas(t) {
  const g = el("div", { className: "grade" }), por1 = (id, nome, mini) => {
    const b = botao("", (e.pecas[t.id] ?? null) === id, () => { e.pecas[t.id] = id; mudou(); }, { className: "peca" });
    if (regras[id]) b.title = regras[id];
    b.append(mini ? el("img", { src: RAIZ + mini, alt: "", loading: "lazy" }) : el("span", { textContent: "∅" }), el("span", { textContent: nome }));
    g.append(b);
  };
  if (t.opcional) por1(null, "Nenhum", null);
  visiveis(t).forEach(p => por1(p.id, p.nome, p.mini));
  const regra = regras[e.pecas[t.id]];  // o que a arma ou o escudo escolhido faz na luta
  if (regra) g.prepend(el("p", { className: "regra", textContent: regra }));
  return g;
}
function miniaturas(k, total) {
  const g = el("div", { className: "grade pequena" }), pelo = e.cores.cabelo || "#7b4a2a";
  for (let i = 0; i < total; i++) {
    const c = nova(136, 88), x = c.getContext("2d"), b = botao("", e[k] === i, () => { e[k] = i; mudou(); }, { className: "parte" });
    x.fillStyle = e.pele; x.beginPath(); x.roundRect(0, 0, 136, 88, 12); x.fill();
    x.translate(68, 44); x.scale(1.75, 1.75); Rosto.parte(x, k, i, e, pelo);
    b.setAttribute("aria-label", `${k} ${i + 1}`); b.append(c); g.append(b);
  }
  return g;
}
const tiposDa = a => cat.tipos.filter(t => t.aba === a).flatMap(t => {
  if (!doTipo(t.id).length) return [];
  return [...(t.paleta ? [titulo(`Cor: ${t.nome.toLowerCase()}`), cores(t.nome, t.paleta, e.cores[t.id], c => { e.cores[t.id] = c; }, true, t.nomes)] : []), titulo(`${t.nome} (${visiveis(t).length})`), pecas(t)];
});
const marca = (texto, ligado, acao) => { const i = el("input", { type: "checkbox", checked: ligado }); i.onchange = () => acao(i.checked); return el("label", { className: "marca" }, i, texto); };
const trancavel = (campo, x, ligado, acao) => livre(campo, x.id) ? botao(x.nome, ligado, acao) : botao("🔒 " + x.nome, null, null, { disabled: true, title: "Ainda não liberado" });
function vestir(n, c) {
  n.classe = c.id; const r = cat.pecas.find(p => p.tipo === "roupa" && p.classes?.includes(c.id));
  if (r) n.pecas.roupa = r.id;
  Object.assign(n.pecas, c.kit); return n;
}
const PAINEIS = {
  origem: () => [titulo("Espécie"), el("div", { className: "op" }, ...cat.especies.map(s => trancavel("especies", s, e.especie === s.id, () => { e = comEspecie(e, s.id); mudou(); }))),
    titulo("Corpo"), el("div", { className: "op" }, ...cat.corpos.map(c => botao(c.nome, e.corpo === c.id, () => { e.corpo = c.id; mudou(); }))),
    titulo("Classe"), el("div", { className: "op" }, ...cat.classes.map(c => trancavel("classes", c, e.classe === c.id, () => { vestir(e, c); mudou(); })))],
  corpo: () => [titulo("Tipo de corpo"), el("div", { className: "op" }, ...PRESETS.map(v => botao(v[0], e.peso === v[1] && e.musculo === v[2], () => { e.peso = v[1]; e.musculo = v[2]; mudou(); }))),
    titulo("Ajuste fino"), ...["altura", "peso", "musculo", "cabeca", "ombros", "quadril", "pernas"].map(faixa),
    titulo("Pele"), cores("Pele", esp().peles, e.pele, c => { e.pele = c; })],
  rosto: () => {
    const so = peca(e.pecas.cabeca)?.rosto?.partes, extras = esp().partes ?? [];
    return [...tiposDa("rosto"), faixa("rostoLarg"), titulo("Cor dos olhos"), cores("Olhos", OLHOS, e.olho, c => { e.olho = c; }),
      ...PARTES.filter(([k]) => (!so || so.includes(k)) && (k !== "presas" || extras.includes(k))).flatMap(([k, n, l, fs]) => [titulo(`${n} (${l.length})`), miniaturas(k, l.length), ...fs.map(faixa)])];
  },
  cabelo: () => [...tiposDa("cabelo"), ...(esp().semCabelo ? [el("p", { className: "nota", textContent: "Esta espécie não tem cabelo. Chifres e barbatanas ficam na aba Rosto." })] :
    [marca("Orelhas por cima do cabelo", e.orelhas, v => { e.orelhas = v; registrar(); pedir(); })])],
  roupa: () => [titulo("Mostrar"), el("div", { className: "op" }, ...[["todas", "Todas"], ["classe", por("classes", e.classe).nome], ["raca", esp().nome], ...(!JOGO ? [["campanha", "Armaduras de campanha"]] : GANHAS.length ? [["campanha", "Ganhas na campanha"]] : [])].map(([id, nome]) =>
    botao(nome, filtroRoupa === id, () => { filtroRoupa = id; painel(); }))), ...tiposDa("roupa")],
  arma: () => tiposDa("arma"),
  voz: () => [titulo("Voz"), el("div", { className: "op" }, ...Vozes.LISTA.map((v, i) => botao(v.nome, e.voz === i, () => { e.voz = i; mudou(); falar(); }))),
    faixa("tom"), faixa("ritmo"), botao("Ouvir de novo", null, falar), el("p", { id: "fala", ariaLive: "polite" })] };
let abaMostrada = null;
function painel() {
  const p = $("painel"), rolagens = [...p.querySelectorAll(".grade")].map(g => g.scrollTop), foco = [...p.querySelectorAll("button, input")].indexOf(document.activeElement);
  p.replaceChildren(...PAINEIS[aba]());
  if (abaMostrada === aba) {
    [...p.querySelectorAll(".grade")].forEach((g, i) => { g.scrollTop = rolagens[i] ?? 0; });
    if (foco >= 0) [...p.querySelectorAll("button, input")][foco]?.focus({ preventScroll: true });
  }
  abaMostrada = aba; p.setAttribute("aria-labelledby", "aba-" + aba);
  for (const b of $("abas").children) { const s = b.id === "aba-" + aba; b.setAttribute("aria-selected", s); b.tabIndex = s ? 0 : -1; }
}
const FRASES = ["Quem vem lá? Mostre as mãos, viajante!", "A mina está em silêncio há três noites...", "Tenho ouro, tenho pressa e tenho uma espada.", "Psiu! Ouviu isso atrás da porta?"];
let nFrase = 0;
function falar() {
  const texto = FRASES[nFrase++ % FRASES.length], mostrar = t => { const f = $("fala"); if (f) f.textContent = t; };
  mostrar("");
  Vozes.falar(texto, Vozes.LISTA[e.voz], e.tom, e.ritmo, n => mostrar(texto.slice(0, n))).catch(() => mostrar("Este navegador não deixou tocar o som. Toque em Ouvir de novo."));
}

/* ---------- sorteio ---------- */
const um = a => a[Math.floor(Math.random() * a.length)], ate = n => Math.floor(Math.random() * n);
const perto = (f, t = .55) => { const [a, b] = limites(f), c = f === "altura" ? (a + b) / 2 : FAIXAS[f][3]; e[f] = c + (Math.random() < .5 ? a - c : b - c) * Math.random() * t; };
const sorteios = {
  origem: () => { e = comEspecie(e, um(cat.especies.filter(s => livre("especies", s.id))).id); e.corpo = um(cat.corpos).id; vestir(e, um(cat.classes.filter(c => livre("classes", c.id)))); },
  corpo: () => { [, e.peso, e.musculo] = um(PRESETS); perto("altura", 1); ["cabeca", "ombros", "quadril", "pernas"].forEach(f => perto(f)); e.pele = um(esp().peles); },
  rosto: () => {
    for (const [k, , l, fs] of PARTES) { e[k] = ate(l.length); fs.forEach(f => perto(f)); }
    if (e.corpo === "feminino" || Math.random() < .4) e.barba = 0;
    if (!esp().partes?.includes("presas")) e.presas = 0; else e.presas ||= 1;
    perto("rostoLarg"); e.olho = um(OLHOS); sortearPecas("rosto");
  },
  cabelo: () => sortearPecas("cabelo"),
  roupa: () => { sortearPecas("roupa"); if (Math.random() < .6) e.cores.roupa = null; },
  arma: () => { sortearPecas("arma"); if (Math.random() < .5) e.pecas.escudo = null; for (const t of ["arma", "escudo"]) if (Math.random() < .7) e.cores[t] = null; },
  voz: () => { e.voz = ate(Vozes.LISTA.length); perto("tom"); perto("ritmo"); } };
function sortearPecas(a) {
  for (const t of cat.tipos.filter(t => t.aba === a)) { const l = doTipo(t.id); if (l.length) e.pecas[t.id] = um(l).id; if (t.paleta) e.cores[t.id] = um([null, ...t.paleta]); }
}

/** Recorta a sobra transparente; devolve a imagem pronta para o jogo guardar e a altura que ela tinha na tela. */
function foto(cv, altura) {
  const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  let x0 = cv.width, x1 = 0, y0 = cv.height, y1 = 0;
  for (let y = 0; y < cv.height; y += 2) for (let x = 0; x < cv.width; x += 2) if (d[(y * cv.width + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 2); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 2); }
  const w = x1 - x0, h = y1 - y0, c = nova(Math.round(altura * w / h), altura), g = c.getContext("2d");
  g.imageSmoothingQuality = "high"; g.drawImage(cv, x0, y0, w, h, 0, 0, c.width, c.height);
  return [c.toDataURL("image/webp", .85), h];
}
/* ---------- esqueleto (animacoes/) ---------- */
let semArma = null, esqueleto = null;  // tela que recebe o próximo desenho antes das armas
/** Desenho sem arma, armas soltas e o molde "heroi" com as juntas levadas para este corpo e esta espécie. */
async function boneco() {
  esqueleto ??= (await (await fetch(RAIZ + "animacoes/bonecos.json")).json()).heroi;
  const alvoTela = nova(LT, A + MARGEM);
  while (!alvoTela.medidas) { semArma = alvoTela; await desenhar(); }  // outra mudança no meio: desenha de novo
  const { naMao, pr, alt, topo, para } = alvoTela.medidas;
  // O molde foi marcado na humana média de altura 0,97: volta ao desenho sem proporção, vai ao corpo novo e estica de novo.
  const de = conjuntos.feminino.medio, p0 = proporcao(0, { altura: .97, cabeca: 1, rostoLarg: 1, ombros: 1, quadril: 1, pernas: 1 }, {}), alt0 = [0];
  for (let y = 0; y < A; y++) alt0.push(alt0[y] + p0.y(y));
  const topo0 = A + MARGEM - 60 - alt0[1470];
  const levar = ([x, y]) => {
    let s = 0; while (s < A - 1 && alt0[s + 1] <= y - topo0) s++;
    let u = L / 2 + (x - LT / 2) / p0.x(s);
    if (s > 330) {
      const i = Math.min(Math.round(s / PASSO), de.length - 1), a = [de[i][0] - 60, ...de[i], de[i][7] + 60], b = [para[i][0] - 60, ...para[i], para[i][7] + 60];
      let k = 0; while (k < 8 && u > a[k + 1]) k++;
      u = u <= a[0] ? u + b[0] - a[0] : u >= a[9] ? u + b[9] - a[9] : b[k] + (u - a[k]) * (b[k + 1] - b[k]) / Math.max(a[k + 1] - a[k], .5);
    }
    return [LT / 2 + (u - L / 2) * pr.x(s), topo + alt[s]].map(Math.round);
  };
  const m = structuredClone(esqueleto), lista = pol => pol.map(levar), escala = .4;
  for (const o of Object.values(m.ossos)) [o[0], o[1], o[2], o[3]] = [...levar(o), ...levar(o.slice(2, 4))];
  for (const p of m.partes) { if (p.so) p.so = lista(p.so); if (p.menos) p.menos = p.menos.map(lista); for (const k in p.limite) p.limite[k] = lista(p.limite[k]); }
  m.chao = levar([0, m.chao])[1]; m.escala = escala;
  const reduzir = (img, h) => { const c = nova(Math.max(1, Math.round(h * img.width / img.height)), Math.round(h)), g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL("image/webp", .85); };
  // Pálpebras: mesma conta de Rosto.desenhar, levada para o desenho pronto.
  const r = peca(e.pecas.cabeca)?.rosto, naTela = (x, y) => [LT / 2 + x * pr.x(Math.round(y)), topo + alt[Math.round(y)]];
  const f = r ? { ...e, olhoDist: e.olhoDist * .5 + (r.olhoDist || 0), olhoY: e.olhoY * .5 + (r.olhoY || 0) } : e;
  const [xo, yo] = [25 + f.olhoDist, 236 + f.olhoY], cresce = pr.x(236), O = [naTela(-xo, yo), naTela(xo, yo)];
  m.rosto = { pele: e.pele, olhos: [...O[0], ...O[1], 27 * e.olhoTam * cresce] };
  m.presos = naMao.flatMap(({ p, img, lado, x, punho }) => {
    const em = [LT / 2 + (x - L / 2) * pr.x(MAO), topo + alt[MAO]], altura = tamanhoArma(p);
    m.ossos[lado < 0 ? "arma" : "escudo"].splice(0, 4, em[0], em[1], em[0], em[1] - 100);
    if (lado < 0 && p.espelho && p.id.includes("arco")) m.arco = true;
    const arma = { osso: lado < 0 ? "arma" : "escudo", src: reduzir(img, Math.min(altura * escala, img.height)), altura, pega: p.pega, em, giro: lado * (p.giro ?? 0), espelho: p.espelho, frente: p.frente ? 6 : 4 };
    return punho ? [arma, { ...arma, src: punho.toDataURL(), altura: punho.height, pega: [.5, .5], espelho: false, frente: 5, punho: true }] : [arma];
  });
  return { corpo: reduzir(alvoTela, (A + MARGEM) * escala), molde: m, escudo: naMao.some(q => q.lado > 0 && q.p.tipo === "escudo") };
}
async function iniciar() {
  cat = await (await fetch(RAIZ + "catalogo/catalogo.json")).json();
  regras = await fetch(RAIZ + "catalogo/regras.json").then(r => r.ok ? r.json() : {}).catch(() => ({}));
  await Promise.all(cat.corpos.map(async c => { const j = await (await fetch(`${RAIZ}${c.pasta}marcas.json`)).json(); L = j.largura; A = j.altura; PASSO = j.passo; conjuntos[c.id] = j.marcas; }));
  let salvo = null; try { salvo = JSON.parse(localStorage.getItem(CHAVE)); } catch { /* começa do zero */ }
  if (salvo && !(livre("especies", salvo.especie) && livre("classes", salvo.classe))) salvo = null;
  if (JOGO && salvo && peca(salvo.pecas?.roupa)?.campanha) salvo = null;
  document.body.classList.toggle("no-jogo", JOGO); document.body.classList.toggle("so-roupa", SO_ROUPA);
  e = consertar(salvo); ultimo = JSON.stringify(e);
  $("tela").width = LT; $("tela").height = A + MARGEM; $("busto").width = 900; $("busto").height = 1000;
  ABAS.forEach(([id, nome]) => { const b = el("button", { id: "aba-" + id, textContent: nome, onclick: () => { aba = id; painel(); } }); b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "painel"); $("abas").append(b); });
  $("abas").onkeydown = ev => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (!d) return;
    aba = ABAS[(ABAS.findIndex(a => a[0] === aba) + d + ABAS.length) % ABAS.length][0]; painel(); $("aba-" + aba).focus();
  };
  $("sortear").onclick = () => { Object.values(sorteios).forEach(f => f()); mudou(); };
  $("sortear-aba").onclick = () => { sorteios[aba](); mudou(); };
  $("desfazer").onclick = () => voltar(passado, futuro); $("refazer").onclick = () => voltar(futuro, passado);
  if (!SO_ROUPA) arrastavel($("busto"), NO_ROSTO, (x, y) => { const b = $("busto"); return [(x - b.width / 2) / b.escala[0], y / b.escala[1] + 80]; });
  if (!SO_ROUPA) arrastavel($("tela"), NO_CORPO, (x, y) => { const l = linhas[Math.round(y)]; return l && Math.abs(x - LT / 2) < 330 * l[1] ? [(x - LT / 2) / l[1], l[0]] : null; });
  registrar(); painel(); await desenhar();
}
const pronto = iniciar(); pronto.catch(falhou);
// usado pelo jogo (web/app.js) e nos testes do navegador
window.Criador = { pronto, fotos: async () => { const animado = await boneco(), [busto] = foto($("busto"), 360), [corpo, h] = foto($("tela"), 640); return { busto, corpo, tamanho: h / 1420, animado }; },
  basico: (especie, classe) => vestir(padrao(especie), por("classes", classe)), get estado() { return e; }, usar: async s => { e = consertar(s); ultimo = JSON.stringify(e); passado = []; futuro = []; mudou(); await desenhar(); }, padrao, desenhar, get catalogo() { return cat; } };
}
