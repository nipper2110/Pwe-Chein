# ပွဲချိန် (Pwechein) — Live Football Scores & Stats

## About me

- Pwechein is a public football scores and fixtures service. I want to learn, not just copy code.
- **Always explain what you did and why in Burmese (မြန်မာဘာသာ).** Keep code, comments, commit messages and file names in English.
- Explain simply. If you use a new concept (e.g. caching, JWT, middleware), explain it in 2–3 simple sentences.

## Project overview

A full-stack football website showing live scores, fixtures, standings, match details and top scorers. Data comes from football-data.org (default) or API-Football (optional). Logged-in users can follow favorite teams, get a personal dashboard, and play a free score prediction game with a leaderboard.

## Tech stack

- **Frontend:** React + TypeScript + Vite + Tailwind CSS v4 (`@tailwindcss/vite`), React Router, TanStack Query
- **Backend:** Express + TypeScript (run with `tsx`), Node's built-in `fetch`
- **Database:** MongoDB Atlas + Mongoose
- **Auth:** JWT stored in an httpOnly cookie, passwords hashed with bcrypt
- **Validation:** zod
- **Deploy:** Vercel (client), Render (server)

## Folder structure

```
pwechein/
├── client/src/
│   ├── components/   # reusable UI (MatchCard, StandingsTable, LiveBadge...)
│   ├── pages/        # Home, Match, League, Team, Login, Register, Dashboard, Leaderboard, Predictions
│   ├── api/          # functions that call our backend
│   ├── hooks/        # custom hooks (useFixtures, useStandings...)
│   └── types/        # shared TypeScript types
└── server/src/
    ├── routes/
    ├── controllers/
    ├── services/     # provider.ts (interface), footballData.ts and apiFootball.ts (one per data
    │                 # provider), cache.ts, rateLimiter.ts, circuitBreaker.ts, predictions/, nickname/, account/
    ├── scripts/      # maintenance commands (delete-account)
    ├── models/       # Mongoose models (User, CacheEntry, Prediction)
    ├── middleware/   # auth, error handler
    └── index.ts
```

## Football data providers (VERY IMPORTANT)

`DATA_PROVIDER` in `server/.env` picks the data source: `footballdata` (**default**, football-data.org v4) or `apifootball` (**optional**, API-Football). Restart the server after changing it.

### Rules for both providers

- API keys live ONLY in `server/.env`. Never send them to the client, never log them, never commit `.env`.
- The frontend NEVER calls a data provider's API directly. It only calls our Express backend. (Logo images do load from the provider's image server.)
- The app only uses the `FootballProvider` interface in `server/src/services/provider.ts`. Each adapter maps its provider's data into the shared shapes in `footballTypes.ts`. Only `footballData.ts` calls football-data.org, and only `apiFootball.ts` calls API-Football.
- Every call goes through the MongoDB cache (`cache.ts`, `CacheEntry` model) and a circuit breaker. Keep the stale-data fallback (expired entries are kept 7 more days) and request de-duplication.
- Use **lazy caching** (fetch only when a user requests data and the cache is expired). Do not use cron jobs that run all day, because the free Render server sleeps and it wastes requests.
- Log every real API call with the endpoint name so I can count usage. `/api/status` must not use up quota.
- If a provider cannot deliver something, hide that part of the UI cleanly (`features` in the provider, sent to the client by `/api/health`).
- League and team IDs differ between providers. Followed teams and cache entries are separated by provider.
- Never call a real provider API in tests. Mock it.

### football-data.org (default)

- Base URL: `https://api.football-data.org/v4`, header `X-Auth-Token`. Key: `FOOTBALL_DATA_KEY`.
- **Free tier = 10 requests per minute.** All calls go through the rate limiter. Share requests where possible (one week of matches serves yesterday, today, tomorrow and live, for every time zone).
- Always the current season (no `SEASON` setting).
- Free tier: 12 competitions (ids): Premier League 2021, La Liga 2014, Serie A 2019, Bundesliga 2002, Ligue 1 2015, Champions League 2001, Eredivisie 2003, Primeira Liga 2017, Championship 2016, Brasileirão 2013, World Cup 2000, European Championship 2018.
- Scores are delayed. No match events, lineups, substitutions, cards or statistics. The adapter shows no team season summary, standings form guide or zone colours. Top scorers are shown only if the API returns them.
- 403 and 404 mean "not available" for that item (not an outage). 429 and a rejected key open the circuit breaker.
- Cache time (TTL):
  - Teams: 24 hours
  - Standings, top scorers: 6 hours
  - Match lists: 60 seconds while a match is live, 2 minutes if kick-off has passed but the data still says "not started", otherwise up to 1 hour (never past the next kick-off); 6 hours if all in the future; 7 days if all finished
  - Match page: 7 days once finished, 60 seconds while live, up to 1 hour before kick-off
  - A team's matches: up to 1 hour

### API-Football (optional)

- Base URL: `https://v3.football.api-sports.io`, header `x-apisports-key`. Key: `API_FOOTBALL_KEY`.
- **Free plan = only 100 requests per day.** Never waste requests.
- The free plan only allows certain seasons. Put the season in `.env` as `SEASON` and check `/status` / errors in the response. API-Football returns errors inside `response.errors`, even with HTTP 200 — always check it.
- Cache time (TTL):
  - Leagues, teams, players: 24 hours
  - Standings, top scorers: 6 hours
  - Fixtures: past day 7 days, future day 6 hours, today 1 hour (5 minutes while a match is live)
  - Live matches: 60 seconds, and only while matches are actually live
  - Finished match details (lineups, events, statistics): 7 days (they never change)
- Supported leagues (ids): Premier League 39, La Liga 140, Serie A 135, Bundesliga 78, Ligue 1 61, Champions League 2.

## Score prediction game

- Free, with no money or prizes. Keep it that way, and keep "not for betting" in the Terms.
- The browser only sends a match id and a score. Kick-off time and status come from provider data, and the SERVER's clock decides locking. A prediction saved at or after the final kick-off is voided at scoring.
- Predictions open 7 days before kick-off. Looking up a match for saving must use the shared match lists, never one request per id.
- Points: exact score 3, right result and goal difference 2, right result 1, otherwise 0. Use the 90-minute score; if unavailable after extra time, the score including extra time (flagged and shown in history). Shootout goals NEVER count.
- Scoring is lazy (no cron): at most 2 provider requests per run (1 single-match lookup), one run per 5 minutes. Never one request per prediction. Only `pending` rows may change.
- Store the provider with every prediction.
- Leaderboard: all time and this UTC month (by kick-off), top 50 plus the viewer's own row. Public rows must never contain an email, real name or user id.
- Nicknames: 3-30 code points, unique ignoring case, spaces, `_` and `-`; invisible characters are removed, control characters refused; one change per 7 days. The default is random.
- If these rules change, update the Terms, the leaderboard rules text and the Privacy Policy in all three languages, plus "Last updated".

## Account deletion (legal requirement: keep it working)

- Two options: 30-day recovery (default) or permanent at once (extra confirmation). Both need the password or a fresh Google sign-in.
- Everything about a person must be deleted by `server/src/services/account/deletion.ts`. Add any new collection or field with personal data there, and to the Privacy Policy.
- Permanent deletion must not depend on the server being awake: `users` and `predictions` have TTL indexes on `purgeAt`. No cron jobs. Keep the startup index check and the sweep.
- Scheduling and restoring change both collections in one transaction.
- Every authenticated request checks the database (`sessionVersion`, pending state). A restore cookie is not a login.
- Pending accounts: hidden from the leaderboard, no new predictions, email and nickname stay reserved.
- Atlas backups are off. If they are ever enabled, keep them under 60 days.
- If this behaviour changes, update the Privacy Policy and Terms in all three languages, plus "Last updated".

## Design: "Stadium Night" dark theme

Defined in `client/src/index.css`:

```css
@theme {
  --color-pitch: #10b981; /* main green */
  --color-live: #ef4444; /* LIVE badge, goals only */
  --color-surface: #0f172a; /* cards */
  --color-base: #020617; /* background */
}
```

- Logo text "ပွဲချိန်" with subtitle "Live Football Scores & Stats".
- Fonts: Inter for text, a monospace font for scores, Noto Sans Myanmar for Burmese text.
- Red is used ONLY for live/goal things. LIVE badge uses `animate-pulse`.
- Show team logos from the API.
- Mobile-first and responsive. Add loading skeletons and friendly empty/error states.
- Light/dark toggle in the last phase.

## Coding rules

- TypeScript strict mode. No `any` unless there is no other way (explain why).
- Small, readable components. One component per file.
- Handle loading and error states on every page.
- Do not install extra libraries without telling me why.
- Never delete or overwrite my existing code without asking first.

## How we work

- Work **one phase at a time**. At the end of each phase, STOP and tell me (in Burmese):
  1. What you built
  2. Which files changed
  3. How to run and test it
  4. What I should learn from this phase
- Wait for me to say "next" before starting the next phase.
- Suggest a git commit message at the end of each phase.
- **Never run `git commit` or `git push`** (and never create commits or pushes in any other way). I commit and push myself. At the end of each phase, only give me the suggested commit message.

## Phases

1. **Setup check** — client + server running, proxy `/api` → `localhost:5001`, `/api/health` and `/api/status` working.
2. **API service + MongoDB cache** — `apiFootball.ts`, `CacheEntry` model, request logging.
3. **Home page** — today's fixtures grouped by league, live matches at the top, date picker (yesterday/today/tomorrow).
4. **League page** — standings table + top scorers, league switcher.
5. **Match detail page** — score, events timeline (goals, cards, subs), lineups, statistics bars.
6. **Team page** — team info, recent results, next fixtures.
7. **Auth** — register, login, logout, protected routes.
8. **Favorites + Dashboard** — follow teams, personal dashboard of followed teams' matches.
9. **Polish** — light/dark toggle, SEO title/meta, 404 page, accessibility check.
10. **Deploy** — Vercel + Render + MongoDB Atlas, environment variables, and a great README with screenshots.
