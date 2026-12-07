const state = {
  apps: [],
  filter: "all",
  search: "",
  sort: "manual",
  selectedIndex: null,
  dragIndex: null,
  customIcon: "",
  renameIndex: null,
  settings: {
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
  },
  profiles: [{ id: "all", name: "All Apps", appIds: [] }],
  multiLaunchGroups: [],
  selectedGroupId: null,
  locked: false,
};

const $ = (id) => document.getElementById(id);
const grid = $("appsGrid");
const emptyState = $("emptyState");
const modal = $("modal");
const contextMenu = $("contextMenu");
const toast = $("toast");

document.addEventListener("DOMContentLoaded", init);

if (window.launcherAPI?.onGlobalShortcut) {
  window.launcherAPI.onGlobalShortcut(() => {
    if (state.settings.lockEnabled) showLock();
    else {
      $("searchInput").focus();
      $("searchInput").select();
    }
  });
}

async function init() {
  try {
    const loadedApps = await window.launcherAPI.getApps();
    state.apps = normalizeApps(loadedApps);

    const loaded = await window.launcherAPI.getSettings();
    state.settings = normalizeSettings(loaded?.settings || loaded);
    state.profiles = normalizeProfiles(
      loaded?.profiles || (await window.launcherAPI.getProfiles()),
    );
    state.multiLaunchGroups = normalizeGroups(
      await window.launcherAPI.getMultiLaunchGroups(),
    );

    applyTheme();
    applyExperience();
    syncProfilesUI();
    if (state.settings.lockEnabled) showLock();
    syncSettingsUI();
    bindEvents();
    setupDragAndDrop();
    render();
    refreshMissingIcons();
  } catch (error) {
    console.error(error);
    showToast("Launcher could not load its data.");
  }
}

function normalizeApps(apps) {
  return Array.isArray(apps)
    ? apps.filter(Boolean).map((app) => ({
        id: app.id || makeId(),
        name: String(app.name || "Application"),
        path: String(app.path || ""),
        category: [
          "development",
          "design",
          "games",
          "office",
          "other",
        ].includes(app.category)
          ? app.category
          : "other",
        icon: typeof app.icon === "string" ? app.icon : "",
        favorite: app.favorite === true,
        lastUsed: app.lastUsed || null,
        launchCount: Number.isFinite(app.launchCount) ? app.launchCount : 0,
        addedAt: app.addedAt || new Date().toISOString(),
      }))
    : [];
}

const THEMES = {
  classic: { file: "styles/classic.css" },
  light: { file: "styles/light.css" },
  dark: { file: "styles/Dark Minimalism.css", light: false },
  normal: { file: "styles/normal.css", light: false },
  elegant: { file: "styles/elegant.css", light: false },
  midnight: { file: "styles/Midnight.css", light: false },
  ocean: { file: "styles/Ocean.css", light: false },
  purple: { file: "styles/Purple.css", light: false },
  amoled: { file: "styles/AMOLED.css", light: false },
};

function normalizeSettings(settings) {
  const theme = THEMES[settings?.theme] ? settings.theme : "classic";
  return {
    theme,
    appLaunchBehavior: ["none", "close", "minimize"].includes(settings?.appLaunchBehavior)
      ? settings.appLaunchBehavior
      : settings?.closeAfterLaunch === true
        ? "close"
        : "none",
    gameLaunchBehavior: ["none", "close", "minimize"].includes(settings?.gameLaunchBehavior)
      ? settings.gameLaunchBehavior
      : settings?.closeAfterLaunch === true
        ? "close"
        : "none",
    animation: ["off", "subtle", "dynamic", "cinematic"].includes(
      settings?.animation,
    )
      ? settings.animation
      : "dynamic",
    background: ["theme", "gradient", "aurora", "grid"].includes(
      settings?.background,
    )
      ? settings.background
      : "theme",
    layout: ["comfortable", "compact", "large"].includes(settings?.layout)
      ? settings.layout
      : "comfortable",
    shortcut: settings?.shortcut || "CommandOrControl+Space",
    lockEnabled: settings?.lockEnabled === true,
    pinHash: settings?.pinHash || "",
    activeProfileId: settings?.activeProfileId || "all",
  };
}

function normalizeGroups(groups) {
  return Array.isArray(groups)
    ? groups
        .map((group) => ({
          id: group.id || makeId(),
          name: String(group.name || "Multi Launch"),
          appIds: Array.isArray(group.appIds) ? [...new Set(group.appIds)] : [],
          icon: typeof group.icon === "string" ? group.icon : "",
          createdAt: group.createdAt || new Date().toISOString(),
        }))
        .filter((group) => group.appIds.length > 0)
    : [];
}

function normalizeProfiles(profiles) {
  const list = Array.isArray(profiles) ? profiles : [];
  const safe = list.map((profile) => ({
    id: profile.id || makeId(),
    name: String(profile.name || "Workspace"),
    appIds: Array.isArray(profile.appIds) ? profile.appIds : [],
  }));
  if (!safe.some((profile) => profile.id === "all"))
    safe.unshift({ id: "all", name: "All Apps", appIds: [] });
  return safe;
}

function makeId() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `app-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function bindEvents() {
  $("addBtn").onclick = openModal;
  $("emptyAddBtn").onclick = openModal;
  $("modalClose").onclick = closeModal;
  $("cancelBtn").onclick = closeModal;
  $("browseBtn").onclick = browseApp;
  $("iconBtn").onclick = browseIcon;
  $("saveBtn").onclick = addApp;
  $("renameClose").onclick = closeRenameModal;
  $("renameCancel").onclick = closeRenameModal;
  $("renameSave").onclick = saveRename;
  $("renameInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") saveRename();
    if (event.key === "Escape") closeRenameModal();
  });

  $("minimizeBtn").onclick = () => window.launcherAPI.minimize();
  $("maximizeBtn").onclick = () => window.launcherAPI.maximize();
  $("closeBtn").onclick = () => window.launcherAPI.close();

  $("settingsBtn").onclick = openSettings;
  $("quickLaunchAdd").onclick = openModal;
  $("multiLaunchBtn").onclick = () => openMultiLaunchModal();
  $("multiLaunchInlineAdd").onclick = () => openMultiLaunchModal();
  $("multiLaunchClose").onclick = closeMultiLaunchModal;
  $("multiLaunchCancel").onclick = closeMultiLaunchModal;
  $("multiLaunchSave").onclick = saveMultiLaunchGroup;
  $("multiLaunchModal").addEventListener("click", (event) => {
    if (event.target === $("multiLaunchModal")) closeMultiLaunchModal();
  });

  $("settingsClose").onclick = closeSettings;
  $("resetSettingsBtn").onclick = resetSettings;
  $("clearCacheBtn").onclick = clearCache;
  $("createProfileBtn").onclick = createProfile;
  $("customAppBtn").onclick = () => {
    closeSettings();
    openModal();
  };
  $("deleteProfileBtn").onclick = deleteProfile;
  $("settingsProfileSelect").onchange = switchProfileFromSettings;
  $("profileSelect").onchange = switchProfile;
  $("animationSelect").onchange = updateExperience;
  $("backgroundSelect").onchange = updateExperience;
  document
    .querySelectorAll(".layout-choice")
    .forEach(
      (button) => (button.onclick = () => setLayout(button.dataset.layout)),
    );
  $("setPinBtn").onclick = setPin;
  $("removePinBtn").onclick = removePin;
  $("unlockBtn").onclick = unlockLauncher;
  $("unlockPin").addEventListener("keydown", (e) => {
    if (e.key === "Enter") unlockLauncher();
  });

  $("appLaunchBehavior").onchange = updateLaunchBehavior;
  $("gameLaunchBehavior").onchange = updateLaunchBehavior;

  document.querySelectorAll(".settings-tab").forEach((button) => {
    button.onclick = () => {
      const tab = button.dataset.tab;
      document
        .querySelectorAll(".settings-tab")
        .forEach((x) => x.classList.toggle("active", x === button));
      document
        .querySelectorAll(".settings-page")
        .forEach((page) =>
          page.classList.toggle("active", page.dataset.page === tab),
        );
    };
  });

  document.querySelectorAll(".theme-choice").forEach((button) => {
    button.onclick = async () => {
      state.settings.theme = button.dataset.theme;
      applyTheme();
      await saveSettings();
      showToast("Theme saved.");
    };
  });

  $("searchInput").addEventListener("input", (event) => {
    state.search = event.target.value.toLowerCase().trim();
    render();
  });

  $("sortBtn").onclick = () => {
    const modes = ["manual", "name", "recent"];
    state.sort = modes[(modes.indexOf(state.sort) + 1) % modes.length];

    $("sortBtn").querySelector("span").textContent =
      state.sort === "manual"
        ? "Sort"
        : state.sort === "name"
          ? "Name"
          : "Recent";

    render();
  };

  $("viewBtn").onclick = () => {
    grid.classList.toggle("compact");
    $("viewBtn").querySelector("span").textContent = grid.classList.contains(
      "compact",
    )
      ? "Comfortable"
      : "Compact";
  };

  document.querySelectorAll(".side-item[data-filter]").forEach((button) => {
    button.onclick = () => {
      document
        .querySelectorAll(".side-item[data-filter]")
        .forEach((x) => x.classList.remove("active"));
      button.classList.add("active");
      state.filter = button.dataset.filter;
      render();
    };
  });

  $("settingsModal").addEventListener("click", (event) => {
    if (event.target === $("settingsModal")) closeSettings();
  });

  contextMenu.querySelectorAll("button").forEach((button) => {
    button.onclick = () => handleContextAction(button.dataset.action);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".context-menu")) hideContextMenu();
  });

  document.addEventListener("keydown", handleKeyboard);

  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });

  $("renameModal").addEventListener("click", (event) => {
    if (event.target === $("renameModal")) closeRenameModal();
  });
}

function openSettings() {
  syncSettingsUI();
  $("settingsModal").classList.remove("hidden");
}

function closeSettings() {
  $("settingsModal").classList.add("hidden");
}

function syncSettingsUI() {
  $("appLaunchBehavior").value = state.settings.appLaunchBehavior;
  $("gameLaunchBehavior").value = state.settings.gameLaunchBehavior;
  $("animationSelect").value = state.settings.animation;
  $("backgroundSelect").value = state.settings.background;
  $("lockStatusText").textContent = state.settings.lockEnabled
    ? "Locked with PIN"
    : "Unlocked";
  $("lockStatusDot").classList.toggle("on", state.settings.lockEnabled);
  document
    .querySelectorAll(".theme-choice")
    .forEach((button) =>
      button.classList.toggle(
        "active",
        button.dataset.theme === state.settings.theme,
      ),
    );
  document
    .querySelectorAll(".layout-choice")
    .forEach((button) =>
      button.classList.toggle(
        "active",
        button.dataset.layout === state.settings.layout,
      ),
    );
  syncProfilesUI();
  updateUsageStats();
}

function applyTheme() {
  const theme = THEMES[state.settings.theme] || THEMES.classic;
  const stylesheet = $("themeStylesheet");
  const root = document.documentElement;

  root.dataset.theme = state.settings.theme;

  if (stylesheet) {
    const nextHref = theme.file;
    if (!stylesheet.getAttribute("href").endsWith(nextHref)) {
      document.body.classList.remove("theme-changing");
      void document.body.offsetWidth;
      document.body.classList.add("theme-changing");
      stylesheet.setAttribute("href", nextHref);
      window.setTimeout(
        () => document.body.classList.remove("theme-changing"),
        650,
      );
    }
  }

  syncSettingsUI();
  applyExperience();
}

function applyExperience() {
  document.documentElement.dataset.animation = state.settings.animation;
  document.documentElement.dataset.background = state.settings.background;
  grid.classList.remove("layout-compact", "layout-large");
  if (state.settings.layout === "compact") grid.classList.add("layout-compact");
  if (state.settings.layout === "large") grid.classList.add("layout-large");
}

async function updateLaunchBehavior() {
  state.settings.appLaunchBehavior = $("appLaunchBehavior").value;
  state.settings.gameLaunchBehavior = $("gameLaunchBehavior").value;
  if (await saveSettings()) showToast("Launch behavior saved.");
}

function getLaunchBehavior(app) {
  return app?.category === "games"
    ? state.settings.gameLaunchBehavior
    : state.settings.appLaunchBehavior;
}

async function applyLaunchBehavior(app) {
  const behavior = getLaunchBehavior(app);
  if (behavior === "close") {
    await window.launcherAPI.closeAfterLaunch();
    return true;
  }
  if (behavior === "minimize") {
    await window.launcherAPI.minimizeAfterLaunch();
    return true;
  }
  return false;
}

async function updateExperience() {
  state.settings.animation = $("animationSelect").value;
  state.settings.background = $("backgroundSelect").value;
  applyExperience();
  if (await saveSettings()) showToast("Experience updated.");
}

async function setLayout(layout) {
  state.settings.layout = layout;
  applyExperience();
  await saveSettings();
}

async function resetSettings() {
  const confirmed = window.confirm(
    "Reset all launcher preferences to their defaults?",
  );
  if (!confirmed) return;

  const result = await window.launcherAPI.resetSettings();
  if (!result?.ok) {
    showToast(result?.error || "Could not reset settings.");
    return;
  }

  state.settings = normalizeSettings(result.settings);
  applyTheme();
  syncSettingsUI();
  showToast("Settings restored to defaults.");
}

async function clearCache() {
  const result = await window.launcherAPI.clearCache();
  if (!result?.ok) {
    showToast(result?.error || "Could not clear cache.");
    return;
  }

  showToast("Cache cleared successfully.");
}

async function saveSettings() {
  const result = await window.launcherAPI.saveSettings(state.settings);
  if (!result?.ok) {
    showToast(result?.error || "Could not save settings.");
    return false;
  }
  return true;
}

function render() {
  updateCounts();
  renderQuickLaunch();

  let apps = [...state.apps];

  const activeProfile = state.profiles.find(
    (profile) => profile.id === state.settings.activeProfileId,
  );
  if (activeProfile && activeProfile.id !== "all") {
    apps = apps.filter((app) => activeProfile.appIds.includes(app.id));
  }

  if (state.filter === "favorites") {
    apps = apps.filter((app) => app.favorite);
  } else if (state.filter === "recent") {
    apps = apps
      .filter((app) => app.lastUsed)
      .sort((a, b) => new Date(b.lastUsed) - new Date(a.lastUsed));
  } else if (
    ["development", "design", "games", "office", "other"].includes(state.filter)
  ) {
    apps = apps.filter((app) => app.category === state.filter);
  }

  if (state.search) {
    apps = apps.filter(
      (app) =>
        app.name.toLowerCase().includes(state.search) ||
        app.path.toLowerCase().includes(state.search) ||
        app.category.toLowerCase().includes(state.search),
    );
  }

  if (state.sort === "name") {
    apps.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  } else if (state.sort === "recent") {
    apps.sort((a, b) => new Date(b.lastUsed || 0) - new Date(a.lastUsed || 0));
  }

  grid.innerHTML = "";

  apps.forEach((app) => {
    const originalIndex = state.apps.indexOf(app);
    grid.appendChild(createCard(app, originalIndex));
  });

  const showGroups = state.filter === "all" && !state.search;
  renderMultiLaunchGroups(showGroups);

  const hasApps =
    apps.length > 0 || (showGroups && state.multiLaunchGroups.length > 0);
  emptyState.classList.toggle("hidden", hasApps);
  grid.classList.toggle("hidden", !hasApps);

  $("emptyState").querySelector("h2").textContent = state.search
    ? "No matching applications"
    : "No applications here";
}

function renderQuickLaunch() {
  const section = $("quickLaunchGrid");
  if (!section) return;

  const candidates = [...state.apps]
    .sort((a, b) => {
      const recentA = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
      const recentB = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      if (recentA !== recentB) return recentB - recentA;
      return (b.launchCount || 0) - (a.launchCount || 0);
    })
    .slice(0, 6);

  section.innerHTML = "";

  if (!candidates.length) {
    section.innerHTML = `
      <button class="quick-launch-empty" id="quickLaunchEmpty">
        <span>＋</span>
        <strong>Add your first application</strong>
        <small>Your most-used apps will appear here.</small>
      </button>`;
      return;
  }

  candidates.forEach((app) => {
    const card = document.createElement("button");
    card.className = "quick-launch-card";
    const icon = app.icon
      ? `<img src="${escapeAttr(app.icon)}" alt="" draggable="false" onerror="this.style.display='none'; this.parentElement.classList.add('icon-fallback');">`
      : `<span class="quick-launch-default">⌘</span>`;
    card.innerHTML = `
      <span class="quick-launch-icon">${icon}</span>
      <span class="quick-launch-info">
        <strong title="${escapeAttr(app.name)}">${escapeHtml(app.name)}</strong>
        <small>${escapeHtml(formatCategory(app.category))}</small>
      </span>
      ${app.favorite ? '<span class="quick-launch-star">★</span>' : ''}`;
    card.onclick = () => {
      const index = state.apps.indexOf(app);
      if (index >= 0) launch(index);
    };
    section.appendChild(card);
  });
}

function renderMultiLaunchGroups(show) {
  const section = $("multiLaunchSection");
  const container = $("multiLaunchGrid");
  if (!section || !container) return;
  section.classList.toggle(
    "hidden",
    !show || state.multiLaunchGroups.length === 0,
  );
  if (!show) return;

  container.innerHTML = "";
  state.multiLaunchGroups.forEach((group) => {
    const card = document.createElement("article");
    card.className = "multi-launch-card";
    card.dataset.groupId = group.id;
    const apps = group.appIds
      .map((id) => state.apps.find((app) => app.id === id))
      .filter(Boolean);
    const firstIcon = group.icon || apps.find((app) => app.icon)?.icon || "";
    const icon = firstIcon
      ? `<img src="${escapeAttr(firstIcon)}" alt="" draggable="false">`
      : `<span>🚀</span>`;
    card.innerHTML = `
            <button class="multi-launch-menu" title="Manage">•••</button>
            <div class="multi-launch-icon">${icon}<i>${apps.length}</i></div>
            <div class="multi-launch-name">${escapeHtml(group.name)}</div>
            <div class="multi-launch-meta">${apps.length} application${apps.length === 1 ? "" : "s"}</div>
        `;
    card.addEventListener("click", (event) => {
      if (event.target.closest(".multi-launch-menu")) return;
      launchMultiGroup(group.id);
    });
    card.querySelector(".multi-launch-menu").onclick = (event) => {
      event.stopPropagation();
      openMultiLaunchModal(group.id);
    };
    container.appendChild(card);
  });
}

function openMultiLaunchModal(groupId = null) {
  state.selectedGroupId = groupId;
  const group = state.multiLaunchGroups.find((item) => item.id === groupId);
  $("multiLaunchName").value = group?.name || "";
  $("multiLaunchSave").textContent = group
    ? "Save Changes"
    : "Create Multi Launch";
  $("multiLaunchDelete").classList.toggle("hidden", !group);
  $("multiLaunchDelete").onclick = async () => {
    if (!group || !confirm(`Delete "${group.name}"?`)) return;
    state.multiLaunchGroups = state.multiLaunchGroups.filter(
      (item) => item.id !== group.id,
    );
    await window.launcherAPI.saveMultiLaunchGroups(state.multiLaunchGroups);
    closeMultiLaunchModal();
    render();
    showToast("Multi Launch deleted.");
  };
  renderMultiLaunchPicker(group?.appIds || []);
  $("multiLaunchModal").classList.remove("hidden");
  setTimeout(() => $("multiLaunchName").focus(), 50);
}

function closeMultiLaunchModal() {
  $("multiLaunchModal").classList.add("hidden");
  state.selectedGroupId = null;
}

function renderMultiLaunchPicker(selectedIds) {
  const picker = $("multiLaunchPicker");
  picker.innerHTML = "";
  if (!state.apps.length) {
    picker.innerHTML = `<div class="multi-launch-empty">Add applications first, then create a Multi Launch.</div>`;
    return;
  }
  state.apps.forEach((app) => {
    const checked = selectedIds.includes(app.id);
    const row = document.createElement("label");
    row.className = `multi-picker-row ${checked ? "selected" : ""}`;
    row.innerHTML = `
            <input type="checkbox" value="${escapeAttr(app.id)}" ${checked ? "checked" : ""}>
            <span class="multi-picker-icon">${app.icon ? `<img src="${escapeAttr(app.icon)}" alt="">` : "⌘"}</span>
            <span><strong>${escapeHtml(app.name)}</strong><small>${escapeHtml(formatCategory(app.category))}</small></span>
        `;
    const input = row.querySelector("input");
    input.onchange = () => row.classList.toggle("selected", input.checked);
    picker.appendChild(row);
  });
}

async function saveMultiLaunchGroup() {
  const name = $("multiLaunchName").value.trim();
  const appIds = [
    ...$("multiLaunchPicker").querySelectorAll("input:checked"),
  ].map((input) => input.value);
  if (!name) return showToast("Enter a name for the Multi Launch.");
  if (appIds.length < 2) return showToast("Select at least two applications.");

  const existing = state.multiLaunchGroups.find(
    (group) => group.id === state.selectedGroupId,
  );
  if (existing) {
    existing.name = name;
    existing.appIds = appIds;
    existing.icon =
      state.apps.find((app) => app.id === appIds[0])?.icon ||
      existing.icon ||
      "";
  } else {
    state.multiLaunchGroups.push({
      id: makeId(),
      name,
      appIds,
      icon: state.apps.find((app) => app.id === appIds[0])?.icon || "",
      createdAt: new Date().toISOString(),
    });
  }
  const result = await window.launcherAPI.saveMultiLaunchGroups(
    state.multiLaunchGroups,
  );
  if (!result?.ok)
    return showToast(result?.error || "Could not save Multi Launch.");
  closeMultiLaunchModal();
  render();
  showToast(existing ? "Multi Launch updated." : "Multi Launch created.");
}

async function launchMultiGroup(groupId) {
  const group = state.multiLaunchGroups.find((item) => item.id === groupId);
  if (!group) return;
  const apps = group.appIds
    .map((id) => state.apps.find((app) => app.id === id))
    .filter(Boolean);
  if (!apps.length)
    return showToast("This Multi Launch has no valid applications.");

  const card = document.querySelector(
    `.multi-launch-card[data-group-id="${CSS.escape(group.id)}"]`,
  );
  card?.classList.add("launching");
  let launched = 0;
  for (const app of apps) {
    const result = await window.launcherAPI.launchApp(app.path);
    if (result?.ok) {
      app.lastUsed = new Date().toISOString();
      app.launchCount = (app.launchCount || 0) + 1;
      launched++;
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  await persist();
  setTimeout(() => card?.classList.remove("launching"), 650);
  showToast(`${launched}/${apps.length} applications started.`);
  if (launched > 0) {
    const behaviors = apps.map(getLaunchBehavior);
    if (behaviors.includes("close")) await window.launcherAPI.closeAfterLaunch();
    else if (behaviors.includes("minimize")) await window.launcherAPI.minimizeAfterLaunch();
  }
}

function updateCounts() {
  $("allCount").textContent = state.apps.length;
  $("favoriteCount").textContent = state.apps.filter(
    (app) => app.favorite,
  ).length;
}

function canReorder() {
  return state.sort === "manual" && state.filter === "all" && !state.search;
}

function createCard(app, index) {
  const card = document.createElement("article");
  card.className = "app-card";
  card.draggable = canReorder();
  card.dataset.index = index;
  card.style.setProperty("--card-index", String(Math.min(index, 12)));

  const ext = getExtension(app.path);
  const icon = app.icon
    ? `<img src="${escapeAttr(app.icon)}" alt="" draggable="false">`
    : `<span class="default-icon">⌘</span>`;

  card.innerHTML = `
        <button class="favorite ${app.favorite ? "active" : ""}" title="${app.favorite ? "Remove from favorites" : "Add to favorites"}">
            ${app.favorite ? "★" : "☆"}
        </button>
        <div class="app-icon">${icon}</div>
        <div class="app-name" title="${escapeAttr(app.name)}">${escapeHtml(app.name)}</div>
        <div class="app-type">${escapeHtml(formatCategory(app.category))} · ${escapeHtml(ext)}</div>
    `;

  card.addEventListener("click", (event) => {
    if (event.target.closest(".favorite")) return;
    launch(index);
  });

  card.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    state.selectedIndex = index;
    updateContextMenu();
    showContextMenu(event.clientX, event.clientY);
  });

  card.querySelector(".favorite").onclick = (event) => {
    event.stopPropagation();
    toggleFavorite(index);
  };

  if (canReorder()) {
    card.addEventListener("dragstart", () => {
      state.dragIndex = index;
      card.classList.add("dragging");
    });

    card.addEventListener("dragend", () => {
      state.dragIndex = null;
      card.classList.remove("dragging");
    });

    card.addEventListener("dragover", (event) => {
      event.preventDefault();
    });

    card.addEventListener("drop", async (event) => {
      event.preventDefault();

      if (state.dragIndex === null || state.dragIndex === index) return;

      const [moved] = state.apps.splice(state.dragIndex, 1);
      const targetIndex = state.dragIndex < index ? index - 1 : index;
      state.apps.splice(
        Math.max(0, Math.min(targetIndex, state.apps.length)),
        0,
        moved,
      );

      await persist();
      render();
    });
  }

  card.dataset.id = app.id;
  return card;
}

function isLowResolutionPng(dataUrl) {
  if (
    typeof dataUrl !== "string" ||
    !dataUrl.startsWith("data:image/png;base64,")
  )
    return false;
  try {
    const raw = atob(dataUrl.slice("data:image/png;base64,".length));
    if (raw.length < 24) return false;
    const view = new DataView(
      Uint8Array.from(raw, (char) => char.charCodeAt(0)).buffer,
    );
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    return width <= 64 || height <= 64;
  } catch {
    return false;
  }
}

async function refreshMissingIcons() {
  const jobs = state.apps
    .filter((app) => app.path && !app.icon)
    .map(async (app) => {
      const icon = await window.launcherAPI.getAppIcon(app.path);
      if (icon) app.icon = icon;
    });

  if (!jobs.length) return;

  await Promise.all(jobs);
  await persist();
  render();
}

async function launch(index) {
  const app = state.apps[index];
  if (!app) return;

  const result = await window.launcherAPI.launchApp(app.path);

  if (!result?.ok) {
    showToast(result?.error || "Could not launch application.");
    return;
  }

  app.lastUsed = new Date().toISOString();
  app.launchCount = (app.launchCount || 0) + 1;
  await persist();

  if (await applyLaunchBehavior(app)) return;

  showToast(`Launching ${app.name}`);
}

async function toggleFavorite(index) {
  if (!state.apps[index]) return;

  state.apps[index].favorite = !state.apps[index].favorite;
  await persist();
  render();
}

function openModal() {
  $("appPath").value = "";
  $("appName").value = "";
  $("appCategory").value = "other";
  $("iconPreview").innerHTML = "";
  state.customIcon = "";

  modal.classList.remove("hidden");
  setTimeout(() => $("appName").focus(), 50);
}

function closeModal() {
  modal.classList.add("hidden");
}

async function browseApp() {
  const result = await window.launcherAPI.pickApp();
  if (!result) return;

  $("appPath").value = result.path;
  $("appName").value = result.name;

  if (result.icon) {
    state.customIcon = result.icon;
    $("iconPreview").innerHTML =
      `<img src="${escapeAttr(result.icon)}" alt="">`;
  } else {
    state.customIcon = "";
    $("iconPreview").innerHTML = `<span class="preview-fallback">⌘</span>`;
  }
}

async function browseIcon() {
  const result = await window.launcherAPI.pickIcon();
  if (!result) return;

  state.customIcon = result.data;
  $("iconPreview").innerHTML = `<img src="${escapeAttr(result.data)}" alt="">`;
}

async function addApp() {
  const filePath = $("appPath").value.trim();
  const name = $("appName").value.trim();
  const category = $("appCategory").value;

  if (!filePath) return showToast("Choose an application first.");
  if (!name) return showToast("Enter an application name.");

  const duplicate = state.apps.some(
    (app) => app.path.toLowerCase() === filePath.toLowerCase(),
  );

  if (duplicate) {
    showToast("This application is already in the launcher.");
    return;
  }

  state.apps.push({
    id: makeId(),
    name,
    path: filePath,
    category,
    icon: state.customIcon,
    favorite: false,
    lastUsed: null,
    addedAt: new Date().toISOString(),
  });

  const saved = await persist();
  if (!saved) return;

  closeModal();
  render();
  showToast(`${name} added.`);
}

function updateContextMenu() {
  const app =
    state.selectedIndex === null ? null : state.apps[state.selectedIndex];
  const favoriteButton = contextMenu.querySelector('[data-action="favorite"]');

  if (favoriteButton && app) {
    favoriteButton.textContent = app.favorite
      ? "☆ Remove Favorite"
      : "★ Add Favorite";
  }
}

function showContextMenu(x, y) {
  const menuWidth = 200;
  const menuHeight = 250;

  contextMenu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8))}px`;
  contextMenu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8))}px`;
  contextMenu.style.display = "block";
}

function hideContextMenu() {
  contextMenu.style.display = "none";
  state.selectedIndex = null;
}

function openRenameModal(index) {
  const app = state.apps[index];
  if (!app) return;

  state.renameIndex = index;
  $("renameInput").value = app.name;
  $("renameModal").classList.remove("hidden");
  setTimeout(() => {
    $("renameInput").focus();
    $("renameInput").select();
  }, 40);
}

function closeRenameModal() {
  state.renameIndex = null;
  $("renameModal").classList.add("hidden");
}

async function saveRename() {
  const index = state.renameIndex;
  const app = index === null ? null : state.apps[index];
  const name = $("renameInput").value.trim();

  if (!app) return closeRenameModal();
  if (!name) return showToast("Enter a name first.");

  app.name = name;
  const saved = await persist();
  if (!saved) return;

  closeRenameModal();
  render();
  showToast("Application renamed.");
}

async function handleContextAction(action) {
  const index = state.selectedIndex;
  const app = index === null ? null : state.apps[index];

  hideContextMenu();

  if (!app) return;

  if (action === "launch") {
    await launch(index);
    return;
  }

  if (action === "favorite") {
    await toggleFavorite(index);
    return;
  }

  if (action === "rename") {
    openRenameModal(index);
    return;
  }

  if (action === "icon") {
    const result = await window.launcherAPI.pickIcon();
    if (result) {
      app.icon = result.data;
      await persist();
      render();
      showToast("Icon updated.");
    }
    return;
  }

  if (action === "folder") {
    if (!(await window.launcherAPI.openFolder(app.path))) {
      showToast("The application location could not be opened.");
    }
    return;
  }

  const activeProfile = state.profiles.find(
    (profile) => profile.id === state.settings.activeProfileId,
  );
  if (action === "profile-add") {
    if (!activeProfile || activeProfile.id === "all")
      return showToast("Select a workspace profile first.");
    if (!activeProfile.appIds.includes(app.id))
      activeProfile.appIds.push(app.id);
    await window.launcherAPI.saveProfiles(state.profiles);
    showToast(`Added to ${activeProfile.name}.`);
    render();
    return;
  }

  if (action === "profile-remove") {
    if (!activeProfile || activeProfile.id === "all")
      return showToast("Select a workspace profile first.");
    activeProfile.appIds = activeProfile.appIds.filter((id) => id !== app.id);
    await window.launcherAPI.saveProfiles(state.profiles);
    render();
    showToast(`Removed from ${activeProfile.name}.`);
    return;
  }

  if (action === "delete") {
    if (!confirm(`Remove "${app.name}" from the launcher?`)) return;

    const removedId = app.id;
    state.apps.splice(index, 1);
    state.multiLaunchGroups = state.multiLaunchGroups
      .map((group) => ({
        ...group,
        appIds: group.appIds.filter((id) => id !== removedId),
      }))
      .filter((group) => group.appIds.length >= 2);

    state.profiles = state.profiles.map((profile) => ({
      ...profile,
      appIds: profile.appIds.filter((id) => id !== removedId),
    }));

    await persist();
    await window.launcherAPI.saveProfiles(state.profiles);
    await window.launcherAPI.saveMultiLaunchGroups(state.multiLaunchGroups);
    render();
    showToast("Application removed.");
  }
}

async function persist() {
  const result = await window.launcherAPI.saveApps(state.apps);

  if (!result?.ok) {
    showToast(result?.error || "Could not save applications.");
    return false;
  }

  if (Array.isArray(result.apps)) {
    state.apps = normalizeApps(result.apps);
  }

  return true;
}

function handleKeyboard(event) {
  const tag = document.activeElement?.tagName;
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if (event.ctrlKey && event.key.toLowerCase() === "k") {
    event.preventDefault();
    $("searchInput").focus();
    $("searchInput").select();
  }

  if (event.ctrlKey && event.key.toLowerCase() === "n") {
    event.preventDefault();
    openModal();
  }

  if (event.key === "Escape") {
    hideContextMenu();
    if (!modal.classList.contains("hidden")) closeModal();
    if (!$("settingsModal").classList.contains("hidden")) closeSettings();
  }

  if (event.key === "Enter" && !typing && state.selectedIndex !== null) {
    launch(state.selectedIndex);
  }
}

function formatCategory(category) {
  return (
    {
      development: "Development",
      design: "Design",
      games: "Games",
      office: "Office",
      other: "Other",
    }[category] || "Other"
  );
}

function getExtension(file) {
  const ext = String(file || "")
    .split(".")
    .pop();
  return ext ? ext.toUpperCase() : "APP";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function syncProfilesUI() {
  const selects = [$("profileSelect"), $("settingsProfileSelect")].filter(
    Boolean,
  );
  selects.forEach((select) => {
    select.innerHTML = state.profiles
      .map(
        (profile) =>
          `<option value="${escapeAttr(profile.id)}">${escapeHtml(profile.name)}</option>`,
      )
      .join("");
    select.value = state.settings.activeProfileId;
  });
}

async function switchProfile(event) {
  state.settings.activeProfileId = event.target.value;
  await saveSettings();
  render();
}

async function switchProfileFromSettings(event) {
  await switchProfile(event);
}

async function createProfile() {
  const name = $("profileNameInput").value.trim();
  if (!name) return showToast("Enter a profile name.");
  if (state.profiles.length >= 100) return showToast("You can create up to 100 profiles.");

  const profile = { id: makeId(), name, appIds: [] };
  const previousProfiles = state.profiles;
  const previousActiveId = state.settings.activeProfileId;
  state.profiles = [...state.profiles, profile];
  state.settings.activeProfileId = profile.id;

  const savedProfiles = await window.launcherAPI.saveProfiles(state.profiles);
  if (!savedProfiles?.ok) {
    state.profiles = previousProfiles;
    state.settings.activeProfileId = previousActiveId;
    return showToast(savedProfiles?.error || "Could not save the new profile.");
  }
  if (!(await saveSettings())) {
    state.profiles = previousProfiles;
    state.settings.activeProfileId = previousActiveId;
    await window.launcherAPI.saveProfiles(previousProfiles);
    syncProfilesUI();
    return;
  }

  $("profileNameInput").value = "";
  syncProfilesUI();
  render();
  showToast(`${name} profile created. Add apps with right-click → Add to Profile.`);
}

async function deleteProfile() {
  const id = state.settings.activeProfileId;
  if (id === "all") return showToast("The All Apps profile cannot be deleted.");
  const profile = state.profiles.find((item) => item.id === id);
  if (!profile || !confirm(`Delete profile "${profile.name}"?`)) return;
  const previousProfiles = state.profiles;
  const previousActiveId = state.settings.activeProfileId;
  state.profiles = state.profiles.filter((item) => item.id !== id);
  state.settings.activeProfileId = "all";
  const result = await window.launcherAPI.saveProfiles(state.profiles);
  if (!result?.ok) {
    state.profiles = previousProfiles;
    state.settings.activeProfileId = previousActiveId;
    return showToast(result?.error || "Could not delete the profile.");
  }
  if (!(await saveSettings())) {
    state.profiles = previousProfiles;
    state.settings.activeProfileId = previousActiveId;
    await window.launcherAPI.saveProfiles(previousProfiles);
    syncProfilesUI();
    return;
  }
  syncProfilesUI();
  render();
}

async function setPin() {
  const pin = $("pinInput").value.trim();
  const result = await window.launcherAPI.setLockPin(pin);
  if (!result?.ok) return showToast(result?.error || "Could not set PIN.");
  state.settings = normalizeSettings(result.settings);
  $("pinInput").value = "";
  syncSettingsUI();
  showToast("Launcher lock enabled.");
}

async function removePin() {
  const result = await window.launcherAPI.removeLockPin();
  if (!result?.ok) return showToast(result?.error || "Could not remove PIN.");
  state.settings = normalizeSettings(result.settings);
  syncSettingsUI();
  showToast("Launcher lock disabled.");
}

function showLock() {
  state.locked = true;
  $("lockOverlay").classList.remove("hidden");
  setTimeout(() => $("unlockPin").focus(), 50);
}

async function unlockLauncher() {
  const pin = $("unlockPin").value.trim();
  if (await window.launcherAPI.verifyLockPin(pin)) {
    state.locked = false;
    $("lockOverlay").classList.add("hidden");
    $("unlockPin").value = "";
    $("unlockError").textContent = "";
    showToast("Launcher unlocked.");
  } else {
    $("unlockError").textContent = "Incorrect PIN.";
    $("unlockPin").select();
  }
}

function updateUsageStats() {
  if (!$("usageTotal")) return;
  const total = state.apps.reduce(
    (sum, app) => sum + (app.launchCount || 0),
    0,
  );
  const week = Date.now() - 7 * 86400000;
  const recent = state.apps.filter(
    (app) => app.lastUsed && new Date(app.lastUsed).getTime() >= week,
  ).length;
  $("usageTotal").textContent = total;
  $("usageApps").textContent = state.apps.filter(
    (app) => app.launchCount > 0,
  ).length;
  $("usageRecent").textContent = recent;
}

function setupDragAndDrop() {
  const overlay = $("dragOverlay");
  let dragDepth = 0;
  window.addEventListener("dragenter", (event) => {
    if ([...event.dataTransfer.types].includes("Files")) {
      dragDepth++;
      overlay.classList.remove("hidden");
    }
  });
  window.addEventListener("dragleave", () => {
    if (--dragDepth <= 0) {
      dragDepth = 0;
      overlay.classList.add("hidden");
    }
  });
  window.addEventListener("dragover", (event) => {
    if ([...event.dataTransfer.types].includes("Files")) event.preventDefault();
  });
  window.addEventListener("drop", async (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    dragDepth = 0;
    overlay.classList.add("hidden");
    const files = [...event.dataTransfer.files];
    let added = 0;
    for (const file of files) {
      const filePath = window.launcherAPI.getFilePath(file);
      if (
        !filePath ||
        state.apps.some(
          (app) => app.path.toLowerCase() === filePath.toLowerCase(),
        )
      )
        continue;
      const result = await window.launcherAPI.getAppIcon(filePath);
      state.apps.push({
        id: makeId(),
        name: file.name.replace(/\.[^.]+$/, ""),
        path: filePath,
        category: "other",
        icon: result || "",
        favorite: false,
        lastUsed: null,
        launchCount: 0,
        addedAt: new Date().toISOString(),
      });
      added++;
    }
    if (added) {
      await persist();
      render();
      showToast(`${added} application${added > 1 ? "s" : ""} added.`);
    }
  });
}

let toastTimer;

function showToast(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("show");
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}
