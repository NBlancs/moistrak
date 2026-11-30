/**
 * Embedded trust roots for MOISTRAK in-app GitHub updates:
 * 1. `UPDATE_PUBLIC_KEY`: ECDSA P-256 SPKI (base64 DER) that signed the manifest.
 * 2. `RELEASE_APK_SIGNER_SHA256`: lowercase hex SHA-256 of the signing cert inside
 *    `credentials/moistrak-release.jks` (`alias: moistrak`), pinning APK upgrades.
 *
 * Generated/updated by `npm run release:keygen` — never store private keys here.
 */
export const UPDATE_PUBLIC_KEY =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEQAtI9gwrByKv6DS32z1lG/fPOo7Z8l+gs7dNyolP7gwJLSCwLEQrtYUkwgUrOlgzqrvdUn7VxCya1/VwWXDbIw==';

export const RELEASE_APK_SIGNER_SHA256: readonly string[] = [
  'fba179ba1bfa58a405eec34a9c1b1fd5641805028d3f099022570ade777b52a4',
];
