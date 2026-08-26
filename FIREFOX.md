# Video Speed Controller for Firefox

A Firefox port of [igrigorik/videospeed](https://github.com/igrigorik/videospeed), kept in
sync automatically. Every upstream release is rebuilt for Gecko, verified against a real
Firefox, and submitted to addons.mozilla.org.

Upstream [declined to maintain a Firefox port](https://github.com/igrigorik/videospeed/issues/1547)
— the reasons given were real, and they are what this repository takes on. `README.md` and the
rest of the tree are upstream's and describe the Chrome extension; this file covers only what
differs.

## What differs from upstream

The port is deliberately small: one new module, five call sites, and a build step.

**`src/utils/page-payload.js` (new) and five dispatch sites in `src/entries/content-bridge.js`.**
This is the only change to extension behaviour, and without it the add-on is dead. Firefox gives
content scripts Xray vision, so an object created in the ISOLATED world is opaque to the MAIN
world: when `inject.js` reads `event.detail`, it _throws_ rather than getting `undefined`. That
throw happens inside listeners that have already cleared their handshake timeout, so
`config.load()` never settles, no controller ever attaches, and nothing is logged anywhere.
`cloneInto()` re-creates the payload in the page compartment. On Chrome `cloneInto` does not
exist and the helper is an identity function, so one build serves both browsers.

The reverse direction (`VSC_WRITE_STORAGE`, MAIN → ISOLATED) needs nothing: Xray exposes own data
properties of plain page objects to content scripts. Measured on Firefox 140 ESR, not assumed.

**`scripts/firefox/manifest.mjs` (new).** Rewrites the built manifest for Gecko:
`background.service_worker` becomes `background.scripts` (Firefox MV3 uses event pages), Chrome-only
keys are dropped, and `browser_specific_settings.gecko` is added. The add-on ID is not cosmetic —
`storage.sync` silently refuses to sync without a stable one.

`strict_min_version` is **140.0**. Two floors apply and the higher wins: 128 for
`content_scripts[].world: "MAIN"`, which `inject.js` needs, and 140 for
`data_collection_permissions`, which AMO requires on new listings. ESR 128 reached end of life in
September 2025, so 140 excludes no supported browser.

The transform **fails the build on any top-level manifest key it has not been reviewed against**.
Publishing is unattended; an unexamined key should stop the pipeline, not reach AMO.

## Build and verify locally

```bash
npm ci
node scripts/firefox/build.mjs   # -> dist/ and release/videospeed-firefox-<version>.xpi
node scripts/firefox/smoke.mjs   # loads dist/ into a real Firefox and asserts it works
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

`.github/workflows/firefox-release.yml` runs every 6 hours and on demand:

1. Resolve the latest upstream release; stop if a `firefox-<tag>` tag already exists here.
2. Merge that upstream tag. A conflict fails the run — it means upstream changed something the
   port touches, and a human should look before anything reaches AMO.
3. `npm run lint`, `npm test`, build, `web-ext lint`, then the Firefox smoke test.
4. Push the merge, submit to AMO, then tag and cut a GitHub release with the `.xpi`.

AMO is submitted before tagging, so a failed submission leaves no tag and the next run retries.
Use the `dry_run` input to exercise everything up to publishing.

## One-time setup

The workflow publishes _versions_; it does not create the listing. Before the first run:

1. Create the listing manually on the [AMO developer hub](https://addons.mozilla.org/developers/),
   uploading an `.xpi` from `node scripts/firefox/build.mjs`. Its ID must match `geckoId` in
   `scripts/firefox/manifest.mjs`.
2. Add repository secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` from
   [the AMO API credentials page](https://addons.mozilla.org/developers/addon/api/key/).

## Notes for AMO reviewers

The submitted bundle is minified by esbuild; matching sources are attached to every submission and
build with `npm ci && node scripts/firefox/build.mjs`.

The only `innerHTML` assignment (`src/ui/options/options.js`) is a CSS syntax highlighter on the
options page. Its input is the user's own CSS from the adjacent textarea, and `&`, `<` and `>` are
escaped before any markup is added.

The extension collects and transmits nothing; see `PRIVACY.md`. That is declared in the manifest as
`data_collection_permissions: { required: ["none"] }`.

## Credit and licence

All extension code is igrigorik's, under the original MIT licence (`LICENSE`). Bugs in video
speed behaviour belong upstream; report packaging, Firefox-specific, or release problems here.
