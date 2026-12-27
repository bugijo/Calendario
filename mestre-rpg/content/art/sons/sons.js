/* Sons feitos por codigo (sem arquivo de audio): criaturas, ambientes e acoes.
   Som novo de criatura = uma linha em CRIATURAS: id: [familia, tom, duracao]. Tom maior = mais agudo (bicho menor). */
const Sons = (() => {
  let ctx, saida, ruidoCache, tocando = 0;
  const sorte = (a, b) => a + Math.random() * (b - a);

  function ruido(ac) {
    if (ruidoCache?.sampleRate === ac.sampleRate) return ruidoCache;
    const b = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ruidoCache = b;
  }
  /* Um evento sonoro. f: caminho da frequencia; filtro: [tipo, caminho, Q]; aspero: [Hz, 0..1] treme o volume (rosnado). */
  function evento(ac, destino, t0, { onda = "sawtooth", f = [200], dur = .5, vol = .5, filtro, aspero, vib, ataque = .02, solta = .4 }) {
    const g = ac.createGain(), fim = t0 + dur; let fonte, no;
    if (onda === "ruido") { fonte = ac.createBufferSource(); fonte.buffer = ruido(ac); fonte.loop = true; fonte.loopEnd = 3; }
    else {
      fonte = ac.createOscillator(); fonte.type = onda; fonte.frequency.setValueAtTime(f[0], t0);
      f.slice(1).forEach((v, i) => fonte.frequency.exponentialRampToValueAtTime(Math.max(v, 10), t0 + dur * (i + 1) / (f.length - 1)));
    }
    no = fonte; const ligados = [fonte];
    if (vib && fonte.detune) { const l = ac.createOscillator(), q = ac.createGain(); l.frequency.value = vib[0]; q.gain.value = vib[1]; l.connect(q); q.connect(fonte.detune); ligados.push(l); }
    if (filtro) {
      const [tipo, c, Q = 1] = filtro, b = ac.createBiquadFilter(); b.type = tipo; b.Q.value = Q; b.frequency.setValueAtTime(c[0], t0);
      c.slice(1).forEach((v, i) => b.frequency.exponentialRampToValueAtTime(v, t0 + dur * (i + 1) / (c.length - 1)));
      no.connect(b); no = b;
    }
    if (aspero) { const a = ac.createGain(), l = ac.createOscillator(), q = ac.createGain(); a.gain.value = 1 - aspero[1] / 2; q.gain.value = aspero[1] / 2; l.type = "sawtooth"; l.frequency.value = aspero[0]; l.connect(q); q.connect(a.gain); no.connect(a); no = a; ligados.push(l); }
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + Math.min(ataque, dur * .5));
    g.gain.setValueAtTime(vol, t0 + Math.max(dur * (1 - solta), ataque)); g.gain.linearRampToValueAtTime(0, fim);
    no.connect(g); g.connect(destino);
    ligados.forEach(o => { o.start(t0); o.stop(fim + .02); });
  }

  /* ---------- criaturas: k = tom, d = duracao; devolve [atraso, evento] ---------- */
  const varios = (n, passo, fazer) => Array.from({ length: n }, (_, i) => [i * passo * sorte(.85, 1.15), fazer(i)]);
  const FAMILIAS = {
    rugido: (k, d) => [[0, { f: [70 * k, 120 * k, 95 * k, 50 * k], dur: 1.5 * d, filtro: ["lowpass", [500 * k, 1500 * k, 400 * k], 3], aspero: [28, .8], vol: .6, ataque: .12 }],
      [0, { onda: "square", f: [47 * k, 80 * k, 40 * k], dur: 1.5 * d, filtro: ["lowpass", [300 * k, 700 * k, 200 * k], 2], aspero: [19, .7], vol: .35 }],
      [.05, { onda: "ruido", dur: 1.4 * d, filtro: ["bandpass", [500 * k, 1300 * k, 400 * k], 1.2], aspero: [28, .6], vol: .5, ataque: .15 }]],
    rosnado: (k, d) => [[0, { f: [75 * k, 85 * k, 65 * k], dur: 1.2 * d, filtro: ["bandpass", [350 * k, 600 * k, 300 * k], 2], aspero: [32, .95], vol: .9, ataque: .15 }],
      [0, { onda: "ruido", dur: 1.2 * d, filtro: ["bandpass", [700 * k, 500 * k], 2], aspero: [32, .9], vol: .3 }]],
    grunhido: (k, d) => varios(3, .24 * d, i => ({ f: [150 * k * sorte(.9, 1.2), 210 * k, 110 * k], dur: .2 * d * (i === 2 ? 1.7 : 1), filtro: ["bandpass", [700 * k, 1000 * k, 500 * k], 3], aspero: [45, .7], vol: .9 })),
    uivo: (k, d) => [[0, { f: [220 * k, 470 * k, 520 * k, 500 * k, 300 * k], dur: 2.4 * d, onda: "triangle", filtro: ["lowpass", [1500 * k], 1], vib: [5, 22], vol: .6, ataque: .2 }],
      [.03, { f: [221 * k, 472 * k, 522 * k, 502 * k, 301 * k], dur: 2.3 * d, filtro: ["lowpass", [900 * k], 1], vib: [5.3, 25], vol: .16, ataque: .2 }]],
    guincho: (k, d) => varios(2, .4 * d, () => ({ f: [900 * k, 1700 * k, 1500 * k, 800 * k], dur: .38 * d, filtro: ["bandpass", [1800 * k, 2600 * k], 2], aspero: [70, .6], vol: .7 })),
    silvo: (k, d) => [[0, { onda: "ruido", dur: 1.4 * d, filtro: ["bandpass", [4200 * k, 6500 * k, 5000 * k], 2.5], aspero: [24, .5], vol: .8, ataque: .1 }]],
    ossos: (k, d) => varios(11, .085 * d, () => ({ onda: "triangle", f: [sorte(700, 1500) * k, 300 * k], dur: .06, vol: .6, filtro: ["bandpass", [1300 * k], 3] })),
    gemido: (k, d) => [[0, { f: [95 * k, 125 * k, 115 * k, 75 * k], dur: 1.7 * d, filtro: ["bandpass", [500 * k, 750 * k, 420 * k], 4], vib: [4, 30], aspero: [21, .4], vol: 1, ataque: .3 }],
      [0, { onda: "ruido", dur: 1.6 * d, filtro: ["bandpass", [600 * k], 3], vol: .16, ataque: .3 }]],
    lamento: (k, d) => [1, 1.5, 2.02].map((h, i) => [i * .15, { onda: "sine", f: [330 * k * h, 470 * k * h, 410 * k * h, 240 * k * h], dur: 2.4 * d, vib: [6, 45], vol: .34, ataque: .5 }])
      .concat([[0, { onda: "ruido", dur: 2.6 * d, filtro: ["bandpass", [700 * k, 1500 * k, 600 * k], 8], vol: .7, ataque: .6 }]]),
    gosma: (k, d) => varios(8, .13 * d, () => ({ onda: "sine", f: [sorte(120, 220) * k, sorte(350, 650) * k], dur: .1, vol: .7 })).concat([[0, { onda: "ruido", dur: 1 * d, filtro: ["lowpass", [500 * k, 250 * k], 6], aspero: [9, .9], vol: .7 }]]),
    pedra: (k, d) => [[0, { onda: "ruido", dur: 1.3 * d, filtro: ["lowpass", [260 * k, 420 * k, 150 * k], 3], aspero: [13, .9], vol: 1.6, ataque: .1 }]].concat(varios(5, .22 * d, () => ({ onda: "sine", f: [110 * k, 45 * k], dur: .18, vol: .9 }))),
    metal: (k, d) => varios(3, .32 * d, () => ({ onda: "square", f: [sorte(300, 420) * k], dur: .3, filtro: ["bandpass", [1700 * k], 9], vol: .7, ataque: .003, solta: .95 })).concat([[0, { f: [60 * k, 48 * k], dur: 1.1 * d, filtro: ["lowpass", [420 * k], 4], aspero: [16, .7], vol: .6 }]]),
    fogo: (k, d) => [[0, { onda: "ruido", dur: 1.6 * d, filtro: ["lowpass", [300 * k, 1800 * k, 500 * k], 1], vol: .8, ataque: .3 }]].concat(varios(12, .11 * d, () => ({ onda: "ruido", dur: .025, filtro: ["highpass", [2500], 1], vol: sorte(.2, .7) }))),
    agua: (k, d) => [[0, { onda: "ruido", dur: 1.7 * d, filtro: ["bandpass", [350 * k, 1200 * k, 400 * k], 1], aspero: [5, .5], vol: 1, ataque: .3 }]].concat(varios(7, .2 * d, () => ({ onda: "sine", f: [sorte(300, 500) * k, sorte(700, 1100) * k], dur: .07, vol: .3 }))),
    vento: (k, d) => [[0, { onda: "ruido", dur: 2.2 * d, filtro: ["bandpass", [400 * k, 1300 * k, 700 * k, 1500 * k, 350 * k], 5], vol: 1.5, ataque: .4 }]],
    relincho: (k, d) => [[0, { f: [750 * k, 1150 * k, 850 * k, 480 * k], dur: 1.2 * d, filtro: ["bandpass", [1200 * k, 1700 * k, 900 * k], 2], vib: [13, 110], aspero: [26, .5], vol: .6 }]],
    piado: (k, d) => varios(3, .33 * d, () => ({ f: [1500 * k, 2300 * k, 1300 * k], dur: .27 * d, filtro: ["bandpass", [2300 * k], 3], aspero: [38, .4], vol: .7 })),
    coaxo: (k, d) => varios(2, .5 * d, () => ({ f: [95 * k, 130 * k], dur: .38 * d, filtro: ["bandpass", [600 * k, 900 * k], 4], aspero: [36, 1], vol: 1.2 })),
    patas: (k, d) => varios(14, .06 * d, () => ({ onda: "ruido", dur: .018, filtro: ["bandpass", [sorte(2000, 3800) * k], 5], vol: 1.2 })).concat([[.2, { onda: "ruido", dur: .8 * d, filtro: ["bandpass", [3200 * k, 4500 * k], 4], aspero: [40, .9], vol: .5 }]]),
    folhas: (k, d) => [[0, { onda: "ruido", dur: 1.4 * d, filtro: ["highpass", [2600 * k], 1], aspero: [7, .9], vol: .35, ataque: .2 }], [.1, { f: [60 * k, 85 * k, 52 * k], dur: 1.3 * d, filtro: ["lowpass", [380 * k], 5], aspero: [11, .8], vol: .8, ataque: .2 }]],
    risada: (k, d) => varios(6, .17 * d, i => ({ f: [(260 - i * 13) * k, (190 - i * 10) * k], dur: .13 * d, filtro: ["bandpass", [900 * k, 650 * k], 3], aspero: [40, .4], vol: 1 })),
    encanto: (k, d) => [1, 1.25, 1.5, 2, 2.5].map((h, i) => [i * .09 * d, { onda: "sine", f: [660 * k * h], dur: 1 * d, vol: .22, ataque: .005, solta: .95 }]),
  };
  const CRIATURAS = {
    goblin: ["grunhido", 1.7, .8], "goblin-sentinela": ["grunhido", 1.55, .9], "goblin-chefe": ["risada", 1.15, 1.1], "goblin-xama": ["risada", 1.6, 1], "goblin-lobo": ["rosnado", 1.5, .9], "goblin-bombardeiro": ["risada", 1.9, .8],
    hobgoblin: ["grunhido", 1, 1], bugbear: ["rugido", 1.2, .8], kobold: ["guincho", .7, .7], orc: ["grunhido", .75, 1.2], "orc-berserker": ["rugido", 1.35, 1], "orc-xama": ["gemido", 1, 1], ogro: ["grunhido", .5, 1.6], troll: ["rugido", .9, 1.1],
    gnoll: ["risada", 1.35, 1.2], "homem-lagarto": ["silvo", .8, 1], "kuo-toa": ["coaxo", 1.5, .8], minotauro: ["rugido", .85, 1.2], ciclope: ["rugido", .7, 1.3], "gigante-pedra": ["pedra", .8, 1.3], "gigante-gelo": ["rugido", .6, 1.4],
    esqueleto: ["ossos", 1, 1], "esqueleto-arqueiro": ["ossos", 1.2, .9], zumbi: ["gemido", .9, 1.1], carnical: ["guincho", .55, 1.1], mumia: ["gemido", .65, 1.3], espectro: ["lamento", .7, 1], fantasma: ["lamento", 1, 1], banshee: ["lamento", 1.7, 1],
    vampiro: ["silvo", .7, .8], lich: ["risada", .6, 1.4], "cavaleiro-morte": ["metal", .7, 1.2], ceifador: ["vento", .6, 1.1], diabrete: ["risada", 2, .8], "demonio-fogo": ["rugido", .75, 1.3], succubus: ["risada", 1.7, 1], "cao-infernal": ["rosnado", .9, 1.2], sombra: ["vento", .5, 1], gargula: ["pedra", 1.3, .9],
    lobo: ["uivo", 1, 1], "lobo-atroz": ["rosnado", .8, 1.3], lobisomem: ["uivo", .75, 1.1], urso: ["rugido", 1.05, 1], "urso-coruja": ["rugido", 1.4, .9], javali: ["grunhido", .9, .8], "rato-gigante": ["guincho", 1.3, .6], "homem-rato": ["guincho", 1, .7], "morcego-gigante": ["guincho", 1.8, .6],
    "aranha-gigante": ["patas", 1, 1], "aranha-humana": ["patas", .8, 1.2], "escorpiao-gigante": ["patas", .7, 1.1], "besouro-gigante": ["patas", .6, 1.2], "cobra-gigante": ["silvo", 1, 1.2], crocodilo: ["rosnado", .65, 1.1], "aguia-gigante": ["piado", 1, 1], "corvo-gigante": ["piado", .5, .9], harpia: ["piado", 1.2, 1.1],
    grifo: ["piado", .7, 1.2], hipogrifo: ["piado", .8, 1], pegaso: ["relincho", 1.15, 1], unicornio: ["encanto", 1, 1.2], cavalo: ["relincho", 1, 1], centauro: ["relincho", .8, .9], "tigre-dente-sabre": ["rugido", 1.5, .9], "sapo-gigante": ["coaxo", 1, 1], "cervo-espectral": ["encanto", .7, 1.4], satiro: ["risada", 1.3, .9],
    "dragao-vermelho": ["rugido", .55, 1.7], "dragao-azul": ["rugido", .62, 1.6], "dragao-verde": ["rugido", .68, 1.5], "dragao-negro": ["rugido", .5, 1.6], "dragao-branco": ["rugido", .75, 1.5], "dragao-dourado": ["rugido", .6, 1.8], "filhote-dragao": ["guincho", .6, .9], "dragao-esqueleto": ["ossos", .6, 1.6], serpe: ["guincho", .45, 1.4],
    hidra: ["silvo", .6, 1.6], quimera: ["rugido", 1, 1.3], manticora: ["rugido", 1.15, 1.1], basilisco: ["silvo", .5, 1.3], cocatriz: ["guincho", .85, 1], medusa: ["silvo", 1.2, 1], fenix: ["piado", 1.5, 1.3], kraken: ["agua", .5, 1.5], "verme-gigante": ["pedra", .6, 1.4], "sereia-guerreira": ["agua", 1.2, .9],
    rastejante: ["patas", 1.2, 1.1], gosma: ["gosma", 1, 1], "cubo-gelatinoso": ["gosma", .6, 1.3], mimico: ["rosnado", 1.2, .8], observador: ["gemido", .55, 1.4], ente: ["folhas", .7, 1.5], "planta-carnivora": ["folhas", 1.3, 1], "homem-cogumelo": ["gosma", 1.4, .7], espantalho: ["folhas", 1, 1],
    "golem-pedra": ["pedra", .7, 1.2], "golem-ferro": ["metal", .8, 1.2], "golem-carne": ["gemido", .75, 1.2], "golem-cristal": ["encanto", .5, 1], "tita-ancestral": ["pedra", .5, 1.7], "armadura-viva": ["metal", 1, 1], "elemental-fogo": ["fogo", 1, 1.2], "elemental-agua": ["agua", 1, 1.1], "elemental-terra": ["pedra", .9, 1.2], "elemental-ar": ["vento", 1, 1.1],
    "fada-sombria": ["encanto", 1.5, .9], "elfo-negro": ["risada", 1.05, .8],
  };

  /* ---------- ambientes: um fundo continuo e eventos sorteados. [nivel, filtro, freq, treme] e [tipo, por minuto] ---------- */
  const PONTOS = {
    passaro: () => { const f = sorte(2200, 3800); return varios(Math.ceil(sorte(1, 5)), .12, () => ({ onda: "sine", f: [f, f * sorte(1.1, 1.5), f], dur: .09, vol: .09 })); },
    grilo: () => varios(5, .055, () => ({ onda: "sine", f: [4300], dur: .035, vol: .05 })),
    coruja: () => [[0, { onda: "sine", f: [420, 390], dur: .28, vol: .2 }], [.42, { onda: "sine", f: [410, 340], dur: .55, vol: .2 }]],
    sapo: () => FAMILIAS.coaxo(1.4, .6).map(([t, e]) => [t, { ...e, vol: .2 }]),
    gota: () => [[0, { onda: "sine", f: [900, 1900], dur: .06, vol: .28 }], [.13, { onda: "sine", f: [900, 1700], dur: .05, vol: .08 }]],
    estalo: () => [[0, { onda: "ruido", dur: .02, filtro: ["highpass", [2200], 1], vol: sorte(.15, .5) }]],
    fala: () => varios(Math.ceil(sorte(3, 9)), .15, () => { const f = sorte(100, 230); return { f: [f, f * .9], dur: .13, filtro: ["bandpass", [sorte(450, 1100)], 4], vol: .16 }; }),
    riso: () => FAMILIAS.risada(sorte(.7, 1.2), 1).map(([t, e]) => [t, { ...e, vol: .13 }]),
    caneca: () => [[0, { onda: "triangle", f: [sorte(1600, 2600)], dur: .16, vol: .12, ataque: .002, solta: .95 }]],
    martelo: () => varios(3, .5, () => ({ onda: "square", f: [1150], dur: .4, filtro: ["bandpass", [2900], 12], vol: .5, ataque: .002, solta: .98 })),
    sino: () => [1, 2.01, 2.76, 5.4].map((h, i) => [0, { onda: "sine", f: [330 * h], dur: 3.4 / (i + 1), vol: .15 / (i + 1), ataque: .004, solta: .98 }]),
    gaivota: () => FAMILIAS.piado(.6, .9).map(([t, e]) => [t, { ...e, vol: .12 }]),
    cavalo: () => varios(8, .16, i => ({ onda: "sine", f: [i % 2 ? 260 : 320, 120], dur: .05, vol: .3 })),
    trovao: () => [[0, { onda: "ruido", dur: 3, filtro: ["lowpass", [260, 90], 1], aspero: [7, .5], vol: 1.4, ataque: .08, solta: .9 }]],
    espadas: () => ACOES.espada(),
    corvo: () => FAMILIAS.piado(.45, .8).map(([t, e]) => [t, { ...e, vol: .15 }]),
    coro: () => { const b = [196, 220, 247][Math.floor(Math.random() * 3)]; return [1, 1.5, 2].map(h => [0, { f: [b * h], dur: 5, filtro: ["bandpass", [600], 3], vib: [5, 14], vol: .09, ataque: 1.5 }]); },
    magia: () => FAMILIAS.encanto(sorte(.8, 1.6), 1.2).map(([t, e]) => [t, { ...e, vol: .06 }]),
    lobo: () => FAMILIAS.uivo(.9, 1).map(([t, e]) => [t, { ...e, vol: e.vol * .16 }]),
    rangido: () => [[0, { f: [130, 190, 150], dur: .7, filtro: ["bandpass", [900, 1300], 9], aspero: [55, .9], vol: .4 }]],
    torcida: () => [[0, { onda: "ruido", dur: 3, filtro: ["bandpass", [700, 1100, 700], 1.4], vol: .4, ataque: 1 }]],
  };
  const AMBIENTES = {
    taverna: { nome: "Taverna", fundo: [[.05, "lowpass", 700, 3]], pontos: { fala: 65, riso: 9, caneca: 26, estalo: 100 } },
    cidade: { nome: "Cidade de dia", fundo: [[.035, "bandpass", 500, 2]], pontos: { fala: 45, cavalo: 7, passaro: 12, sino: 1.5, martelo: 3 } },
    mercado: { nome: "Mercado", fundo: [[.08, "bandpass", 650, 2]], pontos: { fala: 120, riso: 8, caneca: 12, cavalo: 5 } },
    noite: { nome: "Cidade à noite", fundo: [[.03, "lowpass", 400, .2]], pontos: { grilo: 60, coruja: 3, sino: 1.5, lobo: 1 } },
    porto: { nome: "Porto", fundo: [[.2, "lowpass", 600, .16]], pontos: { gaivota: 9, rangido: 9, fala: 18, sino: 1.5 } },
    navio: { nome: "Navio na tempestade", fundo: [[.3, "lowpass", 700, .2], [.1, "bandpass", 1200, .3]], pontos: { trovao: 6, rangido: 16 } },
    ferraria: { nome: "Ferraria", fundo: [[.12, "lowpass", 380, .5]], pontos: { martelo: 17, estalo: 120 } },
    floresta: { nome: "Floresta", fundo: [[.045, "highpass", 2600, .15]], pontos: { passaro: 42, corvo: 1.5 } },
    sombria: { nome: "Floresta sombria", fundo: [[.1, "bandpass", 420, .12]], pontos: { coruja: 5, corvo: 4, lobo: 2, rangido: 3 } },
    pantano: { nome: "Pântano", fundo: [[.04, "lowpass", 700, .2]], pontos: { sapo: 26, grilo: 70, gota: 14 } },
    caverna: { nome: "Caverna", fundo: [[.12, "lowpass", 200, .1]], pontos: { gota: 24 } },
    mina: { nome: "Mina", fundo: [[.1, "lowpass", 180, .1]], pontos: { gota: 12, rangido: 5, estalo: 30, martelo: 1 } },
    masmorra: { nome: "Masmorra", fundo: [[.12, "bandpass", 230, .1]], pontos: { gota: 14, estalo: 60, rangido: 3 } },
    cripta: { nome: "Cripta", fundo: [[.16, "bandpass", 300, .08]], pontos: { gota: 6, rangido: 3, coro: 3 } },
    templo: { nome: "Templo", fundo: [[.02, "lowpass", 400, .1]], pontos: { coro: 14, sino: 2 } },
    magico: { nome: "Lugar mágico", fundo: [[.03, "bandpass", 900, .1]], pontos: { magia: 22, coro: 3 } },
    neve: { nome: "Vento na neve", fundo: [[.35, "bandpass", 620, .13], [.12, "bandpass", 1300, .21]], pontos: { lobo: 1 } },
    deserto: { nome: "Deserto", fundo: [[.17, "bandpass", 800, .1]], pontos: {} },
    praia: { nome: "Praia", fundo: [[.32, "lowpass", 900, .12]], pontos: { gaivota: 7 } },
    vulcao: { nome: "Vulcão", fundo: [[.45, "lowpass", 150, .3]], pontos: { estalo: 150, trovao: 3 } },
    acampamento: { nome: "Acampamento", fundo: [[.03, "lowpass", 500, .3]], pontos: { estalo: 170, grilo: 45, coruja: 3 } },
    batalha: { nome: "Campo de batalha", fundo: [[.12, "lowpass", 300, .4]], pontos: { espadas: 38, fala: 30, cavalo: 9, corvo: 2 } },
    arena: { nome: "Arena", fundo: [[.16, "bandpass", 800, .3]], pontos: { torcida: 9, fala: 40, espadas: 9 } },
  };
  /* lugar da biblioteca -> ambiente; o primeiro inicio de id que casar vale */
  const LUGARES = [["mapa-taverna|taverna|festa-taverna", "taverna"], ["mapa-mina|entrada-|tunel|galeria|poco|amanhecer-mina|saida-mina|ponte-abismo", "mina"], ["mapa-toca|camara-goblin|canto-preso", "caverna"], ["acampamento|encosta-noite|mapa-acampamento", "acampamento"], ["santuario|mapa-santuario|loja-magia|laboratorio|biblioteca|cidade-voadora|caverna-lago|mapa-subterraneo", "magico"],
    ["floresta-sombria", "sombria"], ["floresta|cidade-elfica|mapa-estrada|mapa-clareira|mapa-ponte|mapa-floresta|templo-ruinas", "floresta"], ["pantano|mapa-pantano", "pantano"], ["montanha-neve", "neve"], ["deserto|cidade-deserto", "deserto"], ["praia|mapa-ilhas", "praia"],
    ["vulcao|covil-dragao|mapa-covil|cidade-draconata", "vulcao"], ["campo-batalha|fortaleza-orc|mapa-forte", "batalha"], ["cripta|mapa-cripta", "cripta"], ["masmorra|mapa-masmorra|castelo|mapa-castelo|mapa-ruinas", "masmorra"], ["templo|mapa-templo", "templo"], ["navio|mapa-navio", "navio"],
    ["cidade-porto|porto-noite|mapa-porto", "porto"], ["mercado", "mercado"], ["ferraria|cidade-anao", "ferraria"], ["arena", "arena"], ["bairro-tiefling|favela", "noite"], ["", "cidade"]];

  /* ---------- acoes ---------- */
  const ACOES = {
    espada: () => [[0, { onda: "ruido", dur: .12, filtro: ["bandpass", [2500, 5000], 2], vol: .4 }], ...[1, 1.47, 2.13].map(h => [.09, { onda: "square", f: [820 * h], dur: .5, filtro: ["bandpass", [3300], 8], vol: .3, ataque: .002, solta: .98 }])],
    flecha: () => [[0, { onda: "triangle", f: [180, 90], dur: .14, vol: .8, ataque: .002 }], [.05, { onda: "ruido", dur: .3, filtro: ["bandpass", [3500, 1200], 4], vol: .7 }], [.36, { onda: "sine", f: [170, 60], dur: .1, vol: 1, ataque: .002 }]],
    impacto: () => [[0, { onda: "sine", f: [160, 40], dur: .25, vol: 1, ataque: .002 }], [0, { onda: "ruido", dur: .12, filtro: ["lowpass", [1500, 300], 1], vol: .8, ataque: .002 }]],
    bloqueio: () => [[0, { onda: "square", f: [320], dur: .35, filtro: ["bandpass", [1100], 7], vol: .8, ataque: .002, solta: .98 }], [0, { onda: "sine", f: [140, 70], dur: .15, vol: .8, ataque: .002 }]],
    "magia-fogo": () => FAMILIAS.fogo(1.4, .7), "magia-gelo": () => [...FAMILIAS.encanto(1.8, .7), [0, { onda: "ruido", dur: .7, filtro: ["highpass", [3500, 6000], 2], vol: .35 }]],
    "magia-raio": () => [[0, { onda: "ruido", dur: .5, filtro: ["highpass", [1800, 600], 1], aspero: [47, 1], vol: .9, ataque: .002 }], [.05, { onda: "ruido", dur: 1.3, filtro: ["lowpass", [400, 90], 1], vol: 1 }]],
    cura: () => [523, 659, 784, 1047].map((f, i) => [i * .13, { onda: "sine", f: [f], dur: .9, vol: .25, ataque: .02, solta: .9 }]),
    pocao: () => varios(5, .15, i => ({ onda: "sine", f: [240 + i * 45, 480 + i * 70], dur: .09, vol: .6 })),
    moedas: () => varios(7, .07, () => ({ onda: "triangle", f: [sorte(3000, 5200)], dur: .2, vol: .25, ataque: .002, solta: .98 })),
    porta: () => [[0, { f: [95, 170, 120], dur: 1.1, filtro: ["bandpass", [800, 1500, 1000], 8], aspero: [42, 1], vol: .8 }], [1.15, { onda: "sine", f: [120, 50], dur: .2, vol: 1, ataque: .002 }]],
    bau: () => [[0, { onda: "square", f: [900], dur: .05, vol: .2 }], [.12, { f: [150, 230], dur: .6, filtro: ["bandpass", [1100], 8], aspero: [38, 1], vol: .6 }], ...FAMILIAS.encanto(1, .8).map(([t, e]) => [t + .7, e])],
    passos: () => varios(6, .36, () => ({ onda: "ruido", dur: .09, filtro: ["lowpass", [650, 200], 1], vol: 1, ataque: .003 })),
    dado: () => varios(9, .075, i => ({ onda: "triangle", f: [sorte(700, 1200), 400], dur: .035, vol: .7 - i * .06, ataque: .001 })),
    vitoria: () => [[523, 0, .16], [523, .18, .1], [523, .3, .1], [698, .42, .35], [659, .8, .16], [698, .98, .8]].flatMap(([f, t, d]) => [1, 1.5].map(h => [t, { f: [f * h], dur: d, filtro: ["lowpass", [2400], 1], vol: .28 }])),
    derrota: () => [392, 370, 349, 294].map((f, i) => [i * .4, { f: [f], dur: i === 3 ? 1.4 : .42, filtro: ["lowpass", [1000], 1], vol: .5, ataque: .04 }]),
    "subir-nivel": () => [392, 494, 587, 784, 988].map((f, i) => [i * .09, { onda: "triangle", f: [f], dur: i === 4 ? 1.1 : .16, vol: .45, solta: .8 }]),
  };

  /* Agenda qualquer som num contexto (real ou offline); devolve a duracao. */
  const agendar = (ac, destino, eventos, t0) => { let fim = 0; for (const [t, ev] of eventos) { evento(ac, destino, t0 + t, ev); fim = Math.max(fim, t + ev.dur); } return fim; };
  const receita = (tipo, id) => { if (tipo === "acao") return ACOES[id]?.(); const c = CRIATURAS[id]; return c && FAMILIAS[c[0]](c[1], c[2]); };
  const ambienteDe = id => LUGARES.find(([r]) => new RegExp(`^(${r})`).test(id))[1];
  function fundo(ac, destino, id, t0, ate) {
    for (const [nivel, tipo, f, treme] of AMBIENTES[id].fundo) {
      const n = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), q = ac.createGain();
      n.buffer = ruido(ac); n.loop = true; b.type = tipo; b.frequency.value = f; g.gain.value = nivel; l.frequency.value = treme; q.gain.value = nivel * .45;
      l.connect(q); q.connect(g.gain); n.connect(b); b.connect(g); g.connect(destino);
      for (const o of [n, l]) { o.start(t0); if (ate) o.stop(ate); }
    }
  }
  /* Sorteia os eventos do ambiente num trecho de tempo. */
  function trecho(ac, destino, id, t0, seg) {
    for (const [p, porMinuto] of Object.entries(AMBIENTES[id].pontos)) {
      let n = porMinuto * seg / 60; n = Math.floor(n) + (Math.random() < n % 1);
      while (n-- > 0) agendar(ac, destino, PONTOS[p](), t0 + Math.random() * seg);
    }
  }
  async function preparar() {
    ctx = ctx || new AudioContext(); await ctx.resume(); parar();
    const lim = ctx.createDynamicsCompressor(); saida = ctx.createGain(); saida.gain.value = .6; saida.connect(lim); lim.connect(ctx.destination);
    return ++tocando;
  }
  function parar() { tocando++; clearInterval(parar.relogio); if (saida) { saida.gain.setTargetAtTime(0, ctx.currentTime, .05); const s = saida; setTimeout(() => s.disconnect(), 400); saida = null; } }
  async function tocar(tipo, id) { const r = receita(tipo, id); if (!r) return 0; await preparar(); return agendar(ctx, saida, r, ctx.currentTime + .03); }
  /* Toca por cima do ambiente, sem interromper; espera em segundos. */
  async function efeito(tipo, id, espera = 0) {
    const r = receita(tipo, id); if (!r) return 0;
    ctx = ctx || new AudioContext(); await ctx.resume();
    const g = ctx.createGain(); g.gain.value = .5; g.connect(ctx.destination);
    const dur = agendar(ctx, g, r, ctx.currentTime + .03 + espera); setTimeout(() => g.disconnect(), (espera + dur + 1) * 1000);
    return dur;
  }
  /* Toca ate chamar parar(). */
  async function ambiente(id) {
    await preparar(); const s = saida; fundo(ctx, s, id, ctx.currentTime);
    trecho(ctx, s, id, ctx.currentTime + .1, 4); let prox = ctx.currentTime + 4.1;
    parar.relogio = setInterval(() => { if (prox - ctx.currentTime < 2) { trecho(ctx, s, id, prox, 4); prox += 4; } }, 500);
  }
  /* Para testes: gera sem tocar e devolve { pico, media }. */
  async function medir(tipo, id) {
    const seg = tipo === "ambiente" ? 8 : 5, ac = new OfflineAudioContext(1, 22050 * seg, 22050);
    if (tipo === "ambiente") { fundo(ac, ac.destination, id, 0); trecho(ac, ac.destination, id, 0, seg - 1); } else agendar(ac, ac.destination, receita(tipo, id), .02);
    const d = (await ac.startRendering()).getChannelData(0); let pico = 0, soma = 0;
    for (const v of d) { if (Number.isNaN(v)) return { pico: NaN }; pico = Math.max(pico, Math.abs(v)); soma += v * v; }
    return { pico, media: Math.sqrt(soma / d.length) };
  }
  /* Aplicativo minimizado ou aba escondida: silêncio, e volta de onde parou. */
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => ctx?.[document.hidden ? "suspend" : "resume"]());
  return { CRIATURAS, AMBIENTES, ACOES, ambienteDe, tocar, efeito, ambiente, parar, medir };
})();
