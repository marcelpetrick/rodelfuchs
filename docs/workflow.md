# Workflow

## Check your work

```bash
./localPipeline.sh
```

It stops at the first failure. The last line says `Pipeline part "all" passed.` when everything is good.
If a step had nothing to check, the end lists it under `Skipped`. In CI a skipped step is an error.

| Setting                     | What runs                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `PIPELINE_PART=checks`      | form, lint, types, versions, licences, security, unit tests, coverage, build, SBOM |
| `PIPELINE_PART=e2e-chrome`  | build and browser tests in the installed Chrome                                    |
| `PIPELINE_PART=e2e-firefox` | build and browser tests in the installed Firefox                                   |
| `PIPELINE_USE_DIST=1`       | browser tests use the `dist/` that is already there                                |

## Browser tests

The tests start three small servers on your computer: the page, invented answers of the sources, and a proxy
that refuses the rest. While the page server sends a file, it changes the addresses of the sources to the
local port. `dist/` stays unchanged.

- Marks of the page: [selectors.ts](../tests/e2e/selectors.ts). Change them only there.
- Answers of the sources: [upstream.ts](../tests/e2e/upstream.ts). A new source needs an entry there;
  otherwise the test fails with `The page asked a host without a planned answer`.
- Pictures of each case: `artifacts/e2e-chrome/` and `artifacts/e2e-firefox/`.
- Other programs: set `E2E_CHROME`, `E2E_CHROMEDRIVER` or `E2E_FIREFOX` to a full path.

The narrow sizes are set inside the desktop browser. This is not a test on a real phone.

## Set up GitHub once

1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Environments → `github-pages` → Deployment branches and tags: add the **tag** rule `v*`.
   The release deploys from a tag. If the environment allows only the main branch, the job "GitHub Pages"
   stops with a message about environment protection rules.
3. Settings → Code security: switch on private vulnerability reporting.

Step 2 is done when the page of the environment lists the rule `v*`.

## Release and deploy

1. Set the new version in `VERSION`, then run `npm version --no-git-tag-version <version>`.
2. Add the entry of the version at the top of `src/ui/releases.ts`.
3. Run `./localPipeline.sh`.
4. Commit as `chore(release): <version>` and push `main`. Wait until CI is green.
5. Tag and push: `git tag v<version>`, then `git push origin v<version>`.
6. Watch the workflow "Release". It builds once, runs the three parts, publishes the release, deploys the
   same files and checks the public page.
7. Follow the [release checklist](release-checklist.md) and add the entry to the [timeline](timeline.md).

The release is complete when the job "Check the public page" is green and the release page lists
`rodelfuchs-<version>.zip`, `SHA256SUMS`, `sbom.spdx.json`, `sbom.cdx.json` and `CHANGELOG.md`.

## When a release job fails

| Job                                  | What to do                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Build once: tag and `VERSION` differ | Fix `VERSION`, commit, and use the next version. Do not move a public tag                                      |
| checks, e2e-chrome, e2e-firefox      | Find the cause first. For a network fault use "Re-run failed jobs". For a bug, fix it and use the next version |
| GitHub release                       | "Re-run failed jobs". It updates the same release                                                              |
| GitHub Pages                         | Check "Set up GitHub once", then "Re-run failed jobs"                                                          |
| Check the public page                | Open the page. The new version can take some minutes; then "Re-run failed jobs"                                |

Do not use "Re-run all jobs". It uploads the page a second time, and the Pages job may then find two copies.
To build again, start the workflow by hand with the same tag.
