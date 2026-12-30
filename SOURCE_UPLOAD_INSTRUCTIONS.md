# One-file source upload for the first Marusya build

The repository is ready to build from a single source archive.

1. Download `Marusya-0.3.10-source.zip` from the current ChatGPT conversation.
2. Open https://github.com/alexeiwiwiwj/Marusya
3. Choose **Add file → Upload files**.
4. Drag the ZIP into the upload area. Keep the filename exactly `Marusya-0.3.10-source.zip` and place it in the repository root.
5. Commit directly to `main`.

The push automatically starts **Marusya Windows installer and updates**. The workflow expands the archive on a Windows runner, checks the required source files, prepares the pinned AI assets, installs dependencies, runs tests and builds an installer artifact. It does not publish a public Release.

After the workflow completes:
- Open the workflow run and inspect all steps.
- Download the `Marusya-Windows-Setup-...` artifact and test it on Windows 10/11 x64.
- Only after a successful test, the first public release can be created with tag `v0.3.10`.

Do not upload `vendor/`, `node_modules/`, `release/`, local data, secrets, or API tokens.
