# Operations

There is no server to look after. This page says what to do when something is wrong.

## See the state

| Question                        | Where to look                                                                                  |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Which version is public?        | <https://marcelpetrick.github.io/rodelfuchs/version.json>                                      |
| Is the public page complete?    | `npm run smoke` ends with `all good`                                                           |
| Do the live sources work?       | `npm run live-smoke`, then `artifacts/live-smoke/report.json`; or the source panel of the page |
| Was the last pipeline run good? | [Actions](https://github.com/marcelpetrick/rodelfuchs/actions)                                 |
| What was deployed, and when?    | [Deployments](https://github.com/marcelpetrick/rodelfuchs/deployments/github-pages)            |

## A source fails

1. Open the public page and look at the source panel. The other sources must still show.
2. Open the address of the source from [source-audit.md](source-audit.md) in a browser.
3. If it is down, wait. The page marks the old values and tries again.
4. If its format changed, save a small sample, write a failing test, then change the adapter.
5. Write the change into [source-audit.md](source-audit.md).

Never replace a missing value by a guess. "Unknown" is a correct answer.

## Go back to an older version

1. Open [the rollback workflow](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/rollback.yml).
2. Choose "Run workflow" on `main` and enter the older tag, for example `v0.4.0`.
3. Wait for the job. It checks the zip of that release against its SHA-256, puts it online and waits until
   `version.json` shows the older version.

The workflow builds nothing and changes no release. So it also works when a new security notice would stop a build.

`npm run smoke` compares the page with your own `VERSION`. Check out the older tag before you use it.

## Check the public page with real sources

Run `npm run live-smoke`. It opens the page in Chrome and Firefox, reads the real sources and saves
pictures and `report.json` in `artifacts/live-smoke/`. It ends with an error when a browser finds a problem.
For one browser only, add its name: `npm run live-smoke -- firefox`.
This check is not part of CI, because CI must not depend on other people's servers.

## Regular work

| When            | What                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------- |
| Each week       | Look at the Dependabot pull requests; merge when CI is green                              |
| Each week       | Check the curated places again and renew their dates ([destinations.md](destinations.md)) |
| Start of season | Check all prices and opening times                                                        |
