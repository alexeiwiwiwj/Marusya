# Marusya

Windows desktop learning app with local-first flashcards, study modes, statistics and optional AI assistance.

## Repository staging

The repository contains the GitHub Actions pipeline for Windows builds and in-app updates. The application source is supplied as one archive so it can be added in a single upload:

**Upload `Marusya-0.3.10-source.zip` to the repository root.**

Do not unpack it in the browser. The workflow expands it into a temporary `source/` directory on the Windows runner and validates required project files before building.

## Build and update flow

1. Upload `Marusya-0.3.10-source.zip` to the repository root and commit it to `main`.
2. That commit automatically starts the guarded Windows build. The workflow expands the archive, prepares AI assets, installs dependencies, runs tests, builds the NSIS installer and stores it as an Actions artifact. It does not publish a Release.
3. Test that installer on Windows 10/11 x64.
4. Only after the manual build succeeds, push the matching version tag (first release: `v0.3.10`). A version tag publishes a public GitHub Release with `latest.yml` and blockmap for `electron-updater`.

Existing 0.3.9 installations can enable the update feed in place using `tools/ENABLE-MARUSYA-UPDATES.bat` from the source archive, without reinstalling. The first actual update will then be available from Settings → Updates after the 0.3.10 Release has been published.

See [GITHUB_RELEASE_SETUP.md](GITHUB_RELEASE_SETUP.md) for the full process and safeguards.

## macOS (Apple Silicon)

The 0.4.0 release includes an ARM64 DMG for Apple M1-M4 Macs on macOS 13+. The local Metal AI engine and Qwen model are bundled. This unsigned build is installed manually; first launch may require approval in Privacy & Security. See macos/docs/INSTALL-MACOS-RU.md.
