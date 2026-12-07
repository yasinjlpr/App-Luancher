# App Launcher

A Windows-first desktop application launcher built with **Electron**, **Node.js**, and plain HTML/CSS/JavaScript. App Launcher keeps your applications, games, workspaces, and multi-app launch groups in one lightweight desktop interface.

> Current release: **1.9.0**

## Highlights

- Add Windows applications and shortcuts (`.exe`, `.lnk`, `.bat`, `.cmd`, `.msi`, and `.com`).
- Search, organize, categorize, favorite, rename, and reorder your launcher entries.
- Extract application icons automatically or choose a custom image.
- Create profiles/workspaces to keep different sets of applications separate.
- Create **Multi Launch** groups to start several applications in sequence.
- Choose what happens to the launcher after starting an app or game: keep open, close, or minimize.
- Personalize the interface with nine themes and configurable layout, background, and animation options.
- Use the global shortcut to bring the launcher into focus.
- Optionally protect the launcher interface with a 4–8 digit PIN.
- Store application data locally in JSON files; no account or cloud service is required.

## Requirements

- Windows 10 or later (the primary target platform).
- Node.js 20 or later for development.
- npm (included with Node.js).
- Windows build tools are not required for normal development. Packaging uses `electron-builder` and NSIS.

The project currently targets Electron 37.2.6 or a compatible 37.x release through the version range in `package.json`.

## Getting started

1. Install Node.js 20+.
2. Clone or download this repository.
3. Open a terminal in the project directory.
4. Install dependencies:

   ```bash
   npm install
   ```

5. Start the application:

   ```bash
   npm run dev
   ```

The `npm start` command is also available.

## Development commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the app for development |
| `npm start` | Start the app |
| `npm run check` | Run Node.js syntax checks on the main, preload, and renderer files |
| `npm run pack` | Package an unpacked application directory |
| `npm run dist` | Build the Windows NSIS installer |
| `npm run dist:win` | Alias for the Windows NSIS installer build |

The installer is written to `dist/`. The installer allows the user to choose an installation directory and creates Start Menu and desktop shortcuts.

## Project structure

```text
app-launcher/
├── main.js                 # Electron main process, storage, OS integration, IPC
├── preload.js              # Narrow, context-isolated renderer API
├── renderer.js             # UI state, rendering, interactions, and app workflows
├── index.html              # Application interface and semantic structure
├── style.css               # Theme selector layout adjustments
├── styles/
│   ├── classic.css
│   ├── light.css
│   ├── Dark Minimalism.css
│   ├── normal.css
│   ├── elegant.css
│   ├── Midnight.css
│   ├── Ocean.css
│   ├── Purple.css
│   ├── AMOLED.css
│   └── fixes.css
├── images/
│   └── icon.png
├── build/
│   └── icon.ico
├── package.json
└── README.md
```

## Architecture

App Launcher uses Electron's three-process model:

- **Main process (`main.js`)**: owns filesystem access, application launching, native dialogs, window controls, global shortcuts, and persistent storage.
- **Preload (`preload.js`)**: exposes a limited `window.launcherAPI` through `contextBridge`. Renderer code does not receive direct Node.js access.
- **Renderer (`renderer.js`)**: manages interface state and calls the preload API for privileged operations.

The BrowserWindow is configured with `contextIsolation`, `sandbox`, and `webSecurity` enabled, with Node integration disabled. IPC requests are accepted only from the local application document. External window creation and navigation are blocked.

## Local data

Application data is stored in Electron's `userData` directory, outside the installation directory. This means normal application updates do not overwrite user data.

| File / directory | Purpose |
| --- | --- |
| `apps.json` | Application names, paths, categories, icons, favorites, and usage statistics |
| `settings.json` | Theme, layout, animation, background, launch behavior, shortcut, and lock settings |
| `profiles.json` | Saved application profiles/workspaces |
| `groups.json` | Multi Launch groups |
| `icon-cache/` | Reserved local icon-cache directory |
| `session-data/` | Chromium session/cache data, kept separate from launcher data |

Do not edit these files while App Launcher is running. Close the app before manually changing its JSON data. Keep a copy of the `userData` directory before reinstalling Windows or moving to another computer.

### PIN protection

The optional PIN is stored as a salted `scrypt` hash. Existing installations with the previous SHA-256 PIN format remain compatible; a successful unlock upgrades the stored hash to the new format.

The PIN is a convenience lock for the launcher interface. It is not a replacement for a Windows account password, disk encryption, or operating-system access controls.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + K` | Focus the search field |
| `Ctrl + N` | Open the add-application dialog |
| `Esc` | Close the active menu/dialog |
| `Enter` | Launch the selected application when focus is not in a text field |
| `Ctrl + Space` | Default global shortcut; configurable in Settings |

On macOS, Electron's `CommandOrControl` accelerator maps the default global shortcut to `Command + Space`. Windows remains the primary supported platform.

## Adding applications

1. Select **Add Application**.
2. Browse to an application or shortcut.
3. Enter or adjust its display name and category.
4. Optionally choose a custom icon.
5. Save the entry.

The launcher stores the selected path, not a copy of the application. If an application is moved or uninstalled, update or remove its launcher entry.

## Multi Launch

Create a group, give it a name, and select at least two applications. Starting the group launches its valid entries sequentially and reports how many launch requests succeeded. Multi Launch does not guarantee that each target application has finished loading before the next one is started.

## Security notes

- Keep dependencies up to date and review dependency advisories before publishing a release.
- Do not add broad filesystem or shell APIs to `preload.js`; expose only narrowly scoped operations.
- Validate every new IPC input in the main process. Renderer-side validation alone is not a security boundary.
- Treat application paths as user-selected local resources.
- Do not store credentials, access tokens, or other secrets in the JSON settings file.
- The PIN protects the launcher UI only; it does not encrypt the application list or prevent access to files through Windows.

For vulnerability reports, do not publish exploit details in public issue threads. Contact the project maintainer privately.

## Troubleshooting

### An application no longer launches

The stored path may have changed or the application may have been uninstalled. Edit the entry and select the current executable or shortcut.

### The global shortcut does not work

Another application may already own the selected shortcut. Open Settings and choose a different accelerator. The launcher keeps the previous registered shortcut if a new shortcut cannot be registered.

### An icon is missing

The source application may not expose an icon in a format Electron can extract. Re-select the application or choose a custom icon.

### The installer fails to build

Run `npm install`, then `npm run check`. Confirm that you are building on Windows with a supported Node.js version. Review the terminal output from `npm run dist:win` for the first reported error.

### The launcher opens but the data appears empty

Close the app and check the Electron `userData` directory for `apps.json`, `settings.json`, `profiles.json`, and `groups.json`. Do not delete the directory before making a backup.

## Contributing

1. Create a focused branch for each change.
2. Keep privileged operations in the main process.
3. Add or update input validation for every new IPC handler.
4. Keep renderer code independent of Node.js and filesystem APIs.
5. Run `npm run check` before submitting a change.
6. Update this README and `CHANGELOG.md` when behavior, commands, or setup instructions change.

## License

This project is distributed under the MIT License. See [LICENSE](LICENSE).
