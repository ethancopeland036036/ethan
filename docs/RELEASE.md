# Put it in the stores

Store rules change. The Apple facts here were read from Apple's own pages on 26 December 2026. Google's help pages could not be opened from the build machine, so check the items marked **(check)** in Play Console.

Keep two separate Supabase projects: one for development, one for players. Never run tests against the live one.

## 1. Decide first

- [ ] Name. See "The name" below
- [ ] Bundle id. `com.thepodcastgame.app` is a placeholder. **It can never change after the first upload.** Use a domain you own, reversed
- [ ] Price of Premium
- [ ] Age: this is built for 13 and over
- [ ] A lawyer's review of `legal/` and of using real people's names in a paid or ad-supported game

Fill in `site.config.json`.

## 2. Live backend

1. Create a [Supabase](https://supabase.com) project. Save the database password in a password manager.
2. On your computer:
   ```
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote --dry-run
   npx supabase db push --remote
   npx supabase db query --remote --file supabase/seed.sql
   npx supabase db query --remote "select jobname, schedule from cron.job"
   ```
   The last line must show `podcast-game-cleanup`.
3. In the Supabase dashboard, under Authentication:
   - Turn on **anonymous sign-ins**. Rooms do not work without this.
   - Turn on **TOTP** multi-factor.
   - Set the minimum password length to 12.
   - Raise the anonymous sign-in limit to about 300 an hour per address. A party shares one Wi-Fi address.
   - Set Site URL to your website.
4. Under Realtime settings, turn off **Allow public access**, so only private channels work.
5. Create your own user under Authentication, Users. Then make it the administrator:
   ```
   npx supabase db query --remote "insert into admins (user_id) select id from auth.users where email = 'YOUR_EMAIL'"
   ```

Do not use `supabase config push` for the live project: the file holds local addresses.

## 3. Website and dashboard

Any static host works, such as Cloudflare Pages or Netlify. Make two separate sites:

| Site | Build | Folder |
| --- | --- | --- |
| Public, on your domain | `npm run site -- --release` | `apps/website/dist` |
| Dashboard, on a subdomain such as `admin.` | `npm run admin:build` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` set | `apps/admin/dist` |

Sign in to the dashboard, open **Security** and turn on two-step verification before anything else.

For invitation links that open the app, fill in `appleTeamId` and `androidCertSha256` (Play Console, App integrity) in `site.config.json` and rebuild the site.

## 4. Accounts and keys

Set up [ads](ADS.md) and [Premium](PREMIUM.md), or launch without either: both stay hidden or off until configured.

```
cd apps/mobile
npx eas login
npx eas init
npx eas env:create
```

Create these for the `production` and `preview` environments, using the live project's values. Put development values in `development`.

`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (publishable), `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `ADMOB_IOS_APP_ID`, `ADMOB_ANDROID_APP_ID`, `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL`, `EXPO_PUBLIC_ADMOB_IOS_REWARDED`, `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL`, `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED`, `EAS_PROJECT_ID`, `EXPO_OWNER`

Never add the Supabase secret key, store private keys or any password. Anything starting with `EXPO_PUBLIC_` can be read by anyone who has the app.

## 5. First builds

```
npx eas build --profile development --platform all    # for testing with your computer
npx eas build --profile preview --platform all        # installs like the real app
```

**This is the first time the app runs as a real phone app. Allow time for it.** Go through the phone test list in [TESTING.md](TESTING.md) with at least one iPhone and one Android phone in the same room.

## 6. Upload

```
npx eas build --profile production --platform all
npx eas submit --profile production --platform ios
npx eas submit --profile production --platform android
```

The first Android upload has to be done by hand in Play Console. Uploading does not publish anything: you press the final button in each store.

### Apple

- [ ] Apple Developer Program membership, agreements signed
- [ ] Create the app in App Store Connect. This is also the real check that the name is free
- [ ] Uploads must be built with Xcode 26 and the iOS 26 SDK or newer. EAS chooses this through its build image
- [ ] Listing text: `store/app-store.md`
- [ ] Screenshots: `store/screenshots/ios-*`
- [ ] Privacy answers and age rating: `store/app-store.md`
- [ ] Attach the Premium product to this version, if used
- [ ] Try it in TestFlight first

### Google

- [ ] Play developer account and identity check
- [ ] Listing text: `store/google-play.md`. Graphics: `store/graphics`, `store/screenshots/play-*`
- [ ] Data safety, content rating, ads and audience answers: `store/google-play.md`
- [ ] New personal accounts: a closed test with at least 12 testers opted in for 14 days in a row, before you can ask for production
- [ ] The app targets Android 16 (API 36), which new apps have needed since 31 August 2026
- [ ] Release to a small share of users first

## 7. Launch day

- [ ] `minSupportedVersion` is 1.0.0
- [ ] Ads on, only if AdMob is approved and the site has `app-ads.txt`
- [ ] Extend **Blocked words**: the starting list is short
- [ ] Look at Reports every day. The policy promises 24 hours
- [ ] Watch Supabase's error log and connection count

## Undo a bad release

Apple: stop the phased release, or send a fixed build. Google: halt the rollout. Turn rooms or ads off at once in the dashboard. Database changes only go forward: write a new migration.

## The name

This is what a web search found on 26 December 2026. It is **not** a legal clearance.

- No app called "The Podcast Game" turned up on either store. Only creating the app in App Store Connect proves the name is free there.
- Similar names in use: [**Podcast: The Game**](https://boardgamegeek.com/boardgame/453998/podcast-the-game), a party game from 2025; [**Podcast Advertising: The Game**](https://www.amazon.com/Podcast-Advertising-Improvised-Brands-Players/dp/B0HJMS8HWF), a party card game; and [**The Podcast Game**](https://podcasts.apple.com/us/podcast/the-podcast-game/id1715964822), a business podcast.
- The first is the main concern: nearly the same name for the same kind of product.
- The words are descriptive, which makes the name hard to protect as your own trademark. And the app is not about podcasts, which may confuse people and reviewers.

Before you spend on branding, search the [USPTO](https://tmsearch.uspto.gov) database and ask a trademark lawyer. If you change the name, edit `appName` in `site.config.json` and the artwork script.
