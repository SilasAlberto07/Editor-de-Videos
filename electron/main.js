const { app, BrowserWindow, shell, dialog, safeStorage } = require('electron'), path = require('path');
const { start } = require('../src/server'), atualizacao = require('./atualizacao');
let win, srv;
// Pasta de dados fixa: mudar o nome do programa não pode fazer os projetos salvos sumirem.
app.setPath('userData', path.join(app.getPath('appData'), 'Tesoura'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    try { srv = await start({ atualizacao, port: +process.env.TESOURA_PORTA || 0, dataDir: app.getPath('userData'), exportDir: path.join(app.getPath('videos'), 'Editor de Videos'),
      // A chave da IA fica criptografada pelo Windows, ligada ao usuário deste computador.
      cofre: safeStorage.isEncryptionAvailable() ? { guardar: t => safeStorage.encryptString(t).toString('base64'), abrir: t => safeStorage.decryptString(Buffer.from(t, 'base64')) } : undefined,
      escolherPasta: async atual => { const r = await dialog.showOpenDialog(win, { title: 'Onde salvar os cortes', defaultPath: atual, buttonLabel: 'Salvar aqui', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; } }); }
    catch (e) { dialog.showErrorBox('Editor de Vídeos', 'Não consegui iniciar: ' + e.message); return app.quit(); }
    const url = `http://127.0.0.1:${srv.port}`;
    win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1080, minHeight: 680, backgroundColor: '#101a1e', autoHideMenuBar: true, title: 'Editor de Vídeos', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:/.test(u)) shell.openExternal(u); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(url + '/')) e.preventDefault(); });
    win.loadURL(url);
    atualizacao.iniciar();
  });
  app.on('window-all-closed', () => { srv?.parar(); app.quit(); });
}
