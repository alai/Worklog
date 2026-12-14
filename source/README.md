# Building and releasing Worklog

The app runs offline from a single HTML file. Node and npm dependencies are only
needed to build and test it; users do not need to install anything.

## Install and build

Use Node 22 or newer, then run these commands in `source/`:

```sh
npm ci
npm run build
```

The build writes:

- `dist/worklog.html`: complete, unminified application.
- `dist/worklog.min.html`: standard minified application, recommended for distribution.
- `dist/build-manifest.json`: actual UTF-8 byte sizes, SHA-256 hashes, tool versions
  and the identifier/property policy.

Both HTML files are standalone and use the same data format. The original `src/`
files are kept unchanged by the build. `package.json` uses exact tool versions and
`package-lock.json` locks transitive dependencies. Use `npm ci`, not an unpinned
download of the latest tools, to reproduce a release.

`minify.js` contains the standard configuration validated in the minification
experiment: Terser local-variable mangling, conservative HTML whitespace handling,
and CleanCSS Level 1. Top-level and property mangling are explicitly disabled.
MIT notices remain in both files; the complete license ships beside them. No
runtime dependencies, data migrations or source maps are added.

## Regression checks

```sh
npm test
```

This rebuilds both artifacts and runs the core tests, artifact syntax/manifest
checks, the core suite against each actual bundle, and browser regressions against
both HTML files. The browser checks use separate temporary browser contexts and
synthetic data, never a user's existing workspace.

The checks cover Markdown serialization, native file read/write, external changes,
undo/redo and stable IDs, configuration JSON, gzip backup/restore, the pre-restore
safety backup, IndexedDB copies, offline startup, and light/dark theme layouts.
The legacy smoke transcript must agree between the two builds. Test logs and
snapshots are written to `dist/checks/` and are not included in the release ZIP.

Install desktop Chrome or Edge, or run `npx playwright install chromium`. You can
select a browser explicitly:

```sh
CHROME="/path/to/browser" npm test
```

Browser checks are mandatory for packaging. Missing browser binaries or failed
assertions cause a nonzero exit, rather than silently skipping checks. Native
file-handle checks use the browser's private filesystem through a locally
intercepted URL; separate `file://` checks verify offline single-file operation.
The OS directory picker, permission prompts, cloud synchronization, and interrupted
writes still need manual testing on supported browsers before a public release.

`npm run test:core` runs only the existing core suite. `npm run test:release`
checks artifacts that have already been built.

## Package a release

Set `APP_VERSION` in `src/app.js`, then, for example:

```sh
npm run package -- 0.46b /path/to/release-output
```

Packaging rebuilds, verifies the version and runs all release checks **before**
replacing an existing release folder or ZIP. There is no skip-tests flag.
It creates `Worklog-<version>/`, `Worklog-<version>.zip`, and standalone copies of
both `worklog.html` and `worklog.min.html` in the output directory.

The package includes both HTML variants, the build manifest, full source, pinned
dependency manifests, tests, README files, MIT license and isolated demo data.
It excludes `node_modules/`, test outputs, and top-level `data/` or `backups/`.
Rebuild a distributed copy by running `npm ci && npm run build` inside its
`source/` folder. The two application files should match the release manifest.

This command creates local artifacts only; it does not upload a GitHub release.

## Theme API 1

The app contains a verification key and a CSS loader. No theme collection or signing key is needed to build Worklog. Run `node test/themes.test.js` for tests using a temporary key. To check a release collection as well, set `WORKLOG_TEST_THEMES` to its directory of signed files before running the tests. Keep the original trusted public key for compatible builds.
