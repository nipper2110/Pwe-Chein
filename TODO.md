# TODO

## Done in Phase 9

- [x] **Rate limiting** (`server/src/middleware/rateLimit.ts`)
  - 300 requests / 15 min per visitor on all `/api` routes.
  - 60 / 15 min on `/api/fixtures` and `/api/leagues/*`.
  - 40 / 15 min shared by `/api/matches/:id`, `/api/teams/:id` and following a team (all can spend a real data-provider request).
  - Friendly `429` message with `Retry-After`; the client shows it and does not retry 4xx errors.
- [x] **Login brute-force protection**
  - Login: 5 failed attempts / 15 min per account + IP, and 20 failed attempts / 15 min per IP. Successful logins are never counted.
  - Register: 5 / hour per IP.
- [x] Light/dark toggle, SEO titles and meta tags, 404 page, accessibility pass (axe-core: 0 violations on all pages in both themes).

## Deploy: Vercel (client) -> rewrite /api/* -> Render (server)

Done in code: `client/vercel.json` (the /api rewrite + single-page-app fallback), `trust proxy` hop count from the
`TRUST_PROXY_HOPS` variable (default 2 in production), same-site `SameSite=Lax` login cookie, CORS off in production,
`no-store` on per-user routes, a per-email login limit, and a temporary `GET /api/_ip` helper.

### Before deploying

- [ ] In `client/vercel.json`, replace `YOUR-RENDER-SERVICE.onrender.com` with your real Render hostname (keep `/api/:path*`).
- [ ] Vercel project: Root Directory `client`, Framework `Vite`, build `npm run build`, output `dist`. One environment variable: `VITE_GOOGLE_CLIENT_ID` (see "Sign in with Google").
- [ ] Render service: Root Directory `server`; start command `npm start`. Build command `npm install --include=dev && npm run build`
      (TypeScript is a dev dependency, and Render sets NODE_ENV=production, which would skip it otherwise).
- [ ] Render environment variables: `NODE_ENV=production`, `MONGODB_URI`, `FOOTBALL_DATA_KEY`, `JWT_SECRET` (a NEW long random value, not your local one),
      `DEBUG_IP_ENDPOINT=true` (temporary, see below), `GOOGLE_CLIENT_ID` (see "Sign in with Google"). Leave `TRUST_PROXY_HOPS` unset for now.
- [ ] MongoDB Atlas > Network Access: allow `0.0.0.0/0` (Render's outgoing IPs change).
- [ ] Render health check path: `/api/health`.

### Sign in with Google (setup)

The code is done. Google sign-in stays **hidden** until you add a client ID (nothing breaks without one).

**1. Google Cloud Console** (https://console.cloud.google.com)
- Create a project, then **APIs & Services > OAuth consent screen** (or "Google Auth Platform"): user type *External*, app name, support email.
  While the app is in *Testing*, only the Google accounts you list as **Test users** can sign in. Press **Publish app** to let anyone in
  (the basic scopes email/profile/openid need no Google review).
- **Credentials > Create credentials > OAuth client ID > Application type: Web application.**
- **Authorized JavaScript origins** (exact origins: no path, no trailing slash, no wildcards):
  - `http://localhost:5173`  (local development)
  - `http://localhost`       (Google asks for this one too when testing on localhost)
  - `https://YOUR-PROJECT.vercel.app`  (your real production Vercel domain; add your own domain too if you have one)
  - **Not** the Render URL: the Google popup runs on the page's origin, which is the Vercel domain.
- **Authorized redirect URIs: leave empty.** (This sign-in sends the token to our server by itself; no redirect is used.)
- Copy the **Client ID** (ends in `.apps.googleusercontent.com`). You do not need the Client secret.
- Preview deployments (`*-git-*.vercel.app`) cannot be added (no wildcards), so the Google button will not work there.
- Changes can take a few minutes (sometimes longer) to take effect.

**2. Environment variables (the same Client ID in both places)**

| Where | Name | Value | Notes |
|---|---|---|---|
| Local `server/.env` | `GOOGLE_CLIENT_ID` | the Client ID | restart the server |
| Local `client/.env.local` | `VITE_GOOGLE_CLIENT_ID` | the Client ID | copy from `client/.env.example`; restart `npm run dev` (Vite reads it at start) |
| **Render** (Environment) | `GOOGLE_CLIENT_ID` | the Client ID | redeploys on save |
| **Vercel** (Settings > Environment Variables, "Production") | `VITE_GOOGLE_CLIENT_ID` | the Client ID | **Vite bakes it in at build time: you must redeploy** after adding or changing it |

**3. After deploying**
- [ ] The Google button shows under the form on `/login` and `/register`. Sign in with a *test user* account: you land on "My teams".
- [ ] MongoDB Atlas > `users`: the new user has a `googleId` and no `passwordHash`.
- [ ] Sign out and sign in with Google again: same account, no duplicate.
- [ ] Log in with that email + any password: you get the "created with Google" message (not "wrong password").
- [ ] Register an email/password account first, sign out, then use Google with the *same* email: it links to that account (the password keeps working).
- [ ] If the button is missing: browser console. "origin is not allowed for the given client ID" = add the origin in Google Cloud Console.
      No console message and no button = `VITE_GOOGLE_CLIENT_ID` was not set when Vercel built (redeploy).
- [ ] Render logs show `[google] token rejected: ...` when a token fails (wrong client ID on the server, or an expired token).
- [ ] Do **not** add a `Cross-Origin-Opener-Policy: same-origin` header on Vercel: it breaks Google's sign-in popup.

**Known limits:** the Google button's own text language is chosen by Google (the site passes the language, but I could not confirm Burmese support
without a real client ID); a Google-only account cannot use the password login until a "set a password" feature exists (not built yet);
an unverified Google email is refused for both linking and creating accounts (on purpose).

### After deploying: what to check (in this order)

1. **The visitor's real IP is what rate limits see.** Open `https://<your-vercel-domain>/api/_ip` in the browser.
   - `ip` must be YOUR public IP (search "what is my IP"). `forwardedFor` shows the chain; `ips` lists the trusted addresses.
   - If `ip` is a Vercel or Render address (not yours): the hop count is too LOW. Set `TRUST_PROXY_HOPS=3` on Render and redeploy.
   - If `ip` is something you typed or does not look like a real visitor: too HIGH. Lower it.
   - Spoof test: `curl -H "X-Forwarded-For: 6.6.6.6" https://<your-vercel-domain>/api/_ip` must STILL show your IP, not 6.6.6.6.
   - Then set `DEBUG_IP_ENDPOINT=false` and redeploy (the route disappears: it should return 404).
2. **Rate limits count each visitor separately.** Request `https://<your-vercel-domain>/api/matches/abc` 41 times: the 41st gives 429.
   Then try once from another network (phone on mobile data): it must NOT be blocked.
3. **The cookie is same-site.** Log in, then DevTools > Application > Cookies. Only the Vercel domain should have `pwechein_token`, with HttpOnly, Secure and SameSite=Lax,
   and no cookie for `onrender.com`. Reload the page: you stay logged in. Log out: the cookie disappears. Try Safari or a private window too.
4. **No caching of personal data.** In DevTools > Network, `/api/auth/me` must show `cache-control: no-store`.
5. **Pages and API are routed correctly.** Open `https://<your-vercel-domain>/league/39` directly (must load the app, not a 404) and
   `https://<your-vercel-domain>/api/health` (must show JSON, not the app).
6. **Cold start.** Render's free server sleeps after about 15 minutes. The first request afterwards can take 30-60 seconds, and Vercel's rewrite may time out
   (you would see the red "try again" box). Just press Try again. A free uptime pinger on `/api/health` every 10 minutes avoids this, if you want.
7. **Server logs on Render** should say `[proxy] trusting 2 proxy hop(s)` and must NOT show `express-rate-limit` ERR_ERL_ warnings.

### Known limits

- Anyone who calls the Render URL **directly** (skipping Vercel) can fake `X-Forwarded-For`, because a Vercel rewrite cannot add a secret header for Render to check.
  Effect: they can dodge the per-visitor limits. Login is still protected by the per-account limit (15 failures per hour, by email, ignoring the IP).
  Stronger fix if it ever matters: put a Vercel Edge Middleware or a Cloudflare worker in front that adds a secret header, and make the server require it.
- The per-account login limit also lets a stranger lock your account for an hour by failing 15 times. Accepted trade-off.

## Prediction game

### Before the first public deploy
- [ ] Deploy client and server together (the new pages need the new API).
- [ ] After the first deploy, check in MongoDB Atlas that `users` has a unique index on `nicknameKey` and `predictions` a unique index on `userId, provider, matchId` (Mongoose creates them at startup).
- [ ] Have a native speaker review the Burmese and Thai game and legal texts (see `TRANSLATION_NOTES.md`).
- [ ] Consider a legal review of the Terms and Privacy Policy now that there is a public leaderboard.

### Check with real match data
- [ ] An extra-time match: does football-data.org's free tier send `score.regularTime` (or `extraTime`)? If not, history shows the "includes extra time" note.
- [ ] A penalty shootout: confirm `score.fullTime` INCLUDES the shootout kicks. The code assumes this (from one docs example); if it is wrong, points can be wrong when `regularTime` is missing.
- [ ] A postponed match: does it keep the same id when it gets a new date?
- [ ] How late do finished results arrive on the free tier?

### Moderation
- **Offensive nickname:** in `users`, remove `nickname`, `nicknameKey` and `nicknameChangedAt`. A random name is created next time it is needed. (This does not stop the person from choosing the same name again; delete the account if that happens.)
- **Cheating:** delete the affected `predictions` documents, or the whole account with the script under "Account deletion".
- A change of points shows on the leaderboard within a minute.

## Account deletion

Users delete their own account on the Account page (30-day recovery, or permanently at once). Nothing needs doing by hand.

### Email requests (someone who cannot log in) and abusive accounts
The request must come from the account's own email address. Act without delay (the Privacy Policy promises at most 90 days).
For someone who cannot log in, use `--now`: they could not use the 30-day recovery anyway. Use the recovery form only if they ask for it and can log in.
In `server/`, with the production `MONGODB_URI` in `.env`. **Without `--yes` it only shows what it would do.**

```bash
npm run delete-account -- person@example.com --now           # dry run: permanent deletion
npm run delete-account -- person@example.com --now --yes     # really delete permanently
npm run delete-account -- person@example.com --yes           # schedule with 30-day recovery instead
```

Never delete documents by hand in Atlas: the script removes the user and their predictions together.
Then reply to confirm, and delete the email thread when you no longer need it.

### Before and after the first deploy
- [ ] Deploy client and server together.
- [ ] Render logs must NOT show `[deletion] WARNING` at startup. In Atlas, `users` and `predictions` must each have a TTL index on `purgeAt`.
- [ ] With a throwaway account: delete with recovery, log in, restore; delete again and "permanently now"; sign up again with the same email.
- [ ] With a Google test account: confirm deletion with the Google button (only tested with a fake script so far).
- [ ] After 30 days (or by moving `purgeAt` of a test account into the past in Atlas): check the user AND their predictions are gone.

### Keeping the 30/90-day promise (check from time to time)
- [x] Atlas **Backups are OFF** (confirmed December 2026), so there are no backup copies. If you ever turn them on, keep them **under 60 days** and update the Privacy Policy.
- [ ] Do not keep manual database exports that contain user data.
- [ ] Check whether Atlas pauses an idle free cluster (automatic deletion would wait until it resumes). Check the cluster still runs if the site is unused for long.
- [ ] Check how long Render and Vercel keep server logs.
- [ ] Have a lawyer confirm the flow against Thailand's PDPA, including whether a default 30-day wait counts as deletion "without delay".
- [ ] Any NEW collection with personal data must be added to `server/src/services/account/deletion.ts`.

## Later

- [ ] Check football-data.org's terms (attribution, allowed use of crests). The docs pages did not state an attribution rule.
- [ ] With a real key, check: the standings `form` order (hidden until known), whether top scorers are included in the free tier, and the score after a penalty shootout.
- [ ] Add a recovery email and turn on 2-Step Verification for pwechein@gmail.com
- [ ] Add pwechein@gmail.com as an Owner in Google Cloud and set it as the OAuth "User support email"

## Ideas for later

- [ ] Rate-limit counters live in server memory (reset on restart or when Render's free instance sleeps). If we ever run more than one instance, use a shared store.
- [ ] Social link previews (WhatsApp, Facebook) do not run JavaScript, so every page shows the generic site preview. Fixing it needs prerendering or server-side rendering.
- [ ] Some team logos (for example Juventus) are white/outlined and look faint on the light theme.
- [ ] The dashboard and match cards could use a "last updated" hint, since cached data can be up to an hour old.
- [x] Desktop now has an "Account" link in the avatar menu.
- [x] Self-service account deletion with 30-day recovery.
- [ ] There is no password reset: someone who forgets their password must email to delete their account.
- [ ] The client bundle is over 500 kB (about 172 kB compressed). Loading the less used pages on demand would shrink it.
