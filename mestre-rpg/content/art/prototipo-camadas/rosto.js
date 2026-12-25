/* Rosto por codigo. Origem (0,0) = centro da linha dos olhos; 1 unidade = 1 pixel do corpo (rosto ~120 de largura). */
const Rosto = (() => {
  const TINTA = "#1d1512";
  // olhos: [largura, abertura de cima, de baixo, inclinacao, traco da palpebra, palpebra caida 0..1]
  const OLHOS = [[11, 5, 3.4, 0, 2, 0], [11.5, 5, 3, -.10, 2.4, 0], [12, 3.6, 2.4, -.12, 2.6, .15], [10, 6.4, 4.6, 0, 2, 0], [11, 4.4, 3.4, .14, 2, .25],
    [12.5, 4.6, 2.6, -.22, 2.8, 0], [10.5, 3, 2, 0, 2.6, .2], [12, 6, 4, -.06, 3, 0], [11, 5, 4, .08, 1.8, .4], [9.5, 4.4, 3.4, -.05, 2, 0],
    [13, 4, 3.2, -.02, 2.2, .1], [11, 5.6, 2, -.16, 3, .1], [10.5, 5, 5, .04, 1.7, .1], [12.5, 3.2, 2.8, -.28, 2.4, 0], [11, 6.8, 3.6, -.12, 2.4, 0]];
  // sobrancelhas: [comprimento, espessura de dentro, de fora, arco, inclinacao]
  const SOBRANCELHAS = [[13, 2.4, 1, 3, -.05], [13, 3.4, 1.4, 2.4, -.02], [13.5, 4, 1.4, 1.5, .22], [13, 5, 2.6, 2, .05], [10, 3, 1.4, 1.6, 0],
    [14, 1.8, .8, 4.6, -.08], [13, 4.6, 3.4, .4, 0], [13, 3, 1.2, 2, -.24], [14.5, 5.4, 1.6, 2.6, .3], [11, 5, 3.4, 3, -.1]];
  // nariz: [largura, comprimento, ponte -1..1, ponta caida]
  const NARIZES = [[6, 17, 0, 0], [7, 21, .5, 0], [9.5, 20, .3, .5], [7.5, 25, 1, 2.4], [6, 25, .7, .6], [10.5, 23, -.8, 1], [5.4, 14, 0, -1.4], [8.5, 17, 0, -1],
    [8, 22, -1, 0], [11, 19, .6, 1.6], [6.6, 23, 1, -1], [9, 26, -.5, 2]];
  // boca: [largura, labio de cima, de baixo, curva (+ sorri), torto, abertura]
  const BOCAS = [[13, 3, 4, 0, 0, 0], [14, 4.4, 5.6, .6, 0, 0], [13, 2.4, 3, 1, 2.4, 0], [13, 2.4, 3.4, -2.2, 0, 0], [15, 3, 4, 3, 0, 0], [12, 1.4, 2, 0, 0, 0],
    [11, 4.6, 5.6, -.4, 0, 0], [15, 2.4, 3.6, 3.4, 0, 4.6], [14, 2.4, 3, -1, 0, 4], [16, 2, 2.6, .4, 0, 0], [12, 3.4, 5, 0, 0, 2.4], [14, 3, 3.4, -.6, -2.4, 0],
    [9.5, 3.4, 4.4, .4, 0, 0], [15, 1.6, 4.4, 1.4, 0, 0]];
  const BARBAS = ["sem", "rala", "bigode", "cavanhaque", "cheia"];

  const misturar = (h, p, t) => "#" + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t) + parseInt(p.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");

  function olho(c, [w, ac, ab, inc, tr, cai], lado, cor, pele) {
    c.save(); c.scale(lado, 1); c.rotate(inc);       // canto de fora fica em +x
    const forma = () => { c.beginPath(); c.moveTo(-w, 1); c.bezierCurveTo(-w * .5, -ac * 1.3, w * .45, -ac * 1.35, w, -.6); c.bezierCurveTo(w * .5, ab * 1.25, -w * .4, ab * 1.3, -w, 1); };
    c.save(); forma(); c.fillStyle = "#f6f1ea"; c.fill(); c.clip();
    const r = Math.min(5, (ac + ab) * .56 + 1);
    c.fillStyle = cor; c.beginPath(); c.arc(0, -.5, r, 0, 7); c.fill();
    c.strokeStyle = TINTA; c.lineWidth = 1; c.stroke();
    c.fillStyle = TINTA; c.beginPath(); c.arc(0, -.5, r * .46, 0, 7); c.fill();
    c.fillStyle = "rgba(20,14,20,.28)"; c.fillRect(-w, -ac * 1.4, w * 2, ac * .62);
    if (cai) { c.fillStyle = misturar(pele, "#7a3a2a", .22); c.fillRect(-w, -ac * 1.4, w * 2, ac * (.4 + cai * 1.5)); }
    c.fillStyle = "#fff"; c.beginPath(); c.arc(-r * .35 * lado, -r * .45, r * .24, 0, 7); c.fill();
    c.restore();
    c.strokeStyle = TINTA; c.lineCap = "round"; c.lineWidth = tr;
    c.beginPath(); c.moveTo(-w, 1); c.bezierCurveTo(-w * .5, -ac * 1.3, w * .45, -ac * 1.35, w + 1.2, -1.4); c.stroke();
    c.lineWidth = .8; c.beginPath(); c.moveTo(w, -.4); c.bezierCurveTo(w * .5, ab * 1.25, 0, ab * 1.3, -w * .4, ab * .9); c.stroke();
    c.strokeStyle = misturar(pele, "#5a2a1c", .5); c.lineWidth = .9;
    c.beginPath(); c.moveTo(-w * .7, -ac * .95 - 1.6); c.quadraticCurveTo(w * .1, -ac * 1.35 - 3, w * .95, -ac * .5 - 2.6); c.stroke();
    c.restore();
  }
  function sobrancelha(c, [w, d, f, arco, inc], lado, cor) {
    c.save(); c.scale(lado, 1); c.rotate(-inc); c.fillStyle = cor; c.strokeStyle = TINTA; c.lineWidth = .7;
    c.beginPath(); c.moveTo(-w, -d / 2 + 1); c.quadraticCurveTo(w * .25, -arco - d * .7, w, 1 - f * .3);
    c.quadraticCurveTo(w * .25, -arco + d * .5, -w + .6, d / 2 + 1); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  function nariz(c, [w, h, p, q], pele) {
    const som = misturar(pele, "#7a3a2a", .3);
    c.fillStyle = som;                                // sombra dura de um lado
    c.beginPath(); c.moveTo(2.2, -h * .8); c.quadraticCurveTo(2.6 + p * 1.6, -h * .4, w * .5, -3); c.lineTo(w * .95, 1); c.quadraticCurveTo(w * .5, 4.4 + q, 0, 3.4 + q); c.quadraticCurveTo(w * .4, -h * .2, 2.2, -h * .8); c.fill();
    c.strokeStyle = TINTA; c.lineCap = "round"; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-w, -1.6); c.quadraticCurveTo(-w * 1.12, 1.8, -w * .55, 1.6); c.quadraticCurveTo(0, 4.2 + q, w * .55, 1.6); c.quadraticCurveTo(w * 1.12, 1.8, w, -1.6); c.stroke();
    c.lineWidth = 1; c.beginPath(); c.moveTo(2.4, -h * .75); c.quadraticCurveTo(2.8 + p * 3, -h * .45, 2.6 + p * .8, -h * .25); c.stroke();
    c.fillStyle = TINTA; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * w * .5, 1.2, w * .2, 1, s * .25, 0, 7); c.fill(); }
  }
  function boca(c, [w, ls, li, cur, torto, ab], pele) {
    const labio = misturar(pele, "#b0403c", .42), esc = misturar(labio, "#3a1210", .28);
    const e = -cur - torto, d = -cur + torto, m = cur * .5;
    c.lineCap = "round"; c.lineJoin = "round";
    c.fillStyle = esc; c.beginPath(); c.moveTo(-w, e); c.quadraticCurveTo(-w * .4, -ls - .4, -w * .16, -ls); c.quadraticCurveTo(0, -ls * .6, w * .16, -ls); c.quadraticCurveTo(w * .4, -ls - .4, w, d); c.quadraticCurveTo(0, m * 2, -w, e); c.fill();
    c.fillStyle = labio; c.beginPath(); c.moveTo(-w * .86, e * .9 + ab * .2); c.quadraticCurveTo(0, m * 2 + ab, w * .86, d * .9 + ab * .2); c.quadraticCurveTo(w * .4, li + m + ab, 0, li + m + ab); c.quadraticCurveTo(-w * .4, li + m + ab, -w * .86, e * .9 + ab * .2); c.fill();
    if (ab) { c.beginPath(); c.moveTo(-w * .9, e); c.quadraticCurveTo(0, m * 2, w * .9, d); c.quadraticCurveTo(0, m * 2 + ab * 2, -w * .9, e); c.fillStyle = "#f4efe6"; c.fill(); c.strokeStyle = TINTA; c.lineWidth = 1; c.stroke(); }
    c.strokeStyle = TINTA; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-w - .6, e - .4); c.quadraticCurveTo(0, m * 2, w + .6, d - .4); c.stroke();
    c.lineWidth = 1; c.beginPath(); c.moveTo(-w * .3, li + m + ab + 1.4); c.quadraticCurveTo(0, li + m + ab + 2.4, w * .3, li + m + ab + 1.4); c.stroke();
  }
  function barba(c, tipo, cor, pele, yb) {
    if (!tipo) return;
    c.fillStyle = tipo === 1 ? misturar(pele, cor, .16) : cor; c.strokeStyle = TINTA; c.lineWidth = tipo === 1 ? 0 : 1.2; c.lineJoin = "round";
    const pinta = () => { c.fill(); if (tipo !== 1) c.stroke(); };
    if (tipo === 1 || tipo === 4) {                    // acompanha o queixo e deixa a boca livre
      const q = tipo === 4 ? 108 : 86;
      c.beginPath(); c.moveTo(-55, 22); c.bezierCurveTo(-52, 62, -28, q, 0, q); c.bezierCurveTo(28, q, 52, 62, 55, 22);
      c.bezierCurveTo(46, 44, 34, yb - 13, 18, yb - 11); c.quadraticCurveTo(0, yb - 15, -18, yb - 11); c.bezierCurveTo(-34, yb - 13, -46, 44, -55, 22); c.closePath(); pinta();
      c.save(); c.beginPath(); c.ellipse(0, yb + 1, 17, 7, 0, 0, 7); c.fillStyle = pele; c.fill(); c.restore();
    }
    if (tipo === 2 || tipo === 3) { c.beginPath(); c.moveTo(0, yb - 9); c.bezierCurveTo(9, yb - 13, 17, yb - 7, 21, yb + 5); c.bezierCurveTo(14, yb, 7, yb - 4, 0, yb - 4.6); c.bezierCurveTo(-7, yb - 4, -14, yb, -21, yb + 5); c.bezierCurveTo(-17, yb - 7, -9, yb - 13, 0, yb - 9); pinta(); }
    if (tipo === 3) { c.beginPath(); c.moveTo(-11, yb + 10); c.quadraticCurveTo(0, yb + 14, 11, yb + 10); c.quadraticCurveTo(12, 92, 0, 104); c.quadraticCurveTo(-12, 92, -11, yb + 10); pinta(); }
    if (tipo === 4) { c.lineWidth = .9; for (const x of [-30, -18, -7, 7, 18, 30]) { c.beginPath(); c.moveTo(x, yb + 14); c.quadraticCurveTo(x * .92, 84, x * .66, 98 - Math.abs(x) * .3); c.stroke(); } }
  }
  function desenhar(c, e, pelo) {
    const no = (x, y, z, f) => { c.save(); c.translate(x, y); c.scale(z * 1.15, z * 1.15); f(); c.restore(); };
    const yb = 61 + e.bocaY;
    barba(c, e.barba, pelo, e.pele, yb);
    for (const l of [-1, 1]) {
      no(l * (25 + e.olhoDist), e.olhoY, e.olhoTam, () => olho(c, OLHOS[e.olhos], l, e.olho, e.pele));
      no(l * (26 + e.olhoDist), -18 + e.olhoY + e.sobrY, 1, () => sobrancelha(c, SOBRANCELHAS[e.sobrancelha], l, misturar(pelo, "#1d1512", .35)));
    }
    no(0, 35 + e.narizY, e.narizTam, () => nariz(c, NARIZES[e.nariz], e.pele));
    c.save(); c.translate(0, yb); c.scale(e.bocaTam * 1.2, 1.2); boca(c, BOCAS[e.boca], e.pele); c.restore();
  }
  return { OLHOS, SOBRANCELHAS, NARIZES, BOCAS, BARBAS, desenhar };
})();
