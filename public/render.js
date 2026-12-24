// Desenha legenda, título e @ — a mesma conta serve para a prévia (canvas) e para o vídeo final (ASS).
const Render = (() => {
  // asc/desc: medidas da fonte usadas pelo gerador de legendas; cap: altura das maiúsculas.
  const FONTS = {
    montserrat: { css: 'TsMontserrat', ass: 'Montserrat Black', b: 0, asc: 1.109, desc: .453, cap: .7, file: 'Montserrat_900Black.ttf' },
    anton: { css: 'TsAnton', ass: 'Anton', b: 0, asc: 2876 / 2048, desc: 674 / 2048, cap: 1760 / 2048, file: 'Anton_400Regular.ttf' },
    poppins: { css: 'TsPoppins', ass: 'Poppins', b: 1, asc: 1.135, desc: .627, cap: .705, file: 'Poppins_700Bold.ttf' },
    bebas: { css: 'TsBebas', ass: 'Bebas Neue', b: 0, asc: .95, desc: .35, cap: .7, file: 'BebasNeue_400Regular.ttf' },
    archivoblack: { css: 'Ts_archivoblack', ass: 'Archivo Black', b: 0, asc: 1.035, desc: 0.312, cap: 0.688, file: 'ArchivoBlack_400Regular.ttf' },
    rubik: { css: 'Ts_rubik', ass: 'Rubik Black', b: 0, asc: 1.066, desc: 0.466, cap: 0.7, file: 'Rubik_900Black.ttf' },
    kanit: { css: 'Ts_kanit', ass: 'Kanit ExtraBold', b: 0, asc: 1.18, desc: 0.4, cap: 0.644, file: 'Kanit_800ExtraBold.ttf' },
    barlow: { css: 'Ts_barlow', ass: 'Barlow Condensed ExtraBold', b: 0, asc: 1.075, desc: 0.274, cap: 0.7, file: 'BarlowCondensed_800ExtraBold.ttf' },
    oswald: { css: 'Ts_oswald', ass: 'Oswald', b: 1, asc: 1.325, desc: 0.377, cap: 0.81, file: 'Oswald_700Bold.ttf' },
    russo: { css: 'Ts_russo', ass: 'Russo One', b: 0, asc: 0.926, desc: 0.279, cap: 0.7, file: 'RussoOne_400Regular.ttf' },
    righteous: { css: 'Ts_righteous', ass: 'Righteous', b: 0, asc: 0.9849, desc: 0.2568, cap: 0.7, file: 'Righteous_400Regular.ttf' },
    titan: { css: 'Ts_titan', ass: 'Titan One', b: 0, asc: 0.97, desc: 0.175, cap: 0.71, file: 'TitanOne_400Regular.ttf' },
    luckiest: { css: 'Ts_luckiest', ass: 'Luckiest Guy', b: 0, asc: 0.9795, desc: 0.2461, cap: 0.695, file: 'LuckiestGuy_400Regular.ttf' },
    bangers: { css: 'Ts_bangers', ass: 'Bangers', b: 0, asc: 1.401, desc: 0.356, cap: 0.721, file: 'Bangers_400Regular.ttf' },
    fredoka: { css: 'Ts_fredoka', ass: 'Fredoka', b: 1, asc: 0.999, desc: 0.252, cap: 0.7, file: 'Fredoka_700Bold.ttf' },
    marker: { css: 'Ts_marker', ass: 'Permanent Marker', b: 0, asc: 1.1094, desc: 0.3174, cap: 0.74, file: 'PermanentMarker_400Regular.ttf' },
    caveat: { css: 'Ts_caveat', ass: 'Caveat', b: 1, asc: 0.974, desc: 0.315, cap: 0.61, file: 'Caveat_700Bold.ttf' },
    pacifico: { css: 'Ts_pacifico', ass: 'Pacifico', b: 0, asc: 1.478, desc: 0.457, cap: 0.84, file: 'Pacifico_400Regular.ttf' },
    lobster: { css: 'Ts_lobster', ass: 'Lobster', b: 0, asc: 1.0, desc: 0.49, cap: 0.748, file: 'Lobster_400Regular.ttf' },
    playfair: { css: 'Ts_playfair', ass: 'Playfair Display Black', b: 0, asc: 1.159, desc: 0.251, cap: 0.708, file: 'PlayfairDisplay_900Black.ttf' },
  };
  const STYLES = {
    destaque: { nome: 'Destaque', font: 'montserrat', size: 78, max: 4, upper: true, color: '#ffffff', hi: '#ffd21f', out: 9, kind: 'color' },
    caixa: { nome: 'Caixa', font: 'montserrat', size: 72, max: 4, upper: true, color: '#ffffff', hi: '#e8362b', out: 8, kind: 'box' },
    impacto: { nome: 'Impacto', font: 'anton', size: 108, max: 3, upper: true, color: '#ffffff', hi: '#35e06f', out: 10, kind: 'grow' },
    palavra: { nome: 'Uma palavra', font: 'anton', size: 140, max: 1, upper: true, color: '#ffffff', hi: '#ffffff', out: 11, kind: 'color' },
    limpa: { nome: 'Limpa', font: 'poppins', size: 56, max: 7, upper: false, color: '#ffffff', hi: '#ffffff', out: 0, kind: 'back' },
    revela: { nome: 'Revela', font: 'bebas', size: 112, max: 5, upper: true, color: '#ffffff', hi: '#ffc933', out: 8, kind: 'reveal' },
  };
  const FMT = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
  const mc = document.createElement('canvas').getContext('2d');
  const ready = Promise.all(Object.values(FONTS).map(carregaFonte));
  // Também usada para as fontes que a pessoa adiciona do computador.
  async function carregaFonte(f) { const x = new FontFace(f.css, `url(${f.url || 'fonts/' + f.file})`); await x.load(); document.fonts.add(x); }
  const wid = (t, f, px) => { mc.font = `${px}px ${FONTS[f].css}`; return mc.measureText(t).width; };

  // Trechos que ficam no vídeo. Com "tirar pausas", remove silêncios entre palavras.
  function ranges(c, words) {
    if (!c.cutSilence) return [[c.start, c.end]];
    const ws = words.filter(w => w.e > c.start && w.s < c.end), R = []; let a = c.start;
    if (!ws.length) return [[c.start, c.end]];
    const gap = (s, e) => { if (e - s > 0.55) { if (s + .14 > a) R.push([a, s + .14]); a = e - .12; } };
    if (ws[0].s > c.start) gap(c.start - .14, ws[0].s);
    for (let i = 0; i + 1 < ws.length; i++) gap(ws[i].e, ws[i + 1].s);
    const u = ws[ws.length - 1]; R.push([a, c.end - u.e > 0.55 ? u.e + .3 : c.end]);
    return R.filter(([s, e]) => e - s > .03);
  }
  const total = R => R.reduce((s, [a, b]) => s + b - a, 0);
  function toOut(t, R) { let o = 0; for (const [a, b] of R) { if (t < a) return o; if (t <= b) return o + t - a; o += b - a; } return o; }

  // Junta as palavras em blocos curtos, respeitando pausas e pontuação. Tempos já no vídeo final.
  function groups(c, words, R) {
    const st = c.cap, out = []; let g = null;
    for (const w of words) {
      if (!w.w || w.e <= c.start + .02 || w.s >= c.end - .02) continue;
      const s = toOut(w.s, R), e = Math.max(s + .04, toOut(w.e, R));
      const chars = g ? g.w.reduce((a, x) => a + x.t.length + 1, 0) + w.w.length : 0;
      if (!g || g.w.length >= st.max || s - g.w[g.w.length - 1].e > .5 || g.fim || chars > 34) out.push(g = { w: [] });
      g.w.push({ t: st.upper ? w.w.toLocaleUpperCase('pt') : w.w, s, e }); g.fim = /[.?!…]$/.test(w.w);
    }
    const T = total(R);
    out.forEach((g, i) => { const n = out[i + 1]; g.s = g.w[0].s; const e = g.w[g.w.length - 1].e; g.e = Math.min(T, n && n.w[0].s - e < .45 ? n.w[0].s : e + .25); });
    return out;
  }
  function wrap(items, f, px, maxW, sp) {
    const rows = [[]]; let x = 0;
    for (const it of items) { it.wd = wid(it.t, f, px); if (x && x + sp + it.wd > maxW) { rows.push([]); x = 0; } rows[rows.length - 1].push(it); x += (x ? sp : 0) + it.wd; }
    return rows;
  }
  function capPrims(g, act, c, W, H) {
    const st = c.cap, S = STYLES[st.style], f = FONTS[st.font] ? st.font : S.font, u = Math.min(W, H) / 1080, maxW = W * .86; let px = st.size * u;
    const big = Math.max(...g.w.map(w => wid(w.t, f, px))); if (big > maxW) px *= maxW / big;
    const sp = wid(' ', f, px) + (S.out ? px * .05 : 0) + (S.kind === 'box' ? px * .1 : S.kind === 'grow' ? px * .14 : 0), rows = wrap(g.w.map((w, i) => ({ t: w.t, i })), f, px, maxW, sp);
    const lh = px * (FONTS[f].cap + (S.kind === 'back' ? .72 : .5)), P = []; let y = Math.max(lh / 2 + 8, Math.min(H - lh * rows.length + lh / 2 - 8, st.y * H - lh * (rows.length - 1) / 2));
    for (const r of rows) {
      const tw = r.reduce((a, i) => a + i.wd, 0) + sp * (r.length - 1); let x = (W - tw) / 2;
      if (S.kind === 'back') P.push({ k: 'r', x: x - px * .4, y: y - lh / 2 - .5, w: tw + px * .8, h: lh + 1, r: px * .22, c: '#000000', a: .66 });
      for (const i of r) {
        const on = i.i === act, cx = x + i.wd / 2;
        if (S.kind === 'box' && on) P.push({ k: 'r', x: x - px * .15, y: y - px * .52, w: i.wd + px * .3, h: px * 1.04, r: px * .16, c: st.hi, a: 1 });
        if (S.kind !== 'reveal' || i.i <= act) P.push({ k: 't', on, x: cx, y, t: i.t, f, px: S.kind === 'grow' && on ? px * 1.12 : px, c: on && S.kind !== 'box' ? st.hi : st.color, o: S.kind === 'box' && on ? 0 : S.out * px / S.size, oc: '#000000' });
        x += i.wd + sp;
      }
      y += lh;
    }
    // caixas primeiro, para nunca cobrirem uma palavra vizinha
    return P.sort((a, b) => (a.k === 'r' ? 0 : 1) - (b.k === 'r' ? 0 : 1));
  }
  function hookPrims(c, W, H) {
    const h = c.hook, u = Math.min(W, H) / 1080, f = 'poppins', px = h.size * u, P = [], rows = [];
    for (const l of h.text.split('\n')) if (l.trim()) rows.push(...wrap(l.trim().split(/\s+/).map(t => ({ t })), f, px, W * .82, wid(' ', f, px)).map(r => r.map(i => i.t).join(' ')));
    const lh = px * 1.42; let y = Math.max(lh / 2 + 8, h.y * H - lh * (rows.length - 1) / 2);
    const box = h.style === 'box', T = [];
    for (const t of rows) { const w = wid(t, f, px); if (box) P.push({ k: 'r', x: W / 2 - w / 2 - px * .42, y: y - lh / 2 - .5, w: w + px * .84, h: lh + 1, r: px * .2, c: '#ffffff', a: 1 }); T.push({ k: 't', x: W / 2, y, t, f, px, c: box ? '#0c0c0c' : '#ffffff', o: box ? 0 : px * .12, oc: '#000000' }); y += lh; }
    return P.concat(T);
  }
  const handlePrims = (c, W, H) => { const u = Math.min(W, H) / 1080; return [{ k: 't', x: W / 2, y: H * .82, t: c.handle.trim(), f: 'poppins', px: 34 * u, c: '#ffffff', a: .55, o: 2 * u, oc: '#000000' }]; };
  const actIdx = (g, t) => { let a = 0; for (let i = 0; i < g.w.length; i++) if (t >= g.w[i].s - .001) a = i; return a; };

  // Animações da legenda. n: '' (nenhuma), pop, sobe, surge (na entrada do bloco) ou pulo (na palavra falada).
  // prim recebe { op, z, dy } na prévia; no vídeo final viram marcações do gerador de legendas.
  const A = { pop: .14, sobe: .16, surge: .18, pulo: .12 };
  function quadroAnim(p, n, dt, primeiro) {
    if (n === 'pulo') return p.on && dt < A.pulo ? { op: 1, z: 1.25 - .25 * dt / A.pulo, dy: 0 } : null;
    if (!n || !primeiro || dt >= A[n]) return null; const u = Math.max(0, dt / A[n]), op = Math.min(1, dt / (n === 'surge' ? .18 : .08));
    return { op, z: n === 'pop' && p.k === 't' ? .6 + .4 * u : 1, dy: n === 'sobe' && p.k === 't' ? p.px * .5 * (1 - u) : 0 };
  }
  function marcaAnim(p, n, primeiro) {
    if (n === 'pulo') return p.on ? '\\fscx125\\fscy125\\t(0,120,\\fscx100\\fscy100)' : ''; if (!n || !primeiro) return '';
    return `\\fad(${n === 'surge' ? 180 : 80},0)` + (n === 'pop' && p.k === 't' ? '\\fscx60\\fscy60\\t(0,140,\\fscx100\\fscy100)' : '');
  }
  function paint(x, P, an) {
    for (const p0 of P) {
      const q = an && quadroAnim(p0, an.n, an.dt, an.primeiro), p = q ? { ...p0, y: p0.y + q.dy, a: (p0.a ?? 1) * q.op, px: p0.k === 't' ? p0.px * q.z : 0 } : p0;
      x.globalAlpha = p.a ?? 1;
      if (p.k === 'r') { x.fillStyle = p.c; x.beginPath(); x.roundRect(p.x, p.y, p.w, p.h, p.r); x.fill(); }
      else { const F = FONTS[p.f], b = p.y + F.cap * p.px / 2; x.font = `${p.px}px ${F.css}`; x.textAlign = 'center'; x.lineJoin = 'round'; if (p.o) { x.strokeStyle = p.oc; x.lineWidth = p.o * 2; x.strokeText(p.t, p.x, b); } x.fillStyle = p.c; x.fillText(p.t, p.x, b); }
    }
    x.globalAlpha = 1;
  }
  function place(c, vw, vh, W, H, cobre = c.mode === 'crop') { const k = (cobre ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh)) * c.zoom, w = vw * k, h = vh * k; return { x: (W - w) * c.x, y: (H - h) * c.y, w, h }; }
  const sm = document.createElement('canvas');
  // Tela dividida: uma parte em cima da outra; no 16:9, uma ao lado da outra.
  const LINHA = 8;
  const partes = (W, H) => W > H ? { a: [0, 0, W / 2, H], b: [W / 2, 0, W / 2, H] } : { a: [0, 0, W, H / 2], b: [0, H / 2, W, H / 2] };
  // Seguir o rosto: onde o recorte deve olhar no instante t (tempo do vídeo original). Sem rosto, devolve o próprio q.
  function foco(q, segs, t, vw, vh, W, H) {
    const s = segs && (segs.find(s => t >= s.s - .001 && t < s.e - .001) || (t < segs[0].s ? segs[0] : segs.at(-1))); if (!s?.k) return q;
    let i = 0; while (i + 2 < s.k.length && t >= s.k[i + 1][0]) i++; const [a, b] = [s.k[i], s.k[i + 1] || s.k[i]], r = b[0] - a[0] > .001 ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    const p = place(q, vw, vh, W, H, true), eixo = (v, S, P, alto, f) => S - P < 1 ? f : Math.min(1, Math.max(0, (v * S - P * alto) / (S - P)));
    return { ...q, x: eixo(a[1] + (b[1] - a[1]) * r, p.w, W, .5, q.x), y: eixo(a[2] + (b[2] - a[2]) * r, p.h, H, .42, q.y) };
  }
  function frame(x, vid, vw, vh, c, W, H, v2, segs, t) { // v2: segundo vídeo da tela dividida
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); if (!vid) return;
    if (c.mode === 'split') {
      for (const [k, [X, Y, w, h]] of Object.entries(partes(W, H))) {
        const outro = c.split.fonte === 'outro' && k === (c.split.onde || 'b'), v = outro ? v2 : vid;
        if (!v || (outro && v.readyState < 2)) { x.fillStyle = '#17242a'; x.fillRect(X, Y, w, h); x.fillStyle = '#9db2b9'; x.font = '44px Archivo'; x.textAlign = 'center'; x.fillText(v ? 'Carregando…' : 'Escolha o outro vídeo', X + w / 2, Y + h / 2 + 90); continue; }
        const p = outro ? place(c.split[k], v.videoWidth, v.videoHeight, w, h, true) : place(foco(c.split[k], c.split.fonte === 'outro' ? segs : null, t, vw, vh, w, h), vw, vh, w, h, true); x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.drawImage(v, X + p.x, Y + p.y, p.w, p.h); x.restore(); }
      if (c.split.line) { x.fillStyle = '#fff'; W > H ? x.fillRect(W / 2 - LINHA / 2, 0, LINHA, H) : x.fillRect(0, H / 2 - LINHA / 2, W, LINHA); }
      return;
    }
    if (c.mode === 'blur') {
      sm.width = W / 8; sm.height = H / 8; const s = sm.getContext('2d'), k = Math.max(sm.width / vw, sm.height / vh);
      s.filter = `blur(${W / 8 / 28}px) brightness(.8)`; s.drawImage(vid, (sm.width - vw * k) / 2, (sm.height - vh * k) / 2, vw * k, vh * k); x.imageSmoothingEnabled = true; x.drawImage(sm, 0, 0, W, H);
    }
    const p = place(c.mode === 'crop' ? foco(c, segs, t, vw, vh, W, H) : c, vw, vh, W, H, c.mode === 'crop'); x.drawImage(vid, p.x, p.y, p.w, p.h);
  }
  function overlay(x, c, G, t, W, H) {
    if (c.fx) Efeitos.pintarBarra(x, c.fx, t, overlay.T || 1, W, H);
    if (c.handle.trim()) paint(x, handlePrims(c, W, H));
    if (c.cap.on) { const g = G.find(g => t >= g.s && t < g.e); if (g) { const a = actIdx(g, t); paint(x, capPrims(g, a, c, W, H), { n: c.cap.anim, primeiro: !a, dt: t - (a ? g.w[a].s : g.s) }); } }
    if (c.hook.on && c.hook.text.trim() && (!c.hook.secs || t < c.hook.secs)) paint(x, hookPrims(c, W, H));
  }

  const tc = s => { const n = Math.max(0, Math.round(s * 100)); return `${Math.floor(n / 360000)}:${String(Math.floor(n / 6000) % 60).padStart(2, 0)}:${String(Math.floor(n / 100) % 60).padStart(2, 0)}.${String(n % 100).padStart(2, 0)}`; };
  const col = h => `&H${h.slice(5, 7)}${h.slice(3, 5)}${h.slice(1, 3)}&`, al = a => `&H${Math.round((1 - a) * 255).toString(16).padStart(2, '0')}&`, r1 = n => n.toFixed(1);
  function assPrim(p, n, primeiro) {
    const an = marcaAnim(p, n, primeiro);
    if (p.k === 'r') {
      const { x, y, w, h } = p, r = Math.min(p.r, w / 2, h / 2), k = r * .45, X = x + w, Y = y + h, q = (...a) => a.map(r1).join(' ');
      return `{\\an7\\pos(0,0)${an}\\bord0\\shad0\\1c${col(p.c)}\\1a${al(p.a)}\\p1}m ${q(x + r, y)} l ${q(X - r, y)} b ${q(X - k, y, X, y + k, X, y + r)} l ${q(X, Y - r)} b ${q(X, Y - k, X - k, Y, X - r, Y)} l ${q(x + r, Y)} b ${q(x + k, Y, x, Y - k, x, Y - r)} l ${q(x, y + r)} b ${q(x, y + k, x + k, y, x + r, y)}`;
    }
    const F = FONTS[p.f], fs = p.px * (F.asc + F.desc), y = p.y + F.cap * p.px / 2 - p.px * F.asc + fs / 2;
    const t = p.t.replace(/\\/g, '\\\u2060').replace(/[{}]/g, m => m === '{' ? '(' : ')').replace(/\n/g, ' ');
    const pos = n === 'sobe' && primeiro ? `\\move(${r1(p.x)},${r1(y + p.px * .5)},${r1(p.x)},${r1(y)},0,160)` : `\\pos(${r1(p.x)},${r1(y)})`;
    return `{\\an5${pos}${an}\\fn${F.ass}\\fs${fs.toFixed(2)}\\b${F.b}\\1c${col(p.c)}\\3c${col(p.oc)}\\alpha${al(p.a ?? 1)}\\bord${r1(p.o)}\\shad0}${t}`;
  }
  function ass(c, words, R) {
    const [W, H] = FMT[c.format], T = total(R), L = [], ev = (l, s, e, P, n, pri) => { if (Math.round(e * 100) > Math.round(s * 100)) P.forEach((p, i) => L.push(`Dialogue: ${l + (p.k === 'r' ? 0 : 1)},${tc(s)},${tc(e)},D,,0,0,0,,${assPrim(p, n, pri)}`)); };
    const cheio = (l, s, e, m, d) => L.push(`Dialogue: ${l},${tc(s)},${tc(e)},D,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0${m}\\p1}${d}`), fx = c.fx || {};
    if (fx.flash) for (const b of Efeitos.batidas(words, c, R)) cheio(0, b, Math.min(T, b + Efeitos.FL), `\\1c&HFFFFFF&\\1a&H33&\\fad(0,${Efeitos.FL * 1000})`, `m 0 0 l ${W} 0 l ${W} ${H} l 0 ${H}`);
    if (fx.barra) { const { y, h } = Efeitos.barraPos(W, H); cheio(1, 0, T, `\\1c${col(fx.barraCor)}\\clip(0,${y},1,${y + h})\\t(0,${Math.round(T * 1000)},\\clip(0,${y},${W},${y + h}))`, `m 0 ${y} l ${W} ${y} l ${W} ${y + h} l 0 ${y + h}`); }
    if (c.handle.trim()) ev(0, 0, T, handlePrims(c, W, H));
    if (c.cap.on) for (const g of groups(c, words, R)) g.w.forEach((w, i) => ev(2, i ? w.s : g.s, Math.min(g.e, i + 1 < g.w.length ? g.w[i + 1].s : g.e), capPrims(g, i, c, W, H), c.cap.anim, !i));
    if (c.hook.on && c.hook.text.trim()) ev(4, 0, c.hook.secs ? Math.min(T, c.hook.secs) : T, hookPrims(c, W, H));
    return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 2\nScaledBorderAndShadow: yes\nYCbCr Matrix: TV.709\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: D,Poppins,60,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${L.join('\n')}\n`;
  }
  return { STYLES, FONTS, carregaFonte, FMT, ready, ranges, total, toOut, groups, frame, overlay, place, partes, ass, capPrims, paint };
})();
