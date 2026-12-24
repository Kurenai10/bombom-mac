// Windows'ta uçtan uca deneme: sahte 337 sunucusu + gerçek Flash. Gerçek hesap kullanılmaz.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { app, BrowserWindow, dialog } = require('electron');

const out = process.env.TEST_OUT;
app.setPath('appData', path.join(out, 'appdata'));
app.commandLine.appendSwitch('ppapi-flash-path', process.env.TEST_FLASH);
const APP = path.join(__dirname, '..', 'app');
const api = require(path.join(APP, 'api.js'));

// Tek kareli, düz yeşil arka planlı en küçük SWF.
const swfBody = Buffer.from('7800055f00000fa000000c0100430200c80040000000', 'hex');
const swf = Buffer.concat([Buffer.from('FWS\x09'), Buffer.alloc(4), swfBody]);
swf.writeUInt32LE(swf.length, 4);

const log = [];
let validSid = '';
let logins = 0;
let gamePages = 0;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const p = new URLSearchParams(body);
    if (u.pathname === '/') {
      res.end("<ol class='list'><li><a id='server-id-50000' href='/p'>TEST-1: Bir &amp; İki</a></li><li><a id='server-id-50233' href='/p'>TEST-2: Üç</a></li></ol>");
    } else if (p.get('a') === '1002') {
      if (p.get('password') !== 'dogru &+ş') { res.end('{"error":104,"msg":"user or password is wrong"}'); return; }
      logins += 1;
      validSid = `s${logins}`;
      res.setHeader('Set-Cookie', ['__337_user__=u; path=/', `__337_sid__=${validSid}; path=/; HttpOnly`]);
      res.end('{"error":0,"msg":"ok"}');
    } else if (u.searchParams.get('a') === '1024') {
      const ok = (req.headers.cookie || '').includes(`__337_sid__=${validSid}`) && validSid;
      res.end(ok
        ? JSON.stringify({ error: 0, msg: 'ok', front_url: `roadclient://http://127.0.0.1:${server.address().port}/game?s=${u.searchParams.get('serverId')}` })
        : '{"error":101,"msg":"login in first","front_url":""}');
    } else if (u.pathname === '/game') {
      gamePages += 1;
      res.setHeader('Content-Type', 'text/html');
      res.end(`<body style="margin:0;background:red"><script>onbeforeunload=()=>"x"</script><script>rapor=(s)=>{window.surucu=s}</script><embed src="/${u.searchParams.get('s') === '50233' && gamePages > 3 ? 'stage3d' : 'Loading'}.swf" type="application/x-shockwave-flash" allowscriptaccess="always" wmode="direct" width="100%" height="100%"></body>`);
    } else if (u.pathname === '/Loading.swf') {
      res.setHeader('Content-Type', 'application/x-shockwave-flash');
      res.end(swf);
    } else if (u.pathname === '/stage3d.swf') {
      res.setHeader('Content-Type', 'application/x-shockwave-flash');
      res.end(fs.readFileSync(path.join(__dirname, 'stage3d.swf')));
    } else { res.statusCode = 404; res.end(); }
  });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(name, fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await fn()) { log.push(`OK   ${name}`); return; } } catch (e) { /* tekrar dene */ }
    await sleep(100);
  }
  throw new Error(name);
}
app.on('web-contents-created', (e, wc) => wc.on('console-message', (x, level, text) => /Security Warning/.test(text) || log.push(`     konsol: ${text}`)));
const find = (f) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(f));
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const shot = async (wc, name) => fs.writeFileSync(path.join(out, name), (await wc.capturePage()).toPNG());
const login = (w, u, p) => js(w, `username.value=${JSON.stringify(u)};password.value=${JSON.stringify(p)};document.getElementById('login').click()`);

async function run() {
  await until('gerçek 337.com sunucu listesi', async () => {
    const list = await api.servers('');
    log.push(`     ${JSON.stringify(list)}`);
    return list.length > 0;
  });
  api.setBase(`http://127.0.0.1:${server.address().port}`);
  require(path.join(APP, 'main.js'));
  await until('launcher açıldı, girişten önce sunucu yok', () => js(find('launcher.html'), "document.getElementById('serverForm').hidden && document.getElementById('server').options.length===0"));
  const l = find('launcher.html');
  await login(l, 'ali', 'yanlis');
  await until('yanlış şifre mesajı', () => js(l, "document.getElementById('message').textContent==='Kullanıcı adı veya şifre yanlış.'"));
  await login(l, 'ali', 'dogru &+ş');
  await until('girişten sonra sunucular geldi', () => js(l, "!document.getElementById('serverForm').hidden && document.getElementById('server').options[0].text==='TEST-1: Bir & İki'"));
  await shot(l.webContents, 'sunucu.png');
  await js(l, "document.getElementById('server').value='50233';document.getElementById('play').click()");
  await until('oyun penceresi açıldı', () => find('bar.html'));
  await until('kayıtlı hesap listede', () => js(l, "document.querySelector('#accounts strong').textContent==='ali'"));
  const saved = fs.readFileSync(path.join(app.getPath('userData'), 'hesaplar.json'), 'utf8');
  log.push(saved.includes('dogru') ? 'HATA şifre açık yazılmış' : 'OK   şifre dosyada açık değil');
  let g = find('bar.html');
  await sleep(2500);
  await shot(l.webContents, 'launcher.png'); await shot(g.webContents, 'bar.png'); await shot(g.getBrowserView().webContents, 'oyun.png');
  await until('Flash gerçekten çiziyor (yeşil)', async () => {
    const img = await g.getBrowserView().webContents.capturePage();
    const { width, height } = img.getSize();
    const b = img.toBitmap(); const i = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
    return b[i + 1] > 150 && b[i + 2] < 60;
  });
  await until('Pepper Plugin süreci çalışıyor', () => app.getAppMetrics().some((m) => m.type === 'Pepper Plugin'));
  let before = gamePages;
  await js(g, "document.getElementById('refresh').click()");
  await until('Yenile: oturum geçerli, tekrar girişsiz', () => gamePages > before && logins === 1);
  validSid = 'gecersiz'; before = gamePages; await sleep(500);
  await js(g, "document.getElementById('refresh').click()");
  await until('Yenile: oturum bitmiş, yeniden giriş', () => gamePages > before && logins === 2);
  g.setContentSize(900, 700); await sleep(300);
  const b = g.getBrowserView().getBounds();
  const [w, h] = g.getContentSize(); // küçük ekranda Mac pencereyi ekrana sığdırır
  log.push(`${b.y === 40 && b.width === w && b.height === h - 40 && w === 900 ? 'OK  ' : 'HATA'} boyutlandırma ${JSON.stringify(b)}`);
  g.close();
  await until('pencere kapanınca oyun da kapanır', () => !find('bar.html'));
  await js(l, "document.querySelector('#accounts button').click()");
  await until('kayıtlı hesap: son sunucu seçili', () => js(l, "!document.getElementById('serverForm').hidden && document.getElementById('server').value==='50233'"));
  await js(l, "document.getElementById('play').click()");
  await until('kayıtlı hesapla giriş', () => find('bar.html') && logins === 3);
  g = find('bar.html');
  const gwc = g.getBrowserView().webContents;
  await until('Stage3D başladı', async () => {
    const info = await gwc.executeJavaScript('window.surucu', true);
    if (info) log.push(`     sürücü: ${info}`);
    return info && !info.startsWith('HATA');
  });
  await until('Stage3D gerçekten çiziyor (mavi)', async () => {
    const img = await gwc.capturePage();
    fs.writeFileSync(path.join(out, 'stage3d.png'), img.toPNG());
    const p = img.toBitmap(); const i = (100 * img.getSize().width + 100) * 4;
    return p[i] > 200 && p[i + 1] < 60 && p[i + 2] < 60;
  });
  await js(l, "document.getElementById('another').click()");
  const second = () => BrowserWindow.getAllWindows().find((w) => w !== l && w.webContents.getURL().includes('launcher.html'));
  await until('ikinci launcher açıldı', () => js(second(), "document.querySelector('#accounts strong').textContent==='ali'"));
  const l2 = second();
  await login(l2, 'ali', 'dogru &+ş');
  await until('açık hesap ikinci kez açılmaz', () => js(l2, "document.getElementById('message').textContent==='Bu hesap zaten açık.'"));
  await login(l2, 'veli', 'dogru &+ş');
  await until('ikinci hesap giriş yaptı', () => js(l2, "!document.getElementById('serverForm').hidden"));
  await js(l2, "document.getElementById('server').value='50233';document.getElementById('play').click()");
  const bars = () => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('bar.html'));
  await until('iki hesap aynı anda çiziyor', async () => {
    if (bars().length !== 2) return false;
    const shots = await Promise.all(bars().map((w) => w.getBrowserView().webContents.capturePage()));
    return shots.every((img) => { const p = img.toBitmap(); const i = (100 * img.getSize().width + 100) * 4; return p[i] > 200 && p[i + 1] < 60 && p[i + 2] < 60; });
  });
  await shot(l2.webContents, 'ikinci.png');
  dialog.showMessageBox = async () => ({ response: 0 });
  await js(l, "document.querySelectorAll('#accounts button')[1].click()");
  await until('hesap silindi', () => js(l, "[...document.querySelectorAll('#accounts strong')].map(x=>x.textContent).join()==='veli'"));
}

server.listen(0, '127.0.0.1', () => app.whenReady().then(run)
  .catch((e) => log.push(`HATA ${e.stack}`))
  .then(async () => { const w = find('launcher.html'); if (w) log.push(`     son mesaj: ${await js(w, "document.getElementById('message').textContent + ' | kullanıcı=' + document.getElementById('username').value")}`); fs.writeFileSync(path.join(out, 'sonuc.txt'), log.join('\n')); app.exit(0); }));
