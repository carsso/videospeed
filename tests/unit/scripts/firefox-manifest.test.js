import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { toFirefoxManifest, FIREFOX } from '../../../scripts/firefox/manifest.mjs';

const chromeManifest = () => JSON.parse(readFileSync('manifest.json', 'utf8'));

describe('toFirefoxManifest', () => {
  it('converts the service worker to an event page', () => {
    const { manifest } = toFirefoxManifest(chromeManifest());
    expect(manifest.background).toEqual({ scripts: ['background.js'] });
  });

  it('drops Chrome-only keys', () => {
    const { manifest } = toFirefoxManifest(chromeManifest());
    expect(manifest).not.toHaveProperty('minimum_chrome_version');
  });

  it('declares the Gecko settings AMO requires', () => {
    const { manifest } = toFirefoxManifest(chromeManifest());
    expect(manifest.browser_specific_settings.gecko).toMatchObject({
      id: FIREFOX.geckoId,
      strict_min_version: FIREFOX.strictMinVersion,
      data_collection_permissions: { required: ['none'] },
    });
  });

  it('leaves the content scripts untouched', () => {
    const source = chromeManifest();
    const { manifest } = toFirefoxManifest(source);
    expect(manifest.content_scripts).toEqual(source.content_scripts);
  });

  it('does not mutate its input', () => {
    const source = chromeManifest();
    toFirefoxManifest(source);
    expect(source.background).toHaveProperty('service_worker');
  });

  // The publish pipeline is unattended, so an unrecognised manifest key has to
  // stop it rather than be forwarded to AMO unexamined.
  it('refuses a manifest key it has not been reviewed against', () => {
    expect(() => toFirefoxManifest({ ...chromeManifest(), side_panel: {} })).toThrow(
      /Unreviewed manifest key/
    );
  });

  it('refuses a manifest version it was not written for', () => {
    expect(() => toFirefoxManifest({ ...chromeManifest(), manifest_version: 4 })).toThrow(
      /manifest_version/
    );
  });

  it('refuses a background key it does not understand', () => {
    expect(() =>
      toFirefoxManifest({ ...chromeManifest(), background: { page: 'bg.html' } })
    ).toThrow(/Unexpected background key/);
  });

  it('keeps the listing name within the 45 characters AMO allows', () => {
    const { manifest } = toFirefoxManifest(chromeManifest());
    expect(manifest.name.length).toBeLessThanOrEqual(45);
  });
});
