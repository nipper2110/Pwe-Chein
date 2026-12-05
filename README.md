# ပွဲချိန် Pwechein

A free football scores and fixtures site in English, Burmese and Thai.

**Live site:** https://pwechein.vercel.app

![Pwechein screenshot](docs/screenshot.png)

## Features

- **Matches by date**: yesterday, today and tomorrow, grouped by competition, with kick-off times in your own time zone.
- **Live scores**: live matches are shown at the top and refresh while they are being played. The default data source delays scores, and the site says so.
- **Leagues**: standings for 12 competitions, plus top scorers when the data source returns them.
- **Match page**: score, kick-off time and round, plus stadium and referee when available.
- **Team page**: team info, recent results and next fixtures.
- **Follow teams** (up to 20) and see their matches from yesterday to tomorrow, including live ones, on a personal **dashboard**.
- **Score predictions**: predict upcoming matches, see your history and points, and compete on an all-time and monthly leaderboard under a public nickname. Free, with no money or prizes.
- **Accounts**: email and password, or Sign in with Google.
- **Account deletion**: self-service, with a 30-day recovery period or permanently at once.
- **Three languages**: English, Burmese and Thai. The choice is saved on the device and, when logged in, on the account.
- **Dark and light mode** (dark by default), with a responsive layout and a bottom tab bar on phones.
- **Accessibility and SEO**: skip link, keyboard-friendly menus, per-page titles and meta tags.
- **Privacy Policy and Terms of Service** (`/privacy`, `/terms`) in all three languages.
- **Clear states**: loading, empty and error views, and saved data when the data source is unavailable.

## Tech stack

| Part    | Technologies                                                                                                                                                         |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client  | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, TanStack Query 5, i18next + react-i18next, lucide-react. Linted with oxlint.                           |
| Server  | Node.js, Express 5, TypeScript (`tsx` in development), Mongoose 9, zod 4, jsonwebtoken, bcrypt, google-auth-library, express-rate-limit, cookie-parser, cors, dotenv |
| Auth    | JWT in an httpOnly cookie. Google Identity Services, with the ID token verified on the server.                                                                       |
| Data    | [football-data.org](https://www.football-data.org/) v4 (default) or API-Football v3                                                                                  |
| Hosting | Vercel (client), Render (server), MongoDB Atlas (database)                                                                                                           |

## Architecture

```
Browser
   │
   ▼
Vercel            React app, rewrites /api/* (same origin, so the login cookie works)
   │
   ▼
Render            Express API: auth, followed teams, predictions, rate limits
   │
   ▼
MongoDB Atlas     cache (CacheEntry), user accounts and predictions
   │              only when there is no fresh cache entry
   ▼
football-data.org
```

The browser never calls the data API and never sees its key. Team and competition logos do load directly from the provider's image server.

## Data providers

The app depends on one interface, [`FootballProvider`](server/src/services/provider.ts). Each adapter converts its provider's data into the same response shapes. Choose one with `DATA_PROVIDER` in `server/.env`, then restart the server.

|                                                      | `footballdata` (default) | `apifootball`                                            |
| ---------------------------------------------------- | ------------------------ | -------------------------------------------------------- |
| Free plan limit                                      | 10 requests per minute   | 100 requests per day                                     |
| Season                                               | Current                  | The one set in `SEASON` (the free plan allows 2022-2024) |
| Competitions                                         | 12                       | 6                                                        |
| Match events, lineups, statistics                    | Hidden                   | Shown                                                    |
| Team season summary, standings form and zone colours | Hidden                   | Shown                                                    |

The client reads the competitions and available features from `GET /api/health`. It hides what a provider cannot supply and needs no rebuild after a switch. The top scorers section is hidden when none are returned.

Team and competition IDs differ between providers. Followed teams are stored per provider: after a switch, follows made with the other one are hidden, not deleted.

## Caching and rate limiting

**MongoDB TTL cache.** Data is fetched only when a visitor asks for it and there is no fresh copy. No background jobs run.

| football-data.org data                                       | Fresh for                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Team info                                                    | 24 hours                                                                                |
| Standings                                                    | 6 hours (1 hour if there is no table)                                                   |
| Top scorers                                                  | 6 hours                                                                                 |
| Match list with a live match                                 | 60 seconds                                                                              |
| Match list where a recent kick-off still shows "not started" | 2 minutes                                                                               |
| Other current match lists, and a team's matches              | Up to 1 hour, shortened for an upcoming kick-off                                        |
| Match list entirely in the future / past and all finished    | 6 hours / 7 days                                                                        |
| Single match                                                 | 7 days if finished, 60 seconds if live, otherwise up to 1 hour (5 minutes if not found) |

API-Football has its own times, in [`apiFootball.ts`](server/src/services/apiFootball.ts).

- **Rate limiter:** at most 10 requests per minute go to football-data.org (sliding window, per server process). A request waits up to 15 seconds for a free slot.
- **Request sharing:** one week-long match list serves yesterday, today, tomorrow and live matches in every time zone.
- **De-duplication:** identical requests that arrive together share one upstream call.
- **Circuit breaker:** calls pause after an account or rate-limit problem. For football-data.org, HTTP 429 pauses them until the counter resets (at least 1 minute) and a rejected key for 60 minutes by default.
- **Stale fallback:** expired entries are kept for 7 more days. If a refresh fails, the API returns the saved data with `X-Data-Stale: true` and the page shows a note. With nothing saved during an outage, it returns `503 API_UNAVAILABLE`.

The Express API also limits requests per visitor, with extra limits on failed logins and on sign-ups.

## Prediction game

- **Locking:** predictions open 7 days before kick-off. The server checks kick-off with the provider's match data and its own clock; the browser sends only the score.
- **Points:** 3 for the exact score, 2 for the right result and goal difference, 1 for the right result. The 90-minute score counts. If it is unavailable after extra time, the score including extra time is used and marked. Shootout goals never count.
- **Lazy scoring:** there is no background job. Opening the leaderboard or a history scores waiting matches in batches: at most 2 provider requests per run and one run per 5 minutes, never one request per prediction.
- **Fairness:** anything saved at or after the final kick-off time is voided, even if the match was moved earlier. Cancelled matches and long postponements do not count.
- **Privacy:** the public leaderboard shows the top 50 by nickname, never names or email addresses.

The rules are in [`rules.ts`](server/src/services/predictions/rules.ts); players read them in the Terms of Service.

## Account deletion

- Users confirm with their password or a fresh Google sign-in, then choose 30-day recovery (default) or permanent deletion at once.
- Requesting deletion ends every session, hides the account and keeps the email and nickname reserved. Logging in offers to restore.
- MongoDB **TTL indexes** delete the user and their predictions after 30 days, even while the free server sleeps. A sweep at startup and hourly backs this up.
- For email requests: `npm run delete-account -- <email> [--now] [--yes]` in `server/` (a dry run without `--yes`).

## Local setup

**Prerequisites:** Node.js 22, a [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (the free tier is enough) and a free [football-data.org API token](https://www.football-data.org/client/register).

```bash
git clone https://github.com/nipper2110/Pwe-Chein.git
cd Pwe-Chein

# Terminal 1: server
cd server
npm install
cp .env.example .env          # fill it in
npm run dev                   # http://localhost:5001

# Terminal 2: client (from the project root)
cd client
npm install
cp .env.example .env.local    # optional, only for Google sign-in
npm run dev                   # http://localhost:5173, proxies /api to port 5001
```

To check the server, open http://localhost:5001/api/health. `/api/status` reports on the data provider without using any quota.

### Server variables (`server/.env`)

| Variable                     | Description                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `PORT`                       | API port. Default 5001.                                                            |
| `DATA_PROVIDER`              | `footballdata` (default) or `apifootball`.                                         |
| `FOOTBALL_DATA_KEY`          | football-data.org token. Needed for the default provider.                          |
| `API_FOOTBALL_KEY`           | API-Football key. Only for `apifootball`.                                          |
| `SEASON`                     | Season year. Only for `apifootball`. Default 2024.                                 |
| `MONGODB_URI`                | MongoDB connection string. Required.                                               |
| `JWT_SECRET`                 | Random string of at least 32 characters that signs login tokens. Required.         |
| `API_BREAKER_MINUTES`        | API-Football cooldown after limit or token errors. Default 15.                     |
| `API_BREAKER_ACCESS_MINUTES` | Cooldown after a rejected key or access error, for both providers. Default 60.     |
| `TRUST_PROXY_HOPS`           | Number of proxies in front of Express. Default 2 in production, 0 otherwise.       |
| `DEBUG_IP_ENDPOINT`          | `true` temporarily enables `/api/_ip` to check the proxy setting. Default `false`. |
| `GOOGLE_CLIENT_ID`           | Google OAuth client ID. Empty switches Google sign-in off.                         |

### Client variables (`client/.env.local`)

| Variable                | Description                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `VITE_GOOGLE_CLIENT_ID` | The same Google client ID as the server. It is public. Empty hides the Google button. |

### Checks

```bash
# in client/
npm run build         # type-check and production build
npm run lint
npm run i18n:check    # checks that en, my and th match

# in server/
npm run typecheck
```

## Deployment

### Client on Vercel

- Root Directory `client`, framework Vite, build command `npm run build`, output directory `dist`.
- Set `VITE_GOOGLE_CLIENT_ID`. Vite includes it at build time, so redeploy after changing it.
- In [`client/vercel.json`](client/vercel.json), point the `/api` rewrite at your Render URL. The second rewrite serves the app for all other paths.

### Server on Render

- Root Directory `server`, build command `npm install --include=dev && npm run build`, start command `npm start`, health check path `/api/health`.
- Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` (a new value for production), `FOOTBALL_DATA_KEY` and `GOOGLE_CLIENT_ID`. For API-Football, also set `DATA_PROVIDER=apifootball`, `API_FOOTBALL_KEY` and `SEASON`.
- In MongoDB Atlas, allow Render under Network Access. Render's outgoing IP addresses can change.
- **`TRUST_PROXY_HOPS`:** requests pass through Vercel and Render's load balancer, so the production default is 2. If it is too low, visitors can share one IP address and one rate limit. If it is too high, a visitor can fake their IP address. Verify it with `DEBUG_IP_ENDPOINT`, then turn that off.

### Google OAuth

1. In Google Cloud Console, set up the OAuth consent screen and create a **Web application** client ID.
2. Add **Authorized JavaScript origins**: `http://localhost:5173`, `http://localhost` and `https://pwechein.vercel.app` (or your own production origin). Do not add the Render URL.
3. No redirect URI is needed.
4. Use the same client ID for `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

See [TODO.md](TODO.md) for the post-deploy checklist.

## Project structure

```
.
├── client/
│   └── src/
│       ├── api/            calls to the Express API
│       ├── components/     reusable UI
│       ├── hooks/          data and UI hooks
│       ├── i18n/           en, my and th translations, language setup
│       ├── pages/          page components
│       ├── types/          shared TypeScript types
│       └── utils/          small helpers
├── server/
│   └── src/
│       ├── controllers/    request handlers
│       ├── middleware/     auth, rate limits, errors, cache headers
│       ├── models/         User, Prediction and CacheEntry
│       ├── routes/         API routes
│       ├── services/       providers, cache, limiter, circuit breaker, predictions/, nickname/, account/, Google auth
│       ├── scripts/        maintenance commands (delete-account)
│       └── utils/          small helpers
└── docs/                   README images
```

## Known limitations

- **football-data.org free tier:** 12 competitions (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Champions League, Eredivisie, Primeira Liga, Championship, Brasileirão Série A, World Cup, European Championship), 10 requests per minute and delayed scores.
- **Match and player detail:** with the default provider there are no lineups, goal or card timelines, substitutions, match statistics or player photos. Top scorers appear only if the API returns them. The live match minute may be missing.
- **Render free tier:** after a period of inactivity, the first request can take about 50 seconds (cold start).
- **In-memory state:** rate-limit counters and circuit breaker state reset when the server restarts.
- **Predictions:** points can appear late, because they are calculated when someone opens the game and the free data is delayed. Score corrections made afterwards are not applied. Predictions made with one data provider wait while another is active.
- **No password reset:** someone who forgets their password has to email to delete the account.
- **Accounts:** an account created with Google cannot use password login, because setting a password is not supported yet.
- **Translations:** the Burmese and Thai text was written with AI help and still needs native-speaker review. See [TRANSLATION_NOTES.md](TRANSLATION_NOTES.md).

## Data attribution

Football data provided by [football-data.org](https://www.football-data.org/) (the default provider).

## Contact

pwechein@gmail.com

## License

All rights reserved.
