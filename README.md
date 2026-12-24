# SceneMate — Movie and show nights, decided together

SceneMate is a mobile-first, installable PWA that helps two people stop scrolling and start watching. Each partner keeps a private, evolving taste profile; during a movie or show night they swipe independently while a hybrid recommendation engine adapts after every swipe, balances both people's tastes, and reveals one title they are both likely to love. Movies and TV shows (including anime) share the same swiping, rating, watchlist and history features.

It is built with **React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion**, and supports **local demo mode** (zero configuration), **live TMDB data**, and **Supabase cloud accounts + Realtime**.

The target setup is entirely free: **GitHub Pages** for hosting, **Supabase Free** for login and sync, and a **Cloudflare Worker Free** for the TMDB proxy. Vercel is not required.

See [`ROADMAP.md`](ROADMAP.md) for the planned next steps: going online for real, the full TMDB catalog, Letterboxd import, watch links, online play polish and launch work.

---

## Quick start (local demo mode)

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

No keys are needed. Without environment variables SceneMate runs in **local demo mode**:

- A bundled catalog of **437 real films** (metadata from TMDB/IMDb via a Hugging Face mirror, artwork from `image.tmdb.org`) and **every show and anime on TVMaze (92,188 titles)**. The compact source of the full show catalog lives in `src/data/tvmaze-catalog.json`. `npm run dev` and `npm run build` split it at build time into small on-demand shards under `public/tvmaze/` (browse chunks of 300 rows, title-prefix and word-prefix search shards, and a tiny manifest), so one browse page, one search or one show detail fetches only a small part. The generated shard folder is not committed. 502 detailed show picks are bundled for instant swiping and offline use.
- Accounts, profiles, couples, sessions and swipes persist in `localStorage` and sync across tabs of the same browser via `BroadcastChannel`.
- Streaming providers are **representative regional samples**, clearly labelled as such.
- Two seeded demo accounts are ready:

| Partner | Email | Password |
| --- | --- | --- |
| Alex | `demo.alex@scenemate.app` | `scenemate-demo` |
| Sam | `demo.sam@scenemate.app` | `scenemate-demo` |

Click **Explore a demo couple** on the landing page to enter as Alex, or sign in as Sam in a second tab to watch a session sync live. The demo couple starts with a completed taste history, a shared watchlist, joint ratings and a paused movie night (`DEMO23`) you can resume or inspect.

> Local demo mode is for development and single-browser testing. It is not a security boundary and does not sync across separate devices. Use Supabase for real accounts and cross-device sessions.

### Useful scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with the server-side TMDB proxy (if a token is set) |
| `npm run build` | Typecheck and build the production PWA into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript check without emitting |
| `npm test` | Vitest suite (recommendation engine, filters, completion, preferences, mood parser, local backend, Letterboxd import and more) |
| `npm run test:e2e` | Playwright browser tests in local demo mode (starts its own Vite server on port 4399) |
| `npm run evaluation:report` | Compute recommendation quality metrics from consented evaluation logs (input JSON or Supabase service role) |
| `npm run catalog` | Rebuild `src/data/catalog.json` from the public movie metadata mirror |
| `npm run shows` | Rebuild `src/data/shows.json` from the free TVMaze API |
| `npm run icons` | Regenerate the PWA PNG icons with `sharp` |

---

## What is in the app

**Main pages**

- **Landing** — cinematic sign-in/create-account screen with a one-click demo couple and demo partner credentials.
- **Onboarding** — four-step taste setup: search and rate films you love, pick genres, storytelling styles and moods, then refine eras, language, animation, horror tolerance, pacing and more. Can be finished later.
- **Home** — the next scheduled movie night in both partners' time zones, active/paused sessions, a live best-pick hero for the two of you, couple status, shared watchlist and more personalised picks.
- **Movie Night Setup** — choose Movies or Shows; choose two-device, same-device or solo mode; a host without a connected partner can create a two-device room to invite them; optionally pick a local date and time to schedule the night; set runtime, services (region-aware), preferred/excluded genres, release years, language, content comfort, rewatches, Surprise Me mode, a natural-language mood note, and optional per-session engine weights.
- **Movie Night Lobby** — private room code and shareable link, scheduled date and time in both partners' time zones, clear partner online/offline and ready/not-ready badges, last seen time, waiting-for-partner messages, mood notes, host preference editing, and session start. A signed-out partner can sign in or create an account from the link, connect to the host and enter the room. Ready state survives a refresh.
- **Swipe** — full-screen Tinder-style deck with real poster artwork, metadata, synopsis, rating, provider chips, trailer, partner online/offline state, and touch/mouse/keyboard/button actions: pass, maybe, like, super like, watched, never, save, undo. Optional rejection reasons with session-only vs permanent scope. Partner decisions stay private during the session. The same-device turn survives a refresh.
- **Movie Reveal** — cinematic curtain intro, large backdrop and poster, metadata, trailer, providers, partner online/offline and confirmation status, reasoning, shared interests, individual fit scores, confidence breakdown, two alternatives, shortlist, "Let's watch it" confirmation, alternatives, continue swiping, save and mark watched, plus post-movie rating. Confirmations survive a refresh.
- **Discover** — Movies / Shows toggle; in demo show mode, search and browse every show and anime on TVMaze with genre filters and "Load more"; in live mode, full TMDB film and TV search, personalised "For you" row, genre browsing, trending/top-rated rows and upcoming releases / on-the-air shows; plus a functional Surprise Me wildcard.
- **Movie Details** — hero backdrop, poster, tagline, synopsis, cast/crew (creators and seasons for shows), keywords, regional providers, trailer, content-based "More like this" for the same kind, predicted fit for each partner, rating and watchlist/favorite/dislike/watched actions.
- **Watchlist** — personal and shared lists, add/remove, move between lists, quick indicator for loved films.
- **History** — shared watched history with inline ratings for both partners, movie nights (past and in progress), all personal ratings with partner comparison, personal watched films, and aggregate stats.
- **Couple Profile** — taste compatibility breakdown by category (genres, storytelling, ratings, people, eras/languages), shared interests, differences, bridge recommendations, both-loved hits, one-loved disagreements, shared watchlist and night statistics. Invite/join flow for connecting accounts.
- **Personal Profile** — editable display name, region and full taste profile, favorite films, ratings distribution, disliked films, stats, and sign out.

**Supporting behaviour**

- Shared presence heartbeat (45-second online window, 12-second heartbeat, focus/visibility refresh) used by the lobby, Swipe and Reveal so partners see online/offline state without manual refreshes.
- Shared watchlist and ratings update in real time: Supabase Realtime sends profile and couple row changes, and the app refreshes the partner's watchlist, ratings and shared history without a manual reload.
- Optional notifications: turn them on in Profile to get a notification when a partner connects with your invite, invites you to or joins a room, starts a night, or confirms a film. Browser notifications work while SceneMate is open. With cloud accounts, Web Push also delivers notifications through the service worker when SceneMate is closed or in the background. The switch asks for browser permission and saves a push subscription for the signed-in user.
- Privacy and data controls: Profile exports your account data, explains what is stored in this browser and in the cloud, clears local browser data, and deletes your cloud account.
- Evaluation logs: Profile has an off-by-default "Share anonymous session logs" switch. When both partners opt in, finished nights keep an anonymous snapshot (no names, emails, room code or user IDs) for measuring top-pick like rate, both-like rate, mutual-match rate, undo rate, time to pick and fairness penalty. Turn it off to remove logs from your sessions.
- Legal and trust pages: public Terms of use, Privacy policy, Cookies and storage notice, TMDB attribution and Contact pages, with links in the landing footer, signed-in app footer and Profile Privacy & data dialog.
- Accessibility: a skip link jumps to main content, page changes move focus to main content, dialogs trap focus and return it to the trigger, star ratings support arrow keys plus Home and End, controls have labels and visible focus rings, text and form borders meet contrast targets, and reduced motion is respected.
- Offline state: a clear banner appears when the browser goes offline. Cached pages stay usable, background refreshes wait for a connection, and the last loaded cloud data is saved so cached pages can render after an offline reload. Solo and two-device cloud swipes made offline are queued locally and synced in order after reconnect; each queued swipe is checked against the fresh room first, and stale or unsafe swipes are dropped. Same-device swipes and swipes made for a partner need a connection and are not queued.
- Optimistic preference updates with persistence and undo.
- Post-movie ratings update the long-term taste model, disliked list / favorites, and couple "successful picks", which feeds future rankings.
- Trailer modal (embedded YouTube when a live TMDB trailer key exists; otherwise opens a YouTube search for the title — demo seed titles have no trailer keys).
- Loading states, error banners with retry, empty states, toasts, keyboard shortcuts, and 404 handling.
- PWA manifest, PNG icons, service worker precache of app pages and the seed catalog for offline reloads, and TMDB image caching.

---

## Recommendation engine

The engine lives in `src/lib/recommendation.ts` and works with **no paid AI API**.

**Four models**

1. **User A long-term model** (`buildUserModel`) — feature affinity from ratings (strongest), favorites, explicit likes/dislikes, embedding-adjacent swipe history, and stated preferences (genres, themes, emotions, pacing, length, decades, languages, animation/anime affinity, horror tolerance, experimental appetite, indie/mainstream affinity, favorite people). Also builds positive/negative embedding centroids and a cold-start confidence value.
2. **User B long-term model** — same builder, separate profile.
3. **Couple model** (`buildCoupleModel`) — shared ratings, joint watched history, both-loved successes, plus explicit consensus features from the individual models so bridging films are rewarded.
4. **Session model** (`buildSessionModel`) — tonight's swipes with recency weighting, session like rate, explicit both-liked film detection, passed-by-both detection and a session-only affinity vector + centroids.

**Features and embeddings** (`src/lib/features.ts`)

Movies are represented as sparse, interpretable features (genres, themes such as psychological/nonlinear/twist/ambiguous/slow burn/relationships/existential/dark/comfort/surreal/worldbuilding/character-driven, tone signals, pacing, runtime bucket, era, language, animation/anime, indie/mainstream style, people) plus a deterministic signed feature-hashing embedding over metadata, keywords, overview, themes and people. Similarity uses cosine similarity; no network or model download is needed.

**Scoring**

```
score =  session * W.session
       + userA   * W.userA
       + userB   * W.userB
       + couple  * W.couple
       + mood    * W.mood
       + discovery * W.discovery
       - fairnessPenalty
       + consensusBoost
```

Default weights (sum to 1, adjustable per session in Night Setup):

| Component | Default |
| --- | --- |
| Tonight's swipes | 30% |
| User A's long-term preferences | 20% |
| User B's long-term preferences | 20% |
| Shared history | 15% |
| Tonight's mood | 10% |
| Discovery & variety | 5% |

Solo mode zeroes the partner and couple terms and redistributes weights (session 30%, user 38%, mood 18%, discovery 14%).

**Behavioural guarantees**

- **Hard filters** (`passesHardFilters`): runtime, release years, excluded genres, language, content comfort (`no_horror`, `family`), region-aware streaming services, rewatch settings and context (watched films), plus permanent never/disliked films from either partner. Excluded films never enter the ranked queue.
- **Negative learning**: pass/never swipes remove affinity and apply reason-specific penalties (too long, wrong mood, genre, too slow, too scary, premise, already seen); low ratings/dislikes teach both the user model and the hard exclusion set.
- **Fairness**: a penalty grows when either partner's predicted fit falls below 0.48 and adds more when a film is explicitly disliked by either person, so one person's enthusiasm cannot hide the other's dislike. Explicit consensus (both liked/super-liked the same film tonight) gets a small boost.
- **Diversity**: an MMR-style pass blends relevance with embedding similarity and genre/director diversity so the queue does not collapse into one genre or franchise.
- **Cold start**: quality priors (TMDB rating with a Bayesian-style weight) and popularity matter more when profile evidence is thin; confidence scales with profile depth and swipes.
- **Mood parsing** (`src/lib/moodParser.ts`): natural-language notes like *"We want something emotional and confusing with a good plot twist, but nothing longer than two hours"* become mood tags/features, a runtime cap and optional genre exclusions for that session only.
- **Explanations**: every top candidate exposes shared features, a "bridge" sentence when tastes differ, individual fit components and reasons; nothing is a black box.

**Intelligent completion** (`evaluateCompletion`, `confidenceFromRanking`)

- Swipe target: about **10–25 per person** (solo: 8–15). Early finish is always available and can be cancelled.
- Confidence is computed from six+ meaningful signals: profile depth, session evidence, mutual fit of the top pick, fairness of individual fits, margin over the runner-up, swipe consistency/like rate, candidate pool size and explicit mutual matches. A low-like-rate session is damped so a room of passes cannot be called a strong pick.
- Finishes automatically when both partners reach the minimum (or an explicit mutual like fast-track) **and** confidence is strong; asks for a human choice at the cap or when no clear winner exists; reports when filters leave no eligible films and offers to relax a filter, keep swiping, or choose from the shortlist.
- No random or fabricated confidence percentages are shown during swiping, so the number cannot sway decisions.

**Post-movie feedback loop**

Ratings of 4–5 add favorites/train positive taste; ratings of 1–2 add disliked films and exclude them; ratings update the user's model and, for joint watches, both partners' ratings and the couple's successful-recommendations list. Undo reverts both the session swipe and its taste effect.

---

## Movie data: demo vs live TMDB

SceneMate detects the movie source at startup by calling `/api/tmdb/configuration`.

- **Demo mode** (no proxy): bundled catalog of 437 films and every show and anime on TVMaze (92,188 titles), instant search and browsing with "Load more" pages, sample regional providers, no live trailer keys or upcoming releases. Show summaries, cast and details load from TVMaze when you open a show.
- **Live TMDB mode** (token set server-side): real movie and TV search, popular/top-rated/now-playing/on-the-air/trending/upcoming lists, full details for films and shows (runtime or episode length, seasons, cast, crew, keywords, trailer keys, content ratings) and **real region-aware watch providers** (JustWatch data via TMDB). Live results are cached in `localStorage`; movie details discovered in live mode are resolved by ID for watchlist/history views and remembered in memory. Live mode needs network access; errors fall back to clear error states rather than crashing. If TMDB is down or returns 429/5xx, the app shows a friendly message, pauses new calls for a short cooldown, and uses stale browser cache (up to 7 days past freshness) for movie details, lists, search and providers when available.

The TMDB read access token is **never sent to the browser**. Requests go through an allowlisted proxy:

- **Local development:** `vite.config.ts` dev proxy for `/api/tmdb/*`.
- **Free production target:** a **Cloudflare Worker Free** with the same allowlist. Store `TMDB_READ_ACCESS_TOKEN` as a Worker secret, enable CORS for the GitHub Pages origin, and set `VITE_TMDB_PROXY_URL` to the Worker URL at build time. The app reads `VITE_TMDB_PROXY_URL`; when it is empty, it calls the local `/api/tmdb` proxy.
- `api/tmdb/[...path].js` holds the same proxy logic from an earlier setup. It is not required for the free path, and `vercel.json` is a legacy optional file.

The proxy path list covers only: configuration, movie and TV genre lists, popular, top rated, upcoming, now playing, on the air, trending week, discover, search, movie and TV details, per-title watch providers and the region provider list.

### Enabling live TMDB locally

1. Create a TMDB API read access token at <https://www.themoviedb.org/settings/api>. The TMDB API is free for non-commercial use.
2. Copy `.env.example` to `.env.local` and set `TMDB_READ_ACCESS_TOKEN=...`.
3. Restart `npm run dev`. The sidebar badge should switch from "Demo catalog" to "Live TMDB".

For the deployed site, put the token in the Cloudflare Worker secret instead. Never put it in a `VITE_` variable or in the repository. `VITE_TMDB_PROXY_URL` holds only the Worker address, not the token. See **Deploying free** below.

Rebuild the demo catalog with `npm run catalog` (it fetches from the public Hugging Face dataset mirror and writes `src/data/catalog.json`). The catalog script first requests curated well-known titles, then popular, top-rated, international and per-decade titles, normalises metadata and assigns representative regional provider samples.

**Attribution:** this product uses the TMDB API but is not endorsed or certified by TMDB. Movie metadata and artwork belong to TMDB; watch provider data belongs to TMDB/JustWatch when live.

---

## Cloud accounts & real-time sessions (Supabase)

Demo mode works on one browser. For real separate-device accounts, shared couples and live synchronized swiping, use the **Supabase Free plan**. It costs $0 and needs no credit card.

**Pause risk:** Supabase Free pauses a project after about 7 days with little database activity. You get a warning email first, and you can restore the project from the dashboard. A dashboard visit or a few requests each day is usually enough to keep it awake. Free projects have no automatic backups.

### 1. Create a Supabase project on the Free plan

Create a project at <https://supabase.com>, then open **Project Settings → API** for:

- Project URL → `VITE_SUPABASE_URL`
- `anon` public key → `VITE_SUPABASE_ANON_KEY`

Add both to `.env.local` for local work, and as build variables in GitHub Actions for the live site. Never use the `service_role` key in this frontend.

### 2. Run the database schema

Open **SQL Editor** in Supabase and run [`supabase/schema.sql`](supabase/schema.sql). It is idempotent and creates:

- `profiles`, `couples`, `couple_invites`, `sessions` and `push_subscriptions` tables and indexes.
- Auto-profile creation trigger on `auth.users`.
- **Row-level security**:
  - profiles: readable by self and connected partner only; editable by self.
  - couples: readable/updatable only by the two members; creation only as an own pending couple.
  - invites: managed only by the inviter; redemption happens through a security-definer RPC.
  - sessions: readable/insertable/updatable only by members listed in `member_ids`; no client deletes.
- Security-definer RPCs:
  - `join_couple_with_code(p_code)` — atomic invite redemption, removes the joiner's unused pending couple, marks the invite used, rejects own/used/expired codes.
  - `session_add_swipe(p_session_id, p_swipe)` — atomic swipe upsert (replaces the same user+movie), validates membership and decision, prevents cross-user writes **except** in `same_device` rooms where a member may record for the other member.
  - `session_remove_swipe(p_session_id, p_user_id, p_movie_id)` — undo with the same membership rules.
  - `session_sync_partner_taste(p_session_id, p_user_id, p_taste)` — same-device nights only: saves the taste change for the partner whose turn it was, so each partner's own long-term profile still learns from their swipes.
  - `delete_my_account()` — deletes the signed-in user's sessions, shared couple row and auth account. Related profiles, invites and push subscriptions cascade through foreign keys. The partner keeps their own account, but shared list and history data is deleted.
  - `save_push_subscription(p_endpoint, p_p256dh, p_auth)` — saves this browser's Web Push subscription for the signed-in user. One browser endpoint belongs to the user who last enabled notifications on it.
- Realtime publication for `sessions` and full replica identity.

If the realtime block does not run on your project, enable the `sessions` table under **Database → Publications → supabase_realtime**.

### Optional background Web Push notifications

The repo includes the sender Edge Function at `supabase/functions/send-push/index.ts` and the service worker push handler at `public/push-sw.js`. The deployed project already has the `send-push` function and its secrets.

To set up another project:

1. Run `supabase/schema.sql`. It creates `push_subscriptions`, its row-level security and `save_push_subscription`, and grants the service role read access to `profiles`, `couples` and `sessions` plus select/delete on `push_subscriptions`.
2. Generate VAPID keys once, for example with `npx web-push generate-vapid-keys --json`.
3. Deploy the function with the Supabase CLI (`supabase functions deploy send-push`) or the Management API. Set function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. The function uses the service role only on the server to validate each action and read the partner's subscriptions. If your project's default service-role variable does not work inside Edge Functions, also set `PUSH_SERVICE_ROLE_KEY` to the project's legacy `service_role` key.
4. Set the public key in the app build as `VITE_VAPID_PUBLIC_KEY`. The repo includes the public key for the deployed SceneMate function as the default, so this is only needed when you use new keys.

When a user turns notifications on in Profile, the app asks for browser permission, subscribes through the browser Push API and saves the subscription in `push_subscriptions`. The app calls `send-push` when a user connects with an invite, creates a room for a connected partner, joins a room, starts a night or confirms a film. The function builds the message, checks that the caller is a member of the couple or room, and sends a VAPID-signed push to the other member's subscriptions. `public/push-sw.js` shows the notification and opens the right room when clicked. Demo mode keeps browser-only notifications because it has no server.

### 3. Auth settings

Under **Authentication → Providers**, keep Email enabled. For local development, either disable "Confirm email" or add `http://127.0.0.1:5173/**` to **Authentication → URL Configuration → Redirect URLs**. For the deployed site, add your GitHub Pages URL (for example `https://<user>.github.io/<repo>/**`) and the reset page (`https://<user>.github.io/<repo>/reset-password`) as Redirect URLs, and set the Pages URL as the Site URL. With email confirmation on, the landing page tells the user to confirm and sign in.

Cloud accounts include password reset (email link to `/reset-password`), change password, change email, sign out of all devices, and account deletion. In local demo mode these options are hidden or explained as cloud-only, because there is no email service or account server.

### 4. Restart the app

Set the two `VITE_` values, restart `npm run dev`, and sign out of any local demo session. The app now uses Supabase for auth, profiles, couples, sessions and realtime subscriptions (`postgres_changes` on the user's session row). Polling/refresh on focus acts as a safety net.

**How same-device and separate-device modes work**

- **Two devices**: both partners open the room (same account on two devices, or the partner opens the room link/code after connecting); each swipes privately on their own device. Partner swipe decisions are never sent to the other client's deck logic until the reveal.
- **Same device**: one phone is passed back and forth. The header shows whose turn it is and a "Pass device to …" button switches turns. Each person swipes their own stack; swipes are attributed to the acting partner in the session state and also update that partner's own long-term taste. Undo removes only the current person's last swipe and reverts their taste change. At the reveal, the phone is passed once more: the first partner confirms, then the second partner confirms on their turn, and the night becomes official only after both confirmations. This is why the swipe, undo and taste RPCs allow a member to act for the other member only in `same_device` rooms.
- **Solo**: one member; partner/couple weights are dropped.
- **Pause/reconnect**: leaving the swipe deck keeps the room and swipes in the session list; reopening it restores state. Realtime resubscribes on mount; the client also refreshes on focus.

**Security notes**

- This is a frontend-only app with Supabase anon key + RLS; no custom backend is required.
- The TMDB read token stays a Cloudflare Worker secret in production. The Supabase `service_role` key is never sent to the browser; it is used only inside the `send-push` Edge Function to validate events and read subscriptions. Only `VITE_SUPABASE_URL`, the Supabase anon key, the public VAPID key and the Worker URL are visible to the browser.
- The local demo backend stores password-like hashes in `localStorage` only for convenience and is not secure for real use. Use **Clear browser data** in Profile to erase demo accounts and data.
- A connected partner can read your profile and taste data and shared couple/movie-night data because couple features need them. Other signed-in users cannot read your rows.

---

## Privacy and data controls

### In this browser
SceneMate keeps these items in browser storage:

- **Cloud sign-in session and account ID.** Supabase stores the session token in browser storage so you stay signed in. It is removed when you sign out or delete the account.
- **Offline copy.** Your profile, partner name, couple and recent movie nights are cached for offline pages (`scenemate.offline.v1.<user id>`). This is removed on sign-out, delete or **Clear browser data**.
- **Pending offline swipes.** Swipes made offline wait in `scenemate.offline.swipes.v1.<user id>` until sync. They are included in the export and cleared on sign-out, delete or **Clear browser data**.
- **Notification choice and push setup.** The on/off choice is in `scenemate.notify.v1.<user id>`. The browser holds the push subscription for this device; the endpoint and encryption keys are saved in the cloud while notifications are on. They are removed when notifications are turned off, on sign-out, on delete or on **Clear browser data**.
- **Streaming-service choices.** Selected services are saved per user and region (`scenemate.myservices.v1.<user id>.<region>`).
- **Letterboxd import undo snapshot.** The previous taste state is kept for 24 hours (`scenemate.letterboxd.undo.v1.<user id>`) and cleared on sign-out, delete or **Clear browser data**.
- **Movie caches and service worker assets.** Public movie details and images are cached for a short time so pages work offline. App shell and page files are precached by the service worker. These contain no personal taste or account data.
- **Tab-only state.** Same-device turn, reveal intro, and an invite redirect live in `sessionStorage` until the tab closes.
- **Local demo mode.** Demo accounts (with password hashes), demo couple data and movie nights stay in `localStorage` on this browser only. Nothing is sent to Supabase.

### In your cloud account
When Supabase is configured, the cloud stores these items:

- **Supabase Auth:** account email, sign-in details and password handling. SceneMate never stores your password.
- **Profile:** display name, email, region, time zone, taste profile, ratings, favorites, dislikes, watchlist and watched films.
- **Couple row:** shared watchlist, joint watched history, successful picks and member IDs.
- **Movie nights:** filters, mood notes, swipes, results, confirmations and schedule times.
- **Invite codes:** short-lived codes that expire and are marked used after connection.
- **Push subscriptions:** device endpoint, browser encryption keys and timestamps for devices where notifications are on. The `send-push` function uses these only to deliver the notifications you enabled.

Your connected partner can read your profile and taste data and shared couple data. Other signed-in users cannot. The `send-push` Edge Function uses the service role only on the server to validate notifications and read subscriptions.

### Export, clear and delete
- **Export my data** in Profile downloads a JSON file (format version 2) with your account, profile and taste data, partner name/ID, couple data, movie nights, push notification devices, notification preference and pending offline swipes. Partner taste data is not included.
- **Clear browser data** in the Privacy & data dialog removes local personal data on this device. For cloud accounts it clears offline copies, pending offline swipes, notification setup and its cloud push row, streaming-service choices, the Letterboxd undo snapshot, local error reports and movie caches. Your cloud account stays. For local demo mode it erases all demo accounts and data and signs you out.

### Evaluation report

Evaluation logs stay off until both members of a room (or the solo member) turn on **Share anonymous session logs** in Profile. The app saves a snapshot when a night reaches a pick and updates it on confirmation; reopening the deck clears it. Turning the switch off removes evaluation logs from that user's sessions. `src/lib/evaluation.ts` builds the logs and computes the report, and `scripts/evaluation-report.mjs` is the command-line reader:

```bash
# From a downloaded Profile > Export my data JSON (demo or cloud)
npm run evaluation:report -- --input scenemate-data-2026-12-23.json

# From Supabase with the service role key (consented logs only)
SUPABASE_URL=https://your-project.supabase.co SUPABASE_SERVICE_ROLE_KEY=... npm run evaluation:report

# Also write a JSON snapshot or print JSON
npm run evaluation:report -- --input export.json --out snapshot.json --json
```

The report measures top-pick like rate (chosen engine top pick rated 4+ by at least one partner), both-like rate (picked film rated 4+ by both partners), mutual-match rate (two-person nights with a shared like/super like), undo rate (undos / final swipes + undos), median and mean time to pick, average fairness penalty, and a strong-pick vs close-call breakdown. The live SceneMate Supabase project has the evaluation columns and updated `session_remove_swipe` RPC from `supabase/schema.sql`; new projects should run that schema first. A live check with two temporary accounts verified the report against a real consented session, then deleted the test data.
- **Sign out** removes personal local data for that user, including offline copies, pending swipes, notification setup, service choices, the Letterboxd undo snapshot and local error reports.
- **Error reports:** in cloud mode the app may send a short sanitized error report (source, message, route shape, stack and a few status fields; no email, tokens or passwords) to the Cloudflare Worker log. Demo mode keeps reports only in this browser (newest 20). Error reports never include partner or taste data.
- **Delete account** in Account & security permanently removes your Supabase Auth account, profile and taste data, sessions, invite codes, shared couple row and push subscriptions. Your partner keeps their own account, but shared lists and history are deleted. The browser clears local data for that user too.

Live check with two temporary cloud accounts: the export query returned the user's push device fields, deleting one account removed its auth user, profile, couple, session, invite and push row while the partner account remained and could sign in, and deleting the partner removed the remaining rows. The temporary users were deleted.

### Legal and trust pages

Public pages at `/terms`, `/privacy`, `/storage`, `/tmdb-attribution` and `/contact` work signed in or signed out. They share a `TrustLayout` header and navigation and link from the landing footer, the signed-in app footer and the Profile Privacy & data dialog. The privacy policy and storage notice list the browser keys, cloud data, error reports and third-party providers that the app actually uses. The contact page uses the public GitHub issue tracker and security page until a monitored contact email is set up. The TMDB page carries the required API attribution sentence.

---

## Deploying free: GitHub Pages + Supabase Free + Cloudflare Worker

This is the required deployment path. You do not need Vercel, a paid plan or a credit card. Vercel files in the repo (`vercel.json` and `api/tmdb/[...path].js`) are leftovers from an earlier option and are not used here.

**How GitHub Pages is supported:** the app reads `VITE_TMDB_PROXY_URL` for the Worker proxy and `VITE_BASE_PATH` for the repo path. On build it emits `404.html`, and `index.html` restores the route before the app starts. Refreshes and shared links such as `/night/<id>/lobby` and `/movie/<id>` therefore work on GitHub Pages without server rewrites. Without environment variables, the deployed app still runs in local demo mode.

1. **Set up Supabase Free.** Create the project, run `supabase/schema.sql`, and add your GitHub Pages URL to Supabase Auth redirect URLs and the Site URL. See the Supabase section above.
2. **Deploy the free Cloudflare Worker for TMDB.** The Worker source is in `worker/tmdb-proxy.js` with `worker/wrangler.toml`. It uses the same allowlist as the dev proxy, adds CORS headers, checks per-IP rate limits, logs sanitized client errors at `POST /client-errors`, and caches TMDB responses at the edge with a 7-day stale fallback. From the `worker` folder, run `npx wrangler deploy`, set the token with `npx wrangler secret put TMDB_READ_ACCESS_TOKEN`, and set `ALLOWED_ORIGIN` in `wrangler.toml` to your GitHub Pages URL (or `*` while testing). Set `RATE_LIMIT_PER_MINUTE` and `ERROR_REPORT_LIMIT_PER_MINUTE` if you want different limits; the defaults are 60 TMDB requests and 10 error reports per IP per minute. Copy the Worker URL for the next step and add it to the config only as `VITE_TMDB_PROXY_URL`, never the token.
3. **Push the repo to GitHub as a public repository.** Free GitHub Pages needs a public repo.
4. **Publish with GitHub Actions.** The workflow is already in `.github/workflows/deploy.yml`. It installs packages, runs `npm run build` and publishes `dist/` to GitHub Pages. Add repository variables under **Settings → Secrets and variables → Actions → Variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_TMDB_PROXY_URL` (the Worker URL). `VITE_BASE_PATH` is detected from the repo name, or set it to `/<repo-name>/` for a project site and `/` for a user site (`<user>.github.io`) or custom domain. Enable Pages with GitHub Actions as the source.
5. **Open the site.** Visit `https://<user>.github.io/<repo>/`. Sign in with a real account, connect a partner, and test a two-device night. Check that a refresh on a page such as `#`-free `/repo/discover` or a shared room link opens correctly.

**Free-tier limits to respect**

- **Supabase Free:** 2 active projects, 500 MB database, 50,000 monthly users, 5 GB traffic, 200 live connections. Projects pause after about 7 days of low activity. No automatic backups.
- **Cloudflare Worker Free:** limited requests per day. Cache TMDB responses to stay inside the limit.

**Error reporting and limits**

- In cloud mode the app sends sanitized error reports to the Worker endpoint `POST /client-errors`. Reports strip emails, tokens, passwords, query strings and route IDs, and go to Worker logs. Demo mode never sends reports off the device; it keeps the newest 20 in `localStorage` under `scenemate.errors.v1`. Sign-out, Clear browser data and account deletion remove them.
- The Worker returns `429` with `Retry-After` when an IP passes 60 TMDB requests or 10 error reports in a minute. These limits are per Worker isolate, so add a Cloudflare rate-limiting rule if you need a strict global limit.
- When TMDB fails or times out, the Worker returns a clear `503`/`504` JSON error with `Retry-After` and serves a stale edge copy up to 7 days old when one exists. The app handles network errors, timeouts, `429` and `5xx` with friendly messages, a short cooldown and stale browser cache fallback instead of crashing.
- **GitHub Pages:** public repo, static files only, 1 GB site size, soft limit of 100 GB traffic per month. Keep secrets out of the site files.
- **TMDB:** free API token for non-commercial use. Check the TMDB terms if the app becomes commercial.

---

## Testing

```bash
npm test
npm run test:e2e
```

Install the Playwright Chromium browser once before the first browser test run: `npx playwright install chromium`.

The Playwright suite (`tests/e2e`) runs against local demo mode. The config starts its own Vite server on `http://127.0.0.1:4399` with empty Supabase variables, so it does not touch `.env.local` or cloud accounts. It has thirty-two browser tests:

- **Sign-up:** create an account, step through all four onboarding steps, finish the profile and check the saved name and email on Profile.
- **Join a couple:** create an invite code on one page, sign out in a second page of the same browser context, create a second account, enter the code and check both pages show the connected couple.
- **Room invite link:** open a copied lobby link while signed out, sign in as the invited partner and return directly to the room lobby.
- **New user room invite:** create a two-device room without a partner, open its link signed out, sign up, finish onboarding later, join automatically as the host's partner and reach the lobby; the host then sees the new partner online.
- **Partner invite link:** create a partner invite link, open it signed out, sign up as a new user, finish onboarding later, return to the couple form with the code prefilled and connect.
- **Same-device night:** choose Same device, start from the lobby, swipe as Alex, pass the device to Sam, refresh and check Sam keeps the turn, swipe, let SceneMate decide, skip the reveal curtain and complete both confirmations.
- **Two-device night:** sign in as Alex on one page and Sam on a second page, start a two-device room, check Sam shows offline/not ready and Alex shows online/ready, mark ready, swipe on both pages, reveal and confirm from both sides with live sync. Also refreshes Alex in the lobby, Swipe and Reveal and checks ready state, saved swipe, confirmation and partner presence remain.
- **Optional browser notifications:** turn on browser notifications in Profile with a stub notification API, then start a two-device night and confirm a film. Check the partner page gets night-start and confirmation notifications without a reload.
- **Realtime shared watchlist and ratings:** with Alex and Sam open on two pages, Alex saves a shared watchlist film and changes a rating; Sam sees the shared film appear and the partner rating update without a reload.
- **Scheduled night:** create a two-device room with a future date and time, check both partner time zones in the lobby, then open Home and check the next scheduled night card with both time zones.
- **Scheduled early start:** open a scheduled room on two pages, mark ready, check both stay in the lobby after the scheduled start is blocked, then check only the host sees Start early and both pages move to Swipe after the host clicks it.
- **Room cleanup:** host deletes an unfinished room from the lobby after confirming, and Home no longer shows it as active.
- **Offline state:** go offline, check the clear offline banner, open a cached page offline, then go back online and check the banner clears.
- **Letterboxd import:** upload a generated ZIP with ratings, watched films and watchlist entries on Profile, check the preview count, apply it, close the modal, and check the imported rating count and watchlist film.
- **Watchlist and rating:** add a film to the watchlist from its details page, see it on the Watchlist page, rate it 4 stars on its details page, and check the rating count and average on Profile.
- **Show night:** pick Shows, swipe a solo show deck, reveal and confirm a show, open a show from Discover, rate it, and check the rating count on Profile. Show nights in demo mode build a 300-show candidate pool from the full TVMaze catalog after applying the night filters, with extra discovery picks. A show's details page links to setup with that show pinned in the pool.
- **Privacy and data:** export account data and check the JSON fields, open the Privacy & data dialog, read the browser and demo storage notes, clear browser data, and check the app signs out and removes local demo data.
- **Accessibility:** tab to the skip link and jump to main content, change a star rating with arrow keys, Home and End, keep keyboard focus inside the Privacy dialog with Tab and Shift+Tab, and close it with Escape to return focus to the button that opened it.
- **Legal and trust:** open all five legal pages signed out, use the legal navigation, check the TMDB attribution sentence and GitHub contact link, then open pages from the landing footer, signed-in app footer and Profile Privacy dialog.
- **Error reporting:** in demo mode, dispatch a browser error and check that the local report is sanitized (no email or password), has a clean route, and stays on the device.
- **TMDB downtime:** stub the proxy as live, make a movie-detail call return `503`, and check the clear message and the recorded `movie-service` error report.

The Vitest suite covers the recommendation engine, filters, completion, preferences, mood parser, presence helpers, offline snapshot and swipe queue helpers, auth redirect helpers, schedule helpers, room cleanup helpers, Letterboxd parsing and matching, local backend, movie service downtime handling, error reporting, backend helpers, data export and the Cloudflare Worker proxy:

- **`src/lib/recommendation.test.ts`** — weight defaults/overrides/solo normalisation; hard filters; disliked-film exclusion; ranking bounds and explanations; session-model adaptation; fairness; cold start; diversity; completion and empty-eligible handling.
- **`src/lib/preferences.test.ts`** — swipe-to-taste side effects, undo restoration, rating-to-dislike/favorite mapping, immutability and list toggles.
- **`src/lib/moodParser.test.ts`** — natural-language runtime limits, tags, exclusions and feature mapping.
- **`src/lib/presence.test.ts`** — online/offline threshold, unseen partners and last-seen labels.
- **`src/lib/authRedirect.test.ts`** — safe in-app redirect paths and invite destination labels.
- **`src/lib/schedule.test.ts`** — date/time formatting in two time zones, safe time-zone fallback and next scheduled lobby selection.
- **`src/lib/roomCleanup.test.ts`** — 7-day expiry for old lobbies and unfinished nights, keeping confirmed history and future scheduled lobbies, and host-only delete rules.
- **`src/lib/offline.test.ts`** — browser online flag, saving and reading the last cloud data snapshot for offline pages, and rejecting broken snapshots.
- **`src/lib/offlineQueue.test.ts`** — safe offline swipe rules (own solo/two-device cloud swipes only), queue dedupe/remove/clear per user, ordered reconnect sync with taste update, dropping stale rooms, and keeping the queue on network failure.
- **`src/context/AppContext.offline.test.tsx`** — cloud app provider queues an own swipe while offline, keeps the session and taste updated, then flushes it with taste and clears the queue on reconnect.
- **`src/lib/supabaseBackend.realtime.test.ts`** — cloud user subscription listens to the signed-in profile, partner profile, couple row and session changes, skips duplicate partner IDs, and removes the channel on cleanup.
- **`src/lib/notificationEvents.test.ts`** — event detection for partner invites, room invites and joins, night starts and confirmations, including ignoring own actions and the first baseline refresh.
- **`src/lib/notifications.test.ts`** — per-user notification opt-in, browser permission request, showing only enabled and allowed notifications, and blocked permission handling.
- **`src/lib/push.test.ts`** — Web Push support checks, subscribing with the VAPID key, saving the subscription for cloud users, reusing an existing subscription, skipping cloud storage in demo mode, and removing the browser and cloud subscription on disable.
- **`src/lib/privacy.test.ts`** — clearing only one user's local data, clearing all SceneMate local data without touching other keys or auth storage, clearing local error reports, and clearing only cached movie entries.
- **`src/lib/errorReporting.test.ts`** — redaction of emails, bearer tokens, JWTs and secret fields, route ID normalization, the 20-report local buffer, dedupe, remote reporting only in cloud mode, the session cap, and global error/unhandled-rejection listeners.
- **`src/lib/movieService.test.ts`** — thin-movie backfill, cache pruning, stale-movie fallback during network failure, friendly `503` and `429` errors, and cooldown that skips repeated requests.
- **`worker/tmdb-proxy.test.js`** — TMDB path allowlist, cache TTL rules, rate limiter behavior, error report sanitizing, `429` responses, friendly upstream `503`/timeout errors, stale edge fallback, and the `POST /client-errors` endpoint.
- **`src/lib/localBackend.test.ts`** — demo sign-in, account creation validation, invite/join atomicity across two backend instances sharing storage, profile persistence, session/swipe sync, dedupe, undo, same-device swipes, partner taste sync, post-reveal lock and subscribers.
- **`src/lib/dataExport.test.ts`** — account export includes profile, shared couple data, sessions, push devices, notification preference and pending offline swipes, and hides partner taste data.
- **`src/lib/letterboxd.test.ts`** — CSV and ZIP parsing, rating conversion, match scoring, import merge/replace behavior and undo snapshots.

Cloud-only account features (password reset email, change email/password, sign out of all devices, delete account RPC), live TMDB and Supabase Realtime calls need real credentials and a Supabase project to test end to end. Browser tests use local demo mode and two pages in one browser context to simulate two signed-in users.

Background Web Push was checked live with two temporary cloud accounts in separate real Chrome profiles. User A turned notifications on in Profile, the app saved one subscription, and the app page was closed. User B joined with the invite code through the Couple page. The `send-push` function returned `200` with `sent: 1`, and A's service worker displayed "Partner connected" while the app page was closed. The other push event types (`room_invite`, `room_join`, `night_start` and `confirmation`) were checked against the live function with no subscriptions and returned `200` with `sent: 0`. The temporary users were deleted.

Checks run during development: `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`, plus manual desktop and mobile walkthroughs.

What is **not** covered automatically: live TMDB calls, Supabase cloud/Realtime, real separate-device browser runs, and automated visual regression.

---

## Project structure

```
api/tmdb/[...path].js      Allowlisted TMDB proxy logic (port to Cloudflare Worker for free hosting)
public/                    favicon, generated PWA icons and push-sw.js push handler
scripts/fetch-catalog.mjs  Builds the real demo movie catalog from a public TMDB/IMDb mirror
scripts/fetch-shows.mjs    Builds the demo show catalog from TVMaze
scripts/make-icons.mjs     Generates PWA PNG icons with sharp
src/
  App.tsx                  Routes and root gate (landing vs app shell, focus flows)
  main.tsx                 Fonts, global CSS, AppProvider
  index.css                Tailwind 4 theme tokens, components, sheets/modals, animations
  types.ts                 Shared TypeScript models
  components/              Logo, Layout (sidebar/mobile nav, focus header, toasts, trust layout), TrustLinks, MovieCard,
                           MoviePoster/Backdrop, ProviderChips, RatingStars, MovieBits (trailer), Ui primitives
  context/AppContext.tsx   Auth, profiles, couple, sessions, optimistic taste updates, watchlist/ratings
  hooks/                   useSession (session data + realtime refresh), useResolveMovies
  lib/
    constants.ts           Genres, themes, emotions, languages, regions, default weights, labels
    features.ts            Feature extraction, signed feature hashing embeddings, cosine similarity
    moodParser.ts          Natural-language mood -> tags, runtime cap, genre exclusions
    recommendation.ts      User/couple/session models, hard filters, scoring, fairness, diversity,
                           confidence, completion, shortlist, explanations
    preferences.ts         Swipe/rating/list updates to taste (immutable, undoable)
    backend.ts             Data backend interface + shared helpers
    localBackend.ts        Local demo backend (localStorage + BroadcastChannel)
    supabase.ts            Supabase client (only when env vars are set)
    supabaseBackend.ts     Cloud backend (auth, tables, RPCs, Realtime)
    movieService.ts        Source detection, demo/live catalog, TMDB fetch/normalisation, caching
    demoSeed.ts            Demo couple, taste histories, joint watches, paused session
    notificationEvents.ts  Detects partner invite, room, night-start and confirmation events
    notifications.ts       Per-user browser notification opt-in and display
    privacy.ts             Clears per-user browser data, all local app data and movie caches
    push.ts                Web Push subscription helpers and VAPID public key
    format.ts              Formatting helpers
  data/catalog.json        437 real movies with poster/backdrop paths and sample providers
  data/shows.json          502 detailed show picks from TVMaze (bundled for swiping and offline use)
  pages/                   Landing, Onboarding, Home, NightSetup, NightLobby, Swipe, Reveal,
                           Discover, MovieDetails, Watchlist, History, Couple, Profile, ResetPassword,
                           Legal (Terms, Privacy policy, Storage notice, TMDB attribution, Contact)
  test/setup.ts            Vitest setup
tests/e2e/                 Playwright browser tests, helpers and ZIP fixture builder
src/data/tvmaze-catalog.json  Compact source of every show and anime on TVMaze (92,188 titles); split at build time into public/tvmaze/ generated shards (manifest, browse chunks and search shards)
playwright.config.ts       Browser test config (auto-starts local demo Vite server)
worker/tmdb-proxy.js       Cloudflare Worker Free TMDB proxy (allowlist, CORS, edge cache, rate limits, error logs)
worker/wrangler.toml       Worker config (ALLOWED_ORIGIN, rate-limit vars; token is a Worker secret)
.github/workflows/deploy.yml  Builds and publishes dist/ to GitHub Pages
supabase/schema.sql        Tables, RLS, RPCs, realtime publication and push subscriptions
supabase/functions/send-push/index.ts  Edge Function that validates events and sends Web Push
.env.example               Environment template for local development
vercel.json                Legacy optional config (not used on the free path)
```

---

## Known limitations and notes

- The bundled demo catalog stops at 2023 releases and has no trailer keys or real upcoming release dates; live TMDB mode removes those limits. A few curated 2023 titles missing from the public mirror are not in the demo catalog.
- Demo-mode streaming providers are representative sample data per region and are labelled as such throughout the UI. Live TMDB mode supplies real regional provider data.
- Separate-device realtime sync requires Supabase; local demo sync works across tabs of the same browser profile. Local demo mode has no server account deletion; use **Clear browser data** in Profile to erase demo accounts and data on this device.
- The free deployment uses GitHub Pages (static only), Supabase Free (pauses after about 7 days of low activity, no automatic backups) and a Cloudflare Worker Free (daily request limit). Background Web Push needs cloud accounts and a deployed `send-push` Edge Function; local demo mode keeps browser notifications while SceneMate is open. Desktop Web Push also depends on the browser and operating-system push service. Email delivery is not included.
- The recommendations are computed in the browser for privacy and zero cost; very large live catalogs are capped per session (the demo catalog is small enough to rank fully).
- The production build is split: the main JS is about 730 KB uncompressed (~224 KB gzip), and the 437-film catalog loads separately (~744 KB uncompressed). The PWA caches assets after first load.
- No paid AI services are used. Semantic similarity comes from deterministic local feature-hash embeddings; an optional FastAPI/sentence-transformer service could be added behind the same `features.ts` interface without changing the engine logic.
- Local demo accounts live only in this browser; clearing site data resets the demo.
