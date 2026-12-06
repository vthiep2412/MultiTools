import crypto from 'node:crypto';
import { describe, expect, test } from 'bun:test';
import {
  compareVersions,
  fetchLatestReleaseInfo,
  normalizeVersionTag,
  parseReleaseTagFromUrl
} from '../shared/update-checker.js';
import { NON_SETTINGS_STORAGE_KEYS } from '../shared/tools-registry.js';
import { buildCrx3Buffer, deriveExtensionId } from '../scripts/pack-release.mjs';

describe('update-checker', () => {
  test('normalizeVersionTag handles prefixes and rejects invalid versions', () => {
    expect(normalizeVersionTag('v1.0.1')).toBe('1.0.1');
    expect(normalizeVersionTag('V2.10.3.4')).toBe('2.10.3.4');
    expect(normalizeVersionTag(' 1.0.0 ')).toBe('1.0.0');
    expect(normalizeVersionTag('v1.0.0-beta')).toBeNull();
    expect(normalizeVersionTag('1.2.3.4.5')).toBeNull();
    expect(normalizeVersionTag('70000.0.0')).toBeNull();
    expect(normalizeVersionTag('')).toBeNull();
  });

  test('compareVersions compares numeric segments accurately', () => {
    expect(compareVersions('1.10.0', '1.2.0')).toBe(1);
    expect(compareVersions('v1.0.1', '1.0.0')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0', 'v1.0.1')).toBe(-1);
    expect(compareVersions('invalid', '1.0.0')).toBeNull();
  });

  test('parseReleaseTagFromUrl extracts tags and detects empty releases', () => {
    expect(
      parseReleaseTagFromUrl('https://github.com/vthiep2412/MultiTools/releases/tag/v1.2.3')
    ).toEqual({
      noReleases: false,
      tagName: 'v1.2.3',
      version: '1.2.3'
    });

    expect(
      parseReleaseTagFromUrl('https://github.com/vthiep2412/MultiTools/releases')
    ).toEqual({
      noReleases: true,
      tagName: null,
      version: null
    });

    expect(
      parseReleaseTagFromUrl('https://evil.example/vthiep2412/MultiTools/releases/tag/v9.9.9')
    ).toEqual({
      noReleases: false,
      tagName: null,
      version: null
    });
  });

  test('fetchLatestReleaseInfo detects update-available via HEAD redirect', async () => {
    const info = await fetchLatestReleaseInfo({
      currentVersion: '1.0.0',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: 'https://github.com/vthiep2412/MultiTools/releases/tag/v1.0.1',
        body: null
      })
    });

    expect(info.status).toBe('update-available');
    expect(info.updateAvailable).toBe(true);
    expect(info.latestVersion).toBe('1.0.1');
    expect(info.tagName).toBe('v1.0.1');
    expect(info.downloadUrl).toBe(
      'https://github.com/vthiep2412/MultiTools/releases/download/v1.0.1/Multitools.crx'
    );
    expect(info.crxUrl).toBe(
      'https://github.com/vthiep2412/MultiTools/releases/download/v1.0.1/Multitools.crx'
    );
    expect(info.zipUrl).toBe(
      'https://github.com/vthiep2412/MultiTools/releases/download/v1.0.1/Multitools.zip'
    );
  });

  test('fetchLatestReleaseInfo falls back to GET on 405 and handles no-releases', async () => {
    const methods = [];
    const info = await fetchLatestReleaseInfo({
      currentVersion: '1.0.0',
      fetchImpl: async (_url, init) => {
        methods.push(init.method);
        if (init.method === 'HEAD') {
          return { ok: false, status: 405, url: '', body: null };
        }
        return {
          ok: true,
          status: 200,
          url: 'https://github.com/vthiep2412/MultiTools/releases',
          body: { cancel: async () => {} }
        };
      }
    });

    expect(methods).toEqual(['HEAD', 'GET']);
    expect(info.status).toBe('no-releases');
    expect(info.updateAvailable).toBe(false);
    expect(info.downloadUrl).toBeNull();
    expect(info.crxUrl).toBeNull();
    expect(info.zipUrl).toBeNull();
  });

  test('NON_SETTINGS_STORAGE_KEYS excludes update check state', () => {
    expect(NON_SETTINGS_STORAGE_KEYS.has('updateCheckState')).toBe(true);
    expect(NON_SETTINGS_STORAGE_KEYS.has('notifiedUpdateVersion')).toBe(true);
  });

  test('buildCrx3Buffer signs valid CRX3 packages with deterministic Extension ID', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    const first = buildCrx3Buffer(Buffer.from('zip-v1'), privateKey);
    const second = buildCrx3Buffer(Buffer.from('zip-v2'), privateKey);
    const expectedId = deriveExtensionId(publicKey);

    expect(first.extensionId).toBe(expectedId);
    expect(second.extensionId).toBe(expectedId);
    expect(first.extensionId).toMatch(/^[a-p]{32}$/);
    expect(first.crxBuffer.subarray(0, 4).toString('ascii')).toBe('Cr24');
    expect(first.crxBuffer.readUInt32LE(4)).toBe(3);

    const hdrSize = first.crxBuffer.readUInt32LE(8);
    expect(first.crxBuffer.subarray(12 + hdrSize).toString('ascii')).toBe('zip-v1');
  });
});
