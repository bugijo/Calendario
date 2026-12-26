/* Anima as figuras da cena ao vivo (WebGL2, sem biblioteca). Cada figura é um desenho cortado em malha que segue ossos.
   Esqueletos em bonecos.json, poses em movimentos.json (formato explicado lá). Figura sem esqueleto próprio usa o
   "simples": respira, avança, treme e cai inteira. Uso, em web/app.js:
     const a = await Animador.abrir(canvas, pasta)      devolve null sem WebGL2 (a página mostra imagens paradas)
     a.cena(palco, [{ id, src, metros, em: [x%, y%], inimigo, molde, ... }])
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

    async function montar(d) {
      const img = await carregar(d.src), pxm = img.height / d.metros;
      const molde = d.molde && typeof d.molde === "object" ? d.molde
        : bonecos[d.molde] ? { ...bonecos[d.molde], pxm }
        : { ossos: { raiz: [img.width / 2, img.height, img.width / 2, img.height * .8, null], tronco: [img.width / 2, img.height * .8, img.width / 2, img.height * .2, "raiz"] },
            partes: [{ frente: 0, ossos: ["raiz", "tronco"] }], pxm, chao: img.height * .985, eixo: img.width / 2, movimentos: "simples" };
      const ordem = Object.keys(molde.ossos), partes = cortar(img, molde, ordem);
      for (const q of molde.presos ?? []) partes.push(prender({ ...q, espelho: molde.arco && d.luta && q.osso === "arma" ? !q.espelho : q.espelho, img: await carregar(q.src) }, molde, ordem));
      partes.sort((a, b) => a.frente - b.frente);
      const ossos = ordem.map(k => { const [a, b, c, e, pai] = molde.ossos[k], n = Math.hypot(c - a, b - e); return { k, x: (a - molde.eixo) / molde.pxm, y: (molde.chao - b) / molde.pxm, dx: (c - a) / n, dy: (b - e) / n, pai: ordem.indexOf(pai) }; });
      const movs = { ...movimentos[molde.movimentos], ...molde.proprios }, porte = movs.quadril ? ossos[0].y / movs.quadril : 1;
      const xs = partes[0].pontos.map(p => p[0]), alto = Math.max(...partes[0].pontos.map(p => p[1]));
      return { ...d, partes, ossos, largo: Math.max(...xs) - Math.min(...xs), alto, movs, porte, arco: molde.arco, fase: d.inimigo ? .9 : 0, acoes: [], piscar: 0 };
    }

    /** Põe as figuras no lugar. Chamadas seguidas: só a última vale. */
    async function cena(novoPalco, lista) {
      const minha = ++vez, chave = f => [f.id, !!f.luta, f.src].join("|"), velhas = new Map(figuras.map(f => [chave(f), f]));
      const novas = await Promise.all(lista.map(d => { const v = velhas.get(chave(d)); return v ? { ...v, ...d, molde: v.molde, acoes: v.acoes.filter(x => !x.mov.fica) } : montar(d); }));
      if (minha !== vez) return false;
      const ficam = new Set(novas.map(f => f.partes));
      figuras.filter(f => !ficam.has(f.partes)).forEach(soltar);
      novas.filter(f => !f.partes[0].vao).forEach(f => f.partes.forEach(subir));
      figuras = novas.sort((a, b) => a.em[1] - b.em[1]); palco = { ...novoPalco, claro: cor(novoPalco.luz[1]), escuro: cor(novoPalco.luz[2]) }; particulas = [];
      canvas.setAttribute("aria-label", figuras.map(f => f.nome).join(", "));
      acordar(); quadro(performance.now()); return true;
    }

    const escala = f => (f.em[1] - palco.horizonte) / 100 * canvas.clientHeight / OLHOS;  // pixels por metro naquela distância
    const lugar = f => [f.em[0] / 100 * canvas.clientWidth, f.em[1] / 100 * canvas.clientHeight];

    function posar(f) {
      const soma = f.ossos.map(() => [0, 0, 1]), i = k => f.ossos.findIndex(o => o.k === k);
      let anda = 0, pula = 0, some = 1;
      const s = Math.sin((relogio / PASSADA + f.fase) * 2 * Math.PI), a = Math.sin((relogio / PASSADA + f.fase - .13) * 2 * Math.PI);  // braço e cabelo chegam depois do peito
      const por = (k, g, y = 0, e = 1) => { const n = i(k); if (n >= 0) { soma[n][0] += g; soma[n][1] += y; soma[n][2] *= e; } };
      if (!calmo.matches) for (const [k, [g, atraso, e = 0]] of Object.entries(f.movs.respira)) por(k, g * (atraso ? a : s), 0, 1 + e * s);
      if (f.luta) for (const [k, g] of Object.entries(f.movs.guarda ?? {})) por(k, g);
      f.acoes = f.acoes.filter(x => x.mov.fica || relogio < x.inicio + x.mov.dura);
      for (const { mov, inicio, avanco } of f.acoes) {
        const t = relogio - inicio; if (t < 0) continue;
        for (const [k, v] of Object.entries(trilhas(mov))) por(k, curva(v.giro, t), curva(v.sobe, t) * f.porte, curva(v.estica, t));
        if (mov.anda) { anda += curva(mov.anda.map(q => [q[0], q[1]]), t) * avanco; pula += curva(mov.anda.map(q => [q[0], q[2] ?? 0]), t); }
        if (mov.some) some *= curva(mov.some, t);
      }
      const espelha = f.luta && !f.inimigo && !f.acoes.some(x => x.mov.vira && relogio >= x.inicio), M = [];
      f.ossos.forEach((o, n) => {
        const [g, sobe, e] = soma[n], c = Math.cos(g * rad), d = Math.sin(g * rad), k = e - 1;
        const [sa, sb, sd] = [1 + k * o.dx * o.dx, k * o.dx * o.dy, 1 + k * o.dy * o.dy];  // estica só ao longo do osso
        const A = c * sa - d * sb, B = c * sb - d * sd, C = d * sa + c * sb, D = d * sb + c * sd;
        const m = [A, B, o.x + o.dx * sobe - A * o.x - B * o.y, C, D, o.y + o.dy * sobe - C * o.x - D * o.y], p = M[o.pai];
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
      for (const f of figuras) f.piscar = Math.max(0, f.piscar - dt * 5);
      tremor = tremor < .2 ? 0 : tremor * Math.exp(-dt * 10);
      if (!gl.isContextLost()) pintar();
      if (rodando) requestAnimationFrame(quadro);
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
    const agir = (f, nome, quando, avanco = 1) => { const mov = f.movs[nome]; if (mov) { f.acoes = f.acoes.filter(x => !x.mov.fica); f.acoes.push({ mov, inicio: quando, avanco }); } return mov; };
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

    /** Um ataque completo: quem bate avança, quem recebe reage no instante do toque. som(nome) é chamado na hora certa. */
    async function golpe({ de, em, acertou, dano, critico, caiu, magia }, som = () => {}) {
      const a = achar(de), b = achar(em);
      if (!a || !b || !rodando) return;
      const agora = relogio + .02, vao = Math.abs(lugar(b)[0] - lugar(a)[0]) / escala(a), sinal = Math.sign(lugar(b)[0] - lugar(a)[0]);
      const mov = agir(a, magia ? a.arco ? "tiro" : "magia" : "golpe", agora, magia ? sinal : sinal * Math.max(.12, vao - (a.movs.alcance ?? 1))), voo = magia ? .28 : 0, toque = mov.toque + voo;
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
    return { cena, pressa, golpe, agir: agirSo, congelar, acordar, get figuras() { return figuras; }, get ativo() { return rodando; } };
  }
  return { abrir, curva, trilhas };
})();
