// Processo separado: acha os rostos de um trecho do vídeo neste computador (modelo YuNet, licença BSD).
// argv[2]: JSON { video, ffmpeg, w, h, trechos: [{ id, s, e }] }. Responde linhas "@{json}".
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import ort from 'onnxruntime-node'; import foco from './foco.js';
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), say = o => process.stdout.write('@' + JSON.stringify(o) + '\n');
const FPS = 30, CADA = 6, k = Math.min(640 / cfg.w, 640 / cfg.h, 1), W = Math.max(2, Math.round(cfg.w * k / 2) * 2), H = Math.max(2, Math.round(cfg.h * k / 2) * 2), N = W * H * 3;
const PW = Math.ceil(W / 32) * 32, PH = Math.ceil(H / 32) * 32; // o modelo pede múltiplos de 32
const ses = await ort.InferenceSession.create(fileURLToPath(new URL('./modelos/rosto.onnx', import.meta.url)), { logSeverityLevel: 3 });
const inp = new Float32Array(3 * PW * PH);

async function rostos(q) {
  for (let c = 0; c < 3; c++) for (let y = 0; y < H; y++) for (let x = 0, o = c * PW * PH + y * PW, i = y * W * 3 + c; x < W; x++, i += 3) inp[o + x] = q[i]; // bgr
  const r = await ses.run({ [ses.inputNames[0]]: new ort.Tensor('float32', inp, [1, 3, PH, PW]) }), out = [];
  for (const s of [8, 16, 32]) {
    const cls = r['cls_' + s].data, obj = r['obj_' + s].data, bb = r['bbox_' + s].data, kp = r['kps_' + s].data, cols = PW / s;
    for (let i = 0; i < cls.length; i++) {
      const n = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i]))); if (n < 0.7) continue;
      const c = i % cols, l = Math.floor(i / cols), cx = (c + bb[i * 4]) * s, cy = (l + bb[i * 4 + 1]) * s, w = Math.exp(bb[i * 4 + 2]) * s, h = Math.exp(bb[i * 4 + 3]) * s;
      const p = j => [(c + kp[i * 10 + j * 2]) * s, (l + kp[i * 10 + j * 2 + 1]) * s];
      out.push({ n, cx, cy, w, h, o1: p(0), o2: p(1), b1: p(3), b2: p(4) });
    }
  }
  out.sort((a, b) => b.n - a.n); const ok = [];
  for (const a of out) if (a.h > H * 0.04 && ok.every(b => { const iw = Math.min(a.cx + a.w / 2, b.cx + b.w / 2) - Math.max(a.cx - a.w / 2, b.cx - b.w / 2), ih = Math.min(a.cy + a.h / 2, b.cy + b.h / 2) - Math.max(a.cy - a.h / 2, b.cy - b.h / 2), I = Math.max(0, iw) * Math.max(0, ih); return I / (a.w * a.h + b.w * b.h - I) < 0.35; })) ok.push(a);
  return ok.slice(0, 8);
}
const dif = (p, q, cx, cy, w, h) => { // mudança média numa área, entre dois quadros
  const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(W, Math.round(cx + w / 2)), y0 = Math.max(0, Math.round(cy - h / 2)), y1 = Math.min(H, Math.round(cy + h / 2)); let s = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 3 + 1; s += Math.abs(p[i] - q[i]); n++; } return n ? s / n : 0;
};
const mini = q => { const m = new Float32Array(32 * 18 * 3); for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) { let a = 0, b = 0, c = 0, n = 0; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) { const i = (Math.floor((y + (v + .5) / 4) * H / 18) * W + Math.floor((x + (u + .5) / 4) * W / 32)) * 3; a += q[i]; b += q[i + 1]; c += q[i + 2]; n++; } m.set([a / n, b / n, c / n], (y * 32 + x) * 3); } return m; };

const total = cfg.trechos.reduce((a, t) => a + t.e - t.s, 0); let feito = 0; say({ p: 0 });
for (const tr of cfg.trechos) {
  const am = [], cortes = [], difs = []; let n = 0, ant = null, pend = null, forca = false;
  const c = spawn(cfg.ffmpeg, ['-v', 'error', '-ss', String(tr.s), '-t', String(tr.e - tr.s), '-i', cfg.video, '-map', '0:v:0', '-vf', `fps=${FPS},scale=${W}:${H}:flags=area`, '-pix_fmt', 'bgr24', '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  process.on('exit', () => c.kill());
  const quadro = async q => {
    const t = tr.s + n / FPS, m = mini(q);
    if (ant) { // troca de câmera: a imagem inteira muda de uma vez, bem mais do que vinha mudando
      let d = 0; for (let i = 0; i < m.length; i++) d += Math.abs(m[i] - ant[i]); d /= m.length;
      const base = difs.length ? difs.reduce((a, b) => a + b, 0) / difs.length : 0; if (d > 12 && d > base * 3.5 + 4) { cortes.push(t); forca = true; difs.length = 0; pend = null; } else { difs.push(d); if (difs.length > 15) difs.shift(); }
    }
    ant = m;
    if (pend && n - pend.n === 2) { for (const { f, r } of pend.l) { const bx = (f.b1[0] + f.b2[0]) / 2, by = (f.b1[1] + f.b2[1]) / 2, ox = (f.o1[0] + f.o2[0]) / 2, oy = (f.o1[1] + f.o2[1]) / 2; r.boca = +Math.max(0, dif(pend.q, q, bx, by + f.h * .04, f.w * .5, f.h * .26) - 0.8 * dif(pend.q, q, ox, oy - f.h * .08, f.w * .6, f.h * .26)).toFixed(2); } pend = null; }
    if (n % CADA === 0 || forca) {
      const l = (await rostos(q)).map(f => ({ f, r: { x: f.cx / W, y: f.cy / H, w: f.w / W, h: f.h / H, boca: null } }));
      am.push({ t, rostos: l.map(x => x.r) }); pend = l.length > 1 ? { n, q: Buffer.from(q), l } : null; forca = false;
      if (am.length % 10 === 0) say({ p: (feito + t - tr.s) / total });
    }
    n++;
  };
  let partes = [], tam = 0;
  for await (const d of c.stdout) { partes.push(d); tam += d.length; if (tam < N) continue; let b = Buffer.concat(partes), i = 0; for (; i + N <= b.length; i += N) await quadro(b.subarray(i, i + N)); b = b.subarray(i); partes = [b]; tam = b.length; }
  feito += tr.e - tr.s; say({ id: tr.id, s: tr.s, e: tr.e, segs: foco.caminho(am, cortes, tr.s, tr.e), ...(cfg.debug && { am, cortes }) }); say({ p: feito / total });
}
say({ done: true }); process.exit(0);
