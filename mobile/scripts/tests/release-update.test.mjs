import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  checkVersionCode,
  compareSemver,
  createZip,
  notesForManifest,
  onlyAppVersionChanged,
  parseApkSignerSha256,
  splitNotes,
} from '../release-update.mjs';

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('release-update helpers', () => {
  it('keeps package.json, app.json, and src/appVersion.ts synchronized', () => {
    const pkg = JSON.parse(readFileSync(resolve(mobileRoot, 'package.json'), 'utf8'));
    const appJson = JSON.parse(readFileSync(resolve(mobileRoot, 'app.json'), 'utf8'));
    const appVersionTs = readFileSync(resolve(mobileRoot, 'src', 'appVersion.ts'), 'utf8');
    const srcVersion = /APP_VERSION\s*=\s*'([^']*)'/.exec(appVersionTs)?.[1];

    expect(pkg.version).toBe(appJson.expo.version);
    expect(pkg.version).toBe(srcVersion);
  });

  it('embeds valid ECDSA public key and APK signer SHA-256 in releaseKey.ts', () => {
    const keyTs = readFileSync(resolve(mobileRoot, 'src', 'updates', 'releaseKey.ts'), 'utf8');
    const pub = /UPDATE_PUBLIC_KEY\s*=\s*'([^']*)'/.exec(keyTs)?.[1] ?? '';
    expect(pub.length).toBeGreaterThan(20);
    expect(keyTs).toMatch(/[0-9a-f]{64}/);
  });

  it('extracts title and body from release notes Markdown', () => {
    const { title, body } = splitNotes('# MOISTRAK v1.1.0 — NPK UI\n\n- Added Soil pH\n', '1.1.0');
    expect(title).toBe('MOISTRAK v1.1.0 — NPK UI');
    expect(body).toBe('- Added Soil pH');
    expect(notesForManifest('short', 100)).toBe('short');
  });

  it('compares SemVer tags correctly', () => {
    expect(compareSemver('1.0.3', '1.0.4')).toBeLessThan(0);
    expect(compareSemver('1.1.0', '1.0.9')).toBeGreaterThan(0);
    expect(compareSemver('1.1.0', '1.1.0-beta.1')).toBeGreaterThan(0);
  });

  it('detects when only version/versionCode changed in app.json', () => {
    const a = { expo: { name: 'MOISTRAK', version: '1.0.3', android: { versionCode: 4, package: 'com.moistrak.app' } } };
    const b = { expo: { name: 'MOISTRAK', version: '1.0.4', android: { versionCode: 5, package: 'com.moistrak.app' } } };
    const c = { expo: { name: 'MOISTRAK', version: '1.0.4', plugins: ['./plugins/extra'], android: { versionCode: 4 } } };
    expect(onlyAppVersionChanged(a, b)).toBe(true);
    expect(onlyAppVersionChanged(a, c)).toBe(false);
  });

  it('enforces versionCode bumps when native code changes', () => {
    expect(
      checkVersionCode({
        versionCode: 4,
        published: { version: '1.0.3', nativeVersionCode: 4 },
        nativeChanged: ['mobile/plugins/with-in-app-updates.js'],
        allowNativeWithoutBump: false,
      }),
    ).toMatchObject({ ok: false });

    expect(
      checkVersionCode({
        versionCode: 5,
        published: { version: '1.0.3', nativeVersionCode: 4 },
        nativeChanged: ['mobile/plugins/with-in-app-updates.js'],
        allowNativeWithoutBump: false,
      }),
    ).toEqual({ ok: true, kind: 'apk' });
  });

  it('parses apksigner SHA-256 digests and builds deterministic zip buffers', () => {
    const digest = 'f'.repeat(64);
    expect(parseApkSignerSha256(`Signer #1 certificate SHA-256 digest: ${digest.toUpperCase()}\n`)).toBe(digest);
    expect(parseApkSignerSha256(`V2 Signer: certificate SHA-256 digest: ${digest}\n`)).toBe(digest);

    const a = createZip([{ name: 'index.android.bundle', data: Buffer.from('console.log(1);') }]);
    const b = createZip([{ name: 'index.android.bundle', data: Buffer.from('console.log(1);') }]);
    expect(a.equals(b)).toBe(true);
    expect(a.subarray(0, 2).toString()).toBe('PK');
  });
});
