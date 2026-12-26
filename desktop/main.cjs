const { app, BrowserWindow, Menu, shell } = require("electron");
const path = require("node:path");

const isMac = process.platform === "darwin";

// Menus come with shortcuts, and those would win over the lessons. Windows and Linux
// need no menu. On a Mac every menu shortcut uses Command, which Emacs keys never do.
Menu.setApplicationMenu(
  isMac
    ? Menu.buildFromTemplate([
        { role: "appMenu" },
        { label: "View", submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] },
        { role: "windowMenu" },
      ])
    : null,
);

function createWindow() {
  const window = new BrowserWindow({
    width: 1000,
    height: 860,
    minWidth: 480,
    minHeight: 480,
    title: "Emacs Dojo",
    backgroundColor: "#1f242d",
    icon: path.join(__dirname, "../dist/icon.png"),
    webPreferences: { spellcheck: false },
  });
  window.loadFile(path.join(__dirname, "../dist/index.html"));
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
}

if (app.requestSingleInstanceLock()) {
  app.whenReady().then(createWindow);
  app.on("second-instance", () => BrowserWindow.getAllWindows()[0]?.focus());
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  app.on("window-all-closed", () => app.quit());
} else {
  app.quit();
}
