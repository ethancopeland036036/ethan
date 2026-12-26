# The Podcast Game

An in-person party game for iPhone and Android. Everyone gets a secret person at the same time, holds their phone to their forehead, and asks questions until they work out who they are.

| Folder | What it is |
| --- | --- |
| `apps/mobile` | The app: React Native, Expo, TypeScript, Expo Router |
| `apps/admin` | Your private web dashboard for ads, reports, people and settings |
| `apps/website` | The public site: help, policies and invitation links |
| `packages/core` | Game rules and logic, with no screens. Shared by the app and the dashboard |
| `packages/identities` | 4,242 people and characters, as plain text files |
| `supabase` | Database, access rules and server functions |
| `legal` | Draft policies. One source for the site and the app |
| `store` | Store listings, screenshots and graphics |
| `tests` | Unit, database and end-to-end tests |
| `site.config.json` | Your name, email, domain and app ids |

## Start here

- **What is done and what you need to do:** [docs/CHECKLIST.md](docs/CHECKLIST.md)
- **Run it on your computer:** [docs/SETUP.md](docs/SETUP.md)
- **Change things yourself:** [docs/CUSTOMIZING.md](docs/CUSTOMIZING.md)
- **Put it in the stores:** [docs/RELEASE.md](docs/RELEASE.md)
- **What was tested:** [docs/TESTING.md](docs/TESTING.md)
- **How it works:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Running costs:** [docs/COSTS.md](docs/COSTS.md)

## Commands

```
npm install
npm run mobile           start the app for a phone or simulator
npm run admin            start the dashboard
npm run site             build the website and the policies inside the app
npm run identities       rebuild the people list after editing the text files
npm run backend:start    start a local backend (needs Docker)
npm test                 unit tests
npm run test:all         every test (needs the local backend)
```
