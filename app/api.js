// 337.com giriş akışı: 1002 = giriş, 1024 = oyun adresi.
const { net } = require('electron');
const querystring = require('querystring');

let base = 'https://www.337.com';
const TIMEOUT_MS = 20000;

class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function request(method, path, { form, cookies } = {}) {
  return new Promise((resolve, reject) => {
    const req = net.request({ method, url: base + path });
    const timer = setTimeout(() => {
      req.abort();
      reject(new ApiError('Sunucu yanıt vermedi. Tekrar dene.'));
    }, TIMEOUT_MS);
    const fail = () => {
      clearTimeout(timer);
      reject(new ApiError('337.com adresine bağlanılamadı. İnternetini kontrol et.'));
    };
    req.setHeader('Referer', `${base}/`);
    if (cookies) req.setHeader('Cookie', cookies);
    req.on('error', fail);
    req.on('response', (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('error', fail);
      res.on('aborted', fail);
      res.on('end', () => {
        clearTimeout(timer);
        if (res.statusCode !== 200) {
          reject(new ApiError(`337.com hata verdi (HTTP ${res.statusCode}).`));
          return;
        }
        resolve({ body: Buffer.concat(chunks).toString('utf8'), headers: res.headers });
      });
    });
    if (form) {
      req.setHeader('Content-Type', 'application/x-www-form-urlencoded');
      req.write(querystring.stringify(form));
    }
    req.end();
  });
}

function parseJson(body) {
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new ApiError('337.com beklenmeyen bir yanıt verdi.');
  }
}

async function login(username, password) {
  const { body, headers } = await request('POST', '/api.php', {
    form: { a: '1002', username, password },
  });
  const data = parseJson(body);
  if (data.error !== 0) {
    if (data.error === 102 || data.error === 104) {
      throw new ApiError('Kullanıcı adı veya şifre yanlış.', data.error);
    }
    if (data.error === 103) {
      throw new ApiError('Çok fazla deneme yapıldı. 1 saat sonra tekrar dene.', 103);
    }
    throw new ApiError(`Giriş yapılamadı: ${data.msg || 'bilinmeyen hata'} (${data.error})`, data.error);
  }
  const jar = new Map();
  [].concat(headers['set-cookie'] || []).forEach((line) => {
    const pair = line.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1));
  });
  if (!jar.size) throw new ApiError('337.com oturum bilgisi göndermedi.');
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function gameUrl(cookies, serverId) {
  const { body } = await request(
    'GET',
    `/api.php?a=1024&serverId=${encodeURIComponent(serverId)}&lang=tr`,
    { cookies: `__337_lang__=tr; ${cookies}` },
  );
  const data = parseJson(body);
  if (data.error !== 0 || !data.front_url) {
    throw new ApiError(`Sunucu açılamadı: ${data.msg || 'kapalı olabilir'} (${data.error})`, data.error);
  }
  const url = data.front_url.replace(/^roadclient:\/\//, '');
  if (!/^https?:\/\//i.test(url)) throw new ApiError('Oyun adresi geçersiz.');
  return url;
}

const decode = (s) =>
  s.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();

// Liste giriş yapmış hesabın sayfasından okunur.
async function servers(cookies) {
  const { body } = await request('GET', '/', { cookies: `__337_lang__=tr; ${cookies}` });
  const list = [];
  const re = /<a\s+id=["']server-id-(\d+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(body))) {
    if (!list.some((s) => s.id === m[1])) list.push({ id: m[1], name: decode(m[2]) });
  }
  if (!list.length) throw new ApiError('Sunucu listesi alınamadı.');
  return list;
}

module.exports = { login, gameUrl, servers, setBase: (b) => { base = b; } };
