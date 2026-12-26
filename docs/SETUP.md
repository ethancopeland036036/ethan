# Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer. For rooms you also need [Docker Desktop](https://www.docker.com/products/docker-desktop/). For an iPhone simulator you need a Mac with Xcode 26 or newer; for an Android emulator, Android Studio.

## 1. Install

```
npm install
```

## 2. Start the local backend

```
npm run backend:start
```

This creates the database, loads everybody in it and prints a **Publishable key**. Nothing here touches the internet or your live data.

```
cp apps/mobile/.env.example apps/mobile/.env.local
cp apps/admin/.env.example  apps/admin/.env.local
```

Put the publishable key in both files. To test on a real phone, replace `127.0.0.1` in `apps/mobile/.env.local` with your computer's address on your Wi-Fi, for example `192.168.1.20`.

You can skip this step. Without a backend, Quick Play and custom decks work and the room buttons explain that online play is not set up.

## 3. Start the app

The quickest look, in a web browser:

```
npm run mobile:web
```

On a simulator or phone (the app has native parts, so Expo Go does not work):

```
npm run ios -w @tpg/mobile       # Mac only
npm run android -w @tpg/mobile
```

No Mac? Build a development app in the cloud with EAS instead: see "First builds" in [RELEASE.md](RELEASE.md).

To play a room alone, open the web version in two different browsers, or one normal and one private window.

## 4. Start the dashboard

Create your local sign-in, then make it an administrator. Sign-up is only by email and password:

```
curl http://127.0.0.1:54321/auth/v1/signup -H "apikey: YOUR_PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"email":"you@example.com","password":"at least twelve characters"}'
npx supabase db query "insert into admins (user_id) select id from auth.users where email = 'you@example.com'"
npm run admin
```

Open http://localhost:5180.

## Tests

```
npm test                     # rules, scoring, decks, ads, premium. A few seconds
npm run test:backend         # the database, with real sign-ins and live updates
npm run test:e2e:build       # build the app and dashboard for the browser tests
npm run test:e2e             # plays whole games with several phones
```

If a browser is missing: `npx playwright install chromium`.

## When something goes wrong

- **Room buttons say online play is not set up:** `apps/mobile/.env.local` is missing or empty. Restart after changing it.
- **The phone cannot reach the backend:** use your computer's Wi-Fi address, not 127.0.0.1, and be on the same network.
- **Start over with a clean database:** `npm run backend:reset`.
