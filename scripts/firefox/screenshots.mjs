/**
 * Regenerate the AMO listing screenshots.
 *
 * Drives a real Firefox with the built extension actually installed, so the
 * captures are the genuine UI rather than mockups. Upstream ships no
 * screenshots, and the Chrome Web Store ones are not ours to reuse.
 *
 * Runs from a build tree, like build.mjs and smoke.mjs — it needs upstream's
 * puppeteer devDependency. Requires ffmpeg for the demo clip.
 *
 *   node scripts/firefox/build.mjs
 *   node scripts/firefox/screenshots.mjs --out /path/to/assets/screenshots
 *
 * Set FIREFOX_BIN to use a specific binary.
 */

import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const distDir = path.join(rootDir, 'dist');

const argOf = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? fallback : process.argv[i + 1];
};
const outDir = path.resolve(argOf('--out', path.join(rootDir, 'screenshots')));
/** Puppeteer needs an absolute path; it does not search PATH like web-ext does. */
function resolveFirefox() {
  const bin = process.env.FIREFOX_BIN || 'firefox';
  if (path.isAbsolute(bin)) {
    return bin;
  }
  try {
    return execFileSync('command', ['-v', bin], { shell: true, encoding: 'utf8' }).trim();
  } catch {
    throw new Error(`Firefox binary "${bin}" not found on PATH. Set FIREFOX_BIN.`);
  }
}
const PORT = Number(process.env.SHOTS_PORT || 8791);
const VIEWPORT = { width: 1280, height: 800 };

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vsc-shots-'));
const videoPath = path.join(work, 'demo.mp4');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A generated clip keeps this hermetic and free of anyone else's content. */
function makeVideo() {
  execFileSync('ffmpeg', [
    '-loglevel', 'error',
    '-f', 'lavfi',
    '-i', 'gradients=s=1280x720:c0=0x141428:c1=0x2d1b4e:c2=0x1a3a52:n=3:speed=0.02',
    '-t', '12',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    videoPath, '-y',
  ]);
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Lecture 4</title>
<style>
 *{box-sizing:border-box} body{margin:0;background:#0f0f13;color:#e8e8ec;
   font:15px/1.6 -apple-system,'Segoe UI',Roboto,sans-serif}
 .wrap{max-width:1120px;margin:0 auto;padding:24px}
 video{width:100%;display:block;border-radius:10px;background:#000}
 h1{font-size:21px;margin:20px 0 6px;font-weight:600}
 .meta{color:#9a9aa6;font-size:14px;margin-bottom:20px}
 .bar{display:flex;gap:10px;align-items:center;padding:14px 0;
   border-top:1px solid #24242c;color:#9a9aa6;font-size:13px}
 .dot{width:34px;height:34px;border-radius:50%;background:#2a2a36}
</style></head><body><div class="wrap">
 <video controls loop muted playsinline src="/demo.mp4"></video>
 <h1>Introduction to Distributed Systems — Lecture 4</h1>
 <div class="meta">Recorded lecture · 48 min</div>
 <div class="bar"><div class="dot"></div><div>Course channel · 12k subscribers</div></div>
</div></body></html>`;

function serve() {
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/demo.mp4')) {
      const buf = fs.readFileSync(videoPath);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': buf.length });
      res.end(buf);
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE);
    }
  });
  return new Promise((r) => server.listen(PORT, () => r(server)));
}

/** Extension pages are reached through a per-profile UUID, kept in prefs.js. */
function extensionUuid(profile, extId) {
  const prefs = fs.readFileSync(path.join(profile, 'prefs.js'), 'utf8');
  const raw = prefs.match(/extensions\.webextensions\.uuids",\s*"(.*?)"\);/)?.[1];
  return JSON.parse(raw.replace(/\\"/g, '"'))[extId];
}

/** Navigating to moz-extension: never settles under BiDi; the page still loads. */
async function openExtensionPage(browser, url, settleMs) {
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
  await sleep(settleMs);
  return page;
}

async function main() {
  if (!fs.existsSync(path.join(distDir, 'manifest.json'))) {
    throw new Error('dist/ not found. Run: node scripts/firefox/build.mjs');
  }
  fs.mkdirSync(outDir, { recursive: true });
  makeVideo();

  const profile = path.join(work, 'profile');
  const server = await serve();
  const browser = await puppeteer.launch({
    browser: 'firefox',
    executablePath: resolveFirefox(),
    headless: true,
    userDataDir: profile,
    defaultViewport: VIEWPORT,
    // MV3 host permissions are not granted to temporary add-ons by default.
    extraPrefsFirefox: { 'extensions.originControls.grantByDefault': true },
  });

  try {
    const extId = await browser.installExtension(distDir);

    const page = await browser.newPage();
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
    await page.waitForSelector('vsc-controller', { timeout: 20000 });

    // Play and seek so the frame reads as live rather than parked on a poster.
    await page.evaluate(async () => {
      const v = document.querySelector('video');
      v.currentTime = 5;
      try {
        await v.play();
      } catch {
        /* autoplay refusal is harmless here */
      }
    });
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('d');
      await sleep(100);
    }
    await sleep(800);

    // CSS :hover does not fire under headless BiDi, so reproduce the hovered
    // state exactly as ui/shadow-dom.js defines it. This is the real appearance
    // a user gets on hover, not an embellishment.
    await page.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = `
        #controls { display: inline-block !important; }
        #controller { opacity: 0.7 !important; }
        #controller > .draggable { margin-right: 0.8em !important; }
      `;
      document.querySelector('vsc-controller').shadowRoot.appendChild(style);
    });
    await sleep(700);
    await page.screenshot({ path: path.join(outDir, '1-controller.png') });
    const rate = await page.evaluate(() => document.querySelector('video').playbackRate);
    console.log(`✅ 1-controller.png (playbackRate ${rate})`);

    const uuid = extensionUuid(profile, extId);

    const options = await openExtensionPage(
      browser,
      `moz-extension://${uuid}/ui/options/options.html`,
      1500
    );
    await options.screenshot({ path: path.join(outDir, '2-settings.png') });
    console.log('✅ 2-settings.png');

    // The popup is only ~280x240, so it is cropped and re-centred rather than
    // left as a small island in a 1280x800 frame.
    const popup = await openExtensionPage(
      browser,
      `moz-extension://${uuid}/ui/popup/popup.html`,
      900
    );
    const popupRaw = path.join(work, 'popup-raw.png');
    await popup.screenshot({ path: popupRaw });
    const popupCrop = path.join(work, 'popup-crop.png');
    execFileSync('convert', [
      popupRaw, '-crop', '280x240+0+0', '+repage', '-filter', 'Lanczos', '-resize', '200%',
      popupCrop,
    ]);
    execFileSync('convert', [
      '-size', `${VIEWPORT.width}x${VIEWPORT.height}`, 'xc:#17171c',
      popupCrop, '-gravity', 'center', '-composite',
      path.join(outDir, '3-popup.png'),
    ]);
    console.log('✅ 3-popup.png');
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(work, { recursive: true, force: true });
  }

  console.log(`Screenshots written to ${outDir}`);
}

main().catch((error) => {
  console.error(`❌ Screenshot generation failed: ${error.message}`);
  process.exit(1);
});
