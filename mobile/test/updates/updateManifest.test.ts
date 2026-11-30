import { describe, expect, it } from 'vitest';

import {
  compareVersions,
  MAX_BUNDLE_BYTES,
  parseSignedManifest,
  readVerifiedManifest,
  UpdateError,
} from '@/updates/updateManifest';

const VALID_SHA = 'a'.repeat(64);
const APK_SHA = 'b'.repeat(64);

const baseManifest = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    schema: 1,
    product: 'com.moistrak.app',
    version: '1.1.0',
    platform: 'android',
    nativeVersionCode: 5,
    file: 'moistrak-android-bundle-1.1.0.zip',
    size: 2_500_000,
    sha256: VALID_SHA,
    signedAt: '2026-11-30T00:00:00.000Z',
    title: 'MOISTRAK v1.1.0 — NPK & Updates',
    notes: '## Highlights\n- Added NPK telemetry',
    apk: {
      file: 'MOISTRAK-v1.1.0.apk',
      size: 64_000_000,
      sha256: APK_SHA,
      versionCode: 5,
      abis: ['arm64-v8a'],
      signerSha256: 'c'.repeat(64),
    },
    ...overrides,
  });

describe('compareVersions', () => {
  it('orders SemVer cores and pre-releases accurately', () => {
    expect(compareVersions('1.0.3', '1.0.4')).toBeLessThan(0);
    expect(compareVersions('1.1.0', '1.0.9')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0', '1.1.0-rc.1')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0-beta.1', '1.1.0-beta.2')).toBeLessThan(0);
    expect(compareVersions('v1.0.3', '1.0.3')).toBe(0);
  });
});

describe('parseSignedManifest', () => {
  it('extracts valid base64 payload and signature', () => {
    const parsed = parseSignedManifest(JSON.stringify({ payload: 'eyJhIjoxfQ==', signature: 'Z29vZA==' }));
    expect(parsed).toEqual({ payload: 'eyJhIjoxfQ==', signature: 'Z29vZA==' });
  });

  it('rejects non-JSON or missing fields with server_error', () => {
    expect(() => parseSignedManifest('not-json')).toThrow(UpdateError);
    expect(() => parseSignedManifest(JSON.stringify({ payload: '!!notbase64!!', signature: 'Z29vZA==' }))).toThrow(
      UpdateError,
    );
  });
});

describe('readVerifiedManifest', () => {
  it('accepts a valid manifest including apk asset', () => {
    const manifest = readVerifiedManifest(baseManifest(), { product: 'com.moistrak.app' });
    expect(manifest.version).toBe('1.1.0');
    expect(manifest.apk?.file).toBe('MOISTRAK-v1.1.0.apk');
  });

  it('rejects wrong product, traversal filename, oversized zip, or mismatched apk versionCode', () => {
    expect(() => readVerifiedManifest(baseManifest({ product: 'com.other.app' }), { product: 'com.moistrak.app' })).toThrow(
      /another app/,
    );
    expect(() =>
      readVerifiedManifest(baseManifest({ file: '../evil.zip' }), { product: 'com.moistrak.app' }),
    ).toThrow(/invalid file name/);
    expect(() =>
      readVerifiedManifest(baseManifest({ size: MAX_BUNDLE_BYTES + 1 }), { product: 'com.moistrak.app' }),
    ).toThrow(/invalid size/);
    expect(() =>
      readVerifiedManifest(
        baseManifest({
          apk: { file: 'MOISTRAK.apk', size: 1000, sha256: APK_SHA, versionCode: 99 },
        }),
        { product: 'com.moistrak.app' },
      ),
    ).toThrow(/invalid app package/);
  });
});
