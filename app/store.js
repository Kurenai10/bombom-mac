// Kayıtlı hesaplar. Şifreler AES-256-GCM ile şifrelenir; anahtar yalnızca bu
// kullanıcının okuyabildiği ayrı bir dosyadadır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

const file = (name) => path.join(app.getPath('userData'), name);

function key() {
  const p = file('anahtar');
  try {
    const k = fs.readFileSync(p);
    if (k.length === 32) return k;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const k = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, k, { mode: 0o600 });
  return k;
}

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}

function decrypt(value) {
  const b = Buffer.from(value, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.slice(0, 12));
  d.setAuthTag(b.slice(12, 28));
  return Buffer.concat([d.update(b.slice(28)), d.final()]).toString('utf8');
}

function read() {
  const p = file('hesaplar.json');
  if (!fs.existsSync(p)) return [];
  try {
    const list = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (Array.isArray(list)) return list;
  } catch (e) { /* aşağıda yedeklenir */ }
  // Bozuk dosyanın üstüne yazma, kenara al.
  fs.renameSync(p, `${p}.bozuk-${Date.now()}`);
  return [];
}

function write(list) {
  const p = file('hesaplar.json');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(`${p}.tmp`, JSON.stringify(list, null, 2), { mode: 0o600 });
  fs.renameSync(`${p}.tmp`, p);
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

module.exports = {
  // Arayüze şifre gönderilmez.
  list: () => read().map(({ username, serverId }) => ({ username, serverId })),
  password(username) {
    const a = read().find((x) => same(x.username, username));
    if (!a) throw new Error('Kayıtlı hesap bulunamadı.');
    try {
      return decrypt(a.password);
    } catch (e) {
      throw new Error('Kayıtlı şifre okunamadı. Hesabı şifresiyle yeniden kaydet.');
    }
  },
  // Şifreyi kaydeder; hesabın son sunucusunu korur.
  save(username, password) {
    const list = read();
    const i = list.findIndex((x) => same(x.username, username));
    const entry = { username, password: encrypt(password), serverId: i < 0 ? null : list[i].serverId };
    if (i < 0) list.push(entry);
    else list[i] = entry;
    write(list);
  },
  setServer(username, serverId) {
    const list = read();
    const a = list.find((x) => same(x.username, username));
    if (a) {
      a.serverId = serverId;
      write(list);
    }
  },
  remove: (username) => write(read().filter((x) => !same(x.username, username))),
};
