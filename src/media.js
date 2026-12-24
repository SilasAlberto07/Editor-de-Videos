const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const T = require('./tools'), C = require('./captions'), F = require('./fala');
const { ffmpeg, run } = T;

async function probe(file) {
  const e = await run(ffmpeg, ['-hide_banner', '-i', file]).catch(e => e);
  const t = e.tail || '';
  const d = t.match(/Duration: (\d+):(\d+):([\d.]+)/), v = t.match(/Stream.*Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})/), a = t.match(/Stream.*Audio: (\w+)/);
  if (!v || !d) throw new Error('Esse arquivo não parece ser um vídeo que eu consiga abrir.');
  return { duration: +d[1] * 3600 + +d[2] * 60 + +d[3], vcodec: v[1], width: +v[2], height: +v[3], acodec: a?.[1] || null, pix10: /yuv4\d\dp1[02]/.test(t) };
}
const secs = l => { const m = l.match(/time=(\d+):(\d+):([\d.]+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };

// Deixa o vídeo num MP4 que o editor consegue mostrar. Só reconverte quando precisa.
async function normalizar(src, dst, job) {
  const i = await probe(src);
  const vok = ['h264', 'av1', 'vp9'].includes(i.vcodec) && !(i.vcodec === 'h264' && i.pix10);
  const aok = !i.acodec || ['aac', 'mp3', 'opus'].includes(i.acodec);
  job.stage = vok ? 'Preparando o vídeo' : 'Convertendo o vídeo (formato não aceito pelo editor)';
  await run(ffmpeg, ['-hide_banner', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
    ...(vok ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-vf', "scale='min(1920,iw)':-2"]),
    ...(aok ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-movflags', '+faststart', dst],
  { job, onLine: l => { const s = secs(l); if (s != null) job.progress = s / i.duration; } });
  return probe(dst);
}

// Volume do áudio, 20 medidas por segundo — usado na onda da linha do tempo e na busca de cortes.
function peaks(file, out, job) {
  return new Promise((ok, fail) => {
    const c = spawn(ffmpeg, ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    job.child = c;
    const N = 400, res = []; let n = 0, max = 0, resto = null;
    c.stdout.on('data', d => {
      if (resto) { d = Buffer.concat([resto, d]); resto = null; }
      if (d.length & 1) { resto = d.subarray(d.length - 1); d = d.subarray(0, d.length - 1); }
      for (let i = 0; i < d.length; i += 2) {
        const a = Math.abs(d.readInt16LE(i)); if (a > max) max = a;
        if (++n === N) { res.push(Math.min(255, max >> 7)); n = 0; max = 0; }
      }
    });
    c.on('error', fail);
    c.on('close', () => { job.child = null; if (job.cancelled) return fail(new Error('cancelado')); fs.writeFileSync(out, JSON.stringify(res)); ok(); });
  });
}

function traduzErro(e) {
  const t = e.tail || '';
  const l = (t.match(/ERROR: ([^\n]+)/g) || []).pop() || e.message;
  if (/not a bot|Sign in to confirm/i.test(t)) return 'O YouTube pediu confirmação de login e bloqueou o download. Tente de novo mais tarde ou abra o arquivo do vídeo.';
  if (/Private video|members-only|login required|log in/i.test(t)) return 'Esse vídeo é privado ou exige login. Só dá para usar vídeos públicos ou um arquivo seu.';
  if (/Unsupported URL|not a valid URL/i.test(t)) return 'Não encontrei um vídeo nesse link. Confira se copiou o endereço do vídeo.';
  if (/Unable to download|getaddrinfo|resolve|timed out/i.test(t)) return 'Não consegui acessar esse link. Confira a internet e o endereço.';
  return l.replace(/^ERROR:\s*/, '').slice(0, 300);
}

async function baixar(url, dir, toolsDir, lang, job) {
  const bin = await T.ytdlp(toolsDir, job), dn = T.deno();
  const base = ['--no-playlist', '--no-warnings', '--ffmpeg-location', ffmpeg, ...(dn ? ['--js-runtimes', 'deno:' + dn] : [])];
  job.stage = 'Baixando o vídeo'; job.progress = 0;
  try {
    await run(bin, [...base, '--newline', '--progress-template', 'download:@P %(progress.downloaded_bytes)s %(progress.total_bytes,progress.total_bytes_estimate)s',
      '-S', 'res:1080,vcodec:h264,acodec:aac', '--merge-output-format', 'mp4/mkv', '--write-info-json', '-o', path.join(dir, 'original.%(ext)s'), '--', url],
    { job, env: { PYTHONIOENCODING: 'utf-8' }, onLine: l => { const m = l.match(/^@P (\d+) ([\d.]+)/); if (m) job.progress = m[1] / m[2]; } });
  } catch (e) { if (job.cancelled) throw e; throw new Error(traduzErro(e)); }
  const infoF = path.join(dir, 'original.info.json');
  const info = fs.existsSync(infoF) ? JSON.parse(fs.readFileSync(infoF, 'utf8')) : {};
  const file = fs.readdirSync(dir).find(f => /^original\.(?!info\.json|.*part)/.test(f));
  if (!file) throw new Error('O download terminou sem nenhum arquivo de vídeo.');

  // Legenda pronta do site: já vem com o tempo de cada palavra e evita transcrever.
  let words = null;
  const autos = Object.keys(info.automatic_captions || {}), manual = Object.keys(info.subtitles || {});
  const doIdioma = k => k === lang || k.startsWith(lang + '-');
  const k = autos.find(x => x === lang + '-orig') || autos.find(x => x.endsWith('-orig') && doIdioma(x));
  const m = manual.find(doIdioma);
  if (k || m) {
    job.stage = 'Pegando a legenda do vídeo';
    try {
      await run(bin, [...base, '--load-info-json', infoF, '--skip-download', k ? '--write-auto-subs' : '--write-subs', '--sub-langs', k || m, '--sub-format', 'json3/vtt/srt', '-o', path.join(dir, 'legenda.%(ext)s')], { job });
      const f = fs.readdirSync(dir).find(f => f.startsWith('legenda.'));
      if (f) words = C.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    } catch (e) { if (job.cancelled) throw e; }
  }
  return { file: path.join(dir, file), title: info.title, words: words?.length ? words : null, uploader: info.uploader || info.channel, licenca: info.license || null, canal: info.channel_url || info.uploader_url || null };
}

// Só pergunta a licença do vídeo ao site, sem baixar nada.
async function licenca(url, toolsDir) {
  const job = {}, bin = await T.ytdlp(toolsDir, job), dn = T.deno(); let r = null;
  await run(bin, ['--no-playlist', '--no-warnings', ...(dn ? ['--js-runtimes', 'deno:' + dn] : []), '--skip-download', '--print', '@L %(license)s', '--', url], { job, env: { PYTHONIOENCODING: 'utf-8' }, onLine: l => { if (l.startsWith('@L ')) r = l.slice(3).trim(); } });
  return !r || r === 'NA' ? null : r;
}
const FALA = {
  rapida: { model: 'onnx-community/whisper-base_timestamped', dtype: 'q8' },
  precisa: { model: 'onnx-community/whisper-small_timestamped', dtype: 'q8' },
  maxima: { model: 'onnx-community/whisper-large-v3-turbo_timestamped', dtype: 'q4' },
};
async function ia(cfg, dir, cache, job, nome, fazendo, onMsg) {
  const f = path.join(dir, `ia-${job.id}.json`); let done = false;
  fs.writeFileSync(f, JSON.stringify({ ...cfg, cache }));
  job.stage = `Preparando o ${nome}`; job.progress = null;
  try {
    await run(process.execPath, [T.desempacotado(path.join(__dirname, 'ia-worker.mjs')), f], {
      job, env: { ELECTRON_RUN_AS_NODE: '1' }, onLine: l => {
        if (l[0] !== '@') return;
        const o = JSON.parse(l.slice(1));
        if (o.dl != null) { job.stage = `Baixando o ${nome} (só na primeira vez)`; job.progress = o.dl; }
        else if (o.p != null) { job.stage = fazendo; job.progress = o.p; }
        else if (o.done) done = true; else onMsg(o);
      } });
  } catch (e) {
    if (job.cancelled) throw e;
    console.error(e.tail);
    const t = e.tail || '';
    throw new Error(/fetch failed|ENOTFOUND|ECONN|network|Forbidden|Unauthorized/i.test(t) ? `Não consegui baixar o ${nome}. Confira a internet e tente de novo.`
      : /bad_alloc|allocate|out of memory/i.test(t) ? 'Faltou memória no computador. Feche outros programas ou use uma qualidade menor.' : `O ${nome} falhou. Tente de novo ou use outra qualidade.`);
  } finally { fs.rmSync(f, { force: true }); }
  if (!done) throw new Error(`O ${nome} parou no meio.`);
}
// Ouve o vídeo e escreve a fala. ranges: trechos [começo, fim]; onParte recebe cada trecho pronto.
async function transcrever(video, dir, { lang, quality, ranges, duration }, cache, job, onParte) {
  const files = [];
  try {
    job.stage = 'Separando o áudio'; job.progress = null;
    for (const [i, [s, e]] of ranges.entries()) {
      const a = Math.max(0, s - 1.5), b = Math.min(duration, e + 1.5), p = path.join(dir, `audio-${job.id}-${i}.f32`); files.push({ path: p, offset: a });
      await run(ffmpeg, ['-v', 'error', '-y', '-ss', a.toFixed(3), '-t', (b - a).toFixed(3), '-i', video, '-map', '0:a:0', '-af', 'highpass=f=70', '-ac', '1', '-ar', '16000', '-f', 'f32le', p], { job });
    }
    await ia({ task: 'transcrever', lang, files, ...(FALA[quality] || FALA.precisa) }, dir, cache, job, 'transcritor', 'Ouvindo e escrevendo a fala', o => {
      const [s, e] = ranges[o.i];
      onParte({ s, e, words: C.arrumar(o.words).filter(w => { const m = (w.s + w.e) / 2; return m >= s && m <= e; }) });
    });
  } finally { for (const f of files) fs.rmSync(f.path, { force: true }); }
}
// itens: [{ clipId, words }]. Devolve as mesmas listas traduzidas, no ritmo da fala.
async function traduzir(itens, from, to, dir, cache, job) {
  const fr = itens.flatMap((it, k) => F.frasear(it.words).map(ws => ({ k, ws }))), res = itens.map(() => []);
  if (!fr.length) return res;
  const tx = [];
  await ia({ task: 'traduzir', from, to, textos: fr.map(f => f.ws.map(w => w.w).join(' ')), model: 'Xenova/m2m100_418M', dtype: 'q8' }, dir, cache, job, 'tradutor', 'Traduzindo a legenda', o => { tx[o.i] = o.t; });
  fr.forEach((f, i) => res[f.k].push(...F.encaixar(tx[i] || '', f.ws)));
  return res;
}

const num = (x, a, b) => { x = +x; if (!Number.isFinite(x)) throw new Error('valor inválido'); return Math.min(b, Math.max(a, x)); };
// c: { ranges:[[s,e]], W, H, mode, x, y, zoom, ass, volume }
// apoio: { file, duration, width, height, hasAudio } do segundo vídeo da tela dividida, ou null
async function exportar(proj, video, c, out, tmp, job, apoio) {
  const W = num(c.W, 100, 3840) & ~1, H = num(c.H, 100, 3840) & ~1, w = proj.width, h = proj.height;
  const x = num(c.x, 0, 1), y = num(c.y, 0, 1), zoom = num(c.zoom, 0.3, 4);
  const R = c.ranges.map(([a, b]) => [num(a, 0, proj.duration), num(b, 0, proj.duration)]).filter(([a, b]) => b - a > 0.02);
  if (!R.length) throw new Error('Corte vazio.');
  const t0 = R[0][0], fim = R[R.length - 1][1], total = R.reduce((s, [a, b]) => s + b - a, 0), f = n => n.toFixed(4);
  const sel = R.map(([a, b]) => `gte(t,${f(a - t0)})*lt(t,${f(b - t0)})`).join('+');
  fs.mkdirSync(tmp, { recursive: true });
  const fonts = path.join(__dirname, '..', 'public', 'fonts');
  for (const n of fs.readdirSync(fonts)) fs.writeFileSync(path.join(tmp, n), fs.readFileSync(path.join(fonts, n)));
  fs.writeFileSync(path.join(tmp, 'legenda.ass'), String(c.ass));

  // Segundo vídeo: começa no ponto escolhido e recomeça do início se for mais curto que o corte.
  const extra = []; let g2 = '', a2 = '';
  if (c.mode === 'split' && c.split?.fonte === 'outro') {
    if (!apoio) throw new Error('O segundo vídeo não foi encontrado. Escolha outro na aba Quadro.');
    const ini = Math.min(num(c.split.ini || 0, 0, 1e6), Math.max(0, apoio.duration - 0.5)), volta = apoio.duration - ini < total, vol = apoio.hasAudio ? num(c.split.vol || 0, 0, 1) : 0;
    extra.push('-ss', f(ini), ...(volta ? [] : ['-t', f(total + 0.5)]), '-i', apoio.file);
    if (volta) extra.push('-stream_loop', '-1', '-t', f(total), '-i', apoio.file);
    const v = n => `[${n}:v]fps=30,setpts=PTS-STARTPTS,setsar=1`, a = n => `[${n}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS`;
    g2 = volta ? `${v(1)}[e1];${v(2)}[e2];[e1][e2]concat=n=2:v=1:a=0,trim=duration=${f(total)}[ex];` : `${v(1)}[ex];`;
    if (vol) a2 = (volta ? `;${a(1)}[f1];${a(2)}[f2];[f1][f2]concat=n=2:v=0:a=1` : `;${a(1)}`) + `,atrim=duration=${f(total)},volume=${f(vol)}[a2]`;
  }
  const cover = c.mode === 'crop';
  const k = (cover ? Math.max(W / w, H / h) : Math.min(W / w, H / h)) * zoom;
  const fw = Math.round(w * k / 2) * 2, fh = Math.round(h * k / 2) * 2, px = Math.round((W - fw) * x), py = Math.round((H - fh) * y);
  let g = `[0:v]fps=30,select='${sel}',setpts=N/(30*TB),fps=30,setsar=1`;
  if (cover && fw >= W && fh >= H) {
    const cw = Math.min(w, W / k), ch = Math.min(h, H / k);
    g += `,crop=${f(cw)}:${f(ch)}:${f((w - cw) * x)}:${f((h - ch) * y)},scale=${W}:${H}:flags=lanczos,setsar=1[v0]`;
  } else if (c.mode === 'split') {
    // Tela dividida: recorta duas partes (do mesmo vídeo ou de dois vídeos) e junta (em cima/embaixo; no 16:9, lado a lado).
    const lado = W > H, pw = lado ? W / 2 : W, ph = lado ? H : H / 2;
    const parte = (q, w, h) => {
      const qx = num(q?.x, 0, 1), qy = num(q?.y, 0, 1), K = Math.max(pw / w, ph / h) * num(q?.zoom, 1, 6), cw = Math.min(w, pw / K), ch = Math.min(h, ph / K);
      return `crop=${f(cw)}:${f(ch)}:${f((w - cw) * qx)}:${f((h - ch) * qy)},scale=${pw}:${ph}:flags=lanczos,setsar=1`;
    };
    const junta = lado ? 'hstack' : 'vstack';
    if (g2) {
      const o = c.split.onde === 'a' ? 'a' : 'b', m = o === 'a' ? 'b' : 'a';
      g = g2 + g + `,${parte(c.split[m], w, h)}[p${m}];[ex]${parte(c.split[o], apoio.width, apoio.height)}[p${o}];[pa][pb]${junta}`;
    } else g += `,split[a][b];[a]${parte(c.split?.a, w, h)}[pa];[b]${parte(c.split?.b, w, h)}[pb];[pa][pb]${junta}`;
    if (c.split.line) g += lado ? `,drawbox=x=${W / 2 - 4}:y=0:w=8:h=${H}:color=white:t=fill` : `,drawbox=x=0:y=${H / 2 - 4}:w=${W}:h=8:color=white:t=fill`;
    g += '[v0]';
  } else if (c.mode === 'blur') {
    const s = 4, bw = Math.round(W / s / 2) * 2, bh = Math.round(H / s / 2) * 2;
    g += `,split[a][b];[a]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=${f(W / s / 28)},colorchannelmixer=rr=0.8:gg=0.8:bb=0.8,scale=${W}:${H},setsar=1[bg];[b]scale=${fw}:${fh}:flags=lanczos[fg];[bg][fg]overlay=${px}:${py}[v0]`;
  } else {
    g += `,scale=${fw}:${fh}:flags=lanczos[fg];color=black:s=${W}x${H}:r=30[bg];[bg][fg]overlay=${px}:${py}:shortest=1[v0]`;
  }
  g += `;[v0]ass=legenda.ass:fontsdir=.,format=yuv420p[v]`;
  if (proj.hasAudio) g += `;[0:a]aresample=48000:async=1:first_pts=0,asetnsamples=n=240:p=0,aselect='${sel}',asetpts=N/SR/TB${c.volume ? ',loudnorm=I=-14:TP=-1.5:LRA=11' : ''},aresample=48000[a1]`;
  if (a2) g += a2 + (proj.hasAudio ? ';[a1][a2]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89:level=0[am]' : '');
  const saidaA = a2 ? (proj.hasAudio ? '[am]' : '[a2]') : proj.hasAudio ? '[a1]' : null;
  const parcial = out.replace(/\.mp4$/, '.parcial.mp4');
  job.stage = 'Criando o vídeo'; job.progress = 0;
  try {
    await run(ffmpeg, ['-hide_banner', '-y', '-ss', f(t0), '-t', f(fim - t0), '-i', video, ...extra, '-filter_complex', g, '-map', '[v]',
      ...(saidaA ? ['-map', saidaA, '-c:a', 'aac', '-b:a', '160k'] : []),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-r', '30', '-t', f(total), '-movflags', '+faststart', parcial],
    { job, cwd: tmp, onLine: l => { const s = secs(l); if (s != null) job.progress = Math.min(1, s / total); } });
    fs.renameSync(parcial, out);
  } catch (e) {
    fs.rmSync(parcial, { force: true });
    if (!job.cancelled) console.error(e.tail);
    throw job.cancelled ? e : new Error('Não consegui criar o vídeo: ' + (e.tail || e.message).trim().split('\n').pop().slice(0, 200));
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
}
const thumb = (v, out, t, job) => run(ffmpeg, ['-v', 'error', '-y', '-ss', String(t), '-i', v, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', out], { job });
module.exports = { probe, normalizar, peaks, baixar, transcrever, traduzir, exportar, thumb, licenca };
