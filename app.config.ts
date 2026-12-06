/// <reference types="node" />
import { existsSync } from 'node:fs';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const BRAND_GREEN = '#1E9E5A';
const PACKAGE_ID = 'ca.instasupply.buildtest';
// Public identifiers (they ship inside every build); EAS CLI can't write them into a .ts config.
const EAS_OWNER = 'armaansharmaa';
const EAS_PROJECT_ID = '55d7063d-a138-47b8-8c6e-b54ef0adea2d';

// Git-ignored; on EAS it comes from a file environment variable.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? './google-services.json';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'InstaSupply',
  slug: 'instasupply-build-test',
  owner: EAS_OWNER,
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'instasupply',
  userInterfaceStyle: 'light',
  web: { favicon: './assets/images/favicon.png' },
  ios: {
    bundleIdentifier: PACKAGE_ID,
    supportsTablet: false,
    icon: './assets/images/icon.png',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: PACKAGE_ID,
    adaptiveIcon: {
      backgroundColor: '#0A0A0A',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: ['android.permission.POST_NOTIFICATIONS'],
    // Prebuild fails on a missing file, so a fresh clone still builds (without push).
    ...(existsSync(googleServicesFile) ? { googleServicesFile } : {}),
  },
  plugins: [
    './plugins/withoutReleaseLint',
    'expo-router',
    'expo-dev-client',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0A0A0A',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    'expo-secure-store',
    'expo-image',
    // stripe-react-native resolves the Stripe iOS SDK through SwiftPM, which needs dynamic frameworks.
    // Android release builds skip R8: minifying stripped WorkManager's reflectively loaded Room
    // database (used by expo-notifications) and crashed the app on launch. The JS bundle and native
    // libraries dominate the APK size anyway. The -dontwarn rule stays for if minify is re-enabled:
    // Stripe's bridge references its optional push-provisioning SDK, which isn't shipped.
    [
      'expo-build-properties',
      {
        ios: { useFrameworks: 'dynamic' },
        android: {
          enableMinifyInReleaseBuilds: false,
          enableShrinkResourcesInReleaseBuilds: false,
          extraProguardRules: '-dontwarn com.stripe.android.pushProvisioning.**',
        },
      },
    ],
    // No Apple Pay (needs a paid Apple account), so no merchant entitlement.
    ['@stripe/stripe-react-native', { merchantIdentifier: [], enableGooglePay: false }],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: BRAND_GREEN,
        defaultChannel: 'deliveries',
        enableBackgroundRemoteNotifications: true,
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'InstaSupply uses your location to show customers where their delivery is.',
        locationAlwaysAndWhenInUsePermission:
          'While you have a delivery on the way, InstaSupply shares your location with the customer, even when the app is in the background.',
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    // Apple Maps on iOS needs no key; Google Maps on Android uses a key restricted to package + SHA-1.
    ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY }],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
});
