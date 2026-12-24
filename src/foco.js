// Transforma os rostos achados quadro a quadro num caminho de câmera: para onde o recorte olha em cada instante.
// amostras: [{ t, rostos: [{ x, y, w, h, boca }] }] com valores de 0 a 1 em relação à imagem; cortes: tempos das trocas de câmera.
const MIN_BOCA = 0.35; // abaixo disso, considera que a boca está parada
const mediana = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

function trilhas(am) { // liga o mesmo rosto de uma amostra para a outra
  const T = [];
  for (const { t, rostos } of am) {
    const livres = new Set(T.filter(k => t - k.p.at(-1).t < 1.2));
    for (const r of [...rostos].sort((a, b) => b.w - a.w)) {
      let m = null, d = 1e9;
      for (const k of livres) { const u = k.p.at(-1), e = Math.hypot(u.x - r.x, u.y - r.y) / Math.max(u.w, r.w); if (e < 1.1 && e < d && Math.max(u.w, r.w) < 1.9 * Math.min(u.w, r.w)) { m = k; d = e; } }
      if (m) { livres.delete(m); m.p.push({ t, ...r }); } else T.push({ p: [{ t, ...r }] });
    }
  }
  return T;
}
const em = (k, t) => { let m = null, d = 0.61; for (const p of k.p) { const e = Math.abs(p.t - t); if (e < d) { d = e; m = p; } } return m; };

function cena(am, s, e) { // uma tomada, sem troca de câmera
  const n = am.length; if (!n) return { s, e, k: null };
  let T = trilhas(am).filter(k => k.p.length >= Math.max(1, Math.min(n, n * 0.3)));
  if (!T.length) return { s, e, k: null };
  const maior = Math.max(...T.map(k => mediana(k.p.map(p => p.w)))); T = T.filter(k => mediana(k.p.map(p => p.w)) > maior * 0.45); // ignora rostos ao fundo
  // Quem fala: compara o movimento da boca em janelas de 1,6 s; só troca de pessoa se a diferença for clara.
  const fala = (k, t) => { const v = k.p.filter(p => Math.abs(p.t - t) <= 0.8 && p.boca != null).map(p => p.boca); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
  const nota = k => mediana(k.p.map(p => p.w)) / maior + k.p.length / n;
  let atual = T.reduce((a, b) => nota(b) > nota(a) ? b : a), desde = s, cand = null, candDesde = 0;
  if (T.length > 1) { const ini = T.map(k => [k, Math.max(fala(k, s + 0.8), fala(k, s + 1.6))]).sort((a, b) => b[1] - a[1]); if (ini[0][1] > MIN_BOCA && ini[0][1] > 1.6 * ini[1][1]) atual = ini[0][0]; }
  const alvo = [];
  for (const { t } of am) {
    if (T.length > 1) {
      const o = T.filter(k => k !== atual && em(k, t)).map(k => [k, fala(k, t)]).sort((a, b) => b[1] - a[1])[0];
      if (o && (!em(atual, t) || (o[1] > MIN_BOCA && o[1] > 1.7 * fala(atual, t)))) {
        if (cand !== o[0]) { cand = o[0]; candDesde = t; }
        if (!em(atual, t) || (t - candDesde >= 0.6 && t - desde >= 2)) { const t0 = Math.max(desde, candDesde - 0.4); for (const a of alvo) if (a.t >= t0) a.k = cand; atual = cand; desde = t; cand = null; }
      } else cand = null;
    }
    alvo.push({ t, k: atual });
  }
  // Câmera: fica parada enquanto o rosto se mexe pouco e desliza suave quando ele sai do lugar.
  const K = []; let cam = null, ant = null;
  for (let i = 0; i < alvo.length; i++) {
    const { t, k } = alvo[i], jan = k.p.filter(p => Math.abs(p.t - t) <= 0.7), p = jan.length ? { x: mediana(jan.map(p => p.x)), y: mediana(jan.map(p => p.y)), w: mediana(jan.map(p => p.w)) } : null;
    if (k !== ant) { const q = p || k.p[0]; if (cam) K.push([t - 0.001, cam.x, cam.y]); cam = { x: q.x, y: q.y }; K.push([K.length ? t : s, cam.x, cam.y]); ant = k; continue; }
    if (!p) continue;
    const zona = Math.max(0.025, p.w * 0.45);
    if (Math.abs(p.x - cam.x) > zona || Math.abs(p.y - cam.y) > zona * 1.6) {
      const fim = Math.min(e, t + 0.6), f = k.p.filter(q => q.t >= t && q.t <= t + 0.8), alv = f.length ? { x: mediana(f.map(q => q.x)), y: mediana(f.map(q => q.y)) } : p;
      K.push([t, cam.x, cam.y], [fim, alv.x, alv.y]); cam = alv; while (i + 1 < alvo.length && alvo[i + 1].t < fim && alvo[i + 1].k === k) i++;
    }
  }
  K.push([e, cam.x, cam.y]);
  // Junta deslizes seguidos num só movimento, sem paradinhas no meio.
  for (let i = K.length - 3; i > 0; i--) if (K[i][1] === K[i + 1][1] && K[i][2] === K[i + 1][2] && K[i + 1][0] - K[i][0] < 0.35 && K[i - 1][1] !== K[i][1] && K[i + 2][1] !== K[i][1] && K[i][0] - K[i - 1][0] > 0.05 && K[i + 2][0] - K[i + 1][0] > 0.05) K.splice(i, 2, [(K[i][0] + K[i + 1][0]) / 2, K[i][1], K[i][2]]);
  return { s, e, k: K.map(([t, x, y]) => [+Math.min(e, Math.max(s, t)).toFixed(3), +x.toFixed(4), +y.toFixed(4)]) };
}
function caminho(amostras, cortes, s, e) {
  const L = [s, ...cortes.filter(c => c > s + 0.1 && c < e - 0.1), e], out = [];
  for (let i = 0; i + 1 < L.length; i++) out.push(cena(amostras.filter(a => a.t >= L[i] - 0.001 && a.t < L[i + 1] - 0.001), L[i], L[i + 1]));
  return out.map(x => ({ s: +x.s.toFixed(3), e: +x.e.toFixed(3), k: x.k }));
}
module.exports = { caminho };
