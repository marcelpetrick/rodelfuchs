# Operations

This page says what to do when something is wrong. There is no server to look after.

## See the state

| Question                        | Where to look                                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Which version is public?        | <https://marcelpetrick.github.io/rodelfuchs/version.json>                                                         |
| Is the public page complete?    | `npm run smoke` in a checkout of the public tag ends with `all good`. It also loads the five pictures of the page |
| Do the live sources work?       | `npm run live-smoke`, then `artifacts/live-smoke/report.json`; or the source panel of the page                    |
| Was the last pipeline run good? | [Actions](https://github.com/marcelpetrick/rodelfuchs/actions)                                                    |
| What was deployed, and when?    | [Deployments](https://github.com/marcelpetrick/rodelfuchs/deployments/github-pages) (404 without a GitHub login)  |

## A source fails

1. Open the public page and look at the source panel. The other sources must still show.
2. Open the address of the source from [source-audit.md](source-audit.md) in a browser.
3. If it is down, wait. The page marks the old values and tries again.
4. If its format changed, save a small sample, write a failing test, then change the adapter.
5. Write the change into [source-audit.md](source-audit.md).

**Open-Meteo takes no more requests:** its limit counts by the minute for each internet address. The page says so and asks
once more after 60 to 75 seconds. You need to do nothing.

Never replace a missing value by a guess. "Unknown" is a correct answer.

## Go back to an older version

Use this when a release is bad, or to deploy a public release once more.

1. Open [the rollback workflow](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/rollback.yml).
2. Choose "Run workflow" on `main` and enter the tag, for example `v0.4.0`.
3. Wait for both jobs. "Get the earlier release" checks the zip against its SHA-256. "Deploy the earlier release"
   puts it online and waits until `version.json` shows the version.

It is done when both jobs are green. We tried it on 26 December 2026, from v0.8.1 to v0.8.0 and back: about half a minute each way. The workflow builds nothing and changes no release. So it also works when a new
security notice would stop a build.

**When it fails:** use "Re-run failed jobs", not "Re-run all jobs". It repeats only the failed job, for 7 days.
After that, start a new run.

`npm run smoke` compares the page with the `VERSION` and the commit that you have checked out.
Check out the older tag before you use it.

## Check the public page with real sources

Run `npm run live-smoke`. It opens the page in Chrome and Firefox, reads the real sources and saves
pictures and `report.json` in `artifacts/live-smoke/`. It ends with an error when a browser finds a problem.
For one browser only, add its name: `npm run live-smoke -- firefox`.
The check waits at most 45 seconds for the sources. So it also fails when Open-Meteo has reached its limit. Then wait two
minutes and check one browser after the other.
This check is not part of CI, because CI must not depend on other people's servers.

## Regular work

| When                     | What                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Each week                | Look at the Dependabot pull requests; merge when CI is green                                                 |
| Each week                | Check the curated places again and renew their dates ([destinations.md](destinations.md))                    |
| At each Dependabot alert | Read it. Merge the fix when CI is green, or write down why it waits                                          |
| Each month               | Compare `.nvmrc` and `scripts/install-tool.sh` with the newest stable versions. Dependabot does not see them |
| Start of season          | Check all prices and opening times                                                                           |
