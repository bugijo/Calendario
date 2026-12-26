/* Anima as figuras da cena ao vivo (WebGL2, sem biblioteca). Cada figura é um desenho em malha que segue ossos.
   Altura e juntas de monstros e npcs em figuras.json; esqueletos recortados à mão em bonecos.json; poses em
   movimentos.json (formato explicado em cada um). Figura sem nada disso usa o "simples". Uso, em web/app.js:
     const a = await Animador.abrir(canvas, pasta)      devolve null sem WebGL2 (a página mostra imagens paradas)
     a.cena(palco, [{ id, src, metros, em: [x%, y%], inimigo, molde, figura, ... }])   figura = linha de figuras.json
     Animador.metros(figura)                            metros que a imagem inteira ocupa em pé no chão
     Animador.enquadrar(palco, lista)                   afasta a câmera quando alguém não cabe na tela
     a.falar(id, segundos)                              boca, cabeça e braços de quem está falando
     a.golpe({ de, em, acertou, dano, critico, caiu, magia }, som)   promessa que termina com o movimento */
const Animador = (() => {
  const OLHOS = 1.63, PASSO = 10, rad = Math.PI / 180, PASSADA = 2.1;  // altura da câmera; malha; segundos por respiração
  const limitar = (v, a, b) => Math.min(Math.max(v, a), b);
  const carregar = src => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("imagem " + src)); i.src = src; });
  const cor = h => { const n = h.length === 4 ? [...h.slice(1)].map(c => c + c) : h.match(/\w\w/g); return n.map(c => parseInt(c, 16) / 255); };

  /* ---------- malha ---------- */
  function dentro(pol, x, y) {
    let ok = false;
    for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
      const [a, b] = pol[i], [c, d] = pol[j];
      if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) ok = !ok;
    }
    return ok;
  }
  function aoOsso(x, y, [a, b, c, d]) {
    const t = limitar(((x - a) * (c - a) + (y - b) * (d - b)) / Math.max(1e-6, (c - a) ** 2 + (d - b) ** 2), 0, 1);
    return Math.hypot(x - a - t * (c - a), y - b - t * (d - b));
  }
  /** Corta a imagem em quadradinhos e diz quanto cada ponto segue cada osso. Medidas em pixels do molde. */
  function cortar(img, molde, ordem) {
    const esc = molde.escala ?? 1, L = img.width / esc, A = img.height / esc, passo = Math.max(PASSO * L / 1000, L / 70);
    const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(L / passo) * 4, height: Math.ceil(A / passo) * 4 });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, L / passo * 4, A / passo * 4);
    const alfa = g.getImageData(0, 0, c.width, c.height).data;
    const tem = (i, j) => { for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) if (alfa[((j * 4 + v) * c.width + i * 4 + u) * 4 + 3] > 4) return true; return false; };
    return molde.partes.map(p => {
      const nx = Math.ceil(L / passo), ny = Math.ceil(A / passo), dono = new Int32Array(nx * ny), tamanhos = [0];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = (i + .5) * passo, y = (j + .5) * passo;
        dono[j * nx + i] = !tem(i, j) || p.so && !dentro(p.so, x, y) || p.menos?.some(q => dentro(q, x, y)) ? -1 : 0;
      }
      for (let s = 0; s < dono.length; s++) if (!dono[s]) {  // ilhas soltas são restos do recorte: ficam de fora
        const fila = [s], n = tamanhos.length; dono[s] = n; tamanhos.push(0);
        while (fila.length) { const k = fila.pop(), i = k % nx; tamanhos[n]++; for (const v of [i ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (dono[v] === 0) { dono[v] = n; fila.push(v); } }
      }
      const minimo = Math.max(...tamanhos) * .1;
      const ids = new Map(), pontos = [], uv = [], pesos = [], indices = [];
      const ponto = (i, j) => {
        const k = i + "," + j; if (ids.has(k)) return ids.get(k);
        const x = Math.min(i * passo, L), y = Math.min(j * passo, A), n = pontos.length;
        let w = p.ossos.filter(o => !p.limite?.[o] || dentro(p.limite[o], x, y)).map(o => [ordem.indexOf(o), 1 / (aoOsso(x, y, molde.ossos[o]) + L * .006) ** 4]);
        const t = w.reduce((s, q) => s + q[1], 0);
        w = w.map(q => [q[0], q[1] / t]).filter(q => q[1] > .02);
        pontos.push([(x - molde.eixo) / molde.pxm, (molde.chao - y) / molde.pxm]); uv.push(x / L, y / A); pesos.push(w); ids.set(k, n); return n;
      };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const d0 = dono[j * nx + i]; if (d0 < 0 || tamanhos[d0] < minimo) continue;
        const a = ponto(i, j), b = ponto(i + 1, j), d = ponto(i, j + 1), f = ponto(i + 1, j + 1);
        indices.push(a, b, d, b, f, d);
      }
      return { frente: p.frente, img, pontos, uv, pesos, indices };
    });
  }
  /* ---------- esqueleto a partir de figuras.json ---------- */
  const NOMES = { t: ["tronco"], c: ["cabeca"], j: ["mandibula"], w: ["ventre"], a: ["braco-arma", "mao-arma", "arma"], b: ["braco-escudo", "mao-escudo", "escudo"], p: ["coxa-e", "perna-e"], q: ["coxa-d", "perna-d"],
    n: "pescoco", s: "asa-e", z: "asa-d", r: "rabo", l: "pata", g: "pano", k: "presa", x: "carga", y: "outra" };
  const GROSSO = { n: .5, s: .5, z: .5, r: .3, l: .16, g: .3, k: .25, x: .5, y: .3, j: .35, a: .32, b: .32, p: .32, q: .32, w: .3 };  // raio do osso em relação ao comprimento
  const angulo = (x, y) => Math.atan2(-y, x) / rad, volta = g => ((g + 540) % 360) - 180;
  function esqueleto(fig, L, A, pxm) {
    const o = fig.ossos, X = x => (fig.olha === "d" ? 10 - x : x) * L / 10, Y = y => y * A / 10, ossos = {}, raio = {}, pes = [o.p, o.q].filter(Boolean).map(c => c.at(-2));
    const eixo = X(fig.tipo === "corpo" ? (pes.length ? pes.reduce((s, v) => s + v, 0) / pes.length : o.t[0]) : 5), chao = Y(fig.pe);
    ossos.raiz = [eixo, chao, eixo, chao - A * .1, null];
    const cadeia = (k, c, n, pai) => {
      for (let i = 0; i + 3 < c.length; i += 2) {
        const nome = Array.isArray(NOMES[k]) ? NOMES[k][i / 2] ?? `${NOMES[k].at(-1)}-${i / 2}` : `${NOMES[k]}${n ? "-" + n : ""}-${i / 2 + 1}`;
        const v = [X(c[i]), Y(c[i + 1]), X(c[i + 2]), Y(c[i + 3])]; ossos[nome] = [...v, pai]; raio[nome] = Math.hypot(v[2] - v[0], v[3] - v[1]) * (GROSSO[k] ?? .4); pai = nome;
      }
      return pai;
    };
    cadeia("t", o.t, 0, "raiz"); const nuca = o.n ? cadeia("n", o.n, 0, "tronco") : "tronco";
    if (o.c) cadeia("c", o.c, 0, nuca);
    for (const k of ["j", "a", "b", "s", "z", "p", "q", "w", "r"]) if (o[k]) cadeia(k, o[k], 0, k === "j" ? (o.c ? "cabeca" : "tronco") : "abszr".includes(k) || fig.voa || fig.tipo === "voa" ? "tronco" : "raiz");
    for (const k of ["l", "g", "k", "x", "y"]) (o[k] ?? []).forEach((c, i) => cadeia(k, c, i + 1, k === "l" ? "raiz" : k === "k" ? "cabeca" : "tronco"));
    if (fig.tipo === "corpo" && !o.p && !o.w) { ossos.ventre = [X(o.t[0]), Y(o.t[1]), X(o.t[0]), chao, "raiz"]; raio.ventre = L * .2; }  // saia comprida não anda com o tronco
    const ombros = o.a && o.b ? Math.abs(o.a[0] - o.b[0]) * L / 20 : L * .16, alto = v => Math.hypot(v[2] - v[0], v[3] - v[1]);
    raio.tronco = Math.max(ombros * (fig.tipo === "corpo" || fig.tipo === "flutua" ? .95 : .7), alto(ossos.tronco) * .3); if (o.c) raio.cabeca = alto(ossos.cabeca) * .5;
    const mais = {}; if (fig.cabo && o[fig.cabo].length > 6) { const k = NOMES[fig.cabo][2], [a, b, c, d] = ossos[k], u = (chao - b) / (b - d || 1); mais[k] = [a, b, a + (a - c) * u, chao]; }  // o cajado inteiro é uma peça só
    const mira = k => { const c = o[k]; if (!c || c.length < 4) return 0; const d = volta(172 - angulo(X(c[4] ?? c[2]) - X(c[0]), Y(c[5] ?? c[3]) - Y(c[1]))), m = fig.duas ? 12 : fig.junto || fig.cabo === k ? 18 : 48; return limitar(d, -m, m); };
    const dobra = c => c && c.at(-1) > c.at(-3) ? .3 : 1;  // asa dobrada para baixo bate menos
    return { ossos, raio, mais, asas: { "asa-e": dobra(o.s), "asa-d": dobra(o.z) }, pxm, chao, eixo, movimentos: fig.tipo, vira: fig.olha === "d", mira: [mira("a"), mira("b")], rosto: rosto(fig, X, Y, L) };
  }
  const rosto = (fig, X, Y, L) => ({ boca: fig.boca && [X(fig.boca[0]), Y(fig.boca[1]), fig.boca[2] * L / 10], olhos: fig.olhos && [X(fig.olhos[0]), Y(fig.olhos[1]), X(fig.olhos[2]), Y(fig.olhos[3]), fig.olhos[4] * L / 10] });
  /** Malha inteira, sem recorte. O peso segue o caminho por dentro do desenho: braço não puxa a perna que está ao lado. */
  function malhar(img, molde, ordem) {
    const L = img.width, A = img.height, passo = Math.max(L, A) / 84, nx = Math.ceil(L / passo), ny = Math.ceil(A / passo);
    const c = Object.assign(document.createElement("canvas"), { width: nx * 4, height: ny * 4 }), g = c.getContext("2d", { willReadFrequently: true });
    if (molde.vira) { g.translate(L / passo * 4, 0); g.scale(-1, 1); }
    g.drawImage(img, 0, 0, L / passo * 4, A / passo * 4);
    const alfa = g.getImageData(0, 0, c.width, c.height).data, cheio = new Uint8Array(nx * ny);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (alfa[(y * c.width + x) * 4 + 3] > 24) cheio[(y >> 2) * nx + (x >> 2)] = 1;
    const viz = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]], usados = ordem.filter(k => molde.raio[k]);
    const mapas = usados.map(k => {
      const d = new Float32Array(nx * ny).fill(1e9), fila = [];
      for (const [a, b, e, f] of [molde.ossos[k], molde.mais[k]].filter(Boolean)) for (let i = 0, n = Math.max(2, Math.ceil(Math.hypot(e - a, f - b) / passo * 2)); i <= n; i++) {
        const x = limitar(Math.floor((a + (e - a) * i / n) / passo), 0, nx - 1), y = limitar(Math.floor((b + (f - b) * i / n) / passo), 0, ny - 1);
        let m = -1, md = 9; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const q = (y + v) * nx + x + u; if (x + u >= 0 && x + u < nx && y + v >= 0 && y + v < ny && cheio[q] && u * u + v * v < md) { m = q; md = u * u + v * v; } }
        if (m >= 0 && d[m] > 0) { d[m] = 0; fila.push(m); }
      }
      for (let h = 0; h < fila.length; h++) { const q = fila[h], x = q % nx, y = (q / nx) | 0; for (const [u, v, w] of viz) { const X = x + u, Y = y + v, z = Y * nx + X; if (X >= 0 && X < nx && Y >= 0 && Y < ny && cheio[z] && d[z] > d[q] + w + 1e-4) { d[z] = d[q] + w; fila.push(z); } } }
      return d;
    });
    const ids = new Map(), pontos = [], uv = [], pesos = [], indices = [];
    const ponto = (i, j) => {
      const k = j * (nx + 1) + i; if (ids.has(k)) return ids.get(k);
      const x = Math.min(i * passo, L), y = Math.min(j * passo, A), n = pontos.length, perto = [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]].filter(([u, v]) => u >= 0 && u < nx && v >= 0 && v < ny && cheio[v * nx + u]).map(([u, v]) => v * nx + u);
      let d = usados.map((_, b) => perto.reduce((s, q) => s + Math.min(mapas[b][q], 1e8), 0) / perto.length * passo);
      if (Math.min(...d) > 1e6) d = usados.map(o => aoOsso(x, y, molde.ossos[o]));  // chama ou gota solta: vai com o osso mais perto
      let w = usados.map((o, b) => [ordem.indexOf(o), 1 / (d[b] / molde.raio[o] + .12) ** 4]).sort((p, q) => q[1] - p[1]).slice(0, 4);
      const t = w.reduce((s, q) => s + q[1], 0); w = w.map(q => [q[0], q[1] / t]).filter(q => q[1] > .02); const u = w.reduce((s, q) => s + q[1], 0);
      pontos.push([(x - molde.eixo) / molde.pxm, (molde.chao - y) / molde.pxm]); uv.push(molde.vira ? 1 - x / L : x / L, y / A); pesos.push(w.map(q => [q[0], q[1] / u])); ids.set(k, n); return n;
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (cheio[j * nx + i]) { const a = ponto(i, j), b = ponto(i + 1, j), d = ponto(i, j + 1), f = ponto(i + 1, j + 1); indices.push(a, b, d, b, f, d); }
    return [{ frente: 0, img, pontos, uv, pesos, indices }];
  }
  /** Boca que abre e pálpebras que fecham: desenhos pequenos por cima do rosto, presos à cabeça. */
  function porRosto(img, molde) {
    const { boca, olhos, pele } = molde.rosto ?? {}, dono = molde.ossos.cabeca ? "cabeca" : "tronco", extras = [], esc = molde.escala ?? 1;
    const tela = (w, h) => { const c = Object.assign(document.createElement("canvas"), { width: w, height: h }); return [c, c.getContext("2d")]; };
    if (boca) {
      const [x, y, w] = boca, h = w * .55, [c, g] = tela(64, 48);
      g.beginPath(); g.moveTo(3, 13); g.quadraticCurveTo(32, 3, 61, 13); g.quadraticCurveTo(54, 45, 32, 45); g.quadraticCurveTo(10, 45, 3, 13); g.fillStyle = "#33100f"; g.fill(); g.save(); g.clip();
      g.fillStyle = "#83373a"; g.beginPath(); g.ellipse(32, 45, 15, 11, 0, 0, 6.3); g.fill(); g.fillStyle = "#e4d8c4"; g.beginPath(); g.ellipse(32, 6, 23, 9, 0, 0, 6.3); g.fill(); g.restore(); g.lineWidth = 3.5; g.strokeStyle = "#24110d"; g.stroke();
      molde.ossos.boca = [x, y - h * .25, x, y + h * .75, dono]; extras.push({ osso: "boca", img: c, caixa: [x - w / 2, y - h * .25, w, h] });
    }
    if (olhos) {
      const [x1, y1, x2, y2, w] = olhos, h = w * .72, [m, k] = tela(img.width, img.height); if (molde.vira) { k.translate(img.width, 0); k.scale(-1, 1); } k.drawImage(img, 0, 0);
      (x1 === x2 ? [[x1, y1]] : [[x1, y1], [x2, y2]]).forEach(([x, y], i) => {
        const amostras = [-.35, -.1, .15, .35].flatMap(u => [.95, 1.2].map(v => k.getImageData(Math.round((x + u * w) * esc), Math.round((y + h * v) * esc), 1, 1).data)).filter(c => c[3] > 200).sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]), [r, v, b] = amostras[Math.floor(amostras.length * .6)] ?? [150, 120, 100];
        const [c, g] = tela(48, 36); g.beginPath(); g.ellipse(24, 17, 22, 15, 0, 0, 6.3); g.fillStyle = pele ?? `rgb(${r * .93 | 0},${v * .9 | 0},${b * .9 | 0})`; g.fill(); g.beginPath(); g.ellipse(24, 17, 21, 14, 0, .25, 2.9); g.lineWidth = 4; g.strokeStyle = "#22140f"; g.stroke();
        molde.ossos[`palpebra-${i + 1}`] = [x, y - h * .55, x, y + h * .5, dono]; extras.push({ osso: `palpebra-${i + 1}`, img: c, caixa: [x - w * .55, y - h * .55, w * 1.1, h * 1.1] });
      });
    }
    return extras;
  }
  const colar = ({ osso, img, caixa: [x, y, w, h] }, molde, ordem) => ({ frente: 5, img, pontos: [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [(a - molde.eixo) / molde.pxm, (molde.chao - b) / molde.pxm]), uv: [0, 0, 1, 0, 0, 1, 1, 1], pesos: [0, 1, 2, 3].map(() => [[ordem.indexOf(osso), 1]]), indices: [0, 1, 2, 1, 3, 2] });

  /** Arma ou escudo: um retângulo preso a um osso só. */
  function prender(q, molde, ordem) {
    const h = q.altura, w = h * q.img.width / q.img.height, g = q.giro * rad, pontos = [];
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const u = (fx - q.pega[0]) * w * (q.espelho ? -1 : 1), v = (fy - q.pega[1]) * h;
      pontos.push([(q.em[0] + u * Math.cos(g) - v * Math.sin(g) - molde.eixo) / molde.pxm, (molde.chao - q.em[1] - u * Math.sin(g) - v * Math.cos(g)) / molde.pxm]);
    }
    const o = ordem.indexOf(q.osso);
    return { frente: q.frente, img: q.img, pontos, uv: [0, 0, 1, 0, 0, 1, 1, 1], pesos: pontos.map(() => [[o, 1]]), indices: [0, 1, 2, 1, 3, 2] };
  }

  /* ---------- poses ---------- */
  /** Curva suave que passa pelos pontos sem passar do ponto (arranca e freia devagar). */
  function curva(chaves, t) {
    const n = chaves.length;
    if (t <= chaves[0][0]) return chaves[0][1];
    if (t >= chaves[n - 1][0]) return chaves[n - 1][1];
    let i = 0; while (t > chaves[i + 1][0]) i++;
    const inc = k => (chaves[k + 1][1] - chaves[k][1]) / (chaves[k + 1][0] - chaves[k][0]);
    const tan = k => { if (k <= 0 || k >= n - 1) return 0; const a = inc(k - 1), b = inc(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
    const [t0, a] = chaves[i], [t1, b] = chaves[i + 1], h = t1 - t0, u = (t - t0) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * tan(i) + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * tan(i + 1);
  }
  const prontos = new WeakMap();
  /** poses [[t, {osso: graus | [graus, sobe, estica]}]] → uma trilha por osso, começando e (se não ficar) terminando em zero. */
  function trilhas(mov) {
    if (prontos.has(mov)) return prontos.get(mov);
    const r = {}, zero = { giro: 0, sobe: 0, estica: 1 };
    for (const [t, pose] of mov.poses) for (const [o, v] of Object.entries(pose)) {
      const [giro, sobe = 0, estica = 1] = Array.isArray(v) ? v : [v], f = r[o] ??= { giro: [[0, 0]], sobe: [[0, 0]], estica: [[0, 1]] };
      if (t > 0) { f.giro.push([t, giro]); f.sobe.push([t, sobe]); f.estica.push([t, estica]); }
    }
    if (!mov.fica) for (const f of Object.values(r)) for (const k in zero) if (f[k].at(-1)[0] < mov.dura) f[k].push([mov.dura, zero[k]]);
    prontos.set(mov, r); return r;
  }

  /* ---------- desenho ---------- */
  const VERT = `#version 300 es
  in vec2 p; in vec2 uv; uniform vec2 tela; uniform vec4 lugar; uniform float sombra; out vec2 t; out float lado;
  void main() { vec2 q = p * lugar.z; if (sombra != 0.) q = vec2(q.x + sombra * q.y * .36, q.y * .2);
    vec2 s = lugar.xy + vec2(q.x, -q.y); lado = p.x / lugar.w; t = uv; gl_Position = vec4(s.x / tela.x * 2. - 1., 1. - s.y / tela.y * 2., 0, 1); }`;
  const FRAG = `#version 300 es
  precision highp float; in vec2 t; in float lado; uniform sampler2D img; uniform float sombra, golpe, some; uniform vec3 claro, escuro; out vec4 c;
  void main() { if (sombra != 0.) { float a = texture(img, t, 1.).a; if (a < .45) discard; c = vec4(.04, .03, .02, 1) * .42 * some; return; }
    vec4 k = texture(img, t, -.7); vec3 luz = mix(claro, escuro, smoothstep(-.5, .5, lado)); c = vec4(mix(k.rgb * luz, vec3(1, .95, .85) * k.a, golpe), k.a) * some; }`;

  /** Altura da imagem inteira, em metros: a altura do corpo está em figuras.json e a imagem ainda tem arma, asa e chifre. */
  const metros = (fig, corpo = fig?.m) => fig ? corpo * 10 / (fig.pe - fig.topo) : 1.75;
  /** Pés e escala de cada um. Se alguém não cabe na tela, a câmera recua e todos diminuem juntos: a proporção não muda. */
  function enquadrar({ horizonte, recuo = 1 }, lista) {
    let r = recuo;
    for (const f of lista) { const y = f.em[1], d = y - horizonte, k = (f.figura ? metros(f.figura, f.corpo) : f.metros ?? 1.75) / OLHOS; if (d * k > y + 5) r = Math.min(r, (y - .5 * d + 5) / (d * (k - .5))); if (f.razao) r = Math.min(r, 68 / (d * k * f.razao * .5625)); }
    return lista.map(f => { const d = f.em[1] - horizonte, k = (f.figura ? metros(f.figura, f.corpo) : f.metros ?? 1.75) / OLHOS, meio = d * r * k * (f.razao ?? .6) * .5625 / 2; return [[limitar(f.em[0], Math.min(50, meio - 3), Math.max(50, 103 - meio)), f.em[1] - .5 * d * (1 - r)], d * r / 100 / OLHOS]; });
  }

  async function abrir(canvas, pasta) {
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, stencil: true });
    if (!gl) return null;
    const [bonecos, movimentos] = await Promise.all(["bonecos.json", "movimentos.json"].map(async n => { const r = await fetch(pasta + n); if (!r.ok) throw new Error(n + " " + r.status); return r.json(); }));
    const calmo = matchMedia("(prefers-reduced-motion: reduce)");
    let prog, var_, texturas, figuras = [], palco, relogio = 0, antes = 0, rodando = false, vez = 0, tremor = 0, ritmo = 1, particulas = [];
    const fx = document.createElement("canvas"); fx.className = canvas.className; fx.setAttribute("aria-hidden", "true"); canvas.after(fx);

    function preparar() {
      const s = (tipo, txt) => { const o = gl.createShader(tipo); gl.shaderSource(o, txt); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, s(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, s(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(prog, 0, "p"); gl.bindAttribLocation(prog, 1, "uv"); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      var_ = Object.fromEntries(["tela", "lugar", "sombra", "golpe", "some", "claro", "escuro"].map(n => [n, gl.getUniformLocation(prog, n)]));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      texturas = new Map();
    }
    preparar();
    canvas.addEventListener("webglcontextlost", ev => ev.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => { preparar(); figuras.forEach(f => f.partes.forEach(subir)); quadro(performance.now()); });

    function textura(img) {
      if (texturas.has(img)) return texturas.get(img);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      texturas.set(img, t); return t;
    }
    function subir(p) {
      p.tex = textura(p.img); p.vao = gl.createVertexArray(); gl.bindVertexArray(p.vao);
      p.pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, p.pos); p.dados = new Float32Array(p.pontos.length * 2); gl.bufferData(gl.ARRAY_BUFFER, p.dados.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      p.buv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, p.buv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p.uv), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      p.ind = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.ind); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(p.indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
    }
    function soltar(f) {
      for (const p of f.partes) { gl.deleteVertexArray(p.vao); [p.pos, p.buv, p.ind].forEach(b => gl.deleteBuffer(b)); }
      for (const img of new Set(f.partes.map(p => p.img))) { gl.deleteTexture(texturas.get(img)); texturas.delete(img); }
    }

    /** Esqueleto recortado à mão + mandíbula e rosto marcados em figuras.json. */
    function comRosto(molde, fig, img) {
      if (!fig) return molde;
      const X = x => x * img.width / 10, Y = y => y * img.height / 10, j = fig.ossos?.j; molde.rosto = rosto(fig, X, Y, img.width);
      if (j) { molde.ossos.mandibula = [X(j[0]), Y(j[1]), X(j[2]), Y(j[3]), "cabeca"]; for (const p of molde.partes) if (p.ossos.includes("cabeca")) p.ossos.push("mandibula"); }
      return molde;
    }
    async function montar(d) {
      const img = await carregar(d.src), fig = d.figura, pxm = img.height / (fig ? metros(fig, d.corpo) : d.metros ?? 1.75);
      const molde = d.molde && typeof d.molde === "object" ? structuredClone(d.molde)
        : bonecos[d.molde] ? comRosto(structuredClone({ ...bonecos[d.molde], pxm }), fig, img)
        : fig ? esqueleto(fig, img.width, img.height, pxm)
        : { ossos: { raiz: [img.width / 2, img.height, img.width / 2, img.height * .8, null], tronco: [img.width / 2, img.height * .8, img.width / 2, img.height * .2, "raiz"] },
            partes: [{ frente: 0, ossos: ["raiz", "tronco"] }], pxm, chao: img.height * .985, eixo: img.width / 2, movimentos: "simples" };
      const extras = porRosto(img, molde), ordem = Object.keys(molde.ossos), partes = molde.raio ? malhar(img, molde, ordem) : cortar(img, molde, ordem);
      partes.push(...extras.map(x => colar(x, molde, ordem)));
      for (const q of molde.presos ?? []) partes.push(prender({ ...q, espelho: molde.arco && d.luta && q.osso === "arma" ? !q.espelho : q.espelho, img: await carregar(q.src) }, molde, ordem));
      partes.sort((a, b) => a.frente - b.frente);
      const ossos = ordem.map(k => { const [a, b, c, e, pai] = molde.ossos[k], n = Math.hypot(c - a, b - e); return { k, x: (a - molde.eixo) / molde.pxm, y: (molde.chao - b) / molde.pxm, dx: (c - a) / n, dy: (b - e) / n, n: n / molde.pxm, pai: ordem.indexOf(pai) }; });
      const movs = { ...movimentos[molde.movimentos], ...molde.proprios }, porte = movs.quadril ? ossos[0].y / movs.quadril : fig ? fig.m / 1.75 : 1;
      const j = ossos.find(o => o.k === "mandibula"); if (j) { const [a, b, c, e] = molde.ossos.mandibula, n = Math.hypot(c - a, b - e); j.abre = [16 * Math.max(0, -j.dx), n / molde.pxm * .2 * Math.max(0, -j.dy)]; }
      for (const o of ossos) { const m = o.k.match(/^(pescoco|rabo|pano|presa|outra|asa-e|asa-d|pata)-(?:(\d+)-)?(\d+)$/); if (m) { o.tipo = m[1]; o.qual = +(m[2] ?? 0); o.ordem = +m[3] - 1; } }
      const xs = partes[0].pontos.map(p => p[0]), alto = Math.max(...partes[0].pontos.map(p => p[1]));
      return { ...d, partes, ossos, largo: Math.max(...xs) - Math.min(...xs), alto, movs, porte, razao: img.width / img.height, mira: molde.mira ?? [0, 0], asas: molde.asas, arco: molde.arco, fase: d.inimigo ? .9 : 0, passada: PASSADA * limitar(Math.sqrt(porte), .7, 1.9), acoes: [], piscar: 0, pisca: 0, fala: [0, 0] };
    }

    /** Põe as figuras no lugar. Chamadas seguidas: só a última vale. */
    async function cena(novoPalco, lista) {
      const minha = ++vez, chave = f => [f.id, !!f.luta, f.src].join("|"), velhas = new Map(figuras.map(f => [chave(f), f]));
      const novas = await Promise.all(lista.map(d => { const v = velhas.get(chave(d)); return v ? { ...v, ...d, molde: v.molde, acoes: v.acoes.filter(x => !x.mov.fica) } : montar(d); }));
      if (minha !== vez) return false;
      const ficam = new Set(novas.map(f => f.partes));
      figuras.filter(f => !ficam.has(f.partes)).forEach(soltar);
      novas.filter(f => !f.partes[0].vao).forEach(f => f.partes.forEach(subir));
      const lugares = enquadrar(novoPalco, novas); novas.forEach((f, i) => { [f.pos, f.perto] = lugares[i]; });
      figuras = novas.sort((a, b) => a.em[1] - b.em[1]); palco = { ...novoPalco, claro: cor(novoPalco.luz[1]), escuro: cor(novoPalco.luz[2]) }; particulas = [];
      canvas.setAttribute("aria-label", figuras.map(f => f.nome).join(", "));
      acordar(); quadro(performance.now()); return true;
    }

    const escala = f => f.perto * canvas.clientHeight;  // pixels por metro naquela distância
    const lugar = f => [f.pos[0] / 100 * canvas.clientWidth, f.pos[1] / 100 * canvas.clientHeight];

    function posar(f) {
      const soma = f.ossos.map(() => [0, 0, 1, 0]), i = k => f.ossos.findIndex(o => o.k === k), vivo = !calmo.matches && !f.acoes.some(x => x.mov.fica);
      let anda = 0, pula = 0, some = 1, boca = 0, passos = 0; const PASSADA = f.passada;
      const s = Math.sin((relogio / PASSADA + f.fase) * 2 * Math.PI), a = Math.sin((relogio / PASSADA + f.fase - .13) * 2 * Math.PI);  // braço e cabelo chegam depois do peito
      const por = (k, g, y = 0, e = 1) => {
        const n = i(k); if (n >= 0) { soma[n][0] += g; soma[n][1] += y; soma[n][2] *= e; return; }
        if (k === "boca") boca += g; else if (k === "passos") passos += g; else if (k === "altura") soma[0][3] += g * f.porte;
        else if (k === "mira-a") { por("braco-arma", g * f.mira[0] * .65); por("mao-arma", g * f.mira[0] * .35); } else if (k === "mira-b") { por("braco-escudo", g * f.mira[1] * .65); por("mao-escudo", g * f.mira[1] * .35); }
        else f.ossos.forEach((o, n) => { if (k === "asas" ? o.tipo?.startsWith("asa") : k === "patas-frente" ? o.tipo === "pata" && o.qual < 3 && !o.ordem : o.tipo === k) soma[n][0] += (o.tipo === "asa-d" ? -g : g) * (f.asas?.[o.tipo] ?? 1); });
      };
      if (!calmo.matches) for (const [k, [g, atraso, e = 0, v = 0]] of Object.entries(f.movs.respira)) { por(k, g * (atraso ? a : s), 0, 1 + e * s); if (v) por("altura", v * s); }
      if (vivo) f.ossos.forEach((o, n) => {  // caudas, panos, asas e presas: a onda corre da base para a ponta
        const w = o.tipo && f.movs.ondas?.[o.tipo.startsWith("asa") ? "asa" : o.tipo]; if (!w) return;
        soma[n][0] += w[0] * (o.ordem ? 1 : .6) * Math.sin(2 * Math.PI * (relogio / (w[1] * f.passada / 2.1) + f.fase) - o.ordem * .9 + o.qual * 2.3) * (o.tipo === "asa-d" ? -1 : 1);
      });
      const falando = Math.min(1, (f.fala[1] - relogio) / .2, (relogio - f.fala[0]) / .15);
      if (falando > 0) {
        const t = relogio, silaba = limitar(.45 + .5 * Math.sin(t * 15.7) + .4 * Math.sin(t * 9.1 + 1), 0, 1); boca += falando * silaba;
        por("cabeca", falando * (2.2 * Math.sin(t * 3.7) + 1.4 * Math.sin(t * 6.1))); por("tronco", falando * .9 * Math.sin(t * 1.9)); por("pescoco", falando * 1.5 * Math.sin(t * 2.6));
        const m = f.livre ?? 5; por("braco-escudo", falando * m * (Math.sin(t * 2.3) + .5)); por("mao-escudo", falando * m * 1.6 * Math.sin(t * 3.4 + 1)); por("braco-arma", falando * -m * .5 * Math.sin(t * 1.7)); por("mao-arma", falando * -m * .8 * Math.sin(t * 2.9));
      }
      if (f.luta) for (const [k, g] of Object.entries(f.movs.guarda ?? {})) por(k, g);
      f.acoes = f.acoes.filter(x => x.mov.fica || relogio < x.inicio + x.mov.dura);
      for (const { mov, inicio, avanco, gesto, corta } of f.acoes) {
        const t = relogio - inicio, q = corta === undefined ? 1 : Math.max(0, 1 - (relogio - corta) / .15); if (t < 0) continue;
        for (const [k, v] of Object.entries(trilhas(mov))) por(k, curva(v.giro, t) * q, curva(v.sobe, t) * f.porte * q, 1 + (curva(v.estica, t) - 1) * q);
        if (mov.anda && !gesto) { anda += curva(mov.anda.map(q => [q[0], q[1]]), t) * avanco; pula += curva(mov.anda.map(q => [q[0], q[2] ?? 0]), t); }
        if (mov.some) some *= curva(mov.some, t);
      }
      f.ossos.forEach((o, n) => {
        if (o.k === "boca") soma[n][2] = limitar(boca, 0, 1); else if (o.k.startsWith("palpebra")) soma[n][2] = f.fechado ?? 0;
        else if (o.abre) { soma[n][0] += boca * o.abre[0]; soma[n][1] += boca * o.abre[1]; }
        else if (o.tipo === "presa" && !o.ordem) soma[n][0] += boca * (o.qual % 2 ? -13 : 13);
        else if (o.tipo === "pata" && passos) { const w = Math.max(0, Math.sin(relogio * 11 - o.qual * 2.1)); soma[n][0] += passos * w * (o.ordem ? 7 : -8) * (o.x < 0 ? 1 : -1); }
      });
      if (f.figura?.voa) pula += f.figura.voa + (vivo ? .06 * s * f.porte : 0);
      if (vivo && f.movs.paira && !f.figura?.fixo) pula += f.movs.paira * f.porte * (1 + s);
      const espelha = f.luta && !f.inimigo && !f.acoes.some(x => x.mov.vira && relogio >= x.inicio), M = [];
      f.ossos.forEach((o, n) => {
        const [g, sobe, e] = soma[n], c = Math.cos(g * rad), d = Math.sin(g * rad), k = e - 1;
        const [sa, sb, sd] = [1 + k * o.dx * o.dx, k * o.dx * o.dy, 1 + k * o.dy * o.dy];  // estica só ao longo do osso
        const A = c * sa - d * sb, B = c * sb - d * sd, C = d * sa + c * sb, D = d * sb + c * sd;
        const m = [A, B, o.x + o.dx * sobe - A * o.x - B * o.y, C, D, o.y + o.dy * sobe + soma[n][3] - C * o.x - D * o.y], p = M[o.pai];
        M.push(p ? [p[0] * m[0] + p[1] * m[3], p[0] * m[1] + p[1] * m[4], p[0] * m[2] + p[1] * m[5] + p[2], p[3] * m[0] + p[4] * m[3], p[3] * m[1] + p[4] * m[4], p[3] * m[2] + p[4] * m[5] + p[5]] : m);
      });
      for (const p of f.partes) p.pontos.forEach(([x, y], n) => {
        let u = 0, v = 0;
        for (const [o, w] of p.pesos[n]) { const m = M[o]; u += w * (m[0] * x + m[1] * y + m[2]); v += w * (m[3] * x + m[4] * y + m[5]); }
        p.dados[n * 2] = espelha ? -u : u; p.dados[n * 2 + 1] = v;  // o herói luta virado para o inimigo
      });
      return { anda, pula, some };
    }

    function pintar() {
      const r = Math.min(devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
      if (!W || !palco) return;
      for (const c of [canvas, fx]) if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      const tx = tremor * Math.cos(relogio * 70), ty = tremor * Math.sin(relogio * 90), dir = palco.luz[0] === "esquerda" ? 1 : -1;
      gl.uniform2f(var_.tela, W, H); gl.uniform3fv(var_.claro, palco.claro); gl.uniform3fv(var_.escuro, palco.escuro);
      const passo = (f, sombra, [x, y], e, { anda, pula, some }) => {
        gl.uniform4f(var_.lugar, x + anda * e + tx, y - (sombra ? 0 : pula * e) + ty, e, f.largo * dir); gl.uniform1f(var_.sombra, sombra); gl.uniform1f(var_.golpe, f.piscar); gl.uniform1f(var_.some, some);
        for (const p of f.partes) { gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.indices.length, gl.UNSIGNED_SHORT, 0); }
      };
      const poses = figuras.map(f => { const q = posar(f); for (const p of f.partes) { gl.bindBuffer(gl.ARRAY_BUFFER, p.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.dados); } return q; });
      gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);  // sombras não somam uma na outra
      figuras.forEach((f, i) => passo(f, dir, lugar(f), escala(f), poses[i]));
      gl.disable(gl.STENCIL_TEST);
      figuras.forEach((f, i) => passo(f, 0, lugar(f), escala(f), poses[i]));
      const g = fx.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
      particulas = particulas.filter(p => relogio < p.inicio + p.vida);
      for (const p of particulas) { const t = relogio - p.inicio; if (t >= 0) { g.save(); p.desenha(g, t, t / p.vida); g.restore(); } }
    }
    function quadro(agora) {
      const dt = Math.min(Math.max(agora - antes, 0) / 1000, .25); antes = agora; relogio += dt * ritmo;
      for (const f of figuras) { f.piscar = Math.max(0, f.piscar - dt * 5); viver(f); }
      tremor = tremor < .2 ? 0 : tremor * Math.exp(-dt * 10);
      if (!gl.isContextLost()) pintar();
      if (rodando) requestAnimationFrame(quadro);
    }
    /** Pisca de tempos em tempos e, se não estiver fazendo nada, solta um gesto do seu conjunto. */
    function viver(f) {
      if (relogio > f.pisca + .17) f.pisca = relogio + 1.8 + Math.random() * 4.2;
      const u = (relogio - f.pisca) / .17; f.fechado = f.acoes.some(x => x.mov.fica) ? 1 : u > 0 && u < 1 ? Math.sin(u * Math.PI) ** .5 : 0;
      f.gesto ??= relogio + 1 + Math.random() * 4; if (relogio < f.gesto) return;
      f.gesto = relogio + 3.5 + Math.random() * 5;
      if (f.acoes.length || calmo.matches || f.luta) return;
      const nomes = Object.keys(f.movs).filter(k => k.startsWith("gesto-") && k !== f.ultimo); if (!nomes.length) return;
      f.ultimo = nomes[Math.floor(Math.random() * nomes.length)]; f.acoes.push({ mov: f.movs[f.ultimo], inicio: relogio, avanco: 0, gesto: true });
    }
    /** Só gasta bateria com a cena à vista; com movimento reduzido, fica parado. */
    const visto = new IntersectionObserver(([v]) => { canvas.visto = v.isIntersecting; acordar(); }); visto.observe(canvas);
    document.addEventListener("visibilitychange", acordar); calmo.addEventListener("change", () => { acordar(); quadro(performance.now()); });
    new ResizeObserver(() => { if (!rodando) quadro(performance.now()); }).observe(canvas);
    function acordar() {
      const deve = canvas.visto !== false && !document.hidden && !calmo.matches && figuras.length > 0;
      if (deve && !rodando) { rodando = true; antes = performance.now(); requestAnimationFrame(quadro); } else if (!deve) rodando = false;
    }

    /* ---------- golpes ---------- */
    const agir = (f, nome, quando, avanco = 1) => { const mov = f.movs[nome]; if (mov) { f.acoes = f.acoes.filter(x => !x.mov.fica); for (const x of f.acoes) if (x.gesto) x.corta ??= quando; f.fala[1] = Math.min(f.fala[1], quando); f.acoes.push({ mov, inicio: quando, avanco }); } return mov; };
    const meio = f => { const [x, y] = lugar(f); return [x, y - f.alto * .5 * escala(f)]; };
    function numero(f, texto, cor, inicio) {
      const [x, y] = lugar(f), e = escala(f), alto = y - f.alto * .92 * e, tam = Math.max(18, canvas.clientHeight * .075);
      particulas.push({ inicio, vida: 1.1, desenha: (g, t, u) => {
        g.globalAlpha = u > .7 ? (1 - u) / .3 : 1; g.font = `700 ${tam * (t < .12 ? 1.5 - t * 4 : 1)}px Georgia, serif`; g.textAlign = "center"; g.lineWidth = tam * .18; g.lineJoin = "round";
        const w = Math.max(tam, alto) - 26 * u; g.strokeStyle = "#1a120c"; g.strokeText(texto, x, w); g.fillStyle = cor; g.fillText(texto, x, w); } });
    }
    function faiscas([x, y], inicio, tom, quantas = 22) {
      const e = canvas.clientHeight / 400;
      for (let i = 0; i < quantas; i++) {
        const a = Math.random() * 6.28, v = (60 + Math.random() * 220) * e;
        particulas.push({ inicio, vida: .18 + Math.random() * .28, desenha: (g, t, u) => { g.globalAlpha = 1 - u; g.strokeStyle = tom; g.lineWidth = 2 * e; const px = x + Math.cos(a) * v * t, py = y + Math.sin(a) * v * t + 260 * e * t * t; g.beginPath(); g.moveTo(px, py); g.lineTo(px - Math.cos(a) * 11 * e * (1 - u), py - Math.sin(a) * 11 * e * (1 - u)); g.stroke(); } });
      }
      particulas.push({ inicio, vida: .1, desenha: (g, t, u) => { const r = (14 + 60 * u) * e, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, "#fff8e0"); k.addColorStop(1, "#ffd08000"); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); } });
    }
    function raio(de, para, inicio, vida, tom) {
      const e = canvas.clientHeight / 400;
      particulas.push({ inicio, vida, desenha: (g, t, u) => { for (let i = 0; i < 9; i++) { const v = Math.max(0, u - i * .05), x = de[0] + (para[0] - de[0]) * v, y = de[1] + (para[1] - de[1]) * v - Math.sin(v * Math.PI) * 14 * e, r = (13 - i) * e, k = g.createRadialGradient(x, y, 0, x, y, r); g.globalAlpha = (1 - i / 9) * .8; k.addColorStop(0, i ? tom : "#fff"); k.addColorStop(.4, tom); k.addColorStop(1, tom + "00"); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); } } });
    }
    const esperar = s => new Promise(ok => { const fim = relogio + s, ver = () => relogio >= fim || !rodando ? ok() : setTimeout(ver, 30); ver(); });
    const achar = id => figuras.find(f => f.id === id);

    /** Até onde avançar: corpo comprido para antes, para não entrar dentro do outro. */
    const alcance = (a, b) => { const frente = f => f.figura && f.figura.tipo !== "corpo" ? f.largo * .36 : .42 * f.porte; return Math.max(a.figura && a.movs.alcance === undefined ? frente(a) : (a.movs.alcance ?? 1) * (a.figura ? a.porte : 1) - .42, .2) + frente(b); };
    /** Um ataque completo: quem bate avança, quem recebe reage no instante do toque. som(nome) é chamado na hora certa. */
    async function golpe({ de, em, acertou, dano, critico, caiu, magia }, som = () => {}) {
      const a = achar(de), b = achar(em);
      if (!a || !b || !rodando) return;
      const agora = relogio + .02, vao = Math.abs(lugar(b)[0] - lugar(a)[0]) / escala(a), sinal = Math.sign(lugar(b)[0] - lugar(a)[0]);
      const mov = agir(a, magia ? a.arco ? "tiro" : "magia" : "golpe", agora, magia ? sinal : sinal * Math.max(.12, vao - alcance(a, b))), voo = magia ? .28 : 0, toque = mov.toque + voo;
      if (magia) { const [x, y] = meio(a), e = escala(a); raio([x + sinal * .55 * e, y - .35 * e], meio(b), agora + mov.toque, voo, magia); }
      const nome = acertou ? "dano" : b.escudo && b.movs.defende ? "defende" : "desvia";
      agir(b, nome, agora + Math.max(0, toque - b.movs[nome].toque), sinal);
      const [x, y] = meio(b), e = escala(b), ponto = [x - sinal * b.largo * (acertou ? .12 : .4) * e, y - .1 * e];
      if (acertou) { faiscas(ponto, agora + toque, magia ?? "#ffd27a", critico ? 44 : 22); numero(b, critico ? `${dano}!` : String(dano), b.inimigo ? "#ffd27a" : "#ff8a70", agora + toque); }
      else { if (nome === "defende") faiscas(ponto, agora + toque, "#cfe0ee", 14); numero(b, nome === "defende" ? "Bloqueou" : "Errou", "#e8e4da", agora + toque); }
      await esperar(Math.max(0, mov.toque - .18)); som("ataque");
      await esperar(toque - Math.max(0, mov.toque - .18)); som(acertou ? "dano" : "erro");
      if (!rodando) return;
      if (acertou) b.piscar = .4; tremor = canvas.clientHeight * (critico ? .025 : acertou ? .013 : .005);
      if (caiu) { await esperar(.12); agir(b, "cai", relogio, sinal); som("cai"); await esperar(b.movs.cai.dura); } else await esperar(Math.max(mov.dura - toque, .5) - .25);
    }
    async function agirSo(id, nome, texto) {
      const f = achar(id); if (!f || !rodando || !f.movs[nome]) return;
      const mov = agir(f, nome, relogio);
      if (nome === "cura") {
        const [x, y] = lugar(f), e = escala(f);
        for (let i = 0; i < 26; i++) { const px = x + (Math.random() - .5) * .8 * e, py = y - Math.random() * f.alto * .8 * e; particulas.push({ inicio: relogio + Math.random() * .6, vida: .8, desenha: (g, t, u) => { g.globalAlpha = Math.sin(u * Math.PI); g.fillStyle = "#9df0a0"; g.beginPath(); g.arc(px + Math.sin(t * 6 + i) * 3, py - 50 * t, e * .014 + 1, 0, 6.3); g.fill(); } }); }
      }
      if (texto) numero(f, texto, "#9df0a0", relogio + .2);
      await esperar(mov.dura - (mov.fica ? 0 : .15));
    }
    /** Para teste: quadro num instante exato de um movimento. */
    const congelar = (id, nome, t, avanco = 1) => { rodando = false; const f = achar(id); f.acoes = nome ? [{ mov: f.movs[nome], inicio: relogio - t, avanco }] : []; pintar(); };
    /** Acelera (toque na cena) e volta ao normal. */
    const pressa = sim => { ritmo = sim ? 4 : 1; };
    const falar = (id, segundos) => { const f = achar(id); if (f) f.fala = [relogio, relogio + segundos]; };
    /** Para teste: figuras paradas num instante de fala, piscada ou gesto. */
    const posicao = (id, { gesto, t = .5, fala, fechado } = {}) => { rodando = false; const f = achar(id); f.acoes = gesto ? [{ mov: f.movs[gesto], inicio: relogio - t, avanco: 0 }] : []; if (fala) relogio = 20.06; f.fala = fala ? [relogio - 9, relogio + 9] : [0, 0]; f.fechado = fechado ?? 0; pintar(); };
    return { cena, pressa, golpe, falar, posicao, agir: agirSo, congelar, acordar, get figuras() { return figuras; }, get ativo() { return rodando; } };
  }
  return { abrir, curva, trilhas, metros, enquadrar, esqueleto };
})();
