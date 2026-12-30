# Update pipeline staging status

- Repository: `alexeiwiwiwj/Marusya`
- Default branch: `main`
- Repository visibility: public
- Workflow: enabled
- Application source archive: `Marusya-0.3.10-source.zip` is prepared; it still needs one manual upload to repository root
- Automatic Windows build: configured to start on that archive upload
- Windows installer artifact: not yet built
- Version tag: not yet pushed
- GitHub Releases: still empty

The source-archive push or a manual workflow run creates an Actions artifact only. A matching `vMAJOR.MINOR.PATCH` tag is the deliberate public-release trigger.
