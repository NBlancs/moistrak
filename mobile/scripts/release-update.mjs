/**
 * Builds, verifies, packages, signs, and optionally publishes a MOISTRAK Android release
 * (`moistrak-android-bundle-<version>.zip`, `MOISTRAK-v<version>.apk`, and signed `moistrak-update-android.json`).
 *
 *   npm --prefix mobile run release
 *   npm --prefix mobile run release -- --publish
 *   npm --prefix mobile run release -- --skip-build
 *   npm --prefix mobile run release -- --allow-native-without-apk-bump
 */
import { spawnSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(mobileRoot, '..');
const androidDir = resolve(mobileRoot, 'android');

export const PRODUCT_ID = 'com.moistrak.app';
export const MANIFEST_NAME = 'moistrak-update-android.json';
export const MAX_NOTES_CHARS = 12_000;
const BUNDLE_FILE = 'index.android.bundle';
const REPO = 'NBlancs/moistrak';
const LATEST_MANIFEST_URL = `https://github.com/${REPO}/releases/latest/download/${MANIFEST_NAME}`;
const NATIVE_PATHS = ['mobile/app.json', 'mobile/plugins/', 'mobile/patches/'];
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/;

export const splitNotes = (markdown, version) => {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const index = lines.findIndex((line) => /^#\s+\S/.test(line));
  const title = index > -1 ? lines[index].replace(/^#\s+/, '').trim() : `MOISTRAK v${version}`;
  const body = (index > -1 ? [...lines.slice(0, index), ...lines.slice(index + 1)] : lines).join('\n').trim();
  return { title, body };
};

export const notesForManifest = (body, max = MAX_NOTES_CHARS) => {
  if (body.length <= max) return body;
  const room = max - 80;
  const cut = body.lastIndexOf('\n\n', room);
  return `${body.slice(0, cut > room / 2 ? cut : room).trimEnd()}\n\n*Full release notes on GitHub.*`;
};

export const compareSemver = (a, b) => {
  const pa = SEMVER.exec(a);
  const pb = SEMVER.exec(b);
  if (!pa || !pb) return 0;
  for (let i = 1; i <= 3; i += 1) {
    if (Number(pa[i]) !== Number(pb[i])) return Number(pa[i]) - Number(pb[i]);
  }
  if (!pa[4] && pb[4]) return 1;
  if (pa[4] && !pb[4]) return -1;
  return (pa[4] ?? '').localeCompare(pb[4] ?? '');
};

export const onlyAppVersionChanged = (oldJson, newJson) => {
  if (!oldJson || !newJson) return false;
  try {
    const prev = structuredClone(oldJson);
    const next = structuredClone(newJson);
    if (prev.expo) {
      delete prev.expo.version;
      if (prev.expo.android) delete prev.expo.android.versionCode;
    }
    if (next.expo) {
      delete next.expo.version;
      if (next.expo.android) delete next.expo.android.versionCode;
    }
    return JSON.stringify(prev) === JSON.stringify(next);
  } catch {
    return false;
  }
};

export const nativePackageChanges = (oldLock, newLock, hasAndroid) => {
  const packages = (lock) => {
    const result = new Map();
    for (const [path, entry] of Object.entries(lock?.packages ?? {})) {
      if (!path.startsWith('node_modules/') || path.includes('/node_modules/', 13)) continue;
      result.set(path.slice('node_modules/'.length), entry?.version ?? '');
    }
    return result;
  };
  const before = packages(oldLock);
  const after = packages(newLock);
  const changed = new Set();
  for (const [name, version] of after) if (before.get(name) !== version) changed.add(name);
  for (const name of before.keys()) if (!after.has(name)) changed.add(name);
  return [...changed].filter((name) => hasAndroid(name)).sort();
};

export const checkVersionCode = ({ versionCode, published, nativeChanged, allowNativeWithoutBump }) => {
  if (!published) return { ok: true, kind: 'first' };
  if (versionCode < published.nativeVersionCode) {
    return {
      ok: false,
      message:
        `versionCode is ${versionCode}, lower than the latest release's ${published.nativeVersionCode}. ` +
        'Devices would reject or ignore this update.',
    };
  }
  if (versionCode > published.nativeVersionCode) return { ok: true, kind: 'apk' };
  if (nativeChanged.length && !allowNativeWithoutBump) {
    return {
      ok: false,
      message:
        `Native configuration or plugins changed since v${published.version}:\n  ${nativeChanged.join('\n  ')}\n\n` +
        `Raise expo.android.versionCode in mobile/app.json to ${versionCode + 1} so devices install the new APK.\n` +
        'Use --allow-native-without-apk-bump only if none of those changes affect the native binary.',
    };
  }
  return { ok: true, kind: 'bundle' };
};

export const parseApkSignerSha256 = (stdout) => {
  const match = /^(?:Signer #1|V\d+ Signer):? certificate SHA-256 digest:\s*([0-9a-f]{64})\s*$/im.exec(stdout ?? '');
  return match ? match[1].toLowerCase() : null;
};

export const createZip = (entries) => {
  const DOS_DATE_1980_01_01 = 0x21;
  const UTF8_NAMES = 0x0800;
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const method = stored ? 0 : 8;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_NAMES, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DOS_DATE_1980_01_01, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, nameBytes, body);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(UTF8_NAMES, 8);
    header.writeUInt16LE(method, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(DOS_DATE_1980_01_01, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(body.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, nameBytes);

    offset += local.length + nameBytes.length + body.length;
  }
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
};

const fail = (message) => {
  console.error(`\n${message}`);
  process.exit(1);
};

const argument = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
};

const git = (args) => {
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { ok: result.status === 0, out: (result.stdout ?? '').trim() };
};

const sha256OfFile = (path) =>
  new Promise((resolveHash, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolveHash(hash.digest('hex')));
  });

const filesUnder = (dir) => {
  if (!existsSync(dir)) return [];
  const found = [];
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else found.push(relative(dir, full).split(sep).join('/'));
    }
  };
  walk(dir);
  return found.sort();
};

const sdkDir = () => {
  const fromEnv = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const local = join(androidDir, 'local.properties');
  if (existsSync(local)) {
    const match = /^sdk\.dir=(.*)$/m.exec(readFileSync(local, 'utf8'));
    if (match) return match[1].trim().replace(/\\:/g, ':').replace(/\\\\/g, '\\');
  }
  return null;
};

const apkSignerSha256 = (apkPath) => {
  const sdk = sdkDir();
  if (!sdk) fail('Android SDK not found (set ANDROID_HOME) to verify the APK signature.');
  const tools = join(sdk, 'build-tools');
  const versions = existsSync(tools) ? readdirSync(tools).sort((a, b) => compareSemver(a, b) || a.localeCompare(b)) : [];
  const exe = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner';
  const apksigner = versions.map((v) => join(tools, v, exe)).reverse().find((p) => existsSync(p));
  if (!apksigner) fail(`apksigner not found under ${tools}.`);
  const windows = process.platform === 'win32';
  const result = spawnSync(
    windows ? `"${apksigner}"` : apksigner,
    ['verify', '--print-certs', windows ? `"${apkPath}"` : apkPath],
    { encoding: 'utf8', shell: windows },
  );
  if (result.status !== 0) fail(`apksigner could not verify APK:\n${result.stderr || result.stdout}`);
  const signer = parseApkSignerSha256(result.stdout);
  if (!signer) fail(`apksigner did not report APK signer:\n${result.stdout}`);
  return signer;
};

const readManifestKey = () => {
  const pemText = process.env.MOISTRAK_UPDATE_KEY_PEM;
  if (pemText && pemText.includes('PRIVATE KEY')) return createPrivateKey(pemText);
  const keyPath = resolve(
    argument('--key') ?? process.env.MOISTRAK_UPDATE_KEY ?? join(homedir(), '.moistrak', 'moistrak-update-key.pem'),
  );
  if (!existsSync(keyPath)) {
    fail(`No update signing key at ${keyPath}. Run: npm --prefix mobile run release:keygen`);
  }
  return createPrivateKey(readFileSync(keyPath));
};

const latestPublished = async () => {
  try {
    const response = await fetch(LATEST_MANIFEST_URL, { signal: AbortSignal.timeout(20_000) });
    if (response.status === 404) return null;
    if (!response.ok) fail(`GitHub answered ${response.status} for the latest manifest.`);
    const { payload } = await response.json();
    const manifest = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    return { version: String(manifest.version), nativeVersionCode: Number(manifest.nativeVersionCode) };
  } catch (error) {
    return fail(`Could not check latest GitHub release (${error.message}).`);
  }
};

const nativeChangesSince = (tag) => {
  if (!git(['rev-parse', '-q', '--verify', `refs/tags/${tag}`]).ok) {
    return [];
  }
  const changed = [];
  const files = git(['diff', '--name-only', tag, 'HEAD', '--', ...NATIVE_PATHS]).out.split('\n').filter(Boolean);
  for (const file of files) {
    if (file === 'mobile/app.json') {
      const oldApp = git(['show', `${tag}:mobile/app.json`]);
      const newApp = readFileSync(join(mobileRoot, 'app.json'), 'utf8');
      if (oldApp.ok && onlyAppVersionChanged(JSON.parse(oldApp.out), JSON.parse(newApp))) continue;
    }
    changed.push(file);
  }
  const oldLockText = git(['show', `${tag}:mobile/package-lock.json`]);
  const newLockPath = join(mobileRoot, 'package-lock.json');
  if (oldLockText.ok && existsSync(newLockPath)) {
    const packages = nativePackageChanges(
      JSON.parse(oldLockText.out),
      JSON.parse(readFileSync(newLockPath, 'utf8')),
      (name) => existsSync(join(mobileRoot, 'node_modules', name, 'android')),
    );
    changed.push(...packages.map((name) => `npm package with Android code: ${name}`));
  }
  return changed;
};

const main = async () => {
  const publish = process.argv.includes('--publish');
  const skipBuild = process.argv.includes('--skip-build');
  const skipPrebuild = process.argv.includes('--skip-prebuild');

  const pkg = JSON.parse(readFileSync(join(mobileRoot, 'package.json'), 'utf8'));
  const appJson = JSON.parse(readFileSync(join(mobileRoot, 'app.json'), 'utf8'));
  const appVersionFile = readFileSync(join(mobileRoot, 'src', 'appVersion.ts'), 'utf8');
  const srcVersion = /APP_VERSION\s*=\s*'([^']*)'/.exec(appVersionFile)?.[1];

  const version = pkg.version;
  if (!SEMVER.test(version)) fail(`mobile/package.json version "${version}" is not valid SemVer.`);
  if (appJson.expo?.version !== version) {
    fail(`Version mismatch: mobile/package.json says ${version}, mobile/app.json says ${appJson.expo?.version}.`);
  }
  if (srcVersion !== version) {
    fail(`Version mismatch: mobile/package.json says ${version}, mobile/src/appVersion.ts says ${srcVersion}.`);
  }
  const versionCode = Number(appJson.expo?.android?.versionCode);
  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    fail('Invalid expo.android.versionCode in mobile/app.json.');
  }

  const tag = `v${version}`;
  const refName = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : null;
  if (refName && refName !== tag) fail(`Tag ${refName} does not match version ${version}.`);

  const notesPath = resolve(argument('--notes') ?? join(repoRoot, 'docs', 'releases', `${tag}.md`));
  if (!existsSync(notesPath)) {
    fail(`Missing release notes at ${relative(repoRoot, notesPath)}. Create them before building a release.`);
  }
  const { title, body } = splitNotes(readFileSync(notesPath, 'utf8'), version);
  if (body.length < 20) fail('Release notes are too short. Summarize user-facing changes.');

  if (!process.argv.includes('--allow-dirty') && git(['status', '--porcelain', '--untracked-files=no']).out) {
    fail('Uncommitted changes in git working tree. Commit first or pass --allow-dirty for local dry-runs.');
  }

  const releaseKeys = readFileSync(join(mobileRoot, 'src', 'updates', 'releaseKey.ts'), 'utf8');
  const embeddedPublic = /UPDATE_PUBLIC_KEY\s*=\s*'([^']*)'/.exec(releaseKeys)?.[1];
  const signerMatches = [...releaseKeys.matchAll(/'([0-9a-f]{64})'/g)].map((m) => m[1]);
  if (!embeddedPublic || signerMatches.length === 0) {
    fail('mobile/src/updates/releaseKey.ts is missing keys. Run: npm --prefix mobile run release:keygen');
  }

  const privateKey = readManifestKey();
  if (privateKey.asymmetricKeyType !== 'ec' || privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    fail('Update manifest key must be an ECDSA P-256 private key.');
  }
  const publicKey = createPublicKey(privateKey);
  if (publicKey.export({ type: 'spki', format: 'der' }).toString('base64') !== embeddedPublic) {
    fail('Private manifest key does not match UPDATE_PUBLIC_KEY in mobile/src/updates/releaseKey.ts.');
  }

  const published = await latestPublished();
  if (published && compareSemver(version, published.version) <= 0) {
    fail(`v${version} is not newer than published v${published.version}. Bump version first.`);
  }
  const nativeChanged = published ? nativeChangesSince(`v${published.version}`) : [];
  const decision = checkVersionCode({
    versionCode,
    published,
    nativeChanged,
    allowNativeWithoutBump: process.argv.includes('--allow-native-without-apk-bump'),
  });
  if (!decision.ok) fail(decision.message);

  if (!skipBuild && !skipPrebuild) {
    console.log(`Running Expo prebuild for MOISTRAK v${version} (versionCode ${versionCode})…`);
    const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const pre = spawnSync(npx, ['expo', 'prebuild', '--platform', 'android', '--clean'], {
      cwd: mobileRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (pre.status !== 0) fail('expo prebuild failed.');
  }

  if (!skipBuild) {
    console.log(`\nBuilding MOISTRAK v${version} release APK…`);
    const gradlew = process.platform === 'win32' ? `"${join(androidDir, 'gradlew.bat')}"` : './gradlew';
    const extra = (process.env.MOISTRAK_GRADLE_ARGS ?? '').split(' ').filter(Boolean);
    const result = spawnSync(gradlew, [':app:assembleRelease', '--console=plain', ...extra], {
      cwd: androidDir,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (result.error) fail(`Could not run Gradle: ${result.error.message}`);
    if (result.status !== 0) fail('Gradle :app:assembleRelease failed.');
  }

  const outputs = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release');
  const metadataPath = join(outputs, 'output-metadata.json');
  if (!existsSync(metadataPath)) fail('No release APK metadata found. Run without --skip-build.');
  const elements = JSON.parse(readFileSync(metadataPath, 'utf8')).elements ?? [];
  const element = elements[0];
  const builtApk = element?.outputFile ? join(outputs, element.outputFile) : null;
  if (!builtApk || !existsSync(builtApk)) fail(`No release APK found in ${outputs}.`);
  if (element.versionCode !== versionCode) {
    fail(`Built APK versionCode is ${element.versionCode}, expected ${versionCode}. Re-run prebuild & build.`);
  }
  if (element.versionName !== version) {
    fail(`Built APK versionName is "${element.versionName}", expected "${version}".`);
  }

  const signer = apkSignerSha256(builtApk);
  if (!signerMatches.includes(signer)) {
    fail(`APK signer ${signer} is not in RELEASE_APK_SIGNER_SHA256 in releaseKey.ts.`);
  }

  const bundlePath = join(androidDir, 'app', 'build', 'generated', 'assets', 'react', 'release', BUNDLE_FILE);
  const resDir = join(androidDir, 'app', 'build', 'generated', 'res', 'react', 'release');
  if (!existsSync(bundlePath)) fail(`No bundle at ${bundlePath}.`);

  const entries = [
    { name: BUNDLE_FILE, data: readFileSync(bundlePath) },
    ...filesUnder(resDir).map((name) => ({ name, data: readFileSync(join(resDir, ...name.split('/'))) })),
  ];
  const zipFile = `moistrak-android-bundle-${version}.zip`;
  const zip = createZip(entries);
  const abiFilter = element.filters?.find((f) => f.filterType === 'ABI')?.value;
  const apkFile = abiFilter ? `MOISTRAK-${tag}-${abiFilter}.apk` : `MOISTRAK-${tag}.apk`;

  const manifest = {
    schema: 1,
    product: PRODUCT_ID,
    version,
    platform: 'android',
    nativeVersionCode: versionCode,
    file: zipFile,
    size: zip.length,
    sha256: createHash('sha256').update(zip).digest('hex'),
    signedAt: new Date().toISOString(),
    title,
    notes: notesForManifest(body),
    apk: {
      file: apkFile,
      size: statSync(builtApk).size,
      sha256: await sha256OfFile(builtApk),
      versionCode,
      ...(abiFilter ? { abis: [abiFilter] } : {}),
      signerSha256: signer,
    },
  };

  const payload = Buffer.from(JSON.stringify(manifest), 'utf8');
  const signature = sign('sha256', payload, privateKey);
  if (!verify('sha256', payload, publicKey, signature)) fail('Manifest self-verification failed.');

  const outDir = join(repoRoot, 'release');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, zipFile), zip);
  copyFileSync(builtApk, join(outDir, apkFile));
  writeFileSync(
    join(outDir, MANIFEST_NAME),
    `${JSON.stringify({ payload: payload.toString('base64'), signature: signature.toString('base64') }, null, 2)}\n`,
  );
  const releaseNotesFile = join(outDir, 'release-notes.md');
  writeFileSync(releaseNotesFile, `${body}\n`);

  console.log(`\nSigned MOISTRAK ${tag}: "${title}"`);
  console.log(`Artifacts in ${relative(repoRoot, outDir)}/: ${zipFile}, ${apkFile}, ${MANIFEST_NAME}`);

  if (!publish) {
    console.log(`\nTo publish from GitHub Actions: git tag ${tag} && git push origin ${tag}`);
    console.log('Or publish directly from this machine with: npm --prefix mobile run release -- --publish');
    return;
  }

  const assets = [zipFile, apkFile, MANIFEST_NAME].map((name) => join(outDir, name));
  const created = spawnSync(
    'gh',
    ['release', 'create', tag, ...assets, '--repo', REPO, '--title', title, '--notes-file', releaseNotesFile, '--verify-tag', '--latest'],
    { cwd: repoRoot, stdio: 'inherit' },
  );
  if (created.status !== 0) fail('gh release create failed. Check that the tag is pushed and gh is authenticated.');
  console.log(`\nPublished ${tag}. Installed copies of MOISTRAK will offer it on their next check.`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
