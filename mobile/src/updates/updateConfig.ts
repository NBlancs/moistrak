import { UPDATE_PUBLIC_KEY } from './releaseKey';

export interface UpdateConfig {
  owner: string;
  repo: string;
  /** Matches `android.applicationId` / `expo.android.package`. */
  product: string;
  manifestAsset: string;
  publicKey: string;
}

/**
 * Where MOISTRAK looks for its own updates.
 *
 * Every release publishes a signed manifest alongside the release assets on
 * GitHub: `https://github.com/<owner>/<repo>/releases/latest/download/<manifest>`.
 */
export const UPDATE_CONFIG: UpdateConfig = {
  owner: 'NBlancs',
  repo: 'moistrak',
  product: 'com.moistrak.app',
  manifestAsset: 'moistrak-update-android.json',
  publicKey: UPDATE_PUBLIC_KEY,
};

const repoUrl = (config: UpdateConfig): string => `https://github.com/${config.owner}/${config.repo}`;

export const latestAssetUrl = (config: UpdateConfig, asset: string): string =>
  `${repoUrl(config)}/releases/latest/download/${encodeURIComponent(asset)}`;

export const latestReleasePageUrl = (config: UpdateConfig): string => `${repoUrl(config)}/releases/latest`;

export const latestReleaseApiUrl = (config: UpdateConfig): string =>
  `https://api.github.com/repos/${config.owner}/${config.repo}/releases/latest`;
