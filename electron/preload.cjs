const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('hadirDesktop', {
  platform: process.platform,
  isElectron: true,
});
