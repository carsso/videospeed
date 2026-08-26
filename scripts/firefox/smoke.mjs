/**
 * Firefox smoke test.
 *
 * Loads the built Firefox extension into a real Firefox and asserts that a
 * controller actually attaches to a video. This is the gate that makes
 * unattended publishing safe: the Xray failure mode this port has to work
 * around is silent — no exception surfaces, the settings handshake simply never
 * settles and no controller appears — so a lint-only check would happily ship a
 * completely dead add-on.
 *
 *   node scripts/firefox/build.mjs && node scripts/firefox/smoke.mjs
 *
 * Set FIREFOX_BIN to test against a specific binary (default: `firefox`).
 */

import http from 'http';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import fs from 'fs-extra';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = path.join(rootDir, 'dist');
const wavPath = path.join(rootDir, 'tests/e2e/fixtures/test.wav');

const WEB_EXT_VERSION = '10.6.0';
const FIREFOX_BIN = process.env.FIREFOX_BIN || 'firefox';
const PORT = Number(process.env.SMOKE_PORT || 8749);
const BUDGET_MS = 90_000;

/**
 * Served in the MAIN world alongside inject.js. Reports back over HTTP rather
 * than the console: Firefox's content-process console does not reliably reach
 * the parent process's stdout.
 */
const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>VSC Firefox smoke</title></head>
<body>
<h1>VSC Firefox smoke test</h1>
<video controls width="640" height="480" loop muted>
  <source src="/fixtures/test.wav" type="audio/wav" />
</video>
<script>
  const report = (r) => fetch('/beacon?r=' + encodeURIComponent(JSON.stringify(r)));
  const deadline = Date.now() + 20000;

  function checkSpeed() {
    const video = document.querySelector('video');
    video.playbackRate = 1.0;
    const before = video.playbackRate;
    // 'd' is the default "faster" binding. inject.js listens in the MAIN world,
    // so a synthetic event dispatched from this page reaches it.
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', keyCode: 68, which: 68, bubbles: true })
    );
    setTimeout(() => {
      const after = document.querySelector('video').playbackRate;
      report({ controllerAttached: true, speedChanged: after > before, before, after });
    }, 500);
  }

  (function poll() {
    if (document.querySelector('vsc-controller')) return checkSpeed();
    if (Date.now() > deadline) {
      return report({ controllerAttached: false, reason: 'no <vsc-controller> after 20s' });
    }
    setTimeout(poll, 200);
  })();
</script>
</body></html>`;

async function assertFirefoxBuild() {
  const manifestPath = path.join(distDir, 'manifest.json');
  if (!(await fs.pathExists(manifestPath))) {
    throw new Error('dist/ not found. Run: node scripts/firefox/build.mjs');
  }
  const manifest = await fs.readJson(manifestPath);
  if (!manifest.browser_specific_settings?.gecko?.id) {
    throw new Error('dist/ is not a Firefox build. Run: node scripts/firefox/build.mjs');
  }
}

function serve(onResult) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (url.pathname === '/beacon') {
      onResult(JSON.parse(url.searchParams.get('r')));
      res.writeHead(204).end();
    } else if (url.pathname === '/fixtures/test.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      fs.createReadStream(wavPath).pipe(res);
    } else if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
    } else {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(PORT, () => resolve(server)));
}

function launchFirefox() {
  return spawn(
    'npx',
    [
      '--yes',
      `web-ext@${WEB_EXT_VERSION}`,
      'run',
      '--source-dir',
      distDir,
      `--firefox=${FIREFOX_BIN}`,
      '--url',
      `http://localhost:${PORT}/`,
      // MV3 host permissions are not granted to temporary add-ons by default,
      // so without this no content script would run and every result would be a
      // false negative. Installs from AMO get these granted at install time.
      '--pref',
      'extensions.originControls.grantByDefault=true',
      '--no-input',
      '--no-reload',
    ],
    { cwd: rootDir, env: { ...process.env, MOZ_HEADLESS: '1' }, stdio: 'ignore' }
  );
}

async function main() {
  await assertFirefoxBuild();

  let resolveResult;
  const result = new Promise((resolve) => (resolveResult = resolve));
  const server = await serve(resolveResult);
  const firefox = launchFirefox();

  const timeout = new Promise((resolve) =>
    setTimeout(
      () => resolve({ controllerAttached: false, reason: 'no beacon before timeout' }),
      BUDGET_MS
    )
  );

  let outcome;
  try {
    outcome = await Promise.race([result, timeout]);
  } finally {
    firefox.kill('SIGTERM');
    server.close();
  }

  if (!outcome.controllerAttached) {
    console.error(`❌ Firefox smoke test failed: ${outcome.reason}`);
    console.error('   No controller attached. The ISOLATED->MAIN CustomEvent bridge is the');
    console.error('   usual cause — see scripts/firefox/xray-shim.js.');
    process.exit(1);
  }
  if (!outcome.speedChanged) {
    console.error(
      `❌ Firefox smoke test failed: controller attached but "faster" did not change playbackRate ` +
        `(${outcome.before} -> ${outcome.after})`
    );
    process.exit(1);
  }

  console.log(
    `✅ Firefox smoke test passed: controller attached, playbackRate ${outcome.before} -> ${outcome.after}`
  );
}

main().catch((error) => {
  console.error(`❌ Firefox smoke test errored: ${error.message}`);
  process.exit(1);
});
