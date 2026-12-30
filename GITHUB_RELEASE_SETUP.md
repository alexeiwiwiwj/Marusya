# GitHub Releases and in-app updates for Marusya

## Current staging status

This repository is initially being prepared with the update pipeline only. The full application source, Windows installer, first version tag, and public GitHub Release have **not** been published by this setup step.

The workflow contains a source-integrity guard. Until the complete application tree is uploaded, a manual build or a version-tag run will stop before dependency installation, building, or publishing.

## How in-app updates work

Marusya uses `electron-updater` with the GitHub Releases provider.

A published Windows NSIS release contains:
- `Marusya-<version>-Setup.exe`;
- `latest.yml`, which tells installed copies which version is current;
- the corresponding blockmap used for efficient differential downloads.

The installer is built with the repository owner/name injected into the Electron Builder configuration. The installed app then checks the public GitHub Releases feed and can download and install a later release from Settings → Updates.

The first version that contains the updater configuration must be installed manually once. Subsequent compatible NSIS versions can update from inside Marusya. Portable builds are not covered by this updater workflow.

## Workflow behavior

File: `.github/workflows/release.yml`

- **Actions → Marusya Windows installer and updates → Run workflow**: after the full source is present, prepares the AI files, installs dependencies, runs tests, builds the installer, and stores it as a 14-day Actions artifact. This path does **not** create a GitHub Release.
- **Push a tag named `vMAJOR.MINOR.PATCH`**: after the full source is present, performs the same checks and publishes a GitHub Release with `electron-updater` metadata.

The workflow requests `contents: write` so its repository-scoped `GITHUB_TOKEN` can publish tagged releases. Confirm in Settings → Actions → General that workflow permissions allow write access to repository contents.

## Repository visibility

For anonymous downloads and in-app updates without embedding a personal access token in the application, the repository must be public. Never embed a personal access token in Marusya.

## First release (do this only after Windows validation)

1. Upload the complete, tested Marusya source tree to the repository root, including the files expected by the workflow source-integrity check.
2. Run the workflow manually once. This creates an Actions artifact only, not a Release.
3. Download that artifact and test installation, first launch, data migration, local AI, and uninstall on Windows 10/11 x64.
4. Only after those checks pass, push the first version tag matching the source version (for example `v0.3.9`). **Pushing a version tag publishes a public GitHub Release.**
5. Download and manually install that first release. It establishes the updater channel on the user's computer.

## Later updates

1. Make and test the next application change.
2. Increment `package.json` to a new semantic version (for example `0.3.10`).
3. Push the matching tag (for example `v0.3.10`).
4. GitHub Actions runs tests, builds the NSIS installer and publishes the release with `latest.yml` and blockmap.
5. Existing installed NSIS copies of Marusya detect the release in Settings → Updates. User data is stored outside the installation directory and is retained.

## Build contents and security

The Windows installer is designed to bundle the application, llama.cpp CPU runtime, Qwen2.5 0.5B GGUF model, U²-Netp background model, Neucha, ONNX Runtime Web, and the Microsoft Visual C++ prerequisite.

The build workflow downloads pinned resources and checks SHA-256/signatures before packaging. Do not commit `vendor/`, `node_modules/`, `release/`, local user data, `.env` files, API keys, or personal access tokens.
