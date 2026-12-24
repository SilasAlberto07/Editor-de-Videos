// Música de fundo. A mesma curva de volume vale para a prévia e para o vídeo final (o servidor recebe os pontos prontos).
const Musica = (() => {
  const PADRAO = { id: '', vol: .5, baixa: true, ini: 0, fade: true }, FPS = 20;
  function curva(m, R, peaks) { // um ponto a cada 1/20 s do vídeo final
    const T = Render.total(R), n = Math.ceil(T * FPS) + 1, o = new Array(n), alto = m.vol * m.vol, som = [];
    for (let i = 0, k = 0, ini = 0; i < n; i++) { const t = i / FPS; while (k < R.length - 1 && t > ini + R[k][1] - R[k][0]) { ini += R[k][1] - R[k][0]; k++; } som.push(peaks[Math.floor((R[k][0] + t - ini) * FPS)] || 0); }
    const ref = [...som].sort((a, b) => a - b)[Math.floor(n * .9)] || 0, fala = som.map(v => ref > 3 && v > ref * .18); let g = null;
    for (let i = 0; i < n; i++) {
      let f = false; if (m.baixa) for (let k = Math.max(0, i - 12); k <= Math.min(n - 1, i + 4) && !f; k++) f = fala[k]; // desce um pouco antes da fala e segura 0,6 s depois
      const alvo = f ? .45 : 1; g = g == null ? alvo : g + (alvo - g) * (alvo < g ? .3 : .09);
      const t = i / FPS, ent = m.fade ? Math.min(1, t / Math.min(.6, T / 4)) : 1, sai = m.fade ? Math.min(1, Math.max(0, T - t) / Math.min(2, T / 3)) : 1; o[i] = +(alto * g * ent * sai).toFixed(4);
    }
    return o;
  }
  const em = (c, t) => { const x = Math.max(0, t * FPS), i = Math.floor(x); return i >= c.length - 1 ? c.at(-1) || 0 : c[i] + (c[i + 1] - c[i]) * (x - i); };
  return { PADRAO, curva, em };
})();
