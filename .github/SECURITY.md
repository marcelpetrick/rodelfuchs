# Security

## Report a problem

Please use [private vulnerability reporting](https://github.com/marcelpetrick/rodelfuchs/security/advisories/new).
Do not write details into a public issue. Only the latest release gets fixes.

## What the project does

- The page is static. It has no server, no login and no secret key.
- A Content-Security-Policy lets the page load only its own files, the map tiles, the named data servers and one folder with heights (used only while the snow map is on). A new source needs an entry in `config/csp.ts`.
- Text from data sources becomes plain text, never HTML. Links must start with `http://` or `https://`.
- The pipeline checks the shipped packages for known problems (`npm audit`, level high) and fails on a finding.
- No package may run a script while it is installed (`.npmrc`).
- Every package has an exact version and a checksum in `package-lock.json`.
- GitHub Actions are fixed to a commit. Jobs get only the rights that they need.
- Every release has an SBOM in two formats (`sbom.spdx.json`, `sbom.cdx.json`) and `SHA256SUMS`.

## Check a download

```bash
sha256sum --check SHA256SUMS
```

Each line must end with `OK`.
