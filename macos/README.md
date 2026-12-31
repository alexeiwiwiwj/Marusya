# macOS build lane

This folder contains an isolated macOS ARM64 build lane. It deliberately does not alter `Marusya-0.3.12-source.zip` or `.github/workflows/release.yml`, which remain the input and workflow for the existing Windows installer.

The macOS lane extracts the same application source archive, applies guarded macOS-only overlays, builds a native Metal-enabled `llama-server` from the pinned upstream llama.cpp commit, downloads the existing pinned Qwen and U²-Netp models with SHA-256 verification, runs the whole application test suite, performs a real local model/API smoke test, and then produces an unsigned Apple Silicon DMG.

Unsigned macOS builds do not use `electron-updater`; the application displays that updates must be downloaded manually. This avoids publishing an auto-update configuration that would fail without Developer ID code signing and notarization.

See [INSTALL-MACOS-RU.md](docs/INSTALL-MACOS-RU.md) for user installation and Windows-to-Mac library migration instructions.
