const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const T = require('./tools'), C = require('./captions'), F = require('./fala');
const { ffmpeg, run } = T;

async function probe(file) {
  const e = await run(ffmpeg, ['-hide_banner', '-i', file]).catch(e => e);
  const t = e.tail || '';
  const d = t.match(/Duration: (\d+):(\d+):([\d.]+)/), v = t.match(/Stream.*Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})/), a = t.match(/Stream.*Audio: (\w+)/);
  if (!v || !d) throw new Error('Esse arquivo não parece ser um vídeo que eu consiga abrir.');
  return { duration: +d[1] * 3600 + +d[2] * 60 + +d[3], vcodec: v[1], width: +v[2], height: +v[3], acodec: a?.[1] || null, sd: /Video:[^\n]*(smpte170m|bt470bg)/.test(t) || (+v[3] < 720 && !/Video:[^\n]*bt709/.test(t)), pix10: /yuv4\d\dp1[02]/.test(t) };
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

// Acha os rostos dos trechos [{ id, s, e }] e devolve, para cada um, o caminho que o enquadramento segue.
async function rostos(proj, video, trechos, dir, job, onParte) {
  const f = path.join(dir, `rosto-${job.id}.json`); let done = false; job.stage = 'Procurando os rostos'; job.progress = 0;
  fs.writeFileSync(f, JSON.stringify({ video, ffmpeg, w: proj.width, h: proj.height, trechos }));
  try {
    await run(process.execPath, [T.desempacotado(path.join(__dirname, 'rosto-worker.mjs')), f], { job, env: { ELECTRON_RUN_AS_NODE: '1' }, onLine: l => { if (l[0] !== '@') return; const o = JSON.parse(l.slice(1)); if (o.p != null) job.progress = o.p; else if (o.done) done = true; else onParte(o); } });
  } catch (e) { if (job.cancelled) throw e; console.error(e.tail); throw new Error('Não consegui procurar os rostos neste vídeo.'); }
  finally { fs.rmSync(f, { force: true }); }
  if (!done) throw new Error('A procura dos rostos parou no meio.');
}

const num = (x, a, b) => { x = +x; if (!Number.isFinite(x)) throw new Error('valor inválido'); return Math.min(b, Math.max(a, x)); };
// c: { ranges:[[s,e]], W, H, mode, x, y, zoom, ass, volume }
// apoio: { file, duration, width, height, hasAudio } do segundo vídeo da tela dividida, ou null
// Música da pessoa: guarda só o som, com volume parecido com o das trilhas do programa.
async function musica(src, dst, job) {
  let nivel = null; job.stage = 'Medindo o volume';
  await run(ffmpeg, ['-hide_banner', '-i', src, '-map', '0:a:0', '-t', '1200', '-af', 'ebur128', '-f', 'null', '-'], { job, onLine: l => { const m = l.match(/^\s*I:\s+(-?[\d.]+) LUFS/); if (m) nivel = +m[1]; } });
  const g = nivel == null || nivel < -60 ? 0 : Math.min(20, Math.max(-20, -16 - nivel)); job.stage = 'Guardando a música'; let dur = 0;
  await run(ffmpeg, ['-hide_banner', '-y', '-i', src, '-map', '0:a:0', '-vn', '-t', '1200', '-af', `volume=${g.toFixed(2)}dB,alimiter=limit=0.95:level=0`, '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', '-map_metadata', '-1', '-movflags', '+faststart', dst], { job, onLine: l => { const s = secs(l); if (s != null) dur = s; } });
  if (!(dur > .5)) throw new Error('Essa música é curta demais.'); return dur;
}

async function exportar(proj, video, c, out, tmp, job, apoio, pastaFontes, trilha) {
  const W = num(c.W, 100, 3840) & ~1, H = num(c.H, 100, 3840) & ~1, w = proj.width, h = proj.height;
  const x = num(c.x, 0, 1), y = num(c.y, 0, 1), zoom = num(c.zoom, 0.3, 4);
  const R = c.ranges.map(([a, b]) => [num(a, 0, proj.duration), num(b, 0, proj.duration)]).filter(([a, b]) => b - a > 0.02);
  if (!R.length) throw new Error('Corte vazio.');
  const t0 = R[0][0], fim = R[R.length - 1][1], total = R.reduce((s, [a, b]) => s + b - a, 0), f = n => n.toFixed(4);
  const sel = R.map(([a, b]) => `gte(t,${f(a - t0)})*lt(t,${f(b - t0)})`).join('+');
  fs.mkdirSync(tmp, { recursive: true });
  const fonts = path.join(__dirname, '..', 'public', 'fonts');
  if (pastaFontes && fs.existsSync(pastaFontes)) for (const n of fs.readdirSync(pastaFontes)) if (/\.(ttf|otf)$/.test(n)) fs.copyFileSync(path.join(pastaFontes, n), path.join(tmp, 'u-' + n));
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
  // Seguir o rosto: o recorte anda no tempo. Onde não há rosto, usa a posição escolhida na mão (q.x, q.y).
  const segue = (q, pw, ph) => {
    const K = Math.max(pw / w, ph / h) * num(q?.zoom ?? 1, 1, 6), sw = Math.max(pw, Math.round(w * K / 2) * 2), sh = Math.max(ph, Math.round(h * K / 2) * 2);
    const eixo = (i, S, P, fixo, alto) => {
      const pos = v => Math.min(S - P, Math.max(0, v * S - P * alto)), parado = (S - P) * num(fixo ?? .5, 0, 1), t = [];
      for (const s of c.foco.slice(0, 2000)) {
        const a = num(s.s, 0, 1e6) - t0, b = num(s.e, 0, 1e6) - t0; if (b <= 0 || a >= fim - t0) continue;
        const pts = s.k ? s.k.slice(0, 5000).map(p => [num(p[0], 0, 1e6) - t0, pos(num(p[i], 0, 1))]) : [[a, parado], [b, parado]];
        for (let n = 0; n + 1 < pts.length; n++) { const [ta, va] = pts[n], [tb, vb] = pts[n + 1]; if (tb - ta < 0.002 || tb <= 0) continue; const ult = t.at(-1);
          if (va === vb && ult && ult.va === ult.vb && ult.vb === va && Math.abs(ult.tb - ta) < 0.002) ult.tb = tb; else t.push({ ta, tb, va, vb }); }
      }
      if (!t.length) return f(parado);
      t[0].ta = -1; t.at(-1).tb = 1e6; for (let n = 1; n < t.length; n++) t[n].ta = t[n - 1].tb = Math.max(t[n - 1].ta, t[n].ta);
      return t.map(({ ta, tb, va, vb }) => `gte(t+0.001,${f(ta)})*lt(t+0.001,${f(tb)})*` + (va === vb ? f(va) : `(${f(va)}+${f((vb - va) / (tb - ta))}*(t-${f(ta)}))`)).join('+');
    };
    return `scale=${sw}:${sh}:flags=bicubic,crop=${pw}:${ph}:x='${eixo(1, sw, pw, q?.x, .5)}':y='${eixo(2, sh, ph, q?.y, .42)}',setsar=1`;
  };
  const comFoco = Array.isArray(c.foco) && c.foco.length > 0, lado0 = W > H;
  const mp = c.split?.onde === 'a' ? 'b' : 'a', antes = !comFoco ? '' : c.mode === 'crop' ? segue(c, W, H) + ',' : c.mode === 'split' && g2 ? segue(c.split[mp], lado0 ? W / 2 : W, lado0 ? H : H / 2) + ',' : '';
  let g = `[0:v]fps=30,${antes}select='${sel}',setpts=N/(30*TB),fps=30,setsar=1`;
  if (antes && cover) g += '[v0]';
  else if (cover && fw >= W && fh >= H) {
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
      g = g2 + g + `${antes ? '' : ',' + parte(c.split[m], w, h)}[p${m}];[ex]${parte(c.split[o], apoio.width, apoio.height)}[p${o}];[pa][pb]${junta}`;
    } else g += `,split[a][b];[a]${parte(c.split?.a, w, h)}[pa];[b]${parte(c.split?.b, w, h)}[pb];[pa][pb]${junta}`;
    if (c.split.line) g += lado ? `,drawbox=x=${W / 2 - 4}:y=0:w=8:h=${H}:color=white:t=fill` : `,drawbox=x=0:y=${H / 2 - 4}:w=${W}:h=8:color=white:t=fill`;
    g += '[v0]';
  } else if (c.mode === 'blur') {
    const s = 4, bw = Math.round(W / s / 2) * 2, bh = Math.round(H / s / 2) * 2;
    g += `,split[a][b];[a]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},gblur=sigma=${f(W / s / 28)},colorchannelmixer=rr=0.8:gg=0.8:bb=0.8,scale=${W}:${H},setsar=1[bg];[b]scale=${fw}:${fh}:flags=lanczos[fg];[bg][fg]overlay=${px}:${py}[v0]`;
  } else {
    g += `,scale=${fw}:${fh}:flags=lanczos[fg];color=black:s=${W}x${H}:r=30[bg];[bg][fg]overlay=${px}:${py}:shortest=1[v0]`;
  }
  // Efeitos: zoom e tremida, cor, fita antiga, granulado e, por último, a imagem de vinheta.
  const fx = c.fx || {}, ef = [];
  if (fx.zoom || fx.tremida) {
    // T = segundos no vídeo final; ld(1) = segundos desde o começo da frase atual.
    const B = (fx.batidas || []).slice(0, 400).map(b => num(b, 0, 1e5)), T = 'on/30', degrau = q => B.map((b, i) => `gte(${T}+.001,${f(b)})*${q(b, i)}`).join('+');
    let z = fx.tremida ? '1.04' : '1', dx = '0', dy = '0', reg = '';
    if (fx.zoom === 'lento') z += `*(1+0.12*min(1,${T}/${f(total)}))`;
    if (fx.zoom === 'frases' && B.length) z += `*(1+0.15*(${degrau((b, i) => i % 2 ? '-1' : '1')}))`.replace(/\*1\+/g, '+').replace(/\+(gte\([^)]*\))\*-1/g, '-$1');
    if (fx.tremida && B.length) { reg = `0*st(1,max(0,${T}-(${degrau((b, i) => f(b - (B[i - 1] ?? 0)))})))+`; const s = (k, w, fn) => `lt(ld(1),0.45)*gte(${T}+.001,${f(B[0])})*${k}*exp(-7*ld(1))*${fn}(${w}*ld(1))`; dx = s(0.014, 50, 'sin'); dy = s(0.009, 43, 'cos'); }
    const x0 = `${reg}W*(0.5-0.5/(${z})+${dx})`, x1 = `${reg}W*(0.5+0.5/(${z})+${dx})`, y0 = `${reg}H*(0.5-0.5/(${z})+${dy})`, y1 = `${reg}H*(0.5+0.5/(${z})+${dy})`;
    ef.push(`perspective=x0='${x0}':y0='${y0}':x1='${x1}':y1='${y0}':x2='${x0}':y2='${y1}':x3='${x1}':y3='${y1}':interpolation=cubic:sense=source:eval=frame`);
  }
  if (Array.isArray(fx.matriz)) {
    const m = fx.matriz.map(v => num(v, -5, 5)); if (m.length !== 12) throw new Error('filtro inválido');
    const l = ['LUT_3D_SIZE 2']; for (const b of [0, 1]) for (const g1 of [0, 1]) for (const r of [0, 1]) l.push([0, 4, 8].map(i => (m[i] * r + m[i + 1] * g1 + m[i + 2] * b + m[i + 3]).toFixed(6)).join(' '));
    fs.writeFileSync(path.join(tmp, 'cor.cube'), l.join('\n') + '\n'); ef.push('lut3d=file=cor.cube');
  }
  if (fx.vhs) ef.push('rgbashift=rh=-7:bh=7:edge=smear');
  if (fx.vhs || Array.isArray(fx.matriz)) { // vai para RGB e volta com a mesma tabela de cor do vídeo original
    const M = (await probe(video)).sd ? 'bt601' : 'bt709', i = ef.findIndex(x => /^(lut3d|rgba)/.test(x)); ef.splice(i, 0, `scale=in_color_matrix=${M}`, 'format=gbrp'); ef.push(`scale=out_color_matrix=${M}`);
  }
  if (ef.length) ef.push('format=yuv420p'); if (fx.grao) ef.push('noise=alls=20:allf=t+u');
  let fim0 = '[v0]'; if (ef.length) { g += `;[v0]${ef.join(',')}[v1]`; fim0 = '[v1]'; }
  if (typeof fx.camada === 'string') { fs.writeFileSync(path.join(tmp, 'camada.png'), Buffer.from(fx.camada, 'base64')); g += `;${fim0}[${1 + extra.filter(x => x === '-i').length}:v]overlay=0:0[v2]`; extra.push('-i', path.join(tmp, 'camada.png')); fim0 = '[v2]'; }
  g += `;${fim0}ass=legenda.ass:fontsdir=.,format=yuv420p[v]`;
  if (proj.hasAudio) g += `;[0:a]aresample=48000:async=1:first_pts=0,asetnsamples=n=240:p=0,aselect='${sel}',asetpts=N/SR/TB${c.volume ? ',loudnorm=I=-14:TP=-1.5:LRA=11' : ''},aresample=48000[a1]`;
  const sons = proj.hasAudio ? ['[a1]'] : []; if (a2) { g += a2; sons.push('[a2]'); }
  if (trilha) { // música em repetição x curva de volume (20 pontos por segundo) que a tela calculou
    const P = c.musica.ganho.slice(0, 20 * 7200).map(v => num(v, 0, 1)), K = 50, b = new Float32Array(Math.ceil(total * 20 * K) + K), n = 1 + extra.filter(x => x === '-i').length, est = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo', ini = num(c.musica.ini || 0, 0, 1200) % trilha.duration;
    if (!P.length) throw new Error('volume da música inválido');
    for (let i = 0; i < b.length; i++) { const q = i / K, j = Math.min(P.length - 1, Math.floor(q)); b[i] = P[j] + ((P[j + 1] ?? P[j]) - P[j]) * (q - Math.floor(q)); }
    fs.writeFileSync(path.join(tmp, 'volume.raw'), Buffer.from(b.buffer)); extra.push('-stream_loop', '-1', '-i', trilha.file, '-f', 'f32le', '-ar', String(20 * K), '-ac', '1', '-i', 'volume.raw');
    g += `;[${n}:a]asetpts=N/SR/TB,atrim=start=${f(ini)}:duration=${f(total)},asetpts=PTS-STARTPTS,${est}[m0];[${n + 1}:a]${est},atrim=duration=${f(total)}[m1];[m0][m1]amultiply[mus]`; sons.push('[mus]');
  }
  if (sons.length > 1) g += `;${sons.join('')}amix=inputs=${sons.length}:duration=${proj.hasAudio ? 'first' : 'longest'}:normalize=0,alimiter=limit=0.89:level=0[am]`;
  const saidaA = sons.length > 1 ? '[am]' : sons[0] || null;
  const parcial = out.replace(/\.mp4$/, '.parcial.mp4');
  job.stage = 'Criando o vídeo'; job.progress = 0;
  fs.writeFileSync(path.join(tmp, 'filtros.txt'), g); // em arquivo: o Windows limita o tamanho do comando
  try {
    await run(ffmpeg, ['-hide_banner', '-y', '-ss', f(t0), '-t', f(fim - t0), '-i', video, ...extra, '-filter_complex_script', 'filtros.txt', '-map', '[v]',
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
module.exports = { probe, normalizar, peaks, baixar, transcrever, traduzir, rostos, musica, exportar, thumb, licenca };
