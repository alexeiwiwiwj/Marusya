# Update pipeline status

- Repository: `alexeiwiwiwj/Marusya`
- Default branch: `main`
- Repository visibility: public
- Source archive: `Marusya-0.3.10-source.zip` uploaded at repository root
- GitHub Actions workflow: active
- Manual/test build run: successful (run ID `52866729724`)
- Automated tests: 92 passed, 0 failed
- Windows NSIS package: built successfully as `Marusya-0.3.10-Setup.exe`
- Installer artifact: `Marusya-Windows-Setup-30cb942cc994e4b6abe2921f64360c2926a5723c`
- Artifact size: 668,922,292 bytes (about 638 MiB)
- Artifact SHA-256: `9d1e34cd7fec2bf448d935263c2cb2f4aae6d3c553b4263c1a168b1f5fd60e15`
- Artifact expires: 2027-01-14
- Public version tag: not yet created
- GitHub Releases: still empty

The test build does not publish a release. To trigger the public first release, create and publish a GitHub Release using tag `v0.3.10` targeting `main`. That tag push starts the release workflow, which rebuilds, runs all tests, and uploads the Setup.exe, `latest.yml`, and blockmap to the release.

Known limitation: no Windows code-signing certificate is configured, so Windows may display an unknown-publisher / SmartScreen warning.
