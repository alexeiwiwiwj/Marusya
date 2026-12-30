# GitHub Releases and in-app updates for Marusya

## Current staging status

The repository contains the guarded GitHub Actions workflow and documentation. The full application source is supplied as one archive, `Marusya-0.3.10-source.zip`, uploaded to the repository root. The workflow expands and validates this archive on a Windows runner before it installs dependencies or builds anything.

No Windows installer or GitHub Release is created by a manual workflow run.

## How in-app updates work

Marusya uses `electron-updater` with the GitHub Releases provider. A published Windows NSIS release contains:
- `Marusya-<version>-Setup.exe`;
- `latest.yml`, containing current release metadata;
- the corresponding blockmap for differential downloads.

Every new NSIS build embeds `app-update.yml` using electron-builder's GitHub publish configuration. The installed app then checks the public GitHub Releases feed and can download and install a later release from Settings → Updates.

Existing 0.3.9 installations already contain the updater module and IPC/UI. The helper `tools/ENABLE-MARUSYA-UPDATES.bat` adds the missing `resources/app-update.yml` in place, so the first transition to the release feed does not require replacing the installed application. Subsequent compatible NSIS versions update in-app. Portable builds must be updated manually.

## One-time source upload

1. Download the project source archive from this ChatGPT conversation: `Marusya-0.3.10-source.zip`.
2. Open the repository root on GitHub and choose **Add file → Upload files**.
3. Upload the ZIP as a single file at repository root; do not unpack it in the browser.
4. Commit the upload to `main`.

The Actions workflow checks that the archive contains the required app files and that the source version is 0.3.10. It does not trust a partially uploaded project.

## Workflow behavior

File: `.github/workflows/release.yml`

- **Upload/commit the source ZIP to `main`**: automatically starts the guarded Windows test build, then stores the Setup.exe as a 14-day Actions artifact. It does **not** create a GitHub Release.
- **Actions → Marusya Windows installer and updates → Run workflow**: can also be used to repeat the same test build manually.
- **Push a tag named `vMAJOR.MINOR.PATCH`**: repeats the checks and publishes a GitHub Release with electron-updater metadata.

The workflow requests `contents: write` so its repository-scoped `GITHUB_TOKEN` can publish tagged releases. Confirm in Settings → Actions → General that workflow permissions allow write access to repository contents.

## First release

1. Upload `Marusya-0.3.10-source.zip` to the repository root. The commit automatically starts the test build.
2. Download the Actions artifact and test installation, first launch, data migration, local AI and uninstall on Windows 10/11 x64.
3. Only after those checks pass, push tag `v0.3.10`. **Pushing this tag publishes the first public release.**
4. Existing 0.3.9 installations with the in-place helper enabled can check, download and install 0.3.10 from inside Marusya without running Setup again. Fresh 0.3.10 installations already include the update feed.

## Later updates

1. Make and test the next application change.
2. Increment `package.json` in the source archive to a new semantic version (for example `0.3.11`).
3. Upload the new source archive at repository root, replacing the old archive.
4. Push a matching tag (for example `v0.3.11`).
5. GitHub Actions runs tests, builds the NSIS installer and publishes the release with `latest.yml` and blockmap.
6. Existing installed NSIS copies of Marusya detect the release in Settings → Updates. User data is stored outside the installation directory and is retained.

## Build contents and security

The Windows installer is designed to bundle the application, llama.cpp CPU runtime, Qwen2.5 0.5B GGUF model, U²-Netp background model, Neucha, ONNX Runtime Web, and the Microsoft Visual C++ prerequisite.

The build workflow downloads pinned resources and checks SHA-256/signatures before packaging. Do not commit `vendor/`, `node_modules/`, `release/`, local user data, `.env` files, API keys, or personal access tokens.
