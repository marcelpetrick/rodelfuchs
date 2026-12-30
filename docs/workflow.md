# Workflow

This page shows how to check, test and release RodelFuchs.

## What you need

- Linux on x86-64, Git, Node.js 26 with npm (exact version: [.nvmrc](../.nvmrc)), curl and ShellCheck.
- Google Chrome with a matching chromedriver, and Mozilla Firefox.
- The font DejaVu Sans, for the [browser tests](#browser-tests).
- Python 3, only to pack the files of a release by hand ([release-files.ts](../scripts/release-files.ts)).

The pipeline installs the rest: the npm packages, actionlint and geckodriver, each in a fixed version.
When `/usr/bin/geckodriver` exists, the browser tests use that one.

## Check your work

```bash
./localPipeline.sh
```

It stops at the first failure. The last line says `Pipeline part "all" passed.` when everything is good.
If a step had nothing to check, the end lists it under `Skipped`. In CI a skipped step is an error.

| Setting                     | What runs                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `PIPELINE_PART=checks`      | format, lint, types, versions, licences, security, unit tests, coverage, build, SBOM |
| `PIPELINE_PART=e2e-chrome`  | build and browser tests in the installed Chrome                                      |
| `PIPELINE_PART=e2e-firefox` | build and browser tests in the installed Firefox                                     |
| `PIPELINE_USE_DIST=1`       | browser tests use the `dist/` that is already there                                  |

CI runs the first three parts as parallel jobs. Coverage below 99 % (lines, branches, functions, statements) is a failure.
The gate counts `src`. Not counted there: `src/contract/types.ts` and `*.d.ts`, which hold only types. `scripts` and
`config` are outside the gate, because they never reach the visitor. The pipeline runs them, and the ones that decide
something (security policy, SBOM, changelog, licences, badges, smoke check) have tests. `release-files.ts` has no test of its own;
each release runs it.

## Browser tests

The tests start three small servers on your computer: the page, invented answers of the sources, and a proxy
that refuses the rest. While the page server sends a file, it changes the addresses of the sources to the
local port. `dist/` stays unchanged.

- Marks of the page: [selectors.ts](../tests/e2e/selectors.ts). Change them only there.
- Answers of the sources: [upstream.ts](../tests/e2e/upstream.ts). A new source needs an entry there;
  otherwise the test fails with `The page asked a host without a planned answer`.
- Pictures of each case: `artifacts/e2e-chrome/` and `artifacts/e2e-firefox/`.
- Other programs: set `E2E_CHROME`, `E2E_CHROMEDRIVER` or `E2E_FIREFOX` to a full path.

**The font DejaVu Sans.** The cases "the toolbar fits also with a wide font" and "the pipeline gives the page the wide
font" need it and fail with a clear message without it. The Ubuntu package is `fonts-dejavu-core`.
Check it with `fc-list "DejaVu Sans"`: the list must not be empty. On GitHub the workflows install a fixed version
with [install-tool.sh](../scripts/install-tool.sh) (D-115). The pipeline runs all browser tests with this font as the
font of the system ([fonts.conf](../config/fonts.conf)), as on GitHub. So a text that is too wide there fails here too.

The narrow sizes are set inside the desktop browser. This is not a test on a real phone.

## Set up GitHub once

1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Environments → `github-pages` → Deployment branches and tags: add the **tag** rule `v*`.
   The release deploys from a tag. Keep the rule for `main`: the rollback deploys from there.
   Without the right rule the deploy job stops with a message about environment protection rules.
3. Settings → Code security: switch on private vulnerability reporting, Dependabot alerts and security updates.
4. Settings → Rules → Rulesets: for `main`, block deletion and force pushes. For the tags `v*`, block deletion, updates
   and force pushes (D-138).

Step 2 is done when the page of the environment lists `main` and `v*`.

## Release and deploy

1. Set the new version in `VERSION`, then run `npm version --no-git-tag-version <version>`.
2. Add the entry of the version at the top of `src/ui/releases.ts`.
3. Run `./localPipeline.sh`.
4. Commit as `chore(release): <version>` and push `main`. Wait until CI is green.
5. Check that `cat VERSION` shows the same version: a pushed tag stays for good (D-138).
   Tag and push: `git tag v<version>`, then `git push origin v<version>`.
6. Watch the workflow "Release". It builds once, runs the three parts, publishes the release, deploys the
   same files and checks the public page.
7. Follow the [release checklist](release-checklist.md) and add the entry to the [timeline](timeline.md).

The changelog starts at the newest lower version with a published release. It ignores drafts, prereleases and tags
whose release failed. The job "Build once" reads the list of releases from GitHub and stops when it cannot read it (D-139).

To write the same files by hand, build the page first. Then run:

```bash
mkdir -p artifacts
gh release list --limit 1000 --json tagName,isDraft,isPrerelease > artifacts/releases.json
RELEASE_LIST=artifacts/releases.json node scripts/release-files.ts
```

Without network or token, leave out the `gh` line and `RELEASE_LIST`. The script then uses the git tags. The line
`Changelog of v<version> starts at ...` names the start and where it comes from.

The release is complete when the job "Check the public page" is green and the release page lists
`rodelfuchs-<version>.zip`, `SHA256SUMS`, `sbom.spdx.json`, `sbom.cdx.json` and `CHANGELOG.md`.

## When a release job fails

| Job                                       | What to do                                                                                                     |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Build once: tag and `VERSION` differ      | Fix `VERSION`, commit, and use the next version. A pushed `v*` tag cannot be moved or deleted (D-138)          |
| Build once: "Read the published releases" | "Re-run failed jobs". The changelog needs this list                                                            |
| checks, e2e-chrome, e2e-firefox           | Find the cause first. For a network fault use "Re-run failed jobs". For a bug, fix it and use the next version |
| GitHub release                            | "Re-run failed jobs". It updates the same release                                                              |
| GitHub Pages                              | Check "Set up GitHub once", then "Re-run failed jobs"                                                          |
| Check the public page                     | Open the page. The new version can take some minutes; then "Re-run failed jobs"                                |

- "Re-run failed jobs" works for 7 days. Then GitHub deletes the built files.
- **Never use "Re-run all jobs".** It uploads the page a second time, and the Pages job stops when it finds two copies.
- **Is the release public already?** Then do not build it again: a new build has other SBOM files than the release page,
  so the job "GitHub release" stops with an error before anything goes online.
  Run the [rollback workflow](operations.md#go-back-to-an-older-version) with the same tag. It deploys the published zip.
- **Is the release not public yet?** Start the workflow "Release" by hand with the same tag. It builds again.
