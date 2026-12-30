# Update pipeline staging status

- Repository: `alexeiwiwiwj/Marusya`
- Default branch: `main`
- Repository visibility: public
- Current stage: update infrastructure only
- The full Marusya application source has not been uploaded in this stage.
- No Windows installer artifact was built or uploaded.
- No version tag was pushed.
- No GitHub Release was created.
- The release workflow has a source-integrity guard and will stop safely until the required app files are present.

The first manual workflow run, once the full source is present, creates an Actions artifact only. A matching `vMAJOR.MINOR.PATCH` tag is the deliberate release trigger.
