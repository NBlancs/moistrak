---
name: moistrak-release
description: Standard operating procedure and runbook for Semantic Versioning, preflight testing, Expo Android native prebuild/APK compilation, manifest signing, and publishing GitHub Releases for MOISTRAK. Use whenever the user asks to create a GitHub release, gh release, bump version, tag a release, or prepare an in-app update for MOISTRAK.
---

# MOISTRAK Release & Publishing SOP

Whenever the user asks to create a GitHub release (`gh release`), publish an update, or prepare a new release APK/OTA bundle for **MOISTRAK** (`NBlancs/moistrak`, Android package `com.moistrak.app`), follow this procedure in order.

---

## Step 1: Analyze Changes & Determine SemVer + `versionCode`

Inspect git history since the last tag (`git describe --tags --abbrev=0 2>$null` or `git log -n 15 --oneline` and `gh release list --repo NBlancs/moistrak`):

1. **SemVer (`version`)** — `MAJOR.MINOR.PATCH`:
   - **MAJOR** (`X.0.0`): Breaking API/protocol/schema overhaul or major redesign.
   - **MINOR** (`x.Y.0`): New user-facing features or new sensors/screens (e.g., NPK & Soil pH UI, in-app GitHub updater).
   - **PATCH** (`x.y.Z`): Bug fixes, styling polish, copy tweaks, or performance improvements.
2. **Version Single Source of Truth (ALL 3 must match identically)**:
   - `mobile/package.json` → `"version": "X.Y.Z"`
   - `mobile/app.json` → `"expo.version": "X.Y.Z"`
   - `mobile/src/appVersion.ts` → `export const APP_VERSION = 'X.Y.Z';`
3. **`expo.android.versionCode` (Integer) Rule**:
   - **MUST increment** (`versionCode + 1`) whenever ANY native Android file, Expo plugin (`mobile/plugins/`), native permission/config in `mobile/app.json`, or Android-containing npm dependency changed since the previous release — or when no previous release exists yet for the in-app updater.
   - When `versionCode` increases, installed apps download and verify `MOISTRAK-vX.Y.Z.apk` and trigger Android `PackageInstaller`.
   - When only JS/TS/React assets changed and `versionCode` stays the same, installed apps download the smaller `moistrak-android-bundle-X.Y.Z.zip` OTA bundle and restart into it.

---

## Step 2: Author Release Notes (`docs/releases/v<version>.md`)

Create `docs/releases/v<version>.md` in the repository root with a single top `# ` title and clear, concise user-facing Markdown notes (no raw commit hashes or HTML):

```markdown
# MOISTRAK vX.Y.Z — Short descriptive title

## Highlights
- Clear bullet summary of new features or fixes for MOISTRAK users
```

`mobile/scripts/release-update.mjs` embeds this title and body into the signed `moistrak-update-android.json` manifest (shown in the in-app **UpdateSheet** and **"What's new"** dialog) and passes it to `gh release create`.

---

## Step 3: Preflight Verification Gate (Mandatory Before Tagging/Building)

Run the full validation suite from the `moisttrak` repository root and ensure **zero errors**:

```bash
npm --prefix mobile run preflight
```

`preflight` runs:
1. `backend` TypeScript check (`npm --prefix ../backend run typecheck`)
2. `backend` automated test suite (`npm --prefix ../backend test`)
3. `mobile` TypeScript check (`npm run typecheck`)
4. `mobile` ESLint (`npm run lint`)
5. `mobile` Vitest unit test suite (`npm test`)

Never skip failing tests or proceed to tagging/publishing with a broken check.

---

## Step 4: Verify Signing Material

Confirm the two release signing keys are present (outside git, never committed):

1. **APK Keystore**:
   - `mobile/credentials/moistrak-release.jks` + `mobile/credentials/keystore.properties` (`alias: moistrak`).
   - Its SHA-256 fingerprint must match `RELEASE_APK_SIGNER_SHA256` in `mobile/src/updates/releaseKey.ts`.
2. **Update Manifest ECDSA P-256 Key**:
   - `%USERPROFILE%\.moistrak\moistrak-update-key.pem` (or `$HOME/.moistrak/moistrak-update-key.pem`, or `MOISTRAK_UPDATE_KEY_PEM` env var).
   - If missing on a brand-new machine, locate the backed-up `.pem`; only run `npm --prefix mobile run release:keygen -- --rotate` if intentionally rotating lost keys.

---

## Step 5: Commit, Tag, Build & Publish to GitHub Releases

1. **Commit all release changes** (version bump in `package.json`, `app.json`, `src/appVersion.ts`, and `docs/releases/v<version>.md`):
   ```bash
   git status
   git add -A
   git commit -m "chore(release): prepare vX.Y.Z"
   git push origin main
   ```
2. **Create and push the annotated Git tag**:
   ```bash
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin vX.Y.Z
   ```
3. **Build, Sign, Verify & Publish Release Assets**:
   Run locally (or let `.github/workflows/release.yml` run in CI):
   ```bash
   npm --prefix mobile run release -- --publish
   ```
   This script automatically:
   - Verifies `mobile/package.json`, `mobile/app.json`, `mobile/src/appVersion.ts`, `docs/releases/vX.Y.Z.md`, and key matches
   - Runs `npx expo prebuild --platform android --clean` (preserving `with-release-signing` and `with-in-app-updates`)
   - Builds `:app:assembleRelease` APK signed with `moistrak-release.jks`
   - Verifies APK `versionCode`, `versionName`, and `apksigner` certificate SHA-256
   - Zips `index.android.bundle` + React release assets into `moistrak-android-bundle-X.Y.Z.zip`
   - Signs `moistrak-update-android.json` with ECDSA P-256 (`SHA256withECDSA`)
   - Publishes `vX.Y.Z` to `NBlancs/moistrak` as Latest with all 3 assets (`moistrak-update-android.json`, `moistrak-android-bundle-X.Y.Z.zip`, `MOISTRAK-vX.Y.Z.apk`)

4. **Dry-run (build & sign locally without publishing)**:
   ```bash
   npm --prefix mobile run release -- --allow-dirty
   ```
   Outputs artifacts to `release/` (gitignored).

---

## Troubleshooting

- **APK signer mismatch**: Make sure `mobile/credentials/keystore.properties` exists before running Gradle so `with-release-signing` does not fall back to debug signing.
- **Native code changed error**: Bump `expo.android.versionCode` in `mobile/app.json` so devices install the new APK rather than applying an incompatible JS bundle.
- **In-app update doesn't prompt on device**: Only `release` builds (`BuildConfig.BUILD_TYPE == "release"`) have `updatesEnabled = true`. Also ensure `UPDATE_PUBLIC_KEY` in `mobile/src/updates/releaseKey.ts` is populated before building the APK.
