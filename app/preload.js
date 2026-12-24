const { contextBridge, ipcRenderer } = require('electron');

// Sonuç { ok, value, error } olarak döner; köprüden atılan hatanın metni bozuluyor.
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);

// Köprü yalnızca kendi ekranlarımıza açılır.
if (window.location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('bombom', {
    accounts: call('accounts'),
    login: call('login'),
    remove: call('remove'),
    play: call('play'),
    newLauncher: call('new-launcher'),
    refresh: () => ipcRenderer.send('refresh'),
    onStatus: (fn) => { ipcRenderer.on('status', (e, text) => fn(text)); },
  });
}
