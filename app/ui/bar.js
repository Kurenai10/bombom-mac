const q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
$('user').textContent = q.get('user');
$('server').textContent = q.get('server');
$('refresh').onclick = () => bombom.refresh();
bombom.onStatus((text) => {
  $('status').textContent = text;
  $('refresh').disabled = text === 'Yenileniyor…';
});
