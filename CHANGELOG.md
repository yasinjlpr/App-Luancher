# Changelog

All notable changes to App Launcher are documented here.

## [1.9.0] - 2026-12-07

### Security
- Enabled Electron renderer sandboxing and web security.
- Added an IPC origin check so privileged handlers only accept requests from the local application document.
- Blocked unexpected navigation and new-window creation.
- Replaced new PIN hashes with salted `scrypt` hashes and timing-safe comparison.
- Kept compatibility with existing SHA-256 PIN hashes and upgrades them after a successful unlock.

### Reliability
- Added application-count, path/name, icon-size, and duplicate ID/path validation before saving.
- Added atomic JSON writes for application, profile, group, and settings data.
- Preserved the previous global shortcut when a newly selected shortcut cannot be registered.
- Limited profile and group collections to a practical maximum.

### Developer experience
- Added `npm run check`, `npm run dev`, `npm run pack`, and `npm run dist:win`.
- Updated package metadata and installer artifact naming.
- Added project setup, architecture, data-storage, keyboard-shortcut, security, and troubleshooting documentation.
