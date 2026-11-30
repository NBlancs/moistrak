const fs = require('node:fs');
const path = require('node:path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const KOTLIN_FILES = [
  'MoistrakUpdaterPackage.kt',
  'MoistrakUpdaterModule.kt',
  'MoistrakApkInstallReceiver.kt',
  'MoistrakRestartActivity.kt',
  'OtaBundles.kt',
];

function ensurePermission(manifest, name) {
  manifest['uses-permission'] = manifest['uses-permission'] || [];
  const exists = manifest['uses-permission'].some((item) => item.$?.['android:name'] === name);
  if (!exists) {
    manifest['uses-permission'].push({ $: { 'android:name': name } });
  }
}

function upsertComponent(list, name, entry) {
  const index = list.findIndex((item) => item.$?.['android:name'] === name);
  if (index >= 0) {
    list[index] = entry;
  } else {
    list.push(entry);
  }
}

/**
 * Installs MOISTRAK's Android GitHub Release updater across `npx expo prebuild --clean`:
 *  1. Copies native Kotlin files (`MoistrakUpdaterModule`, `OtaBundles`, receivers, restart activity).
 *  2. Registers `REQUEST_INSTALL_PACKAGES`, `ACCESS_NETWORK_STATE`, and manifest components.
 *  3. Wires `MoistrakUpdaterPackage()`, `OtaBundles.resolveBundlePath`, and `:restart` process guard
 *     into `MainApplication.kt`.
 */
module.exports = function withInAppUpdates(config) {
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const sourceDir = path.join(modConfig.modRequest.projectRoot, 'plugins', 'in-app-updates-android');
      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        'com',
        'moistrak',
        'app',
      );
      fs.mkdirSync(targetDir, { recursive: true });
      for (const file of KOTLIN_FILES) {
        fs.copyFileSync(path.join(sourceDir, file), path.join(targetDir, file));
      }
      return modConfig;
    },
  ]);

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    ensurePermission(manifest, 'android.permission.REQUEST_INSTALL_PACKAGES');
    ensurePermission(manifest, 'android.permission.ACCESS_NETWORK_STATE');

    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    application.activity = application.activity || [];
    application.receiver = application.receiver || [];

    upsertComponent(application.activity, '.MoistrakRestartActivity', {
      $: {
        'android:name': '.MoistrakRestartActivity',
        'android:process': ':restart',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
        'android:exported': 'false',
      },
    });

    upsertComponent(application.receiver, '.MoistrakApkInstallReceiver', {
      $: {
        'android:name': '.MoistrakApkInstallReceiver',
        'android:exported': 'false',
      },
    });

    upsertComponent(application.receiver, '.MoistrakUpdateCompletedReceiver', {
      $: {
        'android:name': '.MoistrakUpdateCompletedReceiver',
        'android:exported': 'false',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } }],
        },
      ],
    });

    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    let kt = modConfig.modResults.contents;

    if (!kt.includes('add(MoistrakUpdaterPackage())')) {
      const pkgPattern = /(PackageList\(this\)\.packages\.apply \{\r?\n)/;
      if (!pkgPattern.test(kt)) {
        throw new Error('with-in-app-updates: could not find PackageList(this).packages.apply in MainApplication.kt');
      }
      kt = kt.replace(pkgPattern, '$1          add(MoistrakUpdaterPackage())\n');
    }

    if (!kt.includes('OtaBundles.resolveBundlePath')) {
      const hostPattern = /(ExpoReactHostFactory\.getDefaultReactHost\([\s\S]*?packageList =[\s\S]*?\})(\r?\n\s*\))/;
      if (!hostPattern.test(kt)) {
        throw new Error('with-in-app-updates: could not find ExpoReactHostFactory.getDefaultReactHost in MainApplication.kt');
      }
      kt = kt.replace(hostPattern, '$1,\n      jsBundleFilePath = OtaBundles.resolveBundlePath(applicationContext)$2');
    }

    if (!kt.includes('MoistrakRestartActivity.PROCESS_SUFFIX')) {
      const onCreatePattern = /(override fun onCreate\(\) \{\r?\n\s*super\.onCreate\(\)\r?\n)/;
      if (!onCreatePattern.test(kt)) {
        throw new Error('with-in-app-updates: could not find onCreate() in MainApplication.kt');
      }
      kt = kt.replace(
        onCreatePattern,
        '$1    if (getProcessName().endsWith(MoistrakRestartActivity.PROCESS_SUFFIX)) return\n',
      );
    }

    modConfig.modResults.contents = kt;
    return modConfig;
  });

  return config;
};
