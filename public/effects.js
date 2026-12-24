// Efeitos do vídeo. A mesma conta vale para a prévia (canvas) e para o vídeo final (o servidor recebe números prontos).
const Efeitos = (() => {
  const PADRAO = { filtro: '', forca: 1, zoom: '', tremida: false, flash: false, vinheta: false, grao: false, vhs: false, barra: false, barraCor: '#ffd21f' };
  // Filtros: matriz de cor 3x4 (vermelho, verde, azul, soma), valores de 0 a 1.
  const sat = s => { const a = .2126 * (1 - s), b = .7152 * (1 - s), c = .0722 * (1 - s); return [a + s, b, c, 0, a, b + s, c, 0, a, b, c + s, 0]; };
  const con = (k, m = 0) => { const o = .5 * (1 - k) + m; return [k, 0, 0, o, 0, k, 0, o, 0, 0, k, o]; };
  const cor = (r, g, b, R = 0, G = 0, B = 0) => [r, 0, 0, R, 0, g, 0, G, 0, 0, b, B];
  const vezes = (A, B) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) o.push(A[i * 4] * B[j] + A[i * 4 + 1] * B[4 + j] + A[i * 4 + 2] * B[8 + j] + (j === 3 ? A[i * 4 + 3] : 0)); return o; }; // aplica B e depois A
  const junta = (...m) => m.reduce((a, b) => vezes(b, a));
  const FILTROS = {
    vivido: ['Vívido', junta(sat(1.4), con(1.08))], quente: ['Quente', junta(sat(1.1), cor(1.1, 1.02, .86, .01, 0, 0))], frio: ['Frio', junta(sat(.95), cor(.88, 1, 1.12, 0, 0, .02))],
    cinema: ['Cinema', junta(sat(.95), con(1.12), cor(1.1, .99, .86, -.03, .01, .06))], drama: ['Drama', junta(sat(.65), con(1.28, -.02))], pb: ['Preto e branco', junta(sat(0), con(1.12))],
    vintage: ['Vintage', junta(sat(.6), con(.9, .03), cor(1.08, 1, .82, .03, .01, .02))], sepia: ['Sépia', [.393, .769, .189, -.02, .349, .686, .168, -.02, .272, .534, .131, -.02]], desbotado: ['Desbotado', junta(sat(.78), con(.8, .06))], noite: ['Noite', junta(sat(.6), cor(.62, .75, 1.02, 0, 0, .04))],
  };
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const matriz = fx => { const f = FILTROS[fx.filtro]?.[1]; if (!f) return null; const k = fx.forca ?? 1; return f.map((v, i) => ID[i] + (v - ID[i]) * k); };
  // Começo de cada frase, no tempo do vídeo final: é onde entram zoom, tremida e flash.
  function batidas(words, c, R) {
    const o = []; let ant = null;
    for (const w of words) { if (!w.w || w.e <= c.start + .02 || w.s >= c.end - .02) continue; const t = Render.toOut(w.s, R); if ((!ant || /[.?!…]$/.test(ant.w) || w.s - ant.e > .6) && t > .4 && t - (o.at(-1) ?? -9) >= 1.5) o.push(+t.toFixed(3)); ant = w; }
    return o;
  }
  const FL = .22, usaCam = fx => !!(fx.zoom || fx.tremida);
  function camera(fx, t, T, B) { // zoom z e deslocamento (fração da largura e da altura)
    let z = fx.tremida ? 1.04 : 1, dx = 0, dy = 0; if (fx.zoom === 'lento') z *= 1 + .12 * Math.min(1, t / T); if (fx.zoom === 'frases') z *= 1 + .15 * (B.filter(b => t >= b - .001).length % 2);
    if (fx.tremida) { const b = B.findLast(b => t >= b - .001); if (b != null && t - b < .45) { const u = Math.max(0, t - b), a = Math.exp(-7 * u); dx = .014 * a * Math.sin(50 * u); dy = .009 * a * Math.cos(43 * u); } }
    return { z, dx, dy };
  }
  const camada = new Map();
  function sobrepor(fx, W, H) { // vinheta e linhas de fita viram uma imagem transparente única
    if (!fx.vinheta && !fx.vhs) return null; const k = [fx.vinheta, fx.vhs, W, H].join(); if (camada.has(k)) return camada.get(k);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    if (fx.vhs) { x.fillStyle = 'rgba(0,0,0,.17)'; for (let y = 0; y < H; y += 6) x.fillRect(0, y, W, 2); }
    if (fx.vinheta) { x.save(); x.scale(1, H / W); const g = x.createRadialGradient(W / 2, W / 2, W * .3, W / 2, W / 2, W * .74); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.6, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); x.fillStyle = g; x.fillRect(0, 0, W, W); x.restore(); }
    if (camada.size > 8) camada.clear(); camada.set(k, c); return c;
  }
  let tmp, tm2, ruido; const novoC = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const poeMatriz = (id, m) => document.querySelector('#' + id + ' feColorMatrix').setAttribute('values', [...m.slice(0, 3), 0, m[3], ...m.slice(4, 7), 0, m[7], ...m.slice(8, 11), 0, m[11], 0, 0, 0, 1, 0].map(v => v.toFixed(4)).join(' '));
  function pintar(cv, x, fx, t, T, B, W, H) { // aplica por cima do quadro já desenhado na prévia
    const m = matriz(fx), w = cv.width, h = cv.height; x.save(); x.setTransform(1, 0, 0, 1, 0, 0);
    if (!tmp || tmp.width !== w || tmp.height !== h) { tmp = novoC(w, h); tm2 = novoC(w, h); }
    if (m || usaCam(fx)) {
      tmp.getContext('2d').drawImage(cv, 0, 0); const { z, dx, dy } = camera(fx, t, T, B); if (m) { poeMatriz('fxCor', m); x.filter = 'url(#fxCor)'; }
      const sw = w / z, sh = h / z; x.drawImage(tmp, (w - sw) / 2 + dx * w, (h - sh) / 2 + dy * h, sw, sh, 0, 0, w, h); x.filter = 'none';
    }
    if (fx.vhs) { tm2.getContext('2d').drawImage(cv, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter'; const d = 7 * w / W; for (const [f, o] of [['fxR', -d], ['fxG', 0], ['fxB', d]]) { x.filter = `url(#${f})`; x.drawImage(tm2, o, 0); } x.filter = 'none'; x.globalCompositeOperation = 'source-over'; }
    if (fx.grao) { if (!ruido) { ruido = novoC(256, 256); const g = ruido.getContext('2d'), d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 22; } g.putImageData(d, 0, 0); } const f = Math.floor(t * 30), ox = f * 97 % 256, oy = f * 61 % 256; for (let a = -ox; a < w; a += 256) for (let b = -oy; b < h; b += 256) x.drawImage(ruido, a, b); }
    const s = sobrepor(fx, W, H); if (s) x.drawImage(s, 0, 0, w, h);
    if (fx.flash) { const b = B.findLast(b => t >= b - .001); if (b != null && t - b < FL) { x.globalAlpha = .8 * (1 - Math.max(0, t - b) / FL); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); } }
    x.restore();
  }
  const barraPos = (W, H) => ({ y: H - Math.round(H * .008), h: Math.round(H * .008) });
  function pintarBarra(x, fx, t, T, W, H) { if (!fx.barra) return; const b = barraPos(W, H); x.fillStyle = fx.barraCor; x.fillRect(0, b.y, W * Math.min(1, t / T), b.h); }
  function pacote(fx, T, B, W, H) { // o que o servidor precisa para repetir os efeitos no vídeo final
    const s = sobrepor(fx, W, H); return { matriz: matriz(fx), zoom: fx.zoom, tremida: !!fx.tremida, vhs: !!fx.vhs, grao: !!fx.grao, batidas: usaCam(fx) ? B : [], camada: s ? s.toDataURL('image/png').split(',')[1] : null };
  }
  return { PADRAO, FILTROS, matriz, batidas, pintar, pintarBarra, barraPos, pacote, FL, poeMatriz };
})();
