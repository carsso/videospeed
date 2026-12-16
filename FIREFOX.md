# How the Firefox build works

Technical notes for this repository. [`README.md`](README.md) covers what the extension is and how
to install it.

Upstream [declined to maintain a Firefox port](https://github.com/igrigorik/videospeed/issues/1547).
The reasons given were real; this repository takes them on rather than asking upstream to.

## Branches

| Branch   | Contents                                                                    |
| -------- | --------------------------------------------------------------------------- |
| `main`   | This tooling, the release workflow, and documentation. No extension source.  |
| `source` | An untouched mirror of upstream, refreshed on each release.                  |

There is no fork and no patch files. Upstream's source is consumed exactly as published, and the
Firefox-specific changes are applied at build time. That is a deliberate choice — see below.

## The Xray problem

Firefox gives content scripts Xray vision. An object created in the ISOLATED world is opaque to the
MAIN world: when `inject.js` reads `event.detail`, it _throws_ rather than getting `undefined`. That
throw happens inside listeners that have already cleared their handshake timeout, so `config.load()`
never settles, no controller ever attaches, and nothing is logged anywhere. The add-on is
completely dead and completely silent.

`cloneInto()` re-creates the payload in the page compartment, where page scripts can read it. Only
this direction needs help; the reverse (`VSC_WRITE_STORAGE`, MAIN → ISOLATED) is fine, because Xray
exposes own data properties of plain page objects to content scripts. Both directions were measured
on Firefox 140 ESR rather than assumed.

### Why a build-time shim rather than a patch

The obvious fix is to route each of upstream's five `dispatchEvent` call sites through a helper.
That works, but it fails in the worst possible way over time: when upstream adds a **sixth**
dispatch site, a patch still applies perfectly cleanly and leaves the new site silently broken.

[`scripts/firefox/xray-shim.js`](scripts/firefox/xray-shim.js) instead wraps the `CustomEvent`
constructor once and is prepended to the built `content-bridge.js` bundle. It covers every dispatch
site, including ones that do not exist yet, and it needs no knowledge of upstream's file layout, so
upstream can refactor the bridge freely. `cloneInto` is a Firefox-only sandbox global, so the same
shim is inert on Chrome.

The build fails if `content-bridge.js` stops constructing `CustomEvent` at all — that would make the
shim a silent no-op, which is exactly the failure this design exists to prevent.

## The manifest transform

[`scripts/firefox/manifest.mjs`](scripts/firefox/manifest.mjs) rewrites the built manifest for
Gecko: `background.service_worker` becomes `background.scripts` (Firefox MV3 uses event pages),
Chrome-only keys are dropped, and `browser_specific_settings.gecko` is added. The add-on ID is not
cosmetic — `storage.sync` silently refuses to sync without a stable one, and AMO accepts only a
`{8-4-4-4-12}` GUID or an email-shaped string, never a bare slug.

`strict_min_version` is **140.0**. Two floors apply and the higher wins: 128 for
`content_scripts[].world: "MAIN"`, which `inject.js` needs, and 140 for
`data_collection_permissions`, which AMO requires on new listings. ESR 128 reached end of life in
September 2025, so 140 excludes no supported browser.

The transform **fails the build on any top-level manifest key it has not been reviewed against**.
Publishing is unattended; an unexamined key should stop the pipeline, not reach AMO.

## Build and verify locally

The tooling runs inside a checkout of upstream, which is where `package.json` and the extension
source live:

```bash
git clone https://github.com/igrigorik/videospeed.git work
git clone https://github.com/carsso/videospeed.git tooling
cd work && git checkout "$(gh release view --repo igrigorik/videospeed --json tagName --jq .tagName)"
cp -r ../tooling/scripts/firefox scripts/firefox

npm ci
node scripts/firefox/build.mjs   # -> dist/ and release/videospeed-firefox-<version>.xpi
node scripts/firefox/smoke.mjs   # loads dist/ into a real Firefox and asserts it works
```

The transform's own tests need no dependencies and run from either checkout:

```bash
node --test scripts/firefox/manifest.test.mjs
```

The listing screenshots are regenerated the same way, from the same build tree. They are captured
from the add-on actually installed in Firefox rather than mocked up, and the demo clip is generated
locally so no third party's content appears in them. Needs `ffmpeg` and ImageMagick:

```bash
node scripts/firefox/screenshots.mjs --out ../tooling/assets/screenshots
```

`smoke.mjs` is the gate that makes unattended publishing safe. Because the Xray failure mode is
silent, a lint-only check would happily ship a completely dead add-on — so the smoke test starts
Firefox, serves a page with a video, and asserts that a `<vsc-controller>` attaches and that the
"faster" key actually raises `playbackRate`. It is verified to fail when the shim is not injected.

Set `FIREFOX_BIN` to test a specific binary, `SMOKE_PORT` to move its local server. To drive it by
hand instead:

```bash
npx web-ext run --source-dir dist --pref extensions.originControls.grantByDefault=true
```

That pref matters: MV3 host permissions are not granted to temporarily installed add-ons, so
without it no content script runs and everything looks broken for the wrong reason. Installs from
AMO get them granted at install time.

## How releases happen

`.github/workflows/firefox-release.yml` runs every 6 hours and on demand:

1. Resolve the latest upstream release; stop if a `firefox-<tag>` tag already exists.
2. Check out that upstream tag and copy this branch's tooling over it, untracked.
3. Manifest-transform tests, `npm run lint`, `npm test`, build, `web-ext lint`, then the Firefox
   smoke test against Firefox ESR.
4. Refresh the `source` mirror, submit to AMO, then tag and cut a GitHub release with the `.xpi`.

AMO is submitted before tagging, so a failed submission leaves no tag and the next run retries. Use
the `dry_run` input to exercise everything up to publishing.

`.github/workflows/tooling.yml` runs the same build and smoke test on every push to `main`, so a
broken tooling change surfaces immediately instead of at the next upstream release.

## One-time setup

The workflow publishes _versions_; it does not create the listing. Before the first run:

1. Create the listing manually on the [AMO developer hub](https://addons.mozilla.org/developers/),
   uploading an `.xpi` from `node scripts/firefox/build.mjs`. Its ID must match `geckoId` in
   `scripts/firefox/manifest.mjs`.
2. Add repository secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` from
   [the AMO API credentials page](https://addons.mozilla.org/developers/addon/api/key/). Generating
   them sends a confirmation link by email; the keys only appear after you click it.
3. Add a repository secret `MIRROR_TOKEN`: a fine-grained personal access token limited to this
   repository, with Contents and Workflows set to read and write. Upstream commits carry its CI
   workflows, and the default `GITHUB_TOKEN` is not allowed to push those to the `source` mirror.

## Notes for AMO reviewers

The submitted bundle is minified by esbuild. Matching sources are attached to every submission and
build with `npm ci && node scripts/firefox/build.mjs`; the archive contains upstream's unmodified
source and the `scripts/firefox` tooling that produced the build.

`content-bridge.js` in the built package carries a prepended shim, `scripts/firefox/xray-shim.js` in
the archive. It wraps the `CustomEvent` constructor to pass payloads through `cloneInto()`, which is
required for the extension to function at all on Firefox.

The only `innerHTML` assignment (`src/ui/options/options.js`) is a CSS syntax highlighter on the
options page. Its input is the user's own CSS from the adjacent textarea, and `&`, `<` and `>` are
escaped before any markup is added.

The extension collects and transmits nothing; see `PRIVACY.md` in the source archive. That is
declared in the manifest as `data_collection_permissions: { required: ["none"] }`.

## Credit and licence

All extension code is Ilya Grigorik's, under the original MIT licence (`LICENSE`). Bugs in video
speed behaviour belong upstream; report packaging, Firefox-specific, or release problems here.
