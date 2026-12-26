# Checklist

Updated 26 December 2026. Test details: [TESTING.md](TESTING.md).

## Finished and tested in a browser and against a real local database

- [x] Home, light and dark modes, instructions, settings
- [x] Quick Play, offline
- [x] Rooms: code, link, QR, nickname, 2 to 20 players, host controls, host hand-over, reconnecting, joining late
- [x] A different secret person for every player, enforced by the database
- [x] The card: huge text, countdown, colors, typefaces, tap, double tap or hold to hide
- [x] 4,242 people and characters in the requested categories, four difficulty choices
- [x] Custom decks: create, paste, import, copy, combine, share, back up
- [x] Rules, presets, Reset to Defaults
- [x] Scores, winners, local stats, confetti
- [x] Sponsor ads: scheduling, limits, closing, failure handling
- [x] Dashboard: ads, campaigns, reports, people, categories, settings, two-step sign-in
- [x] Reporting, blocking, word filter
- [x] Delete my data
- [x] Website and draft policies
- [x] Store text, icon, feature graphic, screenshots

## Written, but not tested

These need a phone or an outside account.

- [ ] The app running on a real iPhone or Android phone. Only the web version has been run
- [ ] Vibration, brightness, keep-awake, rotation lock, file picking and saving on a phone
- [ ] Google ads and the consent form
- [ ] Buying and restoring Premium through Apple and Google
- [ ] Links that open the app from a message
- [ ] The live Supabase project

## Not built

- [ ] Specialty identity packs sold separately
- [ ] Over-the-air updates (`expo-updates`)
- [ ] Pictures of people. The app supports them, but no licensed ones are included

## Not checked

- [ ] The people list against an outside source. The entries were written from general knowledge and sampled by hand. Facts from 2025 and 2026 are the least certain
- [ ] Your prototype site, which the build machine could not open
- [ ] Google's own policy pages, for the same reason. Items that depend on them are marked **(check)** in `store/google-play.md`

## Waiting for you

### Decisions

| Decision | Current value |
| --- | --- |
| Name | "The Podcast Game". A party game called "Podcast: The Game" already exists: see [RELEASE.md](RELEASE.md) |
| Bundle id, permanent once published | `com.thepodcastgame.app`, a placeholder |
| Price of Premium | None |
| What Premium includes | No ads, all colors, detailed stats, unlimited presets, bulk deck editing |
| Minimum age | 13 |
| Ads at launch | Off |
| Legal name, support email, address, governing law, domain | Empty in `site.config.json` |
| People to add or remove | See below |

### Accounts to create, pay for or sign

- [ ] Apple Developer Program: yearly fee, agreements
- [ ] Google Play Console: one fee, identity check, agreements
- [ ] Supabase: one project for development and one for players
- [ ] Expo
- [ ] A domain and a place to host two small sites
- [ ] AdMob, if you want Google ads
- [ ] RevenueCat, if you want to sell Premium
- [ ] Bank and tax forms in both stores, if you sell Premium
- [ ] A lawyer: policies, name, and use of real people's names

### Choices made in the people list

**Left out** as too sensitive or divisive for a light party game, or because the name clashes with someone else's: Tupac, Chuck Berry, Diddy, R. Kelly, Chris Brown, XXXTentacion, Tory Lanez, James Charles, Shane Dawson, DrDisrespect, Conor McGregor, O.J. Simpson, Aaron Hernandez, Chris Benoit, Tonya Harding, Vladimir Putin, Benjamin Netanyahu, Kim Jong Un, Stalin, Mao, Castro, Berlusconi, Al Capone, Billy the Kid, Bonnie and Clyde, Blackbeard, Emmett Till, Dred Scott, Robert E. Lee, Cesar Chavez, boxer Jack Johnson, golfer Adam Scott, wrestler Sting, baseball's Ryan Howard.

**Kept, but worth a look:** Kanye West, Michael Jackson, Dream, Anne Frank, Genghis Khan, Mike Tyson, Floyd Mayweather, Ray Lewis, Pete Rose, Lance Armstrong, Marion Jones, Martha Stewart, Wesley Snipes, Mel Gibson, Mark Wahlberg.

Add or hide anyone in the dashboard under People.
