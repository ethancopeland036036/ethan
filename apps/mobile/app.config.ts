import type { ExpoConfig } from 'expo/config';
import site from '../../site.config.json';

/**
 * Two installable variants: "development" lives next to the store version on the same phone.
 * Bundle ids are permanent once an app is published. Confirm them before the first store build.
 */
const dev = process.env.APP_VARIANT === 'development';
const id = `${site.bundleId}${dev ? '.dev' : ''}`;
const web = site.webBase;
const domain = web ? new URL(web).host : '';

// Google's public sample app ids. They only ever serve test ads; the build guide says to replace them.
const ADMOB_IOS = process.env.ADMOB_IOS_APP_ID ?? 'ca-app-pub-3940256099942544~1458002511';
const ADMOB_ANDROID = process.env.ADMOB_ANDROID_APP_ID ?? 'ca-app-pub-3940256099942544~3347511713';

const config: ExpoConfig = {
  name: dev ? 'Podcast Game Dev' : site.appName,
  slug: 'the-podcast-game',
  owner: process.env.EXPO_OWNER,
  version: '1.0.0',
  scheme: site.scheme,
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#000000',
  runtimeVersion: { policy: 'appVersion' },
  ios: {
    bundleIdentifier: id,
    supportsTablet: true,
    icon: { light: './assets/icon.png', dark: './assets/icon-dark.png', tinted: './assets/icon-tinted.png' },
    associatedDomains: domain ? [`applinks:${domain}`] : undefined,
    infoPlist: { ITSAppUsesNonExemptEncryption: false, UIRequiresFullScreen: false },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
      ],
      // The app itself. AdMob and RevenueCat ship their own manifests, which Xcode merges in.
      NSPrivacyCollectedDataTypes: [
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeUserID', NSPrivacyCollectedDataTypeLinked: false, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
        { NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeOtherUserContent', NSPrivacyCollectedDataTypeLinked: false, NSPrivacyCollectedDataTypeTracking: false, NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'] },
      ],
    },
  },
  android: {
    package: id,
    adaptiveIcon: { foregroundImage: './assets/adaptive-foreground.png', monochromeImage: './assets/adaptive-monochrome.png', backgroundColor: '#000000' },
    // The game never records, films, locates or reads contacts, so no library may add these.
    blockedPermissions: ['RECORD_AUDIO', 'CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'READ_CONTACTS', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'WRITE_SETTINGS', 'SYSTEM_ALERT_WINDOW'].map((p) => `android.permission.${p}`),
    allowBackup: false,
    intentFilters: domain ? [{ action: 'VIEW', autoVerify: true, data: ['/r', '/d'].map((pathPrefix) => ({ scheme: 'https', host: domain, pathPrefix })), category: ['BROWSABLE', 'DEFAULT'] }] : undefined,
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-image',
    'expo-video',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-sharing',
    'expo-web-browser',
    'expo-screen-orientation',
    ['expo-splash-screen', { backgroundColor: '#000000', image: './assets/splash.png', imageWidth: 120 }],
    ['react-native-google-mobile-ads', { iosAppId: ADMOB_IOS, androidAppId: ADMOB_ANDROID, delayAppMeasurementInit: true }],
  ],
  experiments: { typedRoutes: false, reactCompiler: true },
  extra: { eas: { projectId: process.env.EAS_PROJECT_ID } },
};
export default config;
