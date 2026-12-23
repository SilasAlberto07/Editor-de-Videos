// Processo separado: transcreve o áudio no próprio computador com o Whisper (gratuito).
// argv: arquivo f32le 16 kHz mono, idioma, modelo, pasta de cache
import fs from 'node:fs';
import { pipeline, env } from '@huggingface/transformers';
const [, , file, lang, model, cache] = process.argv;
const say = o => process.stdout.write('@' + JSON.stringify(o) + '\n');
env.cacheDir = cache;
const SR = 16000;
const files = {};
const asr = await pipeline('automatic-speech-recognition', model, {
  dtype: 'q8', device: 'cpu',
  progress_callback: p => {
    if (p.status !== 'progress' || !p.total) return;
    files[p.file] = [p.loaded, p.total];
    const v = Object.values(files);
    say({ dl: v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0) });
  },
});
const total = Math.floor(fs.statSync(file).size / 4), fd = fs.openSync(file, 'r');
const ler = (a, n) => { const f = new Float32Array(n); const k = fs.readSync(fd, f, 0, n * 4, a * 4); return f.subarray(0, k >> 2); };
let pos = 0;
while (pos < total) {
  let bloco = ler(pos, Math.min(28 * SR, total - pos));
  if (pos + bloco.length < total) { // corta no ponto mais silencioso para não partir palavras
    let best = bloco.length, min = Infinity;
    for (let i = 18 * SR; i + 3200 <= bloco.length; i += 1600) {
      let e = 0; for (let j = i; j < i + 3200; j++) e += bloco[j] * bloco[j];
      if (e < min) { min = e; best = i + 1600; }
    }
    bloco = bloco.slice(0, best);
  }
  let pico = 0; for (const x of bloco) { const a = Math.abs(x); if (a > pico) pico = a; }
  if (pico > 0.01) {
    const r = await asr(bloco, { language: lang, task: 'transcribe', return_timestamps: 'word' });
    const o = pos / SR, fim = o + bloco.length / SR;
    say({ words: (r.chunks || []).map(c => ({
      w: c.text.trim(), s: +(o + c.timestamp[0]).toFixed(3), e: +Math.min(fim, o + (c.timestamp[1] ?? c.timestamp[0] + 0.4)).toFixed(3),
    })).filter(c => c.w) });
  }
  pos += bloco.length;
  say({ p: pos / total });
}
say({ done: true });
process.exit(0);
