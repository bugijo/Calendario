/* Dá vida à imagem de fundo (WebGL2 + canvas, sem biblioteca): gente pintada que se mexe, fogo, luz que treme,
   água, poeira, neve, estrelas. O que cada imagem tem está em cenarios.json. Uso, em web/app.js:
     const c = await Cenario.abrir(img, "/arte/animacoes/");   img = o <img> do fundo; os canvas entram logo depois dele
     c.mostrar("palco/taverna-marta");                          depois de trocar o src da imagem
     c.falar("marta", 4);                                       quem está pintado e tem "fala" mexe a cabeça; devolve [x%, y%] do alto dela, para o balão
   Sem WebGL2 abrir() devolve null e a imagem fica parada. Quem pede menos movimento no aparelho vê a imagem parada. */
const Cenario = (() => {
  const MAX = 24, LUZ = 16, FPS = 30, seno = t => Math.sin(t * 2 * Math.PI);
  const CORES = { fogo: [1, .55, .2], clarao: [1, .55, .2], lampiao: [1, .72, .35], cristal: [.35, .8, 1], lava: [1, .35, .1], sol: [1, .9, .6], magia: [.6, .5, 1], verde: [.5, 1, .5], agua: [0, 0, 0], raio: [.8, .85, 1] };
  const TIPO = { fogo: 0, clarao: 7, lampiao: 1, cristal: 2, magia: 2, verde: 2, sol: 3, lava: 4, agua: 5, raio: 6 };
  const VERT = `#version 300 es
  in vec2 p; out vec2 u; void main() { u = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0, 1); }`;
  const FRAG = `#version 300 es
  precision highp float; in vec2 u; out vec4 c; uniform sampler2D img; uniform float t, asp; uniform int nm, nl;
  uniform vec4 me[${MAX}], mp[${MAX}]; uniform vec2 md[${MAX}]; uniform vec4 le[${LUZ}], lc[${LUZ}]; uniform float lt[${LUZ}];
  float r(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(r(i), r(i + vec2(1, 0)), f.x), mix(r(i + vec2(0, 1)), r(i + vec2(1)), f.x), f.y); }
  void main() {
    vec2 o = vec2(0); vec3 luz = vec3(0);
    for (int i = 0; i < nm; i++) { vec2 d = (u - me[i].xy) / me[i].zw; float m = 1. - smoothstep(.55, 1., length(d)); if (m <= 0.) continue;
      vec2 q = (u - mp[i].xy - md[i]) * vec2(asp, 1); float s = mp[i].z, k = mp[i].w; q = vec2(k * q.x + s * q.y, -s * q.x + k * q.y) / vec2(asp, 1) + mp[i].xy; o += m * (q - u); }
    for (int i = 0; i < nl; i++) { vec2 d = (u - le[i].xy) / le[i].zw; float l = length(d), m = 1. - smoothstep(.5, 1., l);
      if (m > 0. && (lt[i] == 0. || lt[i] == 4. || lt[i] == 5.)) { vec3 h = textureLod(img, u, 2.5).rgb; float e = lt[i] == 0. ? .7 * smoothstep(.3, .6, h.r - h.b * .8) : lt[i] == 4. ? .4 * smoothstep(.3, .6, h.r - h.b * .8) : .25; vec2 w = lt[i] == 5. ? vec2(u.x * 14., u.y * 70. + t * .9) : vec2(u.x * 60., u.y * 34. + t * (lt[i] == 0. ? 2.6 : .5));
        o += m * e * (vec2(n(w), n(w + 9.)) - .5) * le[i].zw * vec2(.32, .26); }
      luz += lc[i].rgb * lc[i].a * exp(-l * l * .55); }
    vec3 k = texture(img, clamp(u + o, .001, .999)).rgb; c = vec4(k * (1. + luz) + luz * .035, 1); }`;

  function particulas(tipo, n, a, b, x0, x1, y0, y1) {
    return Array.from({ length: n }, () => ({ tipo, x: x0 + Math.random() * (x1 - x0), y: y0 + Math.random() * (y1 - y0), f: Math.random(), v: .6 + Math.random() * .8, x0, x1, y0, y1 }));
  }
  /** Desenha uma partícula. L e A: tamanho da tela; dt em segundos. */
  const AR = {
    poeira(g, p, t, dt, L, A) { p.x += dt * .5 * p.v; p.y += dt * .6 * seno(t * .07 + p.f); g.globalAlpha = .16 + .16 * seno(t * .2 * p.v + p.f); ponto(g, p, L, A, .0014 * p.v, "#fff1cf"); },
    brasa(g, p, t, dt, L, A) { p.y -= dt * 7 * p.v; p.x += dt * 2 * seno(t * .5 + p.f); const u = (p.y - p.y0) / (p.y1 - p.y0); g.globalAlpha = Math.max(0, Math.min(1, u * 1.6)) * .85; ponto(g, p, L, A, .0013 * p.v, "#ffb14a"); },
    estrela(g, p, t, dt, L, A) { g.globalAlpha = Math.max(0, .35 + .55 * seno(t * .25 * p.v + p.f)); ponto(g, p, L, A, .001 * p.v, "#fff"); },
    neve(g, p, t, dt, L, A) { p.y += dt * 9 * p.v; p.x += dt * (2 + 3 * seno(t * .2 + p.f)); g.globalAlpha = .75; ponto(g, p, L, A, .0022 * p.v, "#fff"); },
    chuva(g, p, t, dt, L, A) { p.y += dt * 120 * p.v; p.x -= dt * 24 * p.v; g.globalAlpha = .28; g.strokeStyle = "#cfe0ee"; g.lineWidth = L * .0011; g.beginPath(); g.moveTo(p.x / 100 * L, p.y / 100 * A); g.lineTo((p.x + .7) / 100 * L, (p.y - 5) / 100 * A); g.stroke(); },
    vagalume(g, p, t, dt, L, A) { p.x += dt * 1.6 * seno(t * .11 * p.v + p.f); p.y += dt * 1.6 * seno(t * .09 * p.v + p.f * 7); const b = Math.max(0, seno(t * .3 * p.v + p.f)); g.globalAlpha = b * .25; ponto(g, p, L, A, .007, "#d8ff7a"); g.globalAlpha = b; ponto(g, p, L, A, .0018, "#f4ffc0"); },
    fumaca(g, p, t, dt, L, A) { p.y -= dt * 4 * p.v; p.x += dt * 1.2 * seno(t * .1 + p.f); const u = (p.y - p.y0) / (p.y1 - p.y0); g.globalAlpha = .05 * Math.max(0, seno(u / 2)); ponto(g, p, L, A, .012 + .03 * (1 - u), "#e8e4e0"); },
    nevoa(g, p, t, dt, L, A) { p.x += dt * 1.1 * p.v; g.globalAlpha = .05; const x = p.x / 100 * L, y = p.y / 100 * A, r = L * .16, k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, "#fff"); k.addColorStop(1, "#fff0"); g.fillStyle = k; g.save(); g.translate(0, y * .7); g.scale(1, .3); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); },
    folha(g, p, t, dt, L, A) { p.y += dt * 5 * p.v; p.x -= dt * (3 + 5 * seno(t * .25 + p.f)); g.globalAlpha = .8; g.fillStyle = p.f < .5 ? "#8fae4a" : "#c79a3c"; g.save(); g.translate(p.x / 100 * L, p.y / 100 * A); g.rotate(t * p.v * 2 + p.f * 6); g.scale(1, .5); g.beginPath(); g.arc(0, 0, L * .0035, 0, 7); g.fill(); g.restore(); },
    brilho(g, p, t, dt, L, A) { const b = seno(t * .35 * p.v + p.f) ** 9; if (b <= 0) return; g.globalAlpha = b; const x = p.x / 100 * L, y = p.y / 100 * A, r = L * .008 * p.v; g.strokeStyle = "#fffbe0"; g.lineWidth = L * .001; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke(); },
  };
  const ponto = (g, p, L, A, r, cor) => { g.fillStyle = cor; g.beginPath(); g.arc(p.x / 100 * L, p.y / 100 * A, L * r, 0, 7); g.fill(); };
  const volta = p => { if (p.x < p.x0) p.x = p.x1; else if (p.x > p.x1) p.x = p.x0; if (p.y < p.y0) { p.y = p.y1; p.x = p.x0 + Math.random() * (p.x1 - p.x0); } else if (p.y > p.y1) { p.y = p.y0; p.x = p.x0 + Math.random() * (p.x1 - p.x0); } };

  async function abrir(img, pasta) {
    const canvas = document.createElement("canvas"), ar = document.createElement("canvas"), gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
    if (!gl) return null;
    const dados = await (await fetch(pasta + "cenarios.json")).json(), g = ar.getContext("2d"), calmo = matchMedia("(prefers-reduced-motion: reduce)");
    const prog = gl.createProgram();
    for (const [t, f] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(t); gl.shaderSource(s, f); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(prog, s); }
    gl.linkProgram(prog); gl.useProgram(prog);
    const U = k => gl.getUniformLocation(prog, k), un = Object.fromEntries(["t", "asp", "nm", "nl", "me", "mp", "md", "le", "lc", "lt"].map(k => [k, U(k)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const onde = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(onde); gl.vertexAttribPointer(onde, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    for (const c of [ar, canvas]) { c.className = "cenario-vivo"; c.setAttribute("aria-hidden", "true"); Object.assign(c.style, { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }); c.hidden = true; img.after(c); }
    let atual = null, soltas = [], falas = {}, relogio = Math.random() * 50, antes = 0, vez = 0, girando = false;

    let qual;
    /** O fundo antigo, com a gente pintada nele, derrete no novo em vez de sumir de uma vez. */
    function despedir() {
      if (!atual || calmo.matches || canvas.hidden) return;
      const foto = Object.assign(document.createElement("canvas"), { className: "cenario-saindo", width: canvas.width, height: canvas.height }), q = foto.getContext("2d");
      pintar(0); q.drawImage(canvas, 0, 0); q.drawImage(ar, 0, 0); foto.style.cssText = canvas.style.cssText; ar.after(foto);
      foto.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, easing: "ease-in-out", fill: "forwards" }).finished.catch(() => {}).then(() => foto.remove());
    }
    async function mostrar(chave) {
      if (atual && chave === qual) return;  // mesma imagem: o fundo não pisca
      const minha = ++vez; despedir(); qual = chave; atual = null; canvas.hidden = ar.hidden = true;
      const d = dados.imagens[chave]; if (!d) return;
      await img.decode().catch(() => {}); if (minha !== vez || !img.naturalWidth) return;
      canvas.width = ar.width = img.naturalWidth; canvas.height = ar.height = img.naturalHeight;
      gl.viewport(0, 0, canvas.width, canvas.height); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      atual = { mexe: [], luz: [], fala: {}, ...d }; falas = {}; soltas = (d.ar ?? []).flatMap(([tipo, n, x0 = 0, x1 = 100, y0 = 0, y1 = 100]) => particulas(tipo, n, 0, 0, x0, x1, y0, y1));
      pintar(0); canvas.hidden = ar.hidden = false; if (!girando && !calmo.matches) { girando = true; requestAnimationFrame(quadro); }
    }
    const falando = q => { const f = falas[q]; if (!f) return 0; return Math.max(0, Math.min(1, (f[1] - relogio) / .25, (relogio - f[0]) / .2)); };
    function pintar(dt) {
      const t = relogio, d = atual, me = [], mp = [], md = [], le = [], lc = [], lt = [];
      d.mexe.forEach(([x, y, rx, ry, px, py, graus, tempo, dx = 0, dy = 0, quem], i) => {
        // duas ondas de tempos diferentes: o balanço não parece relógio
        const o = .7 * seno(t / tempo + i * .37) + .3 * seno(t / tempo * 2.3 + i * .71), v = quem ? falando(quem) : 0, a = (graus * o + v * (2 * seno(t * .62) + 1.3 * seno(t * 1.07))) * Math.PI / 180;
        me.push(x / 100, y / 100, rx / 100, ry / 100); mp.push(px / 100, py / 100, Math.sin(a), Math.cos(a)); md.push(dx * o / 100, dy * o / 100);
      });
      for (const [i, [tipo, x, y, rx, ry, forca = 1]] of d.luz.entries()) {
        const k = TIPO[tipo], f = k === 0 || k === 7 ? .1 + .13 * (seno(t * 1.9 + i * .3) * .4 + seno(t * 3.7 + i) * .35 + seno(t * .83 + i * .6) * .5) : k === 1 ? .06 + .07 * (seno(t * .5 + i * .4) + .4 * seno(t * 2.9 + i)) : k === 2 || k === 4 ? .12 + .13 * seno(t * .22 + i * .31) : k === 3 ? .05 + .05 * seno(t * .1) : k === 6 ? ((t % 7) < .12 || (t % 7 > .2 && t % 7 < .3) ? .9 : 0) : 0;
        le.push(x / 100, y / 100, rx / 100, ry / 100); lc.push(...CORES[tipo], f * forca * (k === 6 ? 1 : 1.6)); lt.push(k);
      }
      gl.uniform1f(un.t, t); gl.uniform1f(un.asp, canvas.width / canvas.height); gl.uniform1i(un.nm, d.mexe.length); gl.uniform1i(un.nl, d.luz.length);
      if (me.length) { gl.uniform4fv(un.me, me); gl.uniform4fv(un.mp, mp); gl.uniform2fv(un.md, md); } if (le.length) { gl.uniform4fv(un.le, le); gl.uniform4fv(un.lc, lc); gl.uniform1fv(un.lt, lt); }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const L = ar.width, A = ar.height; g.clearRect(0, 0, L, A);
      for (const p of soltas) { AR[p.tipo](g, p, t, dt, L, A); volta(p); } g.globalAlpha = 1;
    }
    function quadro(agora) {
      if (!atual || calmo.matches) { girando = false; return; }
      requestAnimationFrame(quadro); const dt = (agora - antes) / 1000; if (dt < 1 / FPS - .004) return;
      antes = agora; if (canvas.offsetParent === null) return; const p = Math.min(dt, .1); relogio += p; pintar(p);
    }
    canvas.addEventListener("webglcontextlost", () => { atual = null; canvas.hidden = ar.hidden = true; });
    return { mostrar, falar: (quem, s) => { const f = atual?.fala[quem]; if (!f) return null; falas[quem] = [relogio, relogio + s]; const m = atual.mexe[f[3]]; return m ? [m[0], m[1] - m[3] * .75] : [f[0], f[1] - 8]; }, canvas, ar, get atual() { return atual; }, instante(t) { relogio = t; pintar(0); } };
  }
  return { abrir, AR: Object.keys(AR), TIPO: Object.keys(TIPO) };
})();
