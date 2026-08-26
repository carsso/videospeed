# How the Firefox build works

Technical notes for this repository. [`README.md`](README.md) covers what the extension is and
how to install it.

Upstream [declined to maintain a Firefox port](https://github.com/igrigorik/videospeed/issues/1547).
The reasons given were real; this repository takes them on rather than asking upstream to.

## Branches

| Branch   | Contents                                                                              |
| -------- | ------------------------------------------------------------------------------------- |
| `main`   | This tooling, the release workflow, and documentation. No extension source.             |
| `source` | A plain fork of `igrigorik/videospeed`, synced from upstream tags, carrying the patch below. |

Keeping them apart means `source` stays a two-file diff against upstream, so merging each new
upstream tag is trivial and a conflict is a genuine signal rather than routine noise.

## What differs from upstream

**`src/utils/page-payload.js` (new) and five dispatch sites in `src/entries/content-bridge.js`,
both on `source`.** This is the only change to extension behaviour, and without it the add-on is
dead. Firefox gives content scripts Xray vision, so an object created in the ISOLATED world is
opaque to the MAIN world: when `inject.js` reads `event.detail`, it _throws_ rather than getting
`undefined`. That throw happens inside listeners that have already cleared their handshake timeout,
so `config.load()` never settles, no controller ever attaches, and nothing is logged anywhere.
`cloneInto()` re-creates the payload in the page compartment. On Chrome `cloneInto` does not exist
and the helper is an identity function, so one build serves both browsers.

The reverse direction (`VSC_WRITE_STORAGE`, MAIN → ISOLATED) needs nothing: Xray exposes own data
properties of plain page objects to content scripts. Measured on Firefox 140 ESR, not assumed.

**`scripts/firefox/manifest.mjs`.** Rewrites the built manifest for Gecko:
`background.service_worker` becomes `background.scripts` (Firefox MV3 uses event pages), Chrome-only
keys are dropped, and `browser_specific_settings.gecko` is added. The add-on ID is not cosmetic —
`storage.sync` silently refuses to sync without a stable one, and AMO accepts only a `{8-4-4-4-12}`
GUID or an email-shaped string, never a bare slug.

`strict_min_version` is **140.0**. Two floors apply and the higher wins: 128 for
`content_scripts[].world: "MAIN"`, which `inject.js` needs, and 140 for
`data_collection_permissions`, which AMO requires on new listings. ESR 128 reached end of life in
September 2025, so 140 excludes no supported browser.

The transform **fails the build on any top-level manifest key it has not been reviewed against**.
Publishing is unattended; an unexamined key should stop the pipeline, not reach AMO.

## Build and verify locally

The tooling runs inside a checkout of `source`, which is where `package.json` and the extension
source live:

```bash
git clone -b source https://github.com/carsso/videospeed.git videospeed-source
git clone -b main   https://github.com/carsso/videospeed.git videospeed-tooling
cd videospeed-source
cp -r ../videospeed-tooling/scripts/firefox scripts/firefox

npm ci
node scripts/firefox/build.mjs   # -> dist/ and release/videospeed-firefox-<version>.xpi
node scripts/firefox/smoke.mjs   # loads dist/ into a real Firefox and asserts it works
```

The transform's own tests need no dependencies and run from either checkout:

```bash
node --test scripts/firefox/manifest.test.mjs
```

`smoke.mjs` is the gate that makes unattended publishing safe. Because the Xray failure mode is
silent, a lint-only check would happily ship a completely dead add-on — so the smoke test starts
Firefox, serves a page with a video, and asserts that a `<vsc-controller>` attaches and that the
"faster" key actually raises `playbackRate`. It is verified to fail when `page-payload.js` is
reduced to a pass-through.

Set `FIREFOX_BIN` to test a specific binary. To drive it by hand instead:

```bash
npx web-ext run --source-dir dist --pref extensions.originControls.grantByDefault=true
```

That pref matters: MV3 host permissions are not granted to temporarily installed add-ons, so
without it no content script runs and everything looks broken for the wrong reason. Installs from
AMO get them granted at install time.

## How releases happen

`.github/workflows/firefox-release.yml` runs every 6 hours and on demand. It checks out both
branches, uses `source` as the working tree, and copies this branch's tooling over it:

1. Resolve the latest upstream release; stop if a `firefox-<tag>` tag already exists.
2. Merge that upstream tag into `source`. A conflict fails the run — it means upstream changed
   something the port touches, and a human should look before anything reaches AMO.
3. Manifest-transform tests, `npm run lint`, `npm test`, build, `web-ext lint`, then the Firefox
   smoke test against Firefox ESR.
4. Push the merge, submit to AMO, then tag and cut a GitHub release with the `.xpi`.

AMO is submitted before tagging, so a failed submission leaves no tag and the next run retries.
Use the `dry_run` input to exercise everything up to publishing.

The tooling is copied into the `source` working tree but never committed there, which is what keeps
`source` a plain fork.

## One-time setup

The workflow publishes _versions_; it does not create the listing. Before the first run:

1. Create the listing manually on the [AMO developer hub](https://addons.mozilla.org/developers/),
   uploading an `.xpi` from `node scripts/firefox/build.mjs`. Its ID must match `geckoId` in
   `scripts/firefox/manifest.mjs`.
2. Add repository secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` from
   [the AMO API credentials page](https://addons.mozilla.org/developers/addon/api/key/). Generating
   them sends a confirmation link by email; the keys only appear after you click it.

## Notes for AMO reviewers

The submitted bundle is minified by esbuild. Matching sources are attached to every submission and
build with `npm ci && node scripts/firefox/build.mjs`; the archive contains both the extension
source and the `scripts/firefox` tooling that produced the build.

The only `innerHTML` assignment (`src/ui/options/options.js`) is a CSS syntax highlighter on the
options page. Its input is the user's own CSS from the adjacent textarea, and `&`, `<` and `>` are
escaped before any markup is added.

The extension collects and transmits nothing; see `PRIVACY.md` on the `source` branch. That is
declared in the manifest as `data_collection_permissions: { required: ["none"] }`.

## Credit and licence

All extension code is Ilya Grigorik's, under the original MIT licence (`LICENSE`). Bugs in video
speed behaviour belong upstream; report packaging, Firefox-specific, or release problems here.
