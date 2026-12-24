# Decisions

The decisions D-001 to D-009 are in [plan.md](plan.md#decisions), with their reasons.
This page adds the decisions about pipeline and release. A new decision here gets the next free number.

| ID    | Date       | Decision                                                                             | Reason                                                                                     | Requirement      |
| ----- | ---------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ---------------- |
| D-101 | 2026-12-24 | Browser tests with selenium-webdriver and the test runner of Node.js                 | They drive the installed Chrome and Firefox; other tools bring their own browser builds    | REQ-064          |
| D-102 | 2026-12-24 | The test server changes the source addresses to a local port while it sends a file   | The same way works in both browsers and in web workers. `dist/` stays as it ships          | REQ-065          |
| D-103 | 2026-12-24 | A proxy that refuses everything stands between the test browser and the internet     | A test can never pass by accident with live data                                           | REQ-065          |
| D-104 | 2026-12-24 | A release builds once; the browser tests and Pages use these same files              | We test what we ship                                                                       | REQ-066          |
| D-105 | 2026-12-24 | A step without input is skipped locally with a clear text, but is red in CI          | A release must not turn green with holes                                                   | REQ-063          |
| D-106 | 2026-12-24 | The SBOM (SPDX, made by `npm sbom`) lists build tools too, not only shipped packages | It shows everything that touches the page. Tools have the relationship `DEV_DEPENDENCY_OF` | REQ-069          |
| D-108 | 2026-12-24 | actionlint and geckodriver come from a fixed release with a checked SHA-256          | They are not npm packages, and npm blocks the install script of the package `geckodriver`  | REQ-063, REQ-064 |
| D-109 | 2026-12-24 | `spdx-exceptions` (CC-BY-3.0) is allowed as a tool only                              | It is a list of names inside the SBOM tool and is never shipped                            | REQ-069          |
| D-110 | 2026-12-24 | Prettier checks YAML (syntax, form) and actionlint checks the workflows              | A third tool would need Python packages and finds little more in a few small files         | REQ-063          |
