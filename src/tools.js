// Localiza e executa as ferramentas externas (ffmpeg, yt-dlp, deno).
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const desempacotado = p => p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);

const ffmpeg = desempacotado(require('ffmpeg-static'));

function deno() {
  const exe = process.platform === 'win32' ? 'deno.exe' : 'deno';
  for (const n of [`${process.platform}-${process.arch}`, `linux-${process.arch}-glibc`]) {
    const p = desempacotado(path.join(__dirname, '..', 'node_modules', '@deno', n, exe));
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Executa um programa chamando onLine a cada linha. job.child permite cancelar.
function run(cmd, args, { job, onLine, cwd, env } = {}) {
  return new Promise((ok, fail) => {
    if (job?.cancelled) return fail(new Error('cancelado'));
    const c = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (job) job.child = c;
    let tail = '';
    const feed = () => {
      let buf = '';
      return d => {
        const s = d.toString('utf8');
        tail = (tail + s).slice(-6000);
        buf += s;
        const parts = buf.split(/[\r\n]+/); buf = parts.pop();
        if (onLine) for (const l of parts) if (l) onLine(l);
      };
    };
    c.stdout.on('data', feed()); c.stderr.on('data', feed());
    c.on('error', fail);
    c.on('close', code => {
      if (job) job.child = null;
      if (job?.cancelled) return fail(new Error('cancelado'));
      code === 0 ? ok(tail) : fail(Object.assign(new Error(`${path.basename(cmd)} terminou com erro ${code}`), { tail }));
    });
  });
}

// yt-dlp é baixado do repositório oficial no primeiro uso e se atualiza sozinho,
// porque os sites mudam com frequência e versões antigas param de funcionar.
async function ytdlp(dir, job) {
  const nome = { win32: 'yt-dlp.exe', darwin: 'yt-dlp_macos', linux: 'yt-dlp_linux' }[process.platform];
  const bin = process.env.TESOURA_YTDLP || path.join(dir, nome);
  if (process.env.TESOURA_YTDLP) return bin;
  if (!fs.existsSync(bin)) {
    job.stage = 'Preparando o baixador (só na primeira vez)';
    const r = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${nome}`);
    if (!r.ok) throw new Error('Não consegui baixar o yt-dlp. Confira sua internet.');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(bin + '.tmp', Buffer.from(await r.arrayBuffer()));
    fs.renameSync(bin + '.tmp', bin); fs.chmodSync(bin, 0o755);
  } else if (Date.now() - fs.statSync(bin).mtimeMs > 3 * 864e5) {
    job.stage = 'Atualizando o baixador';
    await run(bin, ['-U'], { job }).catch(e => { if (job.cancelled) throw e; });
    if (fs.existsSync(bin)) fs.utimesSync(bin, new Date(), new Date());
  }
  return bin;
}
module.exports = { ffmpeg, deno, run, ytdlp, desempacotado };
