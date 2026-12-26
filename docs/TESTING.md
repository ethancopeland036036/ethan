# Test report

Last full run: 26 December 2026, on Linux, against a local Supabase created from the migrations in this repository.

| Suite | Result | Command |
| --- | --- | --- |
| Types, all packages | Passed | `npm run typecheck` |
| Unit | 47 of 47 passed | `npm test` |
| Database and live updates | 49 of 49 passed | `npm run test:backend` |
| End to end, whole games in a browser | 18 of 18 passed | `npm run test:e2e` |
| iPhone and Android JavaScript bundles | Both built | `npx expo export` |
| Native project generation | Both built. Android targets API 36, iPhone needs iOS 16.4 | `npx expo prebuild` |
| Expo Doctor | 19 of 20 passed. The last one looks packages up on reactnative.directory, which was blocked | `npx expo-doctor` |

**No native app has been compiled or run.** That needs a Mac with Xcode, the Android SDK, or EAS. The end-to-end tests run the app's web version, which shares its screens, game logic and networking with the phone apps but not their native parts.

## What the tests cover

| Asked for | Covered by |
| --- | --- |
| Random people, no repeats, category and difficulty filters | Unit, database |
| Custom decks: create, edit, import, share | Unit, end to end |
| Offline Quick Play | End to end, with the network cut |
| Rooms, codes, invitation links | Database, end to end |
| 20 players joining at the same moment | Database |
| Several phones in step | End to end: four separate guests |
| Host-only actions; one player cannot change another's score | Database |
| Reconnecting; reopening the app mid-round | Database, end to end |
| Host leaves, timers, late arrivals, double taps | Database |
| Rounds, rules, scores | Unit, database, end to end |
| Reveal and hide; no name before the countdown ends | End to end |
| A secret never reaches another phone, the host included | Database, end to end |
| Ads: missing, slow, broken, during a round | Unit, end to end |
| Restoring Premium | Unit, with a stand-in store. **Not with Apple or Google** |
| Access rules on every table; administrator and two-step sign-in | Database, end to end |
| Rate limits, expiry, deletion | Database |
| Block and report | End to end |

Problems these tests found and that are now fixed: an extra tap when hiding the card could press the button underneath; default rules set in the dashboard did not reach new players; leaving a room left a second home screen behind; two copies of React were installed, which can crash a native build; the tails of letters such as g were cut off on the card.

## Known limits

- Load beyond one full room has not been measured.
- `npm audit` lists 8 advisories in packages that Expo and `react-native-svg` bring in, with no compatible fix at the time. They concern build tools and parsing of untrusted SVG styles, which the app does not do. Run it again before release.
- The people list was compared with Wikidata: 4,110 of 4,242 names matched an entry. Occupations were compared for real people in the main categories, and lifetimes with the decades and years given. No real conflicts were found. The other 132 names are spelled differently there, mostly missing accents or characters listed under another name, and were read through by hand. The wording of each hint was **not** checked fact by fact.
- Store screenshots come from the web version.

## Phone test list

Do this with a preview build, on at least one iPhone and one Android phone together.

**First look**
- [ ] Opens in a few seconds. Icon and launch screen look right
- [ ] Airplane mode: Quick Play works from a fresh start

**The card**
- [ ] Readable from across the room, upright and sideways
- [ ] Screen stays on for five minutes and goes to full brightness, then back to normal afterwards
- [ ] Countdown and vibration feel right. Tap, double tap and hold all hide it
- [ ] Lock the phone while the card shows, then unlock: the name is not on screen
- [ ] A phone call or notification does not break the round

**Together**
- [ ] iPhone hosts, Android joins by code, link and QR code, and the other way round
- [ ] One phone on Wi-Fi, one on mobile data
- [ ] Close the app mid-round, reopen, Return
- [ ] Host closes the app: someone else becomes host within a minute
- [ ] Six or more people play three rounds

**Accessibility**
- [ ] Largest text size: every button can be reached
- [ ] VoiceOver and TalkBack: menus can be used, and the secret name is never read aloud
- [ ] Reduce Motion on: no confetti movement
- [ ] A tablet, a small phone and light mode

**Decks**
- [ ] Import .txt and .csv. Back up, delete the app, install again, restore

**Money, with test accounts only**
- [ ] The Premium list in [PREMIUM.md](PREMIUM.md)
- [ ] A test ad in the lobby and after a game. None during a round
- [ ] From a European address: the consent form appears before the first Google ad
