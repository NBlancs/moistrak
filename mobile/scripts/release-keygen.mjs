/**
 * Creates MOISTRAK's ECDSA P-256 update-manifest signing key outside the repo
 * (~/.moistrak/moistrak-update-key.pem) and reads the APK signing certificate
 * SHA-256 from `mobile/credentials/moistrak-release.jks` (or generates a new
 * keystore with `--new-keystore`), embedding the public verification material
 * into `mobile/src/updates/releaseKey.ts`.
 *
 *   npm --prefix mobile run release:keygen
 *   npm --prefix mobile run release:keygen -- --dir <folder-outside-repo>
 *   npm --prefix mobile run release:keygen -- --rotate
 */
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(mobileRoot, '..');
const keyFile = resolve(mobileRoot, 'src', 'updates', 'releaseKey.ts');
const credsDir = resolve(mobileRoot, 'credentials');

export const KEY_ALIAS = 'moistrak';
export const STORE_NAME = 'moistrak-release.jks';
export const MANIFEST_KEY_NAME = 'moistrak-update-key.pem';

const PUBLIC_KEY_LINE = /export const UPDATE_PUBLIC_KEY\s*=\s*'([^']*)';/;
const SIGNERS_BLOCK = /export const RELEASE_APK_SIGNER_SHA256:\s*readonly string\[\]\s*=\s*\[([\s\S]*?)\];/;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const argument = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
};

export const findKeytool = () => {
  const exe = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
  const fromHome = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', exe) : null;
  if (fromHome && existsSync(fromHome)) return fromHome;
  const probe = spawnSync(exe, ['-help'], { encoding: 'utf8' });
  if (!probe.error) return exe;
  return null;
};

export const certificateSha256 = (keytool, storeFile, storePassword, alias = KEY_ALIAS) => {
  const listed = spawnSync(
    keytool,
    ['-list', '-v', '-keystore', storeFile, '-alias', alias, '-storepass', storePassword],
    { encoding: 'utf8' },
  );
  const match = /SHA256:\s*([0-9A-F:]{95})/i.exec(`${listed.stdout}\n${listed.stderr}`);
  return match ? match[1].replace(/:/g, '').toLowerCase() : null;
};

const parseProperties = (text) => {
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) map[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return map;
};

const main = () => {
  const dir = resolve(argument('--dir') ?? join(homedir(), '.moistrak'));
  const rel = relative(repoRoot, dir);
  if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
    fail('Refusing to write private update keys inside the repository. Choose a folder outside it.');
  }

  const manifestKeyFile = join(dir, MANIFEST_KEY_NAME);
  const source = readFileSync(keyFile, 'utf8');
  const currentPublic = PUBLIC_KEY_LINE.exec(source);
  if (!currentPublic) fail(`Could not find UPDATE_PUBLIC_KEY in ${keyFile}.`);
  if (currentPublic[1] && !process.argv.includes('--rotate')) {
    fail(
      `${keyFile} already has UPDATE_PUBLIC_KEY. Installed copies trust it.\n` +
        'Pass --rotate only if the private PEM is lost.',
    );
  }
  if (existsSync(manifestKeyFile) && !process.argv.includes('--rotate')) {
    fail(`${manifestKeyFile} already exists. Refusing to overwrite it without --rotate.`);
  }

  const keytool = findKeytool();
  if (!keytool) fail('keytool was not found. Set JAVA_HOME to JDK 17 and re-run.');

  let storeFile = join(credsDir, STORE_NAME);
  let storePassword = '';
  let alias = KEY_ALIAS;
  const propsPath = join(credsDir, 'keystore.properties');

  if (existsSync(propsPath) && !process.argv.includes('--new-keystore')) {
    const props = parseProperties(readFileSync(propsPath, 'utf8'));
    storeFile = resolve(credsDir, props.storeFile ?? STORE_NAME);
    storePassword = props.storePassword ?? '';
    alias = props.keyAlias ?? KEY_ALIAS;
  } else {
    mkdirSync(dir, { recursive: true });
    storeFile = join(dir, 'moistrak-release.p12');
    const newProps = join(dir, 'moistrak-signing.properties');
    storePassword = randomBytes(24).toString('base64url');
    const created = spawnSync(
      keytool,
      [
        '-genkeypair',
        '-keystore', storeFile,
        '-storetype', 'PKCS12',
        '-alias', KEY_ALIAS,
        '-keyalg', 'RSA',
        '-keysize', '4096',
        '-validity', '10000',
        '-dname', 'CN=MOISTRAK, O=MOISTRAK, C=PH',
        '-storepass', storePassword,
        '-keypass', storePassword,
      ],
      { encoding: 'utf8' },
    );
    if (created.status !== 0 || !existsSync(storeFile)) {
      fail(`keytool could not create keystore:\n${created.stderr || created.stdout}`);
    }
    writeFileSync(
      newProps,
      [
        `storeFile=${storeFile.replace(/\\/g, '/')}`,
        `storePassword=${storePassword}`,
        `keyAlias=${KEY_ALIAS}`,
        `keyPassword=${storePassword}`,
        '',
      ].join('\n'),
      { mode: 0o600 },
    );
    console.log(`Created new keystore: ${storeFile}`);
    console.log(`Created signing props: ${newProps}`);
  }

  const signerSha256 = certificateSha256(keytool, storeFile, storePassword, alias);
  if (!signerSha256) fail(`Could not read SHA-256 fingerprint from ${storeFile} (alias ${alias}).`);

  mkdirSync(dir, { recursive: true });
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  writeFileSync(manifestKeyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600,
  });
  const publicBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');

  let next = source.replace(PUBLIC_KEY_LINE, `export const UPDATE_PUBLIC_KEY =\n  '${publicBase64}';`);
  const replacementBlock = `export const RELEASE_APK_SIGNER_SHA256: readonly string[] = [\n  '${signerSha256}',\n];`;
  next = SIGNERS_BLOCK.test(next) ? next.replace(SIGNERS_BLOCK, replacementBlock) : `${next.trimEnd()}\n\n${replacementBlock}\n`;
  writeFileSync(keyFile, next);

  console.log(`Update manifest key written to: ${manifestKeyFile}`);
  console.log(`APK signer SHA-256: ${signerSha256}`);
  console.log(`Public key embedded in: ${relative(repoRoot, keyFile)}`);
  console.log('\nGitHub Actions secrets needed for CI releases:');
  console.log('  MOISTRAK_RELEASE_KEYSTORE_BASE64   base64 of moistrak-release.jks');
  console.log('  MOISTRAK_RELEASE_KEYSTORE_PASSWORD storePassword');
  console.log(`  MOISTRAK_UPDATE_KEY_PEM            contents of ${manifestKeyFile}`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
