/**
 * Chrome MV3 manifest -> Firefox MV3 manifest.
 *
 * Upstream (igrigorik/videospeed) targets Chrome only. This module is the single
 * place that knows how the two differ, so the rest of the fork stays a pure
 * addition on top of upstream and never conflicts on merge.
 */

export const FIREFOX = {
  /**
   * AMO requires a stable add-on ID, and `storage.sync` silently refuses to sync
   * without one. Must match the ID of the listing on addons.mozilla.org.
   *
   * The format is not free-form: AMO accepts only a `{8-4-4-4-12}` GUID or an
   * email-shaped string. A bare slug like `video-speed-controller` is rejected
   * outright, which is why this carries a domain.
   */
  geckoId: 'video-speed-controller@carsso.github.io',

  /**
   * Two floors apply, and the higher one wins:
   *   128 — `content_scripts[].world: "MAIN"`, which inject.js needs to reach
   *         the page's own player objects.
   *   140 — `data_collection_permissions`, which AMO requires below.
   * ESR 128 reached end of life in September 2025, so 140 excludes no supported
   * browser. Drop back to 128 only if the data-collection key is also dropped.
   */
  strictMinVersion: '140.0',

  /**
   * Android gained `data_collection_permissions` in 142, two releases after
   * desktop. Stated separately so each platform's floor stays honest.
   */
  strictMinVersionAndroid: '142.0',

  /**
   * The AMO listing name. Pinned here rather than inherited from upstream so
   * that an upstream rename cannot silently rename a published store listing.
   * Set to null to follow upstream's name instead.
   */
  name: 'Video Speed Controller',

  homepageUrl: 'https://github.com/carsso/videospeed',
};

/**
 * Top-level manifest keys this transform has reasoned about. Anything upstream
 * adds later lands here as a hard failure rather than a silently broken upload —
 * the publish pipeline is unattended, so unknown keys must stop it.
 */
const REVIEWED_KEYS = new Set([
  'name',
  'short_name',
  'version',
  'manifest_version',
  'minimum_chrome_version',
  'description',
  'homepage_url',
  'icons',
  'permissions',
  'host_permissions',
  'optional_permissions',
  'background',
  'options_ui',
  'action',
  'content_scripts',
  'web_accessible_resources',
  'content_security_policy',
  'default_locale',
]);

/** Keys that only mean something to Chrome; Firefox warns about them. */
const CHROME_ONLY_KEYS = ['minimum_chrome_version', 'key', 'update_url'];

/**
 * @param {object} manifest parsed Chrome manifest.json
 * @returns {{manifest: object, changes: string[]}}
 */
export function toFirefoxManifest(manifest) {
  const out = structuredClone(manifest);
  const changes = [];

  const unknown = Object.keys(out).filter((key) => !REVIEWED_KEYS.has(key));
  if (unknown.length > 0) {
    throw new Error(
      `Unreviewed manifest key(s): ${unknown.join(', ')}. ` +
        `Upstream added something this Firefox port has not been checked against. ` +
        `Review it, then add it to REVIEWED_KEYS in scripts/firefox/manifest.mjs.`
    );
  }

  if (out.manifest_version !== 3) {
    throw new Error(`Expected manifest_version 3, got ${out.manifest_version}`);
  }

  // Firefox MV3 has no background service worker; it runs an event page instead.
  if (out.background?.service_worker) {
    out.background = { scripts: [out.background.service_worker] };
    changes.push(`background.service_worker -> background.scripts`);
  } else if (!Array.isArray(out.background?.scripts)) {
    throw new Error(`Unexpected background key: ${JSON.stringify(out.background)}`);
  }

  for (const key of CHROME_ONLY_KEYS) {
    if (key in out) {
      delete out[key];
      changes.push(`dropped ${key}`);
    }
  }

  // JSON.stringify drops undefined values, so a missing config entry would
  // silently ship as `"gecko_android": {}` rather than failing. Catch it here.
  for (const [key, value] of Object.entries(FIREFOX)) {
    if (value === undefined) {
      throw new Error(`FIREFOX.${key} is undefined; every setting must have a value.`);
    }
  }

  out.browser_specific_settings = {
    gecko: {
      id: FIREFOX.geckoId,
      strict_min_version: FIREFOX.strictMinVersion,
      // AMO requires this on every new listing. PRIVACY.md states the extension
      // collects nothing; settings live in storage.sync and never leave Firefox
      // Sync. Ignored by Firefox < 140, so it does not raise the floor above.
      data_collection_permissions: { required: ['none'] },
    },
    // Android gained data_collection_permissions in 142, two releases after
    // desktop. Stated explicitly so the floors stay honest per platform.
    gecko_android: { strict_min_version: FIREFOX.strictMinVersionAndroid },
  };
  changes.push(`gecko id ${FIREFOX.geckoId}, strict_min_version ${FIREFOX.strictMinVersion}`);

  if (FIREFOX.name) {
    out.name = FIREFOX.name;
    changes.push(`name -> ${FIREFOX.name}`);
  }

  if (FIREFOX.homepageUrl) {
    out.homepage_url = FIREFOX.homepageUrl;
    changes.push(`homepage_url -> ${FIREFOX.homepageUrl}`);
  }

  // AMO caps the listing name at 45 characters.
  if (out.name.length > 45) {
    throw new Error(`name is ${out.name.length} chars, AMO allows 45: ${out.name}`);
  }

  return { manifest: out, changes };
}
