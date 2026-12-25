/* Vozes balbuciadas por codigo: cada silaba do texto vira um som curto com "vogal" (dois filtros) e tom da voz. */
const Vozes = (() => {
  const LISTA = [
    { nome: "Heroína", tom: 215, forma: 1.12, onda: "sawtooth", vib: 6 },
    { nome: "Herói", tom: 125, forma: 1, onda: "sawtooth", vib: 5 },
    { nome: "Anão", tom: 88, forma: .88, onda: "sawtooth", vib: 8, rouco: .35 },
    { nome: "Elfo", tom: 260, forma: 1.18, onda: "triangle", vib: 10 },
    { nome: "Criança", tom: 330, forma: 1.35, onda: "sawtooth", vib: 8, rapido: 1.15 },
    { nome: "Ancião", tom: 145, forma: .97, onda: "sawtooth", vib: 22, rouco: .3, rapido: .78 },
    { nome: "Goblin", tom: 290, forma: 1.5, onda: "square", vib: 30, rouco: .4, rapido: 1.3 },
    { nome: "Ogro", tom: 58, forma: .7, onda: "sawtooth", vib: 6, rouco: .6, rapido: .7 },
  ];
  const VOGAL = { a: [800, 1250], e: [480, 1900], i: [310, 2250], o: [470, 900], u: [340, 760] };
  const semAcento = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let ctx, saida, timers = [];

  /* Monta a fala em qualquer contexto de audio e devolve [segundo, letras ja faladas] de cada silaba. */
  function montar(ac, destino, texto, voz, tom, ritmo, t0) {
    const passo = .115 / ((voz.rapido || 1) * ritmo), marcas = [], limpo = semAcento(texto);
    const pergunta = /\?/.test(texto);
    const ruido = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), r = ruido.getChannelData(0);
    for (let i = 0; i < r.length; i++) r[i] = Math.random() * 2 - 1;
    let t = t0;
    for (let i = 0; i < limpo.length; i++) {
      const v = VOGAL[limpo[i]];
      if (!v) { if (/[.!?]/.test(limpo[i])) t += passo * 1.6; else if (limpo[i] === ",") t += passo * 1.2; else if (limpo[i] === " ") t += passo * .25; continue; }
      if (i && VOGAL[limpo[i - 1]]) continue;           // ditongo conta uma silaba
      const dur = passo * (.85 + Math.random() * .3), fim = i / limpo.length;
      const f0 = voz.tom * tom * (1 + (Math.random() - .5) * .16) * (pergunta ? .95 + fim * .25 : 1.06 - fim * .14);
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .014); g.gain.setValueAtTime(1, t + dur * .55); g.gain.linearRampToValueAtTime(0, t + dur);
      const osc = ac.createOscillator(); osc.type = voz.onda;
      osc.frequency.setValueAtTime(f0 * 1.05, t); osc.frequency.linearRampToValueAtTime(f0 * .95, t + dur);
      const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = voz.vib > 15 ? 9 : 5.5; lg.gain.value = voz.vib; lfo.connect(lg); lg.connect(osc.detune);
      const nz = ac.createBufferSource(); nz.buffer = ruido; nz.loop = true; const ng = ac.createGain();
      ng.gain.setValueAtTime(.5, t); ng.gain.linearRampToValueAtTime((voz.rouco || .05) * .5, t + .03); nz.connect(ng);
      v.forEach((f, k) => {
        const b = ac.createBiquadFilter(); b.type = "bandpass"; b.frequency.value = f * voz.forma; b.Q.value = k ? 9 : 5;
        const bg = ac.createGain(); bg.gain.value = k ? 1.1 : 2; osc.connect(b); ng.connect(b); b.connect(bg); bg.connect(g);
      });
      const grave = ac.createBiquadFilter(); grave.type = "lowpass"; grave.frequency.value = 420; const gg = ac.createGain(); gg.gain.value = .35; osc.connect(grave); grave.connect(gg); gg.connect(g);
      g.connect(destino);
      for (const o of [osc, lfo, nz]) { o.start(t); o.stop(t + dur + .02); }
      marcas.push([t - t0, i + 1]);
      t += passo;
    }
    marcas.push([t - t0, texto.length]);
    return marcas;
  }
  async function falar(texto, voz, tom, ritmo, aoAndar) {
    ctx = ctx || new AudioContext();
    await ctx.resume();
    timers.forEach(clearTimeout); timers = [];
    if (saida) saida.disconnect();
    saida = ctx.createGain(); saida.gain.value = .5; saida.connect(ctx.destination);
    for (const [s, n] of montar(ctx, saida, texto, voz, tom, ritmo, ctx.currentTime + .05)) timers.push(setTimeout(() => aoAndar(n), s * 1000 + 50));
  }
  return { LISTA, montar, falar };
})();
