const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("launcherAPI", {
  getApps: () => ipcRenderer.invoke("get-apps"),
  saveApps: (apps) => ipcRenderer.invoke("save-apps", apps),
  pickApp: () => ipcRenderer.invoke("pick-app"),
  pickIcon: () => ipcRenderer.invoke("pick-icon"),
  getAppIcon: (target) => ipcRenderer.invoke("get-app-icon", target),
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  launchApp: (target) => ipcRenderer.invoke("launch-app", target),
  openFolder: (target) => ipcRenderer.invoke("open-folder", target),
  minimize: () => ipcRenderer.invoke("minimize-window"),
  maximize: () => ipcRenderer.invoke("maximize-window"),
  close: () => ipcRenderer.invoke("close-window"),
  getPlatformInfo: () => ipcRenderer.invoke("get-platform-info"),
  getSettings: () => ipcRenderer.invoke("get-settings"),
  saveSettings: (settings) => ipcRenderer.invoke("save-settings", settings),
  getProfiles: () => ipcRenderer.invoke("get-profiles"),
  saveProfiles: (profiles) => ipcRenderer.invoke("save-profiles", profiles),
  getMultiLaunchGroups: () => ipcRenderer.invoke("get-multi-launch-groups"),
  saveMultiLaunchGroups: (groups) =>
    ipcRenderer.invoke("save-multi-launch-groups", groups),
  setLockPin: (pin) => ipcRenderer.invoke("set-lock-pin", pin),
  removeLockPin: () => ipcRenderer.invoke("remove-lock-pin"),
  verifyLockPin: (pin) => ipcRenderer.invoke("verify-lock-pin", pin),
  onGlobalShortcut: (callback) => ipcRenderer.on("global-shortcut", callback),
  closeAfterLaunch: () => ipcRenderer.invoke("close-after-launch"),
  minimizeAfterLaunch: () => ipcRenderer.invoke("minimize-after-launch"),
  resetSettings: () => ipcRenderer.invoke("reset-settings"),
  clearCache: () => ipcRenderer.invoke("clear-cache"),
});
