import { describe, expect, it, vi } from 'vitest';

import type { InstallStatus, NativeUpdater, UpdaterInfo } from '@/updates/nativeUpdater';
import { UPDATE_CONFIG } from '@/updates/updateConfig';
import { createUpdateService } from '@/updates/updateService';

const SIGNER = 'a'.repeat(64);
const OTHER_SIGNER = 'b'.repeat(64);

const makeManifest = (overrides: Record<string, unknown> = {}) => ({
  schema: 1,
  product: 'com.moistrak.app',
  version: '1.1.0',
  platform: 'android',
  nativeVersionCode: 4,
  file: 'moistrak-android-bundle-1.1.0.zip',
  size: 2_000_000,
  sha256: 'c'.repeat(64),
  signedAt: '2026-11-30T00:00:00.000Z',
  title: 'MOISTRAK v1.1.0 — NPK UI',
  notes: '## Highlights\n- NPK and pH monitoring',
  apk: {
    file: 'MOISTRAK-v1.1.0.apk',
    size: 52_000_000,
    sha256: 'd'.repeat(64),
    versionCode: 4,
    abis: ['arm64-v8a'],
    signerSha256: SIGNER,
  },
  ...overrides,
});

const toBase64 = (text: string) => btoa(unescape(encodeURIComponent(text)));
const fromBase64 = (b64: string) => decodeURIComponent(escape(atob(b64)));

const signed = (data: unknown, signature = 'Z29vZA==') =>
  JSON.stringify({
    payload: toBase64(JSON.stringify(data)),
    signature,
  });

const jsonResponse = (status: number, body = ''): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body),
  }) as unknown as Response;

function createFakeNative(infoOverrides: Partial<UpdaterInfo> = {}) {
  const progressListeners: Array<(p: { received: number; total: number }) => void> = [];
  const installListeners: Array<(status: InstallStatus) => void> = [];

  const native: NativeUpdater & {
    emitProgress: (received: number, total: number) => void;
    emitInstall: (status: InstallStatus) => void;
  } = {
    updatesEnabled: true,
    buildType: 'release',
    getInfo: vi.fn(async () => ({
      nativeVersionCode: 4,
      nativeVersionName: '1.0.3',
      isDebug: false,
      updatesEnabled: true,
      runningVersion: null,
      pendingVersion: null,
      rejectedVersions: [],
      signerSha256: [SIGNER],
      supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
      ...infoOverrides,
    })),
    getNetworkState: vi.fn(async () => ({ connected: true, unmetered: true })),
    verifyManifest: vi.fn(async (payload: string, signature: string) => {
      if (signature !== 'Z29vZA==') throw Object.assign(new Error('bad'), { code: 'E_SIGNATURE' });
      return fromBase64(payload);
    }),
    downloadBundle: vi.fn(async () => true),
    downloadApk: vi.fn(async () => true),
    installApk: vi.fn(async () => true),
    canInstallApks: vi.fn(async () => true),
    openInstallPermissionSettings: vi.fn(async () => true),
    cancelDownload: vi.fn(),
    markLaunchSuccessful: vi.fn(async () => true),
    restart: vi.fn(async () => true),
    onProgress: vi.fn((listener) => {
      progressListeners.push(listener);
      return { remove: vi.fn() };
    }),
    onInstallStatus: vi.fn((listener) => {
      installListeners.push(listener);
      return { remove: vi.fn() };
    }),
    emitProgress: (received, total) => progressListeners.forEach((fn) => fn({ received, total })),
    emitInstall: (status) => installListeners.forEach((fn) => fn(status)),
  };

  return native;
}

const config = { ...UPDATE_CONFIG, publicKey: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEtest==' };

describe('createUpdateService', () => {
  it('marks non-release builds or missing native bridge as unsupported', () => {
    expect(createUpdateService({ config, native: null }).getState().phase).toBe('unsupported');
    const debugNative = { ...createFakeNative(), updatesEnabled: false, buildType: 'debug' };
    expect(createUpdateService({ config, native: debugNative }).getState().phase).toBe('unsupported');
  });

  it('offers OTA bundle when nativeVersionCode matches', async () => {
    const native = createFakeNative();
    const service = createUpdateService({
      config,
      currentVersion: '1.0.3',
      native,
      fetchImpl: vi.fn(async () => jsonResponse(200, signed(makeManifest({ nativeVersionCode: 4 })))),
    });

    const state = await service.check();
    expect(state).toMatchObject({ phase: 'available', kind: 'bundle', version: '1.1.0' });

    await service.download();
    expect(native.downloadBundle).toHaveBeenCalledTimes(1);
    expect(service.getState().phase).toBe('ready');

    await service.restart();
    expect(native.restart).toHaveBeenCalledTimes(1);
  });

  it('offers in-app APK update when nativeVersionCode increased and signer/ABI match', async () => {
    const native = createFakeNative();
    const manifest = makeManifest({
      nativeVersionCode: 5,
      apk: {
        file: 'MOISTRAK-v1.1.0.apk',
        size: 52_000_000,
        sha256: 'd'.repeat(64),
        versionCode: 5,
        abis: ['arm64-v8a'],
        signerSha256: SIGNER,
      },
    });
    const service = createUpdateService({
      config,
      currentVersion: '1.0.3',
      native,
      fetchImpl: vi.fn(async () => jsonResponse(200, signed(manifest))),
    });

    const state = await service.check();
    expect(state).toMatchObject({ phase: 'available', kind: 'apk', version: '1.1.0' });

    await service.download();
    expect(native.downloadApk).toHaveBeenCalledTimes(1);
    expect(await service.install()).toBe('installing');
  });

  it('falls back to release page (needs-install) when APK signer differs', async () => {
    const native = createFakeNative({ signerSha256: [OTHER_SIGNER] });
    const manifest = makeManifest({
      nativeVersionCode: 5,
      apk: {
        file: 'MOISTRAK-v1.1.0.apk',
        size: 52_000_000,
        sha256: 'd'.repeat(64),
        versionCode: 5,
        signerSha256: SIGNER,
      },
    });
    const service = createUpdateService({
      config,
      currentVersion: '1.0.3',
      native,
      fetchImpl: vi.fn(async () => jsonResponse(200, signed(manifest))),
    });

    const state = await service.check();
    expect(state.phase).toBe('needs-install');
    expect(state.reason).toMatch(/differently signed/i);
  });

  it('refuses invalid signature and handles quiet vs interactive errors', async () => {
    const native = createFakeNative();
    const service = createUpdateService({
      config,
      currentVersion: '1.0.3',
      native,
      fetchImpl: vi.fn(async () => jsonResponse(200, signed(makeManifest(), 'dGFtcGVyZWQ='))),
    });

    expect((await service.check({ quiet: true })).phase).toBe('idle');
    const loud = await service.check({ quiet: false });
    expect(loud.phase).toBe('error');
    expect(loud.message).toMatch(/bad signature/i);
  });
});
