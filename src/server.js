// Servidor que só atende este computador (127.0.0.1). A tela conversa com ele.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const { pipeline } = require('stream/promises');
// No Windows é preciso encerrar também os processos filhos do programa.
const matar = c => { if (!c) return; if (process.platform === 'win32') spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); else c.kill(); };
const M = require('./media'), C = require('./captions'), IA = require('./assunto');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.json': 'application/json' };

function start({ dataDir, exportDir: padrao, escolherPasta, atualizacao, cofre = { guardar: t => t, abrir: t => t }, port = 0 }) {
  const PROJ = path.join(dataDir, 'projetos'), TOOLS = path.join(dataDir, 'ferramentas'), MODELS = path.join(dataDir, 'modelos');
  fs.mkdirSync(PROJ, { recursive: true });
  // Vídeos para a segunda parte da tela dividida: ficam numa lista que serve para todos os projetos.
  const APOIO = path.join(dataDir, 'apoio'); fs.mkdirSync(APOIO, { recursive: true });
  const adir = id => { if (!/^[a-f0-9]{12}$/.test(id)) throw new Error('vídeo inválido'); return path.join(APOIO, id); };
  const apoio = id => { try { return { ...JSON.parse(fs.readFileSync(path.join(adir(id), 'info.json'), 'utf8')), file: path.join(adir(id), 'video.mp4') }; } catch { return null; } };
  // Pasta de exportação escolhida pelo usuário: fica gravada em config.json.
  const CFG = path.join(dataDir, 'config.json');
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch {}
  let exportDir = cfg.exportDir || padrao;
  const gravavel = d => { const t = path.join(d, '.teste-' + crypto.randomBytes(4).toString('hex')); try { fs.writeFileSync(t, ''); fs.rmSync(t); return true; } catch { return false; } };
  const pasta = () => ({ exportDir, escolhida: !!cfg.exportDir, podeEscolher: !!escolherPasta, ia: !!chaveIA() });
  const chaveIA = () => { try { return cfg.chaveIA ? cofre.abrir(cfg.chaveIA) : ''; } catch { return ''; } };
  const gravarCfg = n => { fs.writeFileSync(CFG + '.tmp', JSON.stringify(n)); fs.renameSync(CFG + '.tmp', CFG); cfg = n; };
  const jobs = new Map(); let fila = Promise.resolve(), filaIA = Promise.resolve();
  // Um modelo de IA por vez, para não travar o computador.
  const naVezIA = (j, fn) => { const r = filaIA.then(() => { if (j.cancelled) throw new Error('cancelado'); return fn(); }); filaIA = r.catch(() => {}); return r; };
  const juntar = (words, { s, e, words: n }) => [...words.filter(w => { const m = (w.s + w.e) / 2; return m < s || m > e; }), ...n].sort((a, b) => a.s - b.s);
  const pdir = id => { if (!/^[a-f0-9]{12}$/.test(id)) throw new Error('projeto inválido'); return path.join(PROJ, id); };
  const load = id => JSON.parse(fs.readFileSync(path.join(pdir(id), 'project.json'), 'utf8'));
  const save = p => { const f = path.join(pdir(p.id), 'project.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(p)); fs.renameSync(f + '.tmp', f); };
  const limpo = s => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70).replace(/[. ]+$/, '') || 'corte';

  function job(type, extra, fn) {
    const j = { id: crypto.randomBytes(5).toString('hex'), type, status: 'rodando', stage: 'Na fila', progress: null, ...extra };
    jobs.set(j.id, j);
    j.promise = fn(j).then(() => { j.status = 'pronto'; j.progress = 1; }, e => {
      j.status = j.cancelled ? 'cancelado' : 'erro'; j.error = j.cancelled ? '' : e.message;
      if (!j.cancelled) console.error(e);
    }).finally(() => setTimeout(() => jobs.delete(j.id), 6e5).unref());
    return j;
  }
  const vis = ({ promise, child, partes, ...j }) => ({ ...j, partes: partes?.length || 0 });

  async function importar(j, { url, lang, quality, nome, arquivo }) {
    const id = j.projectId, dir = pdir(id); let ok = false;
    try {
      let src = arquivo, title = nome?.replace(/\.[^.]+$/, ''), words = null, uploader, licenca = null, canal = null;
      if (url) ({ file: src, title, words, uploader, licenca, canal } = await M.baixar(url, dir, TOOLS, lang, j));
      j.title = title; j.progress = null;
      const video = path.join(dir, 'video.mp4'), i = await M.normalizar(src, video, j);
      fs.rmSync(src, { force: true });
      for (const f of fs.readdirSync(dir)) if (/^(original|legenda)\./.test(f)) fs.rmSync(path.join(dir, f), { force: true });
      j.stage = 'Lendo o áudio'; j.progress = null;
      if (i.acodec) await M.peaks(video, path.join(dir, 'peaks.json'), j);
      await M.thumb(video, path.join(dir, 'thumb.jpg'), Math.min(i.duration * 0.2, 60), j).catch(() => {});
      const p = { id, title: title || 'Vídeo sem nome', url: url || null, uploader: uploader || null, licenca, canal, created: Date.now(), duration: i.duration, width: i.width, height: i.height, hasAudio: !!i.acodec, lang, quality, words: words || [], clips: [], captionSource: words ? 'site' : null, heard: [] };
      save(p); ok = true;
      if (!words && i.acodec) {
        // Se a transcrição falhar, o vídeo continua aberto e dá para cortar sem legenda.
        try { await naVezIA(j, () => M.transcrever(video, dir, { lang, quality, ranges: [[0, i.duration]], duration: i.duration }, MODELS, j, x => { p.words = x.words; p.captionSource = 'ia'; p.heard = [[0, i.duration]]; })); }
        catch (e) { if (j.cancelled) { j.cancelled = false; } j.warning = e.message === 'cancelado' ? 'Transcrição cancelada. O vídeo foi aberto sem legenda.' : e.message; }
        save(p);
      }
    } finally { if (!ok) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
  }

  // Abre a pasta com o vídeo já selecionado.
  function mostrar(dir, file) {
    const f = path.join(dir, file || ''), tem = !!file && fs.existsSync(f);
    if (!fs.existsSync(dir)) throw new Error(`A pasta ${dir} não foi encontrada.`);
    const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [tem ? `/select,"${f}"` : `"${dir}"`]] : process.platform === 'darwin' ? ['open', tem ? ['-R', f] : [dir]] : ['xdg-open', [dir]];
    spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).on('error', () => {}).unref();
  }

  async function guardarApoio(j, { url, nome, arquivo }) {
    const id = j.apoioId, dir = adir(id); let ok = false;
    try {
      let src = arquivo, title = nome?.replace(/\.[^.]+$/, ''), uploader, licenca = null;
      if (url) ({ file: src, title, uploader, licenca } = await M.baixar(url, dir, TOOLS, '-', j)); // '-': sem legenda
      j.title = title; j.progress = null;
      const i = await M.normalizar(src, path.join(dir, 'video.mp4'), j);
      for (const f of fs.readdirSync(dir)) if (/^(original|legenda)\./.test(f)) fs.rmSync(path.join(dir, f), { force: true });
      fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify({ id, title: title || 'Vídeo sem nome', url: url || null, uploader: uploader || null, licenca, created: Date.now(), duration: i.duration, width: i.width, height: i.height, hasAudio: !!i.acodec }));
      ok = true;
    } finally { if (!ok) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
  }
  const linkValido = s => { try { const u = new URL(String(s).trim()); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };

  // Músicas de fundo: as trilhas originais do programa e as da pessoa.
  const MUSICAS = path.join(dataDir, 'musicas'), TRILHAS = path.join(__dirname, '..', 'public', 'musicas'); fs.mkdirSync(MUSICAS, { recursive: true });
  const PRONTAS = [['conversa', 'Conversa leve', 40], ['lofi', 'Lo-fi calmo', 49.2308], ['motivacao', 'Motivação', 48.8136], ['emocao', 'Emoção', 56.4706], ['suspense', 'Suspense', 45.7143], ['tecnologia', 'Tecnologia', 34.2857], ['batida', 'Batida', 41.1429], ['alegre', 'Alegre', 34.2857]].map(([id, title, duration]) => ({ id, title, duration, pronta: true, url: `/musicas/${id}.ogg`, file: path.join(TRILHAS, id + '.ogg') }));
  const musicas = () => [...fs.readdirSync(MUSICAS).filter(n => n.endsWith('.json')).flatMap(n => { try { const m = JSON.parse(fs.readFileSync(path.join(MUSICAS, n), 'utf8')); return [{ ...m, url: `/musicas-minhas/${m.id}.m4a`, file: path.join(MUSICAS, m.id + '.m4a') }]; } catch { return []; } }).sort((a, b) => b.created - a.created), ...PRONTAS];
  async function guardarMusica(j, nome, arq) {
    const mid = j.musicaId, dst = path.join(MUSICAS, mid + '.m4a');
    try { const duration = await M.musica(arq, dst, j); fs.writeFileSync(path.join(MUSICAS, mid + '.json'), JSON.stringify({ id: mid, title: nome.replace(/\.[^.]+$/, '').slice(0, 120), duration, created: Date.now() })); }
    catch (e) { fs.rmSync(dst, { force: true }); if (j.cancelled || !e.tail) throw e; console.error(e.tail); throw new Error('Não consegui abrir essa música. Use um arquivo MP3, WAV ou M4A.'); }
    finally { fs.rmSync(arq, { force: true }); }
  }

  // Fontes que a pessoa trouxe do computador.
  const FONTES = path.join(dataDir, 'fontes'); fs.mkdirSync(FONTES, { recursive: true });
  const fontes = () => fs.readdirSync(FONTES).filter(n => n.endsWith('.json')).flatMap(n => { try { return [JSON.parse(fs.readFileSync(path.join(FONTES, n), 'utf8'))]; } catch { return []; } });

  const corpo = async (req, max = 3e7) => { let n = 0; const a = []; for await (const c of req) { n += c.length; if (n > max) throw new Error('grande demais'); a.push(c); } return Buffer.concat(a).toString('utf8'); };
  function arquivo(req, res, f) {
    let st; try { st = fs.statSync(f); if (!st.isFile()) throw 0; } catch { res.writeHead(404).end(); return; }
    const h = { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let a = 0, b = st.size - 1, code = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]);
      if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end(); return; }
      code = 206; h['Content-Range'] = `bytes ${a}-${b}/${st.size}`;
    }
    h['Content-Length'] = Math.max(0, b - a + 1); res.writeHead(code, h);
    if (req.method === 'HEAD' || !st.size) return res.end();
    const s = fs.createReadStream(f, { start: a, end: b }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res);
  }
  const IDIOMAS = ['pt', 'en', 'es', 'fr', 'it', 'de'], idioma = l => IDIOMAS.includes(l) ? l : 'pt', qual = q => ['rapida', 'precisa', 'maxima', 'site'].includes(q) ? q : 'precisa';

  async function api(req, res, u) {
    const send = (o, c = 200) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const [, , a, id, sub] = u.pathname.split('/'), k = req.method + ' ' + a + (sub ? '/' + sub : '');
    // Este cabeçalho impede que outros sites abertos no navegador mandem comandos para cá.
    if (req.method !== 'GET' && req.headers['x-tesoura'] !== '1') return send({ error: 'negado' }, 403);
    switch (k) {
      case 'GET state': {
        const l = fs.readdirSync(PROJ).flatMap(d => { try { const p = load(d); return [{ id: p.id, title: p.title, duration: p.duration, created: p.created, clips: p.clips.length }]; } catch { return []; } });
        return send({ projects: l.sort((x, y) => y.created - x.created), ...pasta() });
      }
      case 'POST pasta': {
        if (!escolherPasta) return send({ error: 'Abra o programa pelo Iniciar.bat para escolher a pasta.' }, 400);
        const d = await escolherPasta(fs.existsSync(exportDir) ? exportDir : undefined);
        if (!d) return send({ ...pasta(), cancelou: true });
        if (!gravavel(d)) return send({ error: 'Não consigo salvar nessa pasta. Escolha outra.' }, 400);
        gravarCfg({ ...cfg, exportDir: d }); exportDir = d; return send(pasta());
      }
      case 'GET atualizacao': return send(atualizacao ? atualizacao.estado() : { estado: 'dev' });
      case 'POST atualizacao': return send(atualizacao ? await atualizacao.verificar() : { estado: 'dev' });
      case 'POST atualizacao/instalar': {
        if ([...jobs.values()].some(j => j.status === 'rodando')) return send({ error: 'Espere terminar o que está em andamento e clique de novo para atualizar.' }, 409);
        atualizacao.instalar(); return send({});
      }
      case 'GET jobs': return send([...jobs.values()].map(vis));
      case 'POST jobs/cancel': { const j = jobs.get(id); if (j?.status === 'rodando') { j.cancelled = true; matar(j.child); } return send({}); }
      case 'POST import': {
        const b = JSON.parse(await corpo(req)); let url;
        try { url = new URL(b.url.trim()); } catch { return send({ error: 'Cole um link completo, começando com https://' }, 400); }
        if (!/^https?:$/.test(url.protocol)) return send({ error: 'Cole um link completo, começando com https://' }, 400);
        const pid = crypto.randomBytes(6).toString('hex'); fs.mkdirSync(pdir(pid));
        return send(vis(job('importar', { projectId: pid, title: url.hostname }, j => importar(j, { url: url.href, lang: idioma(b.lang), quality: qual(b.quality) }))));
      }
      case 'PUT upload': {
        const nome = path.basename(u.searchParams.get('name') || 'video.mp4'), pid = crypto.randomBytes(6).toString('hex'), d = pdir(pid);
        fs.mkdirSync(d); const f = path.join(d, 'original' + (path.extname(nome).replace(/[^.\w]/g, '') || '.mp4'));
        try { await pipeline(req, fs.createWriteStream(f)); } catch (e) { fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); throw e; }
        return send(vis(job('importar', { projectId: pid, title: nome }, j => importar(j, { nome, arquivo: f, lang: idioma(u.searchParams.get('lang')), quality: qual(u.searchParams.get('quality')) }))));
      }
      case 'GET musicas': return send(musicas().map(({ file, ...x }) => x));
      case 'PUT musicas': {
        const nome = path.basename(u.searchParams.get('name') || 'musica.mp3'), mid = 'm' + crypto.randomBytes(6).toString('hex'), f = path.join(MUSICAS, mid + '.tmp');
        try { await pipeline(req, fs.createWriteStream(f)); } catch (e) { fs.rmSync(f, { force: true }); throw e; }
        return send(vis(job('musica', { musicaId: mid, title: nome }, j => guardarMusica(j, nome, f))));
      }
      case 'DELETE musicas': { const m = musicas().find(m => m.id === id && !m.pronta); if (m) for (const n of ['.json', '.m4a']) fs.rmSync(path.join(MUSICAS, m.id + n), { force: true, maxRetries: 8, retryDelay: 250 }); return send({}); }
      case 'GET fontes': return send(fontes());
      case 'PUT fontes': {
        const a = []; let n = 0; for await (const c of req) { n += c.length; if (n > 2e7) return send({ error: 'Essa fonte é grande demais.' }, 400); a.push(c); }
        const d = Buffer.concat(a), m = d.subarray(0, 4).toString('latin1'), i = JSON.parse(u.searchParams.get('info'));
        if (!['\0\x01\0\0', 'OTTO', 'true'].includes(m)) return send({ error: 'Use um arquivo de fonte .ttf ou .otf.' }, 400);
        const v = (x, lo, hi) => { if (!(+x >= lo && +x <= hi)) throw new Error('fonte inválida'); return +x; }, nome = s => String(s).replace(/[\\{}\x00-\x1f]/g, '').slice(0, 100), fid = crypto.randomBytes(6).toString('hex');
        const o = { id: fid, nome: nome(i.nome), ass: nome(i.ass), b: i.b ? 1 : 0, asc: v(i.asc, .1, 5), desc: v(i.desc, 0, 5), cap: v(i.cap, .1, 3), file: fid + (m === 'OTTO' ? '.otf' : '.ttf') };
        fs.writeFileSync(path.join(FONTES, o.file), d); fs.writeFileSync(path.join(FONTES, fid + '.json'), JSON.stringify(o)); return send(o);
      }
      case 'DELETE fontes': { const x = fontes().find(x => x.id === id); if (x) for (const n of [x.file, x.id + '.json']) fs.rmSync(path.join(FONTES, path.basename(n)), { force: true }); return send({}); }
      case 'GET apoio': return send(fs.readdirSync(APOIO).map(apoio).filter(Boolean).map(({ file, ...x }) => x).sort((x, y) => y.created - x.created));
      case 'POST apoio': {
        const b = JSON.parse(await corpo(req)), url = linkValido(b.url); if (!url) return send({ error: 'Cole um link completo, começando com https://' }, 400);
        const aid = crypto.randomBytes(6).toString('hex'); fs.mkdirSync(adir(aid));
        return send(vis(job('apoio', { apoioId: aid, title: url.hostname }, j => guardarApoio(j, { url: url.href }))));
      }
      case 'PUT apoio': {
        const nome = path.basename(u.searchParams.get('name') || 'video.mp4'), aid = crypto.randomBytes(6).toString('hex'), d = adir(aid);
        fs.mkdirSync(d); const f = path.join(d, 'original' + (path.extname(nome).replace(/[^.\w]/g, '') || '.mp4'));
        try { await pipeline(req, fs.createWriteStream(f)); } catch (e) { fs.rmSync(d, { recursive: true, force: true }); throw e; }
        return send(vis(job('apoio', { apoioId: aid, title: nome }, j => guardarApoio(j, { nome, arquivo: f }))));
      }
      case 'DELETE apoio': fs.rmSync(adir(id), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); return send({});
      case 'GET projects': return send(load(id));
      case 'PUT projects': {
        const b = JSON.parse(await corpo(req)), p = load(id);
        for (const c of ['title', 'clips', 'words', 'prefs', 'heard']) if (b[c] !== undefined) p[c] = b[c];
        save(p); return send({});
      }
      case 'DELETE projects': fs.rmSync(pdir(id), { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); return send({});
      case 'POST projects/captions': { const w = C.parse(await corpo(req)); if (!w.length) return send({ error: 'Não encontrei legendas nesse arquivo. Use .srt ou .vtt.' }, 400); return send({ words: w }); }
      case 'POST ia': {
        const ch = String(JSON.parse(await corpo(req)).chave || '').trim(); if (!/^[\w.\-]{20,300}$/.test(ch)) return send({ error: 'Essa chave parece incompleta. Copie de novo no site do Google.' }, 400);
        try { await IA.testarChave(ch); } catch (e) { return send({ error: e.chave || e.rede ? e.message : 'Não consegui conferir a chave agora. Tente de novo.' }, 400); }
        gravarCfg({ ...cfg, chaveIA: cofre.guardar(ch) }); return send(pasta());
      }
      case 'DELETE ia': { const { chaveIA: _, ...n } = cfg; gravarCfg(n); return send(pasta()); }
      case 'POST projects/achar': {
        const b = JSON.parse(await corpo(req)), p = load(id), ch = chaveIA(), min = +b.min, max = +b.max;
        if (!ch) return send({ error: 'Ligue a IA antes de usar.' }, 400);
        if (!Array.isArray(b.frases) || !b.frases.length || !(min > 0 && max > min)) return send({ error: 'Este vídeo não tem fala para a IA entender.' }, 400);
        return send(vis(job('achar', { projectId: id, title: 'Achar cortes', partes: [] }, async j => { j.partes = await IA.acharCortes(ch, { titulo: p.title, frases: b.frases, min, max, tema: String(b.tema || '').trim().slice(0, 200) }, j); })));
      }
      case 'POST projects/rostos': {
        const b = JSON.parse(await corpo(req)), p = load(id), trechos = (b.trechos || []).slice(0, 200).map(t => ({ id: String(t.id), s: Math.max(0, +t.s), e: Math.min(p.duration, +t.e) })).filter(t => t.e > t.s);
        if (!trechos.length) return send({ error: 'Corte vazio.' }, 400);
        return send(vis(job('rostos', { projectId: id, title: 'Seguir o rosto', partes: [] }, j => naVezIA(j, () => M.rostos(p, path.join(pdir(id), 'video.mp4'), trechos, pdir(id), j, x => j.partes.push(x))))));
      }
      case 'GET jobs/partes': return send(jobs.get(id)?.partes || []);
      case 'POST projects/transcribe': {
        const b = JSON.parse(await corpo(req)), dir = pdir(id), p0 = load(id), lang = idioma(b.lang), quality = qual(b.quality);
        const ranges = (b.ranges || [[0, p0.duration]]).map(([s, e]) => [Math.max(0, +s), Math.min(p0.duration, +e)]).filter(([s, e]) => e > s);
        if (!ranges.length || !p0.hasAudio) return send({ error: 'Não há áudio para ouvir neste trecho.' }, 400);
        p0.lang = lang; p0.quality = quality; save(p0);
        return send(vis(job('transcrever', { projectId: id, title: b.title || 'Escrever a fala', partes: [], inteiro: !b.ranges }, j => naVezIA(j, () => M.transcrever(path.join(dir, 'video.mp4'), dir, { lang, quality, ranges, duration: p0.duration }, MODELS, j, x => {
          const p = load(id); p.words = juntar(p.words, x); p.heard = [...(p.heard || []), [x.s, x.e]]; if (!b.ranges) p.captionSource = 'ia'; save(p);
          j.partes.push(x);
        })))));
      }
      case 'POST projects/translate': {
        const b = JSON.parse(await corpo(req)), dir = pdir(id), from = idioma(b.from), to = idioma(b.to); load(id);
        return send(vis(job('traduzir', { projectId: id, title: b.title || 'Traduzir legenda', partes: [] }, j => naVezIA(j, async () => {
          const r = await M.traduzir(b.itens, from, to, dir, MODELS, j), p = load(id);
          j.partes = b.itens.map((it, i) => ({ clipId: it.clipId, to, tr: { words: r[i], sig: it.sig } }));
          for (const x of j.partes) { const c = p.clips.find(c => c.id === x.clipId); if (c) (c.tr ||= {})[to] = x.tr; }
          save(p);
        }))));
      }
      // Vídeos já exportados deste projeto que continuam na pasta.
      case 'GET projects/exports': return send((load(id).exports || []).filter(x => fs.existsSync(path.join(x.dir, x.file))));
      case 'POST projects/licenca': {
        const p = load(id); if (!p.url) return send({ licenca: null });
        const licenca = await M.licenca(p.url, TOOLS), q = load(id); q.licenca = licenca; save(q); return send({ licenca });
      }
      case 'POST projects/reveal': {
        const b = JSON.parse(await corpo(req)), x = (load(id).exports || []).find(x => x.id === b.exp);
        if (!x) return send({ error: 'Não encontrei esse vídeo.' }, 404);
        mostrar(x.dir, x.file); return send({});
      }
      case 'POST projects/export': {
        const b = JSON.parse(await corpo(req)), p = load(id), destino = exportDir;
        if (!cfg.exportDir) fs.mkdirSync(destino, { recursive: true });
        if (!fs.existsSync(destino)) return send({ error: `A pasta ${destino} não foi encontrada. Conecte o disco ou troque a pasta na aba Exportados.` }, 400);
        return send(vis(job('exportar', { projectId: id, title: String(b.title), clipId: b.clipId }, j => {
          const r = fila.then(async () => {
            if (j.cancelled) throw new Error('cancelado');
            const base = limpo(b.title); let out = path.join(destino, base + '.mp4');
            for (let n = 2; fs.existsSync(out); n++) out = path.join(destino, `${base} ${n}.mp4`);
            const trilha = b.musica?.id ? musicas().find(m => m.id === b.musica.id) : null; if (b.musica?.id && !trilha) throw new Error('A música deste corte não foi encontrada. Escolha outra na aba Música.');
            await M.exportar(p, path.join(pdir(id), 'video.mp4'), b, out, path.join(pdir(id), 'tmp-' + j.id), j, b.split?.fonte === 'outro' && b.split.apoio ? apoio(b.split.apoio) : null, FONTES, trilha);
            j.file = path.basename(out); j.dir = destino;
            const q = load(id); q.exports = [...(q.exports || []), { id: j.id, clipId: b.clipId, title: String(b.title), file: j.file, dir: destino, when: Date.now() }].slice(-200); save(q);
          });
          fila = r.catch(() => {}); return r;
        })));
      }
      case 'POST reveal': { if (!cfg.exportDir) fs.mkdirSync(exportDir, { recursive: true }); mostrar(exportDir); return send({}); }
    }
    send({ error: 'não encontrado' }, 404);
  }

  const srv = http.createServer(async (req, res) => {
    try {
      if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return res.writeHead(403).end();
      const u = new URL(req.url, 'http://x'), P = decodeURIComponent(u.pathname);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (P.startsWith('/api/')) return await api(req, res, u);
      if (P.startsWith('/media/')) { const [, , id, f] = P.split('/'); if (!['video.mp4', 'thumb.jpg', 'peaks.json'].includes(f)) return res.writeHead(404).end(); return arquivo(req, res, path.join(pdir(id), f)); }
      if (P.startsWith('/musicas-minhas/')) return arquivo(req, res, path.join(MUSICAS, path.basename(P)));
      if (P.startsWith('/fontes-minhas/')) return arquivo(req, res, path.join(FONTES, path.basename(P)));
      if (P.startsWith('/apoio/')) return arquivo(req, res, path.join(adir(P.split('/')[2]), 'video.mp4'));
      if (P.startsWith('/saida/')) return arquivo(req, res, path.join(exportDir, path.basename(P)));
      const pub = path.join(__dirname, '..', 'public'), f = path.join(pub, P === '/' ? 'index.html' : P);
      if (!f.startsWith(pub + path.sep)) return res.writeHead(403).end();
      arquivo(req, res, f);
    } catch (e) { console.error(e); if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); } else res.destroy(); }
  });
  srv.requestTimeout = 0;
  const parar = () => { for (const j of jobs.values()) if (j.child) { j.cancelled = true; matar(j.child); } };
  return new Promise((ok, no) => { srv.on('error', no); srv.listen(port, '127.0.0.1', () => ok({ port: srv.address().port, parar, srv })); });
}
module.exports = { start };
if (require.main === module) {
  const os = require('os');
  start({ dataDir: process.env.TESOURA_DADOS || path.join(os.homedir(), '.tesoura'), exportDir: process.env.TESOURA_SAIDA || path.join(os.homedir(), 'Videos', 'Editor de Videos'), port: +process.env.PORT || 4545 })
    .then(s => { console.log(`Editor de Vídeos aberto em http://127.0.0.1:${s.port}`); process.on('SIGINT', () => { s.parar(); process.exit(); }); });
}
