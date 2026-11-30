const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Signs Android release builds with the MOISTRAK release key described in
 * `credentials/keystore.properties` (git-ignored — back it up, Play updates need the same key):
 *
 *   storeFile=moistrak-release.jks
 *   storePassword=…
 *   keyAlias=moistrak
 *   keyPassword=…
 *
 * Without that file, release builds keep using the debug key so the project still builds.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    let gradle = config.modResults.contents;
    if (gradle.includes('moistrakSigning')) return config;

    const replace = (pattern, replacement, what) => {
      if (!pattern.test(gradle)) throw new Error(`with-release-signing: could not find ${what} in app/build.gradle`);
      gradle = gradle.replace(pattern, replacement);
    };

    replace(
      /^android \{/m,
      [
        'def moistrakSigning = new Properties()',
        'def moistrakSigningFile = new File(rootDir, "../credentials/keystore.properties")',
        'if (moistrakSigningFile.exists()) {',
        '    moistrakSigningFile.withInputStream { moistrakSigning.load(it) }',
        '}',
        '',
        'android {',
      ].join('\n'),
      'the android block',
    );

    replace(
      /signingConfigs \{\n/,
      [
        'signingConfigs {',
        '        release {',
        '            if (moistrakSigningFile.exists()) {',
        "                storeFile new File(moistrakSigningFile.parentFile, moistrakSigning['storeFile'])",
        "                storePassword moistrakSigning['storePassword']",
        "                keyAlias moistrakSigning['keyAlias']",
        "                keyPassword moistrakSigning['keyPassword']",
        '            }',
        '        }',
        '',
      ].join('\n'),
      'signingConfigs',
    );

    replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      '$1signingConfig moistrakSigningFile.exists() ? signingConfigs.release : signingConfigs.debug',
      'the release build type',
    );

    config.modResults.contents = gradle;
    return config;
  });
};
