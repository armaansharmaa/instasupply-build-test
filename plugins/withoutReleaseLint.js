// Release builds run Android's "lint vital" over every dependency. Stripe's optional issuing
// push-provisioning library depends on play-services-tapandpay, which Google doesn't publish
// to a public Maven repository, so that lint pass can't resolve it and fails the build.
// We don't use push provisioning; skip lint for release builds (debug builds never run it).
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// withoutReleaseLint';

module.exports = function withoutReleaseLint(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    if (gradleConfig.modResults.contents.includes(MARKER)) return gradleConfig;
    gradleConfig.modResults.contents = gradleConfig.modResults.contents.replace(
      /android\s*\{/,
      `android {\n    ${MARKER}\n    lint {\n        checkReleaseBuilds = false\n    }`,
    );
    return gradleConfig;
  });
};
