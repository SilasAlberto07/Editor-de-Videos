// Atualização automática pelas Releases do GitHub (repositório Editor-de-Videos, que precisa ser público).
// Ao abrir e a cada 4 horas: procura versão nova -> baixa em segundo plano -> a tela mostra "Reiniciar e atualizar".
// Se a pessoa não clicar, a versão nova é instalada quando ela fechar o programa.
const { app } = require('electron'), fs = require('fs'), path = require('path');
let e = { estado: 'parado', versao: app.getVersion() }, up = null;
const muda = n => { e = { ...e, mensagem: '', ...n }; };
const traduz = x => {
  const m = String(x?.message || x);
  return /ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN|net::/i.test(m) ? 'Sem conexão com a internet.' : /404|No published versions/i.test(m) ? 'Nenhuma versão publicada ainda.' : 'Não consegui procurar atualizações agora.';
};
// Cópia de segurança dos projetos (cortes, textos e ajustes) antes de trocar de versão. Guarda as 5 últimas.
function copiaDeSeguranca(versao) {
  const dados = app.getPath('userData'), base = path.join(dados, 'backups'), dir = path.join(base, `antes-da-v${versao}`), proj = path.join(dados, 'projetos');
  fs.mkdirSync(dir, { recursive: true });
  const copia = (de, para) => { if (fs.existsSync(de)) fs.copyFileSync(de, path.join(dir, para)); };
  copia(path.join(dados, 'config.json'), 'config.json');
  for (const id of fs.existsSync(proj) ? fs.readdirSync(proj) : []) copia(path.join(proj, id, 'project.json'), id + '.json');
  const velhas = fs.readdirSync(base).map(n => path.join(base, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(5);
  for (const v of velhas) fs.rmSync(v, { recursive: true, force: true });
}
async function verificar() {
  if (!up) return e;
  if (['verificando', 'baixando', 'pronta'].includes(e.estado)) return e;
  try { await up.checkForUpdates(); } catch (x) { muda({ estado: 'erro', mensagem: traduz(x) }); }
  return e;
}
function iniciar() {
  if (!app.isPackaged) return muda({ estado: 'dev' }); // pelo Iniciar.bat não procura atualização
  up = require('electron-updater').autoUpdater;
  up.autoDownload = true; up.autoInstallOnAppQuit = true;
  up.on('checking-for-update', () => muda({ estado: 'verificando' }));
  up.on('update-not-available', () => muda({ estado: 'atualizado' }));
  up.on('update-available', i => muda({ estado: 'baixando', nova: i.version, progresso: 0 }));
  up.on('download-progress', p => muda({ estado: 'baixando', progresso: Math.round(p.percent || 0) }));
  up.on('update-downloaded', i => { try { copiaDeSeguranca(i.version); } catch (x) { console.error('[backup]', x); } muda({ estado: 'pronta', nova: i.version }); });
  up.on('error', x => { console.error('[atualizacao]', x); if (e.estado !== 'pronta') muda({ estado: 'erro', mensagem: traduz(x) }); });
  setTimeout(verificar, 5000); setInterval(verificar, 4 * 3600 * 1000);
}
const instalar = () => { if (e.estado !== 'pronta') throw new Error('Nenhuma atualização pronta para instalar.'); setTimeout(() => up.quitAndInstall(true, true), 400); };
module.exports = { iniciar, verificar, instalar, estado: () => e };
