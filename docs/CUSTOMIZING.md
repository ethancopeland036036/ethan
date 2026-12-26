# Change things yourself

## Without a new release

Use the dashboard. Phones pick the change up the next time the app is opened.

| Change | Where |
| --- | --- |
| Turn ads on or off, how often, where, daily limits | Ad settings |
| Add, pause, schedule or remove a sponsor; see totals | Campaigns |
| Add, fix or hide a person; difficulty; hint; licensed picture | People |
| Add, rename or hide a category | Categories |
| Default rules for new rooms | App settings, Default rules |
| Most players in a room | App settings, Features |
| Turn rooms, deck sharing or the Premium offer off | App settings, Features |
| What needs Premium and what is free | App settings, What Premium includes |
| Gold and dark background colors | App settings, Colors |
| A message on the home screen | App settings, Announcement |
| Blocked words | App settings, Blocked words |
| Make old versions update | App settings, Oldest app version allowed |

Policies and help on the website: edit `legal/*.md`, run `npm run site`, upload. The copies inside the app change with the next update of the app.

## With an over-the-air update (no store review)

Wording, layout, colors of single screens, bug fixes in TypeScript, the built-in people list. This needs `expo-updates` set up first: run `npx eas update:configure` in `apps/mobile`, make one store release with it, then `npx eas update`. It is not included yet. Apple and Google allow this for fixes and content, not for changing what the app is.

## With a new store release

| Change | File |
| --- | --- |
| App name, website, support email, bundle id | `site.config.json` |
| Icon and splash screen | Edit `MARK` or the colors in `apps/mobile/scripts/make-assets.mjs`, then run `node apps/mobile/scripts/make-assets.mjs` |
| Permissions, native libraries, Expo version | `apps/mobile/app.config.ts`, `package.json` |
| Product ids for Premium | `apps/mobile/src/config/owner.ts` |
| AdMob ids | Environment variables in EAS |

The price of Premium is set in App Store Connect and Play Console, never in the app.

## Edit many people at once

The files in `packages/identities/data` have one person per line; `FORMAT.md` there explains it. After editing:

```
npm run identities                # checks every line, rebuilds the app's list and supabase/seed.sql
npx supabase db query --remote --file supabase/seed.sql   # sends it to your live database
```

People you changed in the dashboard are marked as yours and are not overwritten.

**Pictures.** None are included, because photos of celebrities need a license. A person can have a picture once you add a web address and a credit. Wikimedia Commons is a good source: check each file's license, and remember that a photo license does not cover the person's own right to control commercial use of their image. Never put a picture of a living person in an ad for the app without permission.

## Add a game rule

1. `packages/core/src/rules.ts`: add it to `Rules` and `RULE_DEFS`. The rules screen and dashboard show it automatically.
2. A new file in `supabase/migrations`: add the row to `private.rule_defs`, and act on the rule in the function it affects.
3. Add a test in `tests/backend/rooms.test.ts`.

A test fails if the two lists differ.

## Add a Premium feature

1. Add its name to `PremiumFeature` and `DEFAULT_CONFIG.premium` in `packages/core/src/config.ts`.
2. Use `useFeature('yourFeature')` where it applies.
3. Name it in `GATES` in `apps/admin/src/settings.tsx` and in the list on `apps/mobile/src/app/premium.tsx`.

More products, such as category packs or a subscription, are added in RevenueCat and in `productIds`. Packs that unlock separately need their own entitlement: this is not built.
