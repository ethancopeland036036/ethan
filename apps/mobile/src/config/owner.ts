/**
 * Owner settings that ship inside the app. Changing anything here needs a new build (or an EAS
 * Update for the parts that are not store settings). Settings you can change without a release
 * live in the dashboard: see docs/CUSTOMIZING.md.
 */
export const OWNER = {
  appName: 'The Podcast Game',
  /** Your website, e.g. https://thepodcastgame.com. Empty until you have a domain. */
  webBase: process.env.EXPO_PUBLIC_WEB_BASE ?? '',
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '',
  scheme: 'podcastgame',

  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  /** The publishable key. It is meant to be public: access is controlled in the database. */
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '',

  premium: {
    /** Entitlement name in RevenueCat. */
    entitlement: 'premium',
    /** Product ids in display order. Prices come from the stores and are never written in the app. */
    productIds: ['premium_lifetime'] as string[],
    iosKey: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '',
    androidKey: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '',
  },

  admob: {
    ios: { interstitial: process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL ?? '', rewarded: process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED ?? '' },
    android: { interstitial: process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL ?? '', rewarded: process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED ?? '' },
  },

  /** How long Premium display styles stay open after a rewarded ad. */
  rewardHours: 24,
} as const;

export const hasBackend = OWNER.supabaseUrl !== '' && OWNER.supabaseKey !== '';
