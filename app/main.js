const fs = require('fs');
const path = require('path');
const {
  app, BrowserWindow, BrowserView, Menu, dialog, ipcMain, powerSaveBlocker, session, shell,
} = require('electron');
const api = require('./api');
const store = require('./store');

const BAR_HEIGHT = 40;

app.setName('Bombom Mac');
app.setPath('userData', path.join(app.getPath('appData'), 'Bombom Mac'));

// Resmi 337 istemcisinin oyun için kullandığı Flash ve çizim ayarları.
const flash = path.join(__dirname, '..', 'PepperFlashPlayer.plugin');
if (fs.existsSync(flash)) app.commandLine.appendSwitch('ppapi-flash-path', flash);
[
  ['ppapi-flash-version', '29.0.0.171'],
  ['enable-plugins'],
  ['ignore-gpu-blacklist'],
  ['force-device-scale-factor', '1'],
  ['disable-background-timer-throttling'],
  ['disable-renderer-backgrounding'],
  ['enable-features', 'EnableEphemeralFlashPermission'],
  ['disable-features', 'VizDisplayCompositor,BlockInsecurePrivateNetworkRequests'],
].forEach((s) => app.commandLine.appendSwitch(...s));

const launchers = new Set();
const pending = new Map(); // launcher -> giriş yapmış, sunucu seçmeyi bekleyen hesap
const games = new Map(); // kullanıcı adı -> oyun

const preload = path.join(__dirname, 'preload.js');
const prefs = (extra) => ({
  contextIsolation: true,
  nodeIntegration: false,
  enableRemoteModule: false,
  ...extra,
});

const openExternal = (url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
};
const host = (url) => {
  try {
    return new URL(url).host;
  } catch (e) {
    return '';
  }
};

// Her çağrı ayrı bir launcher açar; her birinden farklı bir hesaba girilebilir.
function openLauncher() {
  const win = new BrowserWindow({
    width: 860, height: 560, resizable: false, maximizable: false, fullscreenable: false,
    title: 'Bombom', backgroundColor: '#14213d', webPreferences: prefs({ preload }),
  });
  const last = [...launchers].pop();
  if (last) {
    const [x, y] = last.getPosition();
    win.setPosition(x + 30, y + 30);
  }
  const { id } = win.webContents;
  launchers.add(win);
  win.on('closed', () => {
    launchers.delete(win);
    pending.delete(id);
  });
  win.loadFile(path.join(__dirname, 'ui', 'launcher.html'));
}

// Dock simgesi: açık launcher varsa öne getirir, yoksa yenisini açar.
function showLauncher() {
  const win = [...launchers].pop();
  if (!win) {
    openLauncher();
    return;
  }
  win.show();
  win.focus();
}

// Önce açık oturumu dener, süresi dolmuşsa yeniden giriş yapar.
async function freshUrl(game) {
  if (game.cookies) {
    try {
      return await api.gameUrl(game.cookies, game.serverId);
    } catch (e) {
      if (e.code !== 101) throw e;
    }
  }
  game.cookies = await api.login(game.username, game.password);
  return api.gameUrl(game.cookies, game.serverId);
}

function openGame(game, url) {
  const win = new BrowserWindow({
    width: 1200, height: 800 + BAR_HEIGHT, minWidth: 640, minHeight: 440, useContentSize: true,
    title: `Bombom - ${game.username}`, backgroundColor: '#14213d', webPreferences: prefs({ preload }),
  });
  const view = new BrowserView({
    webPreferences: prefs({ plugins: true, backgroundThrottling: false }),
  });
  Object.assign(game, { win, view, busy: false });
  games.set(game.username.toLowerCase(), game);

  win.on('page-title-updated', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'bar.html'), {
    query: { user: game.username, server: game.serverName || '' },
  });
  win.setBrowserView(view);
  const layout = () => {
    const [width, height] = win.getContentSize();
    view.setBounds({ x: 0, y: BAR_HEIGHT, width, height: Math.max(0, height - BAR_HEIGHT) });
  };
  layout();
  ['resize', 'enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize'].forEach((n) => win.on(n, layout));

  const wc = view.webContents;
  const status = (text) => { if (!win.isDestroyed()) win.webContents.send('status', text); };
  game.status = status;
  // Oyun sayfasının "çıkmak istiyor musun" engeli yenilemeyi durdurmasın.
  wc.on('will-prevent-unload', (e) => e.preventDefault());
  // Mağaza, forum gibi bağlantılar tarayıcıda açılsın, oyun yerinde kalsın.
  wc.on('new-window', (e, next) => { e.preventDefault(); openExternal(next); });
  wc.on('will-navigate', (e, next) => {
    if (host(next) === host(wc.getURL())) return;
    e.preventDefault();
    openExternal(next);
  });
  wc.on('plugin-crashed', () => status('Flash durdu, Yenile düğmesine bas.'));
  wc.on('render-process-gone', () => status('Oyun durdu, Yenile düğmesine bas.'));
  wc.on('did-fail-load', (e, code, desc, u, isMain) => {
    if (isMain && code !== -3) status('Oyun yüklenemedi, Yenile düğmesine bas.');
  });
  win.on('focus', () => wc.focus());
  win.on('closed', () => {
    games.delete(game.username.toLowerCase());
    wc.destroy(); // Electron 10 görünümü kendisi kapatmaz, oyun sesi arkada kalır.
  });
  wc.loadURL(url).catch(() => {});
}

async function refresh(game) {
  if (!game || game.busy) return;
  game.busy = true;
  game.status('Yenileniyor…');
  try {
    const url = await freshUrl(game);
    if (game.win.isDestroyed()) return;
    game.status('');
    game.view.webContents.loadURL(url).catch(() => {});
    game.view.webContents.focus();
  } catch (e) {
    game.status(e.message);
  } finally {
    game.busy = false;
  }
}

const focusedGame = () => {
  const win = BrowserWindow.getFocusedWindow();
  return [...games.values()].find((g) => g.win === win);
};

// Hatalar arayüze Türkçe metin olarak döner.
const handle = (name, fn) => ipcMain.handle(name, async (event, ...args) => {
  try {
    return { ok: true, value: await fn(event, ...args) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

const checkNotOpen = (username) => {
  const open = games.get(username.toLowerCase());
  if (!open) return;
  open.win.show();
  open.win.focus();
  throw new Error('Bu hesap zaten açık.');
};

handle('accounts', () => store.list());
handle('login', async (e, { username, password, save }) => {
  checkNotOpen(username);
  const account = { username, password: password || store.password(username) };
  account.cookies = await api.login(username, account.password);
  if (save) store.save(username, password);
  const servers = await api.servers(account.cookies);
  const known = store.list().find((a) => a.username.toLowerCase() === username.toLowerCase());
  pending.set(e.sender.id, account);
  return { servers, lastServer: known ? known.serverId : null };
});
handle('remove', async (e, username) => {
  const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
    type: 'question', message: `${username} kayıtlı hesaplardan silinsin mi?`,
    buttons: ['Sil', 'Vazgeç'], defaultId: 1, cancelId: 1,
  });
  if (response === 0) store.remove(username);
  return store.list();
});
handle('play', async (e, { serverId, serverName }) => {
  const account = pending.get(e.sender.id);
  if (!account) throw new Error('Önce giriş yap.');
  checkNotOpen(account.username);
  const game = { ...account, serverId, serverName };
  const url = await freshUrl(game);
  store.setServer(game.username, serverId);
  // Aynı hesap bu sırada başka launcher'dan açılmış olabilir.
  checkNotOpen(game.username);
  pending.delete(e.sender.id);
  openGame(game, url);
});
handle('new-launcher', openLauncher);
ipcMain.on('refresh', (e) => refresh([...games.values()].find((g) => g.win.webContents === e.sender)));

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Bombom',
      submenu: [
        { label: 'Yeni Launcher', accelerator: 'CmdOrCtrl+N', click: openLauncher },
        { label: 'Oyunu Yenile', accelerator: 'CmdOrCtrl+R', click: () => refresh(focusedGame()) },
        { type: 'separator' },
        { role: 'quit', label: 'Çık' },
      ],
    },
    {
      // Mac'te bu menü olmadan Cmd+C / Cmd+V çalışmaz.
      label: 'Düzen',
      submenu: [
        { role: 'cut', label: 'Kes' }, { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' }, { role: 'selectAll', label: 'Tümünü Seç' },
      ],
    },
    {
      label: 'Pencere',
      submenu: [
        { role: 'minimize', label: 'Küçült' }, { role: 'togglefullscreen', label: 'Tam Ekran' },
        { role: 'close', label: 'Kapat' },
      ],
    },
  ]));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (app.isReady()) openLauncher(); });
  app.on('activate', () => { if (app.isReady()) showLauncher(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      cb(permission === 'plugins' || permission === 'flash');
    });
    // Oyun arka plandayken Mac uygulamayı yavaşlatmasın.
    powerSaveBlocker.start('prevent-app-suspension');
    buildMenu();
    if (!launchers.size) openLauncher();
  });
}
