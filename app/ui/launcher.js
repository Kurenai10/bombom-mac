const $ = (id) => document.getElementById(id);

const call = async (name, ...args) => {
  const r = await bombom[name](...args);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

const message = (text, info) => {
  $('message').textContent = text;
  $('message').className = info ? 'info' : '';
};

// Chrome 85'te replaceChildren yok.
const fill = (el, children) => {
  el.textContent = '';
  el.append(...children);
};

function step(choosingServer) {
  $('form').hidden = choosingServer;
  $('serverForm').hidden = !choosingServer;
  $(choosingServer ? 'play' : 'username').focus();
}

async function busy(text, work) {
  document.body.classList.add('busy');
  message(text, true);
  try {
    await work();
    message('');
  } catch (e) {
    message(e.message);
  }
  document.body.classList.remove('busy');
}

// 1. adım: giriş yap, ardından o hesabın sunucularını getir.
const login = (account) => busy(`${account.username} giriş yapıyor…`, async () => {
  try {
    const { servers, lastServer } = await call('login', account);
    fill($('server'), servers.map((s) => new Option(s.name, s.id, false, s.id === lastServer)));
    $('who').textContent = account.username;
    $('password').value = '';
    step(true);
  } finally {
    await showAccounts();
  }
});

async function showAccounts(list) {
  const accounts = list || (await call('accounts'));
  $('empty').hidden = accounts.length > 0;
  fill($('accounts'), accounts.map(({ username }) => {
    const li = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = username;
    const enter = document.createElement('button');
    enter.className = 'primary';
    enter.textContent = 'Gir';
    enter.onclick = () => login({ username });
    const remove = document.createElement('button');
    remove.textContent = 'Sil';
    remove.onclick = async () => {
      try {
        await showAccounts(await call('remove', username));
      } catch (e) {
        message(e.message);
      }
    };
    li.append(name, enter, remove);
    return li;
  }));
}

$('form').onsubmit = (e) => {
  e.preventDefault();
  login({
    username: $('username').value.trim(),
    password: $('password').value,
    save: $('save').checked,
  });
};

// 2. adım: seçilen sunucuyla oyunu aç.
$('serverForm').onsubmit = (e) => {
  e.preventDefault();
  const option = $('server').selectedOptions[0];
  busy('Oyun açılıyor…', async () => {
    await call('play', { serverId: option.value, serverName: option.textContent });
    step(false);
  });
};

$('back').onclick = () => {
  message('');
  step(false);
};

$('another').onclick = () => call('newLauncher').catch((e) => message(e.message));
// Başka launcher'da kaydedilen hesaplar burada da görünsün.
window.onfocus = () => showAccounts().catch((e) => message(e.message));

showAccounts().catch((e) => message(e.message));
