# Security Policy

## Supported versions

Security fixes are applied to the latest maintained release.

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the project maintainer. Include the affected version, operating system, reproduction steps, and impact. Avoid posting exploit details publicly until a fix is available.

## Security boundaries

- The renderer has no direct Node.js integration.
- Privileged operations are exposed through a narrow preload bridge.
- IPC requests are checked against the local application document.
- External navigation and pop-up windows are denied.
- Application paths are selected by the user through the native file picker.
- PIN values are stored as salted `scrypt` hashes; the PIN is a UI convenience lock, not full-disk encryption.
