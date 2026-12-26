# How it works

## Rooms

The server decides everything. A phone calls a database function, for example `start_round`; the function checks who is calling, does the work in one transaction and returns what that player may see.

- **Secrets.** A player's identity is stored in `round_players`, which no phone can read. `reveal_identity` returns the caller's own person and nobody else's. Even the host's phone never receives other names until they are guessed or the round ends.
- **No duplicates.** `round_players` has a unique rule on round and name, so the database itself refuses two of the same person in a round.
- **Live updates.** When a room changes, the server broadcasts only a version number. Each phone then fetches its own view. A phone also checks every 15 seconds, or every 4 when live updates are down.
- **Dropped connections.** Actions carry an id, so a repeated send counts once. A person already revealed stays in memory and can be shown offline. Reopening the app offers Return.
- **Host leaves.** When the host has been silent for 45 seconds, the next check from any phone passes the role to the player who joined first.
- **Timers** are stored as end times. Any phone's check after that time ends the round, so no background worker is needed.

## Quick Play

Runs on the phone from the list inside the app (updated from the server when you change it). Each phone draws separately and does not repeat itself. Two phones can match, and the app says so.

## Ads

`packages/core/src/ads.ts` decides whether an ad may show. While a round is active the answer is always no. A sponsor campaign is tried first, then AdMob. Any failure or a wait over four seconds counts as "no ad" and play goes on.

## Premium

RevenueCat checks purchases with Apple and Google and holds the record, so there is no purchase table in our database. The phone keeps the last answer, so Premium works offline. Features ask `useFeature('themes')`, never "did they pay", so you can move features in or out from the dashboard.

## Data

| Table | Holds | Deleted |
| --- | --- | --- |
| `guest_sessions` | Random guest id, last seen | 30 days unused |
| `rooms`, `room_players`, `rounds`, `round_players`, `room_cards`, `room_used` | A room and everything in it | 6 hours idle, 1 hour after ending |
| `shared_decks` | Decks players chose to share | 90 days |
| `reports` | Reports | 180 days after closing |
| `rate_limits` | Scrambled addresses for abuse limits | 2 hours after their time window |
| `identities`, `categories`, `identity_categories`, `difficulties` | People and categories | |
| `app_config`, `blocked_terms`, `ad_campaigns`, `ad_stats_daily` | Your settings, ads and ad totals | |
| `admins`, `audit_log` | Who may use the dashboard and what they changed | Log: 2 years |

Every table has row-level security. Phones have no direct access to any of them. Administrators reach the content and settings tables, and must pass two-step verification once they have set it up.

The hourly job `podcast-game-cleanup` does the deleting. Check that it exists after your first deploy.

## Size limits

Tested here: one room with 20 players joining at once. Not tested: many rooms at once under real load. See [TESTING.md](TESTING.md).
