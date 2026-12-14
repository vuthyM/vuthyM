/* vdm for Mac and Windows: a window around the same single HTML file the website serves.
   Opening a folder uses the browser engine's own folder picker, so your notes stay on your computer.
   Connecting to your own server from here is allowed without the browser's cross-site rule (the app only ever talks to the folder you
   pick and the server address you type). */
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('node:path');

function create() {
  const win = new BrowserWindow({
    width: 1500, height: 940, minWidth: 900, minHeight: 600, backgroundColor: '#09090b', title: 'vdm',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: false },
  });
  win.loadFile(path.join(__dirname, 'app.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));
  create();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
