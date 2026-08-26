/**
 * Tests for the Gecko manifest transform.
 *
 * Runs with `node --test scripts/firefox/manifest.test.mjs` — no dependencies,
 * because this branch carries no extension source and no package.json to
 * install from. Name the file rather than the directory: a directory argument
 * also picks up build.mjs and smoke.mjs, which are scripts, not tests.
 *
 * The fixture mirrors upstream's manifest.json rather than reading it: that
 * file lives on `master`. Drift between the two is caught at build time by the
 * REVIEWED_KEYS tripwire in manifest.mjs, which sees the real manifest.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { toFirefoxManifest, FIREFOX } from './manifest.mjs';

const upstreamManifest = () => ({
  name: 'Video Speed Controller',
  short_name: 'videospeed',
  version: '0.11.1',
  manifest_version: 3,
  minimum_chrome_version: '111',
  description: 'Speed up, slow down, advance and rewind HTML5 audio/video with shortcuts',
  homepage_url: 'https://github.com/igrigorik/videospeed',
  icons: { 16: 'assets/icons/icon16.png' },
  permissions: ['storage'],
  background: { service_worker: 'background.js' },
  options_ui: { page: 'ui/options/options.html', open_in_tab: true },
  action: { default_popup: 'ui/popup/popup.html' },
  content_scripts: [
    { matches: ['http://*/*'], js: ['content-bridge.js'], world: 'ISOLATED' },
    { matches: ['http://*/*'], js: ['inject.js'], world: 'MAIN' },
  ],
});

test('converts the service worker to an event page', () => {
  const { manifest } = toFirefoxManifest(upstreamManifest());
  assert.deepEqual(manifest.background, { scripts: ['background.js'] });
});

test('drops Chrome-only keys', () => {
  const { manifest } = toFirefoxManifest(upstreamManifest());
  assert.ok(!('minimum_chrome_version' in manifest));
});

test('declares the Gecko settings AMO requires', () => {
  const { manifest } = toFirefoxManifest(upstreamManifest());
  assert.equal(manifest.browser_specific_settings.gecko.id, FIREFOX.geckoId);
  assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, FIREFOX.strictMinVersion);
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions, {
    required: ['none'],
  });
});

test('gives Firefox for Android its own version floor', () => {
  const { manifest } = toFirefoxManifest(upstreamManifest());
  assert.equal(
    manifest.browser_specific_settings.gecko_android.strict_min_version,
    FIREFOX.strictMinVersionAndroid
  );
});

// JSON.stringify drops undefined, so a missing setting would ship as an empty
// object instead of failing. It did once; hence this test.
test('refuses to build with an unset setting', () => {
  const original = FIREFOX.strictMinVersionAndroid;
  FIREFOX.strictMinVersionAndroid = undefined;
  try {
    assert.throws(() => toFirefoxManifest(upstreamManifest()), /is undefined/);
  } finally {
    FIREFOX.strictMinVersionAndroid = original;
  }
});

// AMO accepts only a {8-4-4-4-12} GUID or an email-shaped string. A bare slug
// is rejected outright, so guard the format here rather than at upload time.
test('uses an add-on ID in a format AMO accepts', () => {
  const guid = /^\{[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\}$/;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  assert.ok(
    guid.test(FIREFOX.geckoId) || email.test(FIREFOX.geckoId),
    `geckoId ${FIREFOX.geckoId} is neither a GUID nor email-shaped`
  );
});

test('leaves the content scripts untouched', () => {
  const source = upstreamManifest();
  const { manifest } = toFirefoxManifest(source);
  assert.deepEqual(manifest.content_scripts, source.content_scripts);
});

test('does not mutate its input', () => {
  const source = upstreamManifest();
  toFirefoxManifest(source);
  assert.ok('service_worker' in source.background);
});

// Publishing is unattended, so an unrecognised manifest key has to stop the
// pipeline rather than be forwarded to AMO unexamined.
test('refuses a manifest key it has not been reviewed against', () => {
  assert.throws(
    () => toFirefoxManifest({ ...upstreamManifest(), side_panel: {} }),
    /Unreviewed manifest key/
  );
});

test('refuses a manifest version it was not written for', () => {
  assert.throws(
    () => toFirefoxManifest({ ...upstreamManifest(), manifest_version: 4 }),
    /manifest_version/
  );
});

test('refuses a background key it does not understand', () => {
  assert.throws(
    () => toFirefoxManifest({ ...upstreamManifest(), background: { page: 'bg.html' } }),
    /Unexpected background key/
  );
});

test('keeps the listing name within the 45 characters AMO allows', () => {
  const { manifest } = toFirefoxManifest(upstreamManifest());
  assert.ok(manifest.name.length <= 45);
});
