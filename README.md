# ပွဲချိန် Pwechein

A free football scores and fixtures site in English, Burmese and Thai.

**Live site:** https://pwechein.vercel.app

![Pwechein screenshot](docs/screenshot.png)

## Features

- **Matches by date**: yesterday, today and tomorrow, grouped by league, with a date picker. Kick-off times are shown in your own time zone.
- **Live matches** are pinned at the top and refreshed while something is being played. On the free football-data.org tier scores are delayed, and the site says so.
- **Match page**: score, kick-off time, stadium, referee and round. Events, lineups and statistics tabs appear when the data source provides them (API-Football).
- **Leagues**: standings, plus top scorers when available, for the 12 free-tier competitions: Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Champions League, Eredivisie, Primeira Liga, Championship, Brasileirão, World Cup and European Championship.
- **Team page**: team info, recent results and next fixtures (plus a season summary with API-Football).
- **Follow teams** (up to 20) and a **dashboard** with the matches of your followed teams.
- **Accounts**: email + password sign-up, or "Sign in with Google".
- **Three languages**: English, Burmese and Thai. The choice is remembered on the device and, when logged in, on the account.
- **Dark and light theme**, responsive layout with a bottom tab bar on phones.
- **Accessibility and SEO**: skip link, keyboard-friendly menus, per-page titles and meta tags.
- **Privacy Policy and Terms of Service** pages (`/privacy`, `/terms`) in all three languages.

## Tech stack

| Part | Technologies |
|---|---|
| Client | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, TanStack Query 5, react-i18next (i18next 27), lucide-react |
| Server | Node.js, Express 5, TypeScript (run with `tsx`), Mongoose 9 (MongoDB Atlas), zod 4, JSON Web Tokens in an httpOnly cookie, bcrypt, `express-rate-limit`, `google-auth-library` |
| Auth | Email + password, and Google Identity Services (the browser sends a Google ID token, the server verifies it) |
| Data | [football-data.org](https://www.football-data.org/) (v4, default) or [API-Football](https://www.api-football.com/) (v3), chosen with `DATA_PROVIDER` |
| Hosting | Vercel (client), Render (server), MongoDB Atlas (database) |

## Architecture

```
Browser
  │  https://pwechein.vercel.app
  ▼
Vercel ── serves the React app
  │  rewrites /api/*  (same origin, so the login cookie works)
  ▼
Render ── Express API (auth, favorites, rate limits)
  │
  ├──► MongoDB Atlas ── users + cache (CacheEntry)
  │         ▲  cache hit: answer right away
  ▼         │  cache miss: fetch, then store with an expiry time
Provider adapter ──► football-data.org (default) or API-Football
```

The browser never calls the football data APIs and never sees their keys. (Team and competition logos do load straight from the provider's image server.)

## Data providers

The server talks to its data source through one interface ([`provider.ts`](server/src/services/provider.ts)). Each adapter translates the provider's answers into the same response shapes, so the client does not care which one is used. Set `DATA_PROVIDER` in `server/.env` and restart the server.

| | `footballdata` (default) | `apifootball` |
|---|---|---|
| Adapter | `services/footballData.ts` | `services/apiFootball.ts` |
| Free limit | 10 requests per minute | 100 requests per day |
| Season | current | only 2022-2024 (`SEASON`) |
| Competitions | 12 | 6 |
| Live scores | delayed | live |
| Match events, lineups, statistics | not in the free tier (hidden) | yes |
| Team season summary, standings form and zone colours | hidden | yes |

The browser learns the leagues and available features from `GET /api/health`, so switching does not need a client rebuild. Team and league **IDs differ between providers**: followed teams are saved per provider, so after switching, the follows made with the other one are hidden (not deleted).

## How the API cache works

Free plans have small limits, so every answer is cached in MongoDB.
A request first looks for a `CacheEntry` (key + data + `freshUntil`). While it is fresh, the saved data is returned. If not, the server calls the provider once and saves the answer.
This is *lazy caching*: nothing runs in the background, data is fetched only when a visitor asks for it. Every real call is logged, and `GET /api/status` reports the quota without using any.

| Data | Cache time |
|---|---|
| Team info | 24 hours |
| Standings, top scorers | 6 hours |
| Match lists (football-data.org) | 60 seconds while a match is live; 2 minutes after a kick-off the data has not caught up with; otherwise up to 1 hour (never past the next kick-off); 6 hours if all in the future; 7 days if all finished |
| Match page | 7 days once finished, 60 seconds while live, up to 1 hour before |
| API-Football fixtures | past day 7 days, future day 6 hours, today 1 hour (5 minutes while live), live list 60 seconds |
| Team's matches | up to 1 hour (football-data.org), 24 hours (API-Football) |

**Staying under 10 requests a minute (football-data.org).** One week-long request serves yesterday, today, tomorrow and the live list for every time zone. A sliding-window limiter never lets more than 10 calls go out in a minute: a caller waits up to 15 seconds for a free slot, otherwise it gets saved data. The limiter is per server process.

**When a provider fails.** A circuit breaker stops all calls for a cooldown after an account or rate-limit problem (football-data.org: rejected key, or HTTP 429 until its counter resets; API-Football: its `errors` field, even with HTTP 200). Expired cache entries are kept for 7 days, so the site can show saved data (header `X-Data-Stale: true`, with a note on the page). With nothing saved, the API answers `503 API_UNAVAILABLE`. Identical requests that arrive together share one call.

Rate limits protect the quota and the login: a global limit, a stricter limit on match and team pages, and failed-login limits per IP and per account.

## Local setup

**Prerequisites:** Node.js 22 or newer, a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster, and a free [football-data.org](https://www.football-data.org/client/register) API token.

```bash
git clone <repository-url>
cd Pwe-Chein

# server
cd server
npm install
cp .env.example .env      # then fill it in (see below)
npm run dev               # http://localhost:5001

# client (in a second terminal)
cd client
npm install
npm run dev               # http://localhost:5173  (proxies /api to localhost:5001)
```

Check that it works: open http://localhost:5001/api/health and http://localhost:5001/api/status.

### Server environment variables (`server/.env`)

| Variable | Description |
|---|---|
| `PORT` | Port of the API. Default `5001`. |
| `DATA_PROVIDER` | `footballdata` (default) or `apifootball`. |
| `FOOTBALL_DATA_KEY` | Your football-data.org token. Server only, never commit it. |
| `API_FOOTBALL_KEY` | Only for `apifootball`. Server only, never commit it. |
| `SEASON` | Only for `apifootball`: season year (its free plan allows 2022-2024). Default `2024`. |
| `MONGODB_URI` | MongoDB connection string (required). |
| `JWT_SECRET` | Long random string (at least 32 characters) that signs login tokens (required). |
| `API_BREAKER_MINUTES` | Circuit breaker: API-Football only: cooldown after its limit errors (`requests`, `rateLimit`, `token`). Empty = 15. (football-data.org waits until its counter resets.) |
| `API_BREAKER_ACCESS_MINUTES` | Cooldown after a rejected key or suspended account (both providers). Empty = 60. |
| `TRUST_PROXY_HOPS` | How many proxies sit in front of Express. Empty = default (2 in production, 0 locally). |
| `DEBUG_IP_ENDPOINT` | `true` enables `GET /api/_ip` briefly after deploying, to check the proxy setting. Default `false`. |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID. Empty = Google sign-in is switched off. |
| `NODE_ENV` | Set to `production` on the server host. |

### Client environment variables (`client/.env.local`)

| Variable | Description |
|---|---|
| `VITE_GOOGLE_CLIENT_ID` | Same Google client ID as on the server. It is not a secret. Empty = the Google button is hidden. |

### Useful scripts

```bash
cd client && npm run build        # type-check + production build
cd client && npm run lint         # oxlint
cd client && npm run i18n:check   # checks that en, my and th have the same keys
cd server && npm run typecheck
```

## Deployment

**Client on Vercel**
- Root Directory `client`, Framework `Vite`, build command `npm run build`, output `dist`.
- Environment variable `VITE_GOOGLE_CLIENT_ID`. Vite bakes it into the build, so redeploy after changing it.
- [`client/vercel.json`](client/vercel.json) rewrites `/api/*` to the Render URL and sends every other path to `index.html` (single-page app).

**Server on Render**
- Root Directory `server`, build command `npm install --include=dev && npm run build`, start command `npm start`, health check path `/api/health`.
- Environment variables: `NODE_ENV=production`, `MONGODB_URI`, `FOOTBALL_DATA_KEY`, `JWT_SECRET` (a new random value), `GOOGLE_CLIENT_ID`. `DATA_PROVIDER` is only needed to use `apifootball` (then also `API_FOOTBALL_KEY` and `SEASON`).
- **`TRUST_PROXY_HOPS`**: in production the request passes through Vercel and Render's load balancer before Express, so Express must trust 2 proxies (the default) to read the visitor's real IP. Without it, every visitor would share one IP and the rate limits would hit everybody at once. Trusting too many is also unsafe, because the header can be faked.
- In MongoDB Atlas, allow network access from Render (its outgoing IPs change).

**Google sign-in (Google Cloud Console)**
1. Create an OAuth client ID of type **Web application** (and fill in the OAuth consent screen).
2. **Authorized JavaScript origins**: `http://localhost:5173` and `http://localhost` for development, and your production origin (for example `https://pwechein.vercel.app`). Not the Render URL.
3. Leave **Authorized redirect URIs** empty: the ID-token flow does not use a redirect.
4. Put the same client ID in `GOOGLE_CLIENT_ID` (Render) and `VITE_GOOGLE_CLIENT_ID` (Vercel).

More detail and a post-deploy checklist are in [TODO.md](TODO.md).

## Project structure

```
.
├── client/                 React app (Vite)
│   ├── src/
│   │   ├── api/            functions that call our backend
│   │   ├── components/     reusable UI (MatchCard, StandingsTable, ...)
│   │   ├── hooks/          data and UI hooks (useFixtures, useTheme, ...)
│   │   ├── i18n/           translations (locales/en, my, th) and date helpers
│   │   ├── pages/          Home, League, Match, Team, Dashboard, Login, ...
│   │   └── types/, utils/
│   └── vercel.json         /api rewrite + SPA fallback
├── server/                 Express API
│   └── src/
│       ├── controllers/    request handlers
│       ├── middleware/     auth, rate limits, error handler
│       ├── models/         User, CacheEntry (Mongoose)
│       ├── routes/         all /api routes
│       └── services/       provider.ts, footballData.ts, apiFootball.ts, cache.ts, rateLimiter.ts, googleAuth.ts
├── TODO.md                 deploy checklist and ideas
└── TRANSLATION_NOTES.md    notes for reviewing the translations
```

## Known limitations

- **football-data.org free tier**: 10 requests per minute and delayed scores. No goals, cards, substitutions, lineups or statistics. The match minute may be missing. The standings form guide is hidden.
- **API-Football free plan** (if you switch back): 100 requests per day and only seasons 2022-2024.
- **Render free tier**: the server sleeps when idle, so the first request after a break can take about 50 seconds.
- **Rate-limit counters** live in server memory and reset on restart.
- **Burmese and Thai texts** were written with AI help and are waiting for a native-speaker review (see `TRANSLATION_NOTES.md`).
- A Google-only account cannot use the password login (there is no "set a password" feature yet).

## Contact

pwechein@gmail.com

## License

All rights reserved.
