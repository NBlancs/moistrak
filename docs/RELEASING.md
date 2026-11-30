# Releasing MOISTRAK

Every MOISTRAK Android release ships three GitHub Release assets under `v<version>`:
- `moistrak-update-android.json` — ECDSA P-256 signed update manifest checked first by installed apps.
- `moistrak-android-bundle-<version>.zip` — Hermes JS bundle + image assets (used when `versionCode` matches).
- `MOISTRAK-v<version>.apk` — Signed Android APK (installed in-app via Android `PackageInstaller` when `versionCode` increases).

## Keys

1. **APK keystore**: `mobile/credentials/moistrak-release.jks` + `mobile/credentials/keystore.properties` (never commit).
2. **Manifest ECDSA key**: generated once outside the repo (`~/.moistrak/moistrak-update-key.pem`) via:
   ```bash
   npm --prefix mobile run release:keygen
   ```
   Public parts live in `mobile/src/updates/releaseKey.ts` (safe to commit).

## Release Steps

1. Update version consistently in all 3 places:
   - `mobile/package.json` (`version`)
   - `mobile/app.json` (`expo.version`, plus increment `expo.android.versionCode` if native code/plugins/config changed)
   - `mobile/src/appVersion.ts` (`APP_VERSION`)
2. Author `docs/releases/v<version>.md` with a top `# MOISTRAK v<version> — <Summary>` heading and concise Markdown notes.
3. Run preflight checks (`backend` typecheck/tests + `mobile` typecheck/lint/tests):
   ```bash
   npm --prefix mobile run preflight
   ```
4. Commit and push to `main`.
5. Create and push tag `v<version>`, then build, sign & publish:
   ```bash
   git tag -a v<version> -m "Release v<version>"
   git push origin v<version>
   npm --prefix mobile run release -- --publish
   ```
