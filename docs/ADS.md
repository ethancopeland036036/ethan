# Set up ads

Ads are off until you turn on **Show ads** in the dashboard.

## Sponsors you find yourself

Dashboard, Campaigns, New campaign. Upload a picture or MP4 (30 seconds at most, 50 MB), add a link, choose where and when it runs, tick Approved, save, Go live. The totals count showings, full views and taps. They never say who.

A paid sponsor needs a written agreement with you. The dashboard does not take payments.

## Google AdMob

1. Create an [AdMob](https://admob.google.com) account and add an iOS app and an Android app.
2. In each, create one **Interstitial** ad unit, and one **Rewarded** unit if you want optional rewards.
3. In **Privacy & messaging**, publish a European regulations message and, if you have players in US states with privacy laws, a US states message. Do not create an IDFA message: the app does not track.
4. In **Blocking controls**, block gambling, alcohol, dating and other categories you do not want. Set the maximum ad content rating to match your store age rating.
5. Keep the close button quick. In the interstitial ad unit's settings leave **high-engagement ads** off, and do not add third-party bidding sources. Google says these can delay the close button by up to 12 and 30 seconds.
6. Add the six ids to EAS (see [RELEASE.md](RELEASE.md)). They are not secret, but keep them out of development builds.
7. Put the `app-ads.txt` line AdMob gives you in `apps/website/static/app-ads.txt` and publish the site. The domain must match the developer website in both stores.
8. Link the AdMob apps to the store listings after they are live.

**Never tap your own live ads.** Development builds always use Google's test ads. To check a release build, add your phone as a test device in AdMob first.

A release build with no ad ids shows no Google ads. It never falls back to test ads.

## Policy risk to know about

Google Play [does not allow](https://support.google.com/googleplay/android-developer/answer/9857753) unexpected full-screen ads, and names the start of a level as an example. Ads after the score screen are its example of a good place. So **After a game** is the safe placement. **Lobby** is a grey area: the app announces it and the player chooses Watch or Skip this time, but Google's written exception is for ads watched in exchange for a reward. The safest launch has Lobby off for Google ads.

## The advertising ID

The Android app removes the permission for Google's advertising ID, since the app promises non-personalized ads. This may lower ad income a little. To change it, take `AD_ID` out of `blockedPermissions` in `apps/mobile/app.config.ts`, then update the privacy policy and the Play Console answers before you release.

## The rules built into the app

- No ads on the card, in the countdown or in a round. If a round starts while a sponsor ad is open, the ad closes.
- An announcement comes before each ad, with a way to skip it.
- Sponsor ads can be closed after 5 seconds at most.
- Google controls the close button on its own ads.

Known limit: when a Google ad is on screen and the host starts the round, the app cannot close Google's ad. The player's round waits behind it. The host sees them as "Not revealed yet".
