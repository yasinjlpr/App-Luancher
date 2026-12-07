const {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  dialog,
  globalShortcut,
} = require("electron");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { pathToFileURL } = require("url");

const DATA_FILE = path.join(app.getPath("userData"), "apps.json");
const SETTINGS_FILE = path.join(app.getPath("userData"), "settings.json");
const PROFILES_FILE = path.join(app.getPath("userData"), "profiles.json");
const GROUPS_FILE = path.join(app.getPath("userData"), "groups.json");
const ICON_CACHE = path.join(app.getPath("userData"), "icon-cache");
const SESSION_DATA = path.join(app.getPath("userData"), "session-data");
const MAX_APPS = 500;
const MAX_ICON_LENGTH = 5 * 1024 * 1024;
let activeGlobalShortcut = "";

// Keep Chromium cache/session files separate from launcher data.
// Create it before Electron starts using the session path.
try {
  fs.mkdirSync(SESSION_DATA, { recursive: true });
  app.setPath("sessionData", SESSION_DATA);
} catch (error) {
  console.error("Could not prepare session data directory:", error);
}

const DEFAULT_SETTINGS = {
  theme: "classic",
  appLaunchBehavior: "none",
  gameLaunchBehavior: "none",
  animation: "dynamic",
  background: "theme",
  layout: "comfortable",
  shortcut: "CommandOrControl+Space",
  lockEnabled: false,
  pinHash: "",
  activeProfileId: "all",
};

function writeJsonAtomic(filePath, value) {
  const tempFile = `${filePath}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(value, null, 2), "utf8");
  fs.renameSync(tempFile, filePath);
}

function ensureStorage() {
  fs.mkdirSync(ICON_CACHE, { recursive: true });

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, "[]", "utf8");
  }

  if (!fs.existsSync(PROFILES_FILE)) {
    fs.writeFileSync(
      PROFILES_FILE,
      JSON.stringify([{ id: "all", name: "All Apps", appIds: [] }], null, 2),
      "utf8",
    );
  }

  if (!fs.existsSync(GROUPS_FILE)) {
    fs.writeFileSync(GROUPS_FILE, "[]", "utf8");
  }

  if (!fs.existsSync(SETTINGS_FILE)) {
    fs.writeFileSync(
      SETTINGS_FILE,
      JSON.stringify(DEFAULT_SETTINGS, null, 2),
      "utf8",
    );
  }
}

function normalizeApp(item) {
  if (!item || typeof item !== "object") return null;

  const filePath = typeof item.path === "string" ? item.path.trim() : "";
  const name = typeof item.name === "string" ? item.name.trim() : "";

  if (!filePath || !name || filePath.length > 32767 || name.length > 100) return null;

  return {
    id: typeof item.id === "string" && item.id.length <= 100 && item.id
      ? item.id
      : crypto.randomUUID(),
    name,
    path: filePath,
    category: ["development", "design", "games", "office", "other"].includes(
      item.category,
    )
      ? item.category
      : "other",
    icon:
      typeof item.icon === "string" && item.icon.length <= MAX_ICON_LENGTH
        ? item.icon
        : "",
    favorite: item.favorite === true,
    lastUsed: typeof item.lastUsed === "string" ? item.lastUsed : null,
    launchCount: Number.isFinite(item.launchCount) ? item.launchCount : 0,
    addedAt:
      typeof item.addedAt === "string"
        ? item.addedAt
        : new Date().toISOString(),
  };
}

function loadApps() {
  ensureStorage();

  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(parsed)
      ? parsed.map(normalizeApp).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function saveApps(apps) {
  if (!Array.isArray(apps)) throw new TypeError("Applications must be an array.");
  if (apps.length > MAX_APPS) throw new RangeError(`A maximum of ${MAX_APPS} applications is supported.`);

  const safeApps = apps.map(normalizeApp).filter(Boolean);
  const ids = new Set();
  const paths = new Set();
  for (const item of safeApps) {
    const normalizedPath = item.path.toLowerCase();
    if (ids.has(item.id)) throw new Error("Duplicate application ID detected.");
    if (paths.has(normalizedPath)) throw new Error(`Application already exists: ${item.name}`);
    ids.add(item.id);
    paths.add(normalizedPath);
  }
  writeJsonAtomic(DATA_FILE, safeApps);

  return true;
}

function loadSettings() {
  ensureStorage();

  try {
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
    return {
      ...DEFAULT_SETTINGS,
      ...(parsed && typeof parsed === "object" ? parsed : {}),
    };
  } catch {
    fs.writeFileSync(
      SETTINGS_FILE,
      JSON.stringify(DEFAULT_SETTINGS, null, 2),
      "utf8",
    );
    return { ...DEFAULT_SETTINGS };
  }
}

const VALID_THEMES = new Set([
  "classic",
  "light",
  "dark",
  "normal",
  "elegant",
  "midnight",
  "ocean",
  "purple",
  "amoled",
]);

function hashPin(pin, salt = crypto.randomBytes(16).toString("hex")) {
  const derived = crypto.scryptSync(String(pin), salt, 64);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

function verifyPinHash(pin, storedHash) {
  if (typeof storedHash !== "string" || !storedHash) return false;

  if (storedHash.startsWith("scrypt$")) {
    const [, salt, expectedHex] = storedHash.split("$");
    if (!salt || !/^[a-f0-9]{128}$/i.test(expectedHex || "")) return false;
    const actual = crypto.scryptSync(String(pin), salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
  }

  // Backward compatibility for existing installations using the old SHA-256 PIN hash.
  const legacy = crypto.createHash("sha256").update(String(pin)).digest("hex");
  const actual = Buffer.from(legacy, "hex");
  const expected = Buffer.from(storedHash, "hex");
  return expected.length === actual.length && expected.length > 0 &&
    crypto.timingSafeEqual(actual, expected);
}

function normalizeProfiles(profiles) {
  if (!Array.isArray(profiles))
    return [{ id: "all", name: "All Apps", appIds: [] }];
  const safe = profiles.map((profile) => ({
    id:
      typeof profile?.id === "string" && profile.id && profile.id.length <= 100
        ? profile.id
        : crypto.randomUUID(),
    name:
      typeof profile?.name === "string" && profile.name.trim()
        ? profile.name.trim().slice(0, 32)
        : "Workspace",
    appIds: Array.isArray(profile?.appIds)
      ? profile.appIds.filter((id) => typeof id === "string")
      : [],
  }));
  if (!safe.some((profile) => profile.id === "all"))
    safe.unshift({ id: "all", name: "All Apps", appIds: [] });
  return safe;
}

function loadProfiles() {
  ensureStorage();
  try {
    return normalizeProfiles(
      JSON.parse(fs.readFileSync(PROFILES_FILE, "utf8")),
    );
  } catch {
    return [{ id: "all", name: "All Apps", appIds: [] }];
  }
}

function saveProfiles(profiles) {
  if (!Array.isArray(profiles)) throw new TypeError("Profiles must be an array.");
  if (profiles.length > 100) throw new RangeError("A maximum of 100 profiles is supported.");
  const safe = normalizeProfiles(profiles);
  writeJsonAtomic(PROFILES_FILE, safe);
  return safe;
}

function normalizeGroups(groups) {
  if (!Array.isArray(groups)) return [];
  return groups
    .map((group) => ({
      id:
        typeof group?.id === "string" && group.id
          ? group.id
          : crypto.randomUUID(),
      name:
        typeof group?.name === "string" && group.name.trim()
          ? group.name.trim().slice(0, 40)
          : "Multi Launch",
      appIds: Array.isArray(group?.appIds)
        ? [...new Set(group.appIds.filter((id) => typeof id === "string").slice(0, MAX_APPS))]
        : [],
      icon:
        typeof group?.icon === "string" && group.icon.length <= MAX_ICON_LENGTH
          ? group.icon
          : "",
      createdAt:
        typeof group?.createdAt === "string"
          ? group.createdAt
          : new Date().toISOString(),
    }))
    .filter((group) => group.appIds.length > 0);
}

function loadGroups() {
  ensureStorage();
  try {
    return normalizeGroups(JSON.parse(fs.readFileSync(GROUPS_FILE, "utf8")));
  } catch {
    return [];
  }
}

function saveGroups(groups) {
  if (!Array.isArray(groups)) throw new TypeError("Multi Launch groups must be an array.");
  if (groups.length > 100) throw new RangeError("A maximum of 100 Multi Launch groups is supported.");
  const safe = normalizeGroups(groups);
  writeJsonAtomic(GROUPS_FILE, safe);
  return safe;
}

function saveSettings(settings) {
  const theme = VALID_THEMES.has(settings?.theme)
    ? settings.theme
    : DEFAULT_SETTINGS.theme;
  const animations = new Set(["off", "subtle", "dynamic", "cinematic"]);
  const backgrounds = new Set(["theme", "gradient", "aurora", "grid"]);
  const layouts = new Set(["comfortable", "compact", "large"]);
  const shortcut =
    typeof settings?.shortcut === "string" && settings.shortcut.trim()
      ? settings.shortcut.trim()
      : DEFAULT_SETTINGS.shortcut;
  const safeSettings = {
    ...DEFAULT_SETTINGS,
    theme,
    appLaunchBehavior: ["none", "close", "minimize"].includes(settings?.appLaunchBehavior)
      ? settings.appLaunchBehavior
      : settings?.closeAfterLaunch === true
        ? "close"
        : DEFAULT_SETTINGS.appLaunchBehavior,
    gameLaunchBehavior: ["none", "close", "minimize"].includes(settings?.gameLaunchBehavior)
      ? settings.gameLaunchBehavior
      : settings?.closeAfterLaunch === true
        ? "close"
        : DEFAULT_SETTINGS.gameLaunchBehavior,
    animation: animations.has(settings?.animation)
      ? settings.animation
      : DEFAULT_SETTINGS.animation,
    background: backgrounds.has(settings?.background)
      ? settings.background
      : DEFAULT_SETTINGS.background,
    layout: layouts.has(settings?.layout)
      ? settings.layout
      : DEFAULT_SETTINGS.layout,
    shortcut,
    lockEnabled:
      settings?.lockEnabled === true &&
      typeof settings?.pinHash === "string" &&
      settings.pinHash.length > 0,
    pinHash: typeof settings?.pinHash === "string" ? settings.pinHash : "",
    activeProfileId:
      typeof settings?.activeProfileId === "string"
        ? settings.activeProfileId
        : "all",
  };
  if (!registerGlobalShortcut(safeSettings.shortcut)) {
    throw new Error("The selected global shortcut is unavailable or invalid.");
  }
  writeJsonAtomic(SETTINGS_FILE, safeSettings);
  return safeSettings;
}

function registerGlobalShortcut(accelerator) {
  const next = typeof accelerator === "string" ? accelerator.trim() : "";
  if (!next) return false;
  if (next === activeGlobalShortcut) return true;

  const callback = () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send("global-shortcut");
  };

  const previous = activeGlobalShortcut;
  try {
    globalShortcut.unregisterAll();
    const registered = globalShortcut.register(next, callback);
    if (!registered) {
      if (previous) globalShortcut.register(previous, callback);
      return false;
    }
    activeGlobalShortcut = next;
    return true;
  } catch (error) {
    console.warn("Global shortcut registration failed:", error.message);
    try {
      globalShortcut.unregisterAll();
      if (previous) globalShortcut.register(previous, callback);
    } catch {}
    return false;
  }
}

function registerIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const expectedUrl = pathToFileURL(path.join(__dirname, "index.html")).href;
    if (event.senderFrame?.url !== expectedUrl) {
      throw new Error("Blocked IPC request from an untrusted frame.");
    }
    return handler(event, ...args);
  });
}

function fileToDataURL(file) {
  try {
    const buffer = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    const mime =
      {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
        ".ico": "image/x-icon",
      }[ext] || "application/octet-stream";

    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch {
    return "";
  }
}

// ===== اصلاح تابع getFileIcon برای کیفیت بالا و پشتیبانی از .lnk =====
async function getFileIcon(filePath) {
  try {
    let targetPath = filePath;

    // اگر فایل .lnk هست، مسیر واقعی رو پیدا کن
    if (filePath.toLowerCase().endsWith(".lnk")) {
      try {
        const shortcut = shell.readShortcutLink(filePath);
        if (shortcut && shortcut.target) {
          targetPath = shortcut.target;
        }
      } catch {}
    }

    // استفاده از سایز "large" و toPNG برای کیفیت بهتر
    const icon = await app.getFileIcon(targetPath, { size: "large" });
    if (icon && !icon.isEmpty()) {
      const pngBuffer = icon.toPNG();
      return `data:image/png;base64,${pngBuffer.toString("base64")}`;
    }
  } catch (error) {
    console.warn("Icon extraction failed:", error);
  }

  // آیکون پیش‌فرض (یک مربع ساده)
  return "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgdmlld0JveD0iMCAwIDI0IDI0IiBmaWxsPSJub25lIiBzdHJva2U9IiM1ZWVhZDQiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cmVjdCB4PSI0IiB5PSI0IiB3aWR0aD0iMTYiIGhlaWdodD0iMTYiLz48L3N2Zz4=";
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#0a0a0b",
    frame: false,
    show: false,
    title: "App Launcher",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, navigationUrl) => {
    const trustedUrl = pathToFileURL(path.join(__dirname, "index.html")).href;
    if (navigationUrl !== trustedUrl) event.preventDefault();
  });
  win.once("ready-to-show", () => win.show());
  await win.loadFile(path.join(__dirname, "index.html"));
}

app.whenReady().then(() => {
  ensureStorage();
  registerGlobalShortcut(loadSettings().shortcut);

  registerIpc("get-apps", () => {
    try {
      return loadApps();
    } catch (error) {
      console.error("get-apps failed:", error);
      return [];
    }
  });

  registerIpc("save-apps", (_, apps) => {
    try {
      return { ok: true, apps: (saveApps(apps), loadApps()) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("pick-app", async () => {
    const result = await dialog.showOpenDialog({
      title: "Select an application",
      properties: ["openFile"],
      filters: [
        {
          name: "Windows Applications",
          extensions: ["exe", "lnk", "bat", "cmd", "msi", "com"],
        },
        { name: "All Files", extensions: ["*"] },
      ],
    });

    if (result.canceled || !result.filePaths.length) return null;

    const filePath = result.filePaths[0];

    return {
      path: filePath,
      name: path.basename(filePath, path.extname(filePath)),
      icon: await getFileIcon(filePath), // ← کیفیت بالا
    };
  });

  registerIpc("pick-icon", async () => {
    const result = await dialog.showOpenDialog({
      title: "Choose an icon",
      properties: ["openFile"],
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "ico"],
        },
      ],
    });

    if (result.canceled || !result.filePaths.length) return null;

    return {
      path: result.filePaths[0],
      data: fileToDataURL(result.filePaths[0]),
    };
  });

  registerIpc("get-app-icon", async (_, target) => {
    if (typeof target !== "string" || !target || !fs.existsSync(target)) {
      return "";
    }
    return getFileIcon(target);
  });

  registerIpc("launch-app", async (_, target) => {
    if (typeof target !== "string" || !target.trim()) {
      return { ok: false, error: "No application was selected." };
    }

    if (!fs.existsSync(target)) {
      return { ok: false, error: "The application file no longer exists." };
    }

    try {
      const error = await shell.openPath(target);
      return error ? { ok: false, error } : { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error.message || "Could not launch application.",
      };
    }
  });

  registerIpc("open-folder", async (_, target) => {
    if (typeof target !== "string" || !target) return false;

    try {
      if (!fs.existsSync(target)) return false;
      shell.showItemInFolder(target);
      return true;
    } catch {
      return false;
    }
  });

  registerIpc("minimize-window", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize();
  });

  registerIpc("maximize-window", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return false;
    win.isMaximized() ? win.unmaximize() : win.maximize();
    return win.isMaximized();
  });

  registerIpc("close-window", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close();
  });

  registerIpc("get-settings", () => {
    try {
      return { settings: loadSettings(), profiles: loadProfiles() };
    } catch (error) {
      console.error("get-settings failed:", error);
      return { settings: { ...DEFAULT_SETTINGS }, profiles: [{ id: "all", name: "All Apps", appIds: [] }] };
    }
  });

  registerIpc("get-profiles", () => {
    try { return loadProfiles(); }
    catch (error) { console.error("get-profiles failed:", error); return [{ id: "all", name: "All Apps", appIds: [] }]; }
  });
  registerIpc("save-profiles", (_, profiles) => {
    try {
      return { ok: true, profiles: saveProfiles(profiles) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("get-multi-launch-groups", () => {
    try { return loadGroups(); }
    catch (error) { console.error("get-multi-launch-groups failed:", error); return []; }
  });
  registerIpc("save-multi-launch-groups", (_, groups) => {
    try {
      return { ok: true, groups: saveGroups(groups) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("set-lock-pin", (_, pin) => {
    try {
      const value = String(pin || "").trim();
      if (!/^\d{4,8}$/.test(value))
        return { ok: false, error: "PIN must contain 4 to 8 digits." };
      const settings = loadSettings();
      settings.lockEnabled = true;
      settings.pinHash = hashPin(value);
      return { ok: true, settings: saveSettings(settings) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("remove-lock-pin", () => {
    try {
      const settings = loadSettings();
      settings.lockEnabled = false;
      settings.pinHash = "";
      return { ok: true, settings: saveSettings(settings) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("verify-lock-pin", (_, pin) => {
    const settings = loadSettings();
    if (!settings.lockEnabled || !verifyPinHash(String(pin || ""), settings.pinHash)) {
      return false;
    }
    if (!settings.pinHash.startsWith("scrypt$")) {
      settings.pinHash = hashPin(String(pin || ""));
      saveSettings(settings);
    }
    return true;
  });

  registerIpc("save-settings", (_, settings) => {
    try {
      return { ok: true, settings: saveSettings(settings) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("close-after-launch", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.close();
    return true;
  });

  registerIpc("minimize-after-launch", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.minimize();
    return true;
  });

  registerIpc("reset-settings", () => {
    try {
      return { ok: true, settings: saveSettings(DEFAULT_SETTINGS) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("clear-cache", async (event) => {
    try {
      fs.rmSync(ICON_CACHE, { recursive: true, force: true });
      fs.mkdirSync(ICON_CACHE, { recursive: true });

      const win = BrowserWindow.fromWebContents(event.sender);
      if (win && !win.isDestroyed()) {
        await win.webContents.session.clearCache();
      }

      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  registerIpc("get-platform-info", () => ({
    platform: process.platform,
    version: app.getVersion(),
    dataFile: DATA_FILE,
  }));

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => globalShortcut.unregisterAll());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
