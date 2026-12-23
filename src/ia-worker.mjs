// Processo separado que roda os modelos de IA neste computador, sem custo.
// argv[2]: arquivo JSON com a tarefa. Responde uma linha "@{json}" por vez.
import fs from 'node:fs';
import { pipeline, env } from '@huggingface/transformers';
import { limparFala } from './fala.js';
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const say = o => process.stdout.write('@' + JSON.stringify(o) + '\n');
env.cacheDir = cfg.cache;
const files = {};
const carregar = task => pipeline(task, cfg.model, {
  dtype: cfg.dtype, device: 'cpu',
  progress_callback: p => {
    if (p.status !== 'progress' || !p.total) return;
    files[p.file] = [p.loaded, p.total];
    const v = Object.values(files);
    say({ dl: v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0) });
  },
});

async function transcrever() {
  const SR = 16000, asr = await carregar('automatic-speech-recognition');
  const tam = cfg.files.map(f => Math.floor(fs.statSync(f.path).size / 4)), tudo = tam.reduce((a, b) => a + b, 0) || 1;
  let feito = 0; say({ p: 0 });
  for (const [i, arq] of cfg.files.entries()) {
    const total = tam[i], fd = fs.openSync(arq.path, 'r'), words = [];
    const ler = (a, n) => { const f = new Float32Array(n); const k = fs.readSync(fd, f, 0, n * 4, a * 4); return f.slice(0, k >> 2); };
    let pos = 0;
    while (pos < total) {
      let bloco = ler(pos, Math.min(28 * SR, total - pos));
      if (!bloco.length) break;
      if (pos + bloco.length < total) { // corta no ponto mais silencioso para não partir palavras
        let best = bloco.length, min = Infinity;
        for (let a = 18 * SR; a + 3200 <= bloco.length; a += 1600) {
          let e = 0; for (let j = a; j < a + 3200; j++) e += bloco[j] * bloco[j];
          if (e < min) { min = e; best = a + 1600; }
        }
        bloco = bloco.slice(0, best);
      }
      const n = bloco.length;
      let pico = 0; for (const x of bloco) { const a = Math.abs(x); if (a > pico) pico = a; }
      if (pico > 0.01) {
        if (pico < 0.7) { const g = 0.9 / pico; for (let j = 0; j < n; j++) bloco[j] *= g; } // fala baixa: aumenta antes de ouvir
        const r = await asr(bloco, { language: cfg.lang, task: 'transcribe', return_timestamps: 'word' });
        const o = arq.offset + pos / SR, fim = o + n / SR;
        words.push(...limparFala((r.chunks || []).filter(c => c.timestamp?.[0] != null).map(c => ({
          w: c.text.trim(), s: +(o + c.timestamp[0]).toFixed(3), e: +Math.min(fim, o + (c.timestamp[1] ?? c.timestamp[0] + 0.4)).toFixed(3),
        })).filter(c => c.w)));
      }
      pos += n; feito += n; say({ p: feito / tudo });
    }
    fs.closeSync(fd); say({ i, words });
  }
}
async function traduzir() {
  const tr = await carregar('translation'); say({ p: 0 });
  for (const [i, t] of cfg.textos.entries()) {
    const r = await tr(t, { src_lang: cfg.from, tgt_lang: cfg.to, num_beams: 1, max_new_tokens: 200 });
    say({ i, t: r[0].translation_text }); say({ p: (i + 1) / cfg.textos.length });
  }
}
await (cfg.task === 'traduzir' ? traduzir() : transcrever());
say({ done: true });
process.exit(0);
