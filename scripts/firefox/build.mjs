/**
 * Build the Firefox artifact.
 *
 * Runs upstream's release build untouched, then rewrites dist/manifest.json for
 * Gecko and zips the result as an .xpi. Upstream's own scripts/ and package.json
 * are never modified, so `git merge <upstream tag>` stays conflict-free.
 *
 *   node scripts/firefox/build.mjs
 */

import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import fs from 'fs-extra';
import { ZipArchive } from 'archiver';

import { toFirefoxManifest } from './manifest.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const pkg = require(path.join(rootDir, 'package.json'));

const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const xpiName = `videospeed-firefox-${pkg.version}.xpi`;

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, RELEASE: '1' },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`);
  }
}

async function patchManifest() {
  const manifestPath = path.join(distDir, 'manifest.json');
  const chromeManifest = await fs.readJson(manifestPath);

  if (chromeManifest.version !== pkg.version) {
    throw new Error(
      `Version mismatch: dist/manifest.json has ${chromeManifest.version}, package.json has ${pkg.version}`
    );
  }

  const { manifest, changes } = toFirefoxManifest(chromeManifest);
  await fs.writeJson(manifestPath, manifest, { spaces: 2 });

  console.log('✅ Firefox manifest written:');
  for (const change of changes) {
    console.log(`   • ${change}`);
  }
}

/**
 * The bridge bundle is an IIFE that resolves `CustomEvent` from the sandbox
 * global at call time, so prepending the shim is enough to cover every dispatch
 * site — including any upstream adds later.
 */
async function injectXrayShim() {
  const bridgePath = path.join(distDir, 'content-bridge.js');
  const shimPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'xray-shim.js');

  const bundle = await fs.readFile(bridgePath, 'utf8');
  if (!bundle.includes('CustomEvent')) {
    throw new Error(
      'dist/content-bridge.js no longer constructs CustomEvent. The Xray shim ' +
        'would be a silent no-op — check how upstream now crosses ISOLATED -> MAIN.'
    );
  }

  const shim = await fs.readFile(shimPath, 'utf8');
  await fs.writeFile(bridgePath, `${shim}\n${bundle}`);
  console.log('✅ Xray shim prepended to content-bridge.js');
}

async function packageXpi() {
  await fs.ensureDir(releaseDir);
  const xpiPath = path.join(releaseDir, xpiName);

  const output = fs.createWriteStream(xpiPath);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  const done = new Promise((resolve, reject) => {
    output.on('close', resolve);
    archive.on('error', reject);
  });

  archive.pipe(output);
  archive.directory(distDir, false, (entry) =>
    entry.name.endsWith('.map') || entry.name === '.DS_Store' ? false : entry
  );
  await archive.finalize();
  await done;

  const { size } = await fs.stat(xpiPath);
  console.log(`✅ Packaged ${xpiName} (${(size / 1024 / 1024).toFixed(2)} MB) → release/`);
}

async function main() {
  run('node', ['scripts/clean.mjs', 'dist', 'release']);
  run('node', ['scripts/build.mjs']);
  await patchManifest();
  await injectXrayShim();
  await packageXpi();
}

main().catch((error) => {
  console.error(`❌ Firefox build failed: ${error.message}`);
  process.exit(1);
});
