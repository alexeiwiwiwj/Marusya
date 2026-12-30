# Marusya

This repository is being prepared for Marusya's Windows installer and in-app update channel.

## Current staging state

Only the GitHub update/release infrastructure is being staged first. The application source code and Windows installer have **not** been published in this commit. No version tag or GitHub Release has been created.

The workflow is intentionally guarded: until the full application source tree is added, manual builds and tagged releases stop at a source-integrity check.

## Update model

- Public GitHub Releases host the Windows NSIS installer and electron-updater metadata (`latest.yml` and blockmap).
- Installed NSIS builds can check, download, and install later releases from inside Marusya.
- Portable builds are not covered by the in-app updater.
- The first installation must be performed once from a release-enabled installer; subsequent compatible versions can update in-app.

See [GITHUB_RELEASE_SETUP.md](GITHUB_RELEASE_SETUP.md) for the release workflow and required repository settings.
