# Security review

Checked on 25 December 2026 for v0.3.0. How to report a problem: [SECURITY.md](../.github/SECURITY.md).

| Check                                         | Result                                                                                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Known problems in packages                    | `npm audit`: 0. A low one in `katex` (Markdown linter only) is fixed by an override                                                       |
| Secrets in the whole Git history              | none found with patterns for GitHub, AWS, Google, Slack and private keys                                                                  |
| Foreign text on the page                      | becomes plain text; no `innerHTML`, `eval` or `document.write` in `src`                                                                   |
| Links from data                               | only `http://` and `https://`, opened with `noopener`                                                                                     |
| Content-Security-Policy                       | added in v0.3.0 for the page: own files, map tiles and the five data servers; no "unsafe". It does not cover the web worker, see "Limits" |
| Workflows                                     | actions fixed to a commit, read-only by default, no secrets, no `pull_request_target`                                                     |
| Downloaded tools                              | fixed version with a checked SHA-256                                                                                                      |
| Secret scanning and push protection on GitHub | on                                                                                                                                        |

## Open, needs the owner

| Setting on GitHub                         | State | Why                                          |
| ----------------------------------------- | ----- | -------------------------------------------- |
| Private vulnerability reporting           | off   | SECURITY.md links to it                      |
| Dependabot alerts and security updates    | off   | tells us about new problems between releases |
| Protection of `main` and of the tags `v*` | off   | a stolen token could push a release          |

## Maintenance pass

Mutation tests: deferred by the owner ([D-005](plan.md#decisions)). All other steps of the pass are in the [release checklist](release-checklist.md).

## Limits

- A policy in a meta tag counts for the page, not for a web worker: a worker needs the policy as a header, and GitHub Pages cannot send one. The worker runs only our own code from our own address and reads the five data servers.
- GitHub Pages cannot send headers. So there is no protection against framing (`frame-ancestors`). The page has no login and no action that a frame could misuse.
- The map tiles and the data servers see the IP address of the visitor. The page says so.
- This was a review of our own code and settings, not a penetration test.
