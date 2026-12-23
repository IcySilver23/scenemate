# SceneMate Roadmap

This is the build order for SceneMate after the first working version. Work from top to bottom unless a task is blocked. Each phase has a clear finish line.

**Size guide:** S = a few hours, M = 1–2 days, L = 3–5 days.

**Current baseline**
- Local demo mode works with 437 real films and two demo accounts. The app is live on GitHub Pages at `https://IcySilver23.github.io/scenemate/`.
- Eight required flows are built, including the same-device night (lobby, phone passing, undo, reveal, two confirmations).
- Live TMDB works through the deployed Cloudflare Worker (live mode is active when `VITE_TMDB_PROXY_URL` is set). The Supabase project and schema are live. The live two-device night passed in two isolated Chrome profiles on one computer (not two physical devices): invite/join, ready, swipe sync, disconnect/reconnect, strong-match reveal, confirm and reload. First live run found a Supabase UUID error for session IDs; fixed in commit `adeeca2`.
- Letterboxd import is built on Onboarding and Profile. It was checked in the browser in demo mode and in live TMDB mode (Profile, apply, undo, ambiguous picks). Matching has 21 unit tests.
- Real watch links, provider refresh (12-hour cache), the "on my services" filter and watchlist sorting are built and deployed.
- Automated browser tests now cover the main flows in local demo mode: `npm run test:e2e` runs seventeen Playwright tests (sign-up, join couple, room invite link, new user room invite, partner invite link, same-device night, two-device night, browser notifications, realtime shared watchlist and ratings, scheduled night, scheduled early start, room cleanup, offline state, Letterboxd import, watchlist and rating, privacy export and clear browser data, keyboard focus and star rating keys). All seventeen pass against a local Vite server. Live TMDB, Supabase cloud and two physical devices are still manual checks.
- Accessibility pass is complete for keyboard use, labels, focus order and contrast. Added a skip link and main-content focus on route change, modal focus trap with initial focus and trigger restore, labelled dialog titles, keyboard arrow/Home/End support and roving tab index for star ratings, labels and state for switches/toggles/tabs, live regions for errors/status, visible focus rings on fields, stronger text and form-border contrast, higher-contrast small text on cards and dark overlays, a keyboard-focusable Letterboxd file input, and unique SVG gradient IDs. A DOM audit of the main pages and Profile dialogs found no unlabeled visible controls or images without alt text; the duplicate logo gradient ID it found was fixed. Existing reduced-motion CSS is kept.
- Privacy and data controls are complete. Profile exports a format version 2 JSON file with account/profile/taste data, partner name and ID, couple data, movie nights, push notification devices, notification preference and pending offline swipes; partner taste data is excluded. Profile also has a Privacy & data dialog that lists what is stored in this browser and in the cloud, and a Clear browser data control. Sign-out and delete clear personal local data for the user. Verified live with two temporary cloud accounts: the export query returned the user's push device fields; deleting one account removed its auth user, profile, couple, session, invite and push row, while the partner account remained and could sign in; deleting the partner removed the remaining rows. The temporary users were deleted.
- Phase 4 presence and refresh recovery are built: lobby, Swipe and Reveal show partner online/offline, ready/confirmation state and waiting messages with a shared presence heartbeat. Lobby ready state, saved swipes, reveal confirmations and the same-device turn survive a page refresh. Covered by browser tests and presence unit tests.
- Offline behavior is complete: cached pages reload offline with the service worker, and safe cloud swipes in active solo and two-device rooms queue locally and sync after reconnect. Queueing skips same-device swipes and swipes for a partner, and drops stale queued swipes. Covered by offline unit tests and a production-preview browser check; live cloud reconnect with real accounts is still a manual check.
- Shared watchlist and partner ratings update in real time. The live Supabase project now publishes `profiles`, `couples` and `sessions` with full replica identity. Verified with two temporary live accounts in two isolated browser contexts: a partner connection, a shared watchlist film, and a partner rating change appeared without a reload. The temporary users were deleted.
- Optional notifications are complete, including closed-app Web Push. The live Supabase project has the `push_subscriptions` table, `save_push_subscription` RPC, service-role grants and the deployed `send-push` Edge Function with VAPID secrets. Verified live with two temporary cloud accounts in separate real Chrome profiles: user A turned notifications on in Profile, the app saved one subscription, and A's app page was closed. User B joined with the invite code through the Couple page. `send-push` returned `200` with `sent: 1`, and A's service worker displayed "Partner connected" while A's app page was closed. The other push event types returned `200` with `sent: 0` when no subscription existed. The temporary users were deleted.
- Latest `supabase/schema.sql` changes are applied to the live Supabase project. Live API checks passed for all RPCs, the profile timezone and session schedule columns, and cloud room create/load with temporary users. Live API checks also passed for `delete_session`: the host deleted an unfinished room, while a partner delete and a confirmed-room delete were blocked. The test users were deleted.

**All-free stack (target)**
- **Hosting:** GitHub Pages. Free for public repositories. Static files only.
- **Login, database and live sync:** Supabase Free plan.
- **TMDB proxy:** Cloudflare Worker Free plan.
- **Movie data:** TMDB free API token for non-commercial use.
- **Not used:** Vercel, paid plans or a credit card. Total cost stays $0.

---

## Phase 0 — Go online for real, all free (P0)

The online features are mostly written. This phase proves them with free services and fills small account gaps.

**Code status (started):** the app-side pieces are now in the repo: `worker/tmdb-proxy.js` and `worker/wrangler.toml` for the Cloudflare Worker, `.github/workflows/deploy.yml` for GitHub Pages, `VITE_TMDB_PROXY_URL` and `VITE_BASE_PATH`, the generated `404.html` route fallback, password reset at `/reset-password`, and cloud account security in Profile (change password, change email, sign out of all devices, delete account with the `delete_my_account` RPC). Remaining work needs real accounts and tokens.

- [x] **Create a Supabase project on the Free plan and run `supabase/schema.sql`.** Check tables, row-level security, Realtime and all RPCs. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. (S)
- [x] **Protect against the Supabase pause risk.** Free projects pause after about 7 days with little database activity. You get a warning email first, and you can restore the project from the dashboard. Keep it awake by opening the dashboard or sending a few requests each day. Free projects also have no automatic backups, so add a simple data export later. (S) Done. Added account data export in Profile (commit `cada4b5`) and the daily keep-alive workflow `.github/workflows/supabase-keepalive.yml`. Applied the `supabase/keepalive.sql` grant. Verified the manual workflow run passed (run `51207200811`) and the live database ping returned HTTP `200`.
- [x] **Test two-device nights with two real accounts on two browsers.** Join by invite code, mark ready, swipe in sync, reveal, confirm from both sides, disconnect and reconnect. Fix races or stale state. (M) Done on the live site with two isolated Chrome profiles and two new Supabase accounts (commit `adeeca2` fixed session IDs to UUIDs after room creation failed with a Supabase UUID error). Passed: invite/join, ready, swipe sync, reveal, confirm from both sides and reload. Network disconnect used Chrome offline mode (browser-level, not router-level): the online swipe saved, the offline page did not update, and it caught up 587 ms after reconnect; the next swipe reached the partner in about 2.1 s. Strong-match reveal passed with two accounts that each rated 6 films: automatic reveal with no close-call banner. Note: two browsers on one computer, not two physical devices.
- [x] **Add a free Cloudflare Worker for the TMDB proxy.** Move the allowlisted proxy logic from `api/tmdb/[...path].js` into a Worker. Store `TMDB_READ_ACCESS_TOKEN` as a Worker secret. Add a `VITE_TMDB_PROXY_URL` setting so the app calls the Worker, and keep the local dev proxy for development. Cache TMDB responses in the Worker to stay inside the free daily request limit. (M)
- [x] **Test live TMDB mode through the Worker.** Check search, Discover rows, details, trailers, upcoming films and regional providers. (S)
- [x] **Add password reset (code done; test once Supabase is live).** "Forgot password" on Landing, Supabase reset email, and a set-new-password page at `/reset-password`. Add the reset URL to Supabase redirect URLs. (S)
- [x] **Publish on GitHub Pages.** Make the repository public (free Pages needs this). Add a GitHub Actions workflow that builds the app and publishes `dist/`. Set the Vite `base` path for the repository URL. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_TMDB_PROXY_URL` as build variables. Add the GitHub Pages URL to Supabase redirect URLs. Fix client routes for Pages with hash routing or a 404 fallback, because Pages has no URL rewrites. (M)
- [x] **Account basics (code done; test once Supabase is live).** Change email, change password, delete account and its data (SQL RPC included), sign out of all devices. (M)

**Finish line:** Two people on different devices can create accounts, connect as a couple, complete a live movie night and both confirm it on the public GitHub Pages site. Login and sync use Supabase Free. Movie data comes through the free Cloudflare Worker proxy. Total cost is $0.

**Free-tier limits to respect**
- **Supabase Free:** 2 active projects, 500 MB database, 50,000 monthly users, 5 GB traffic, 200 live connections. Pauses after about 7 days of low activity. No automatic backups.
- **Cloudflare Worker Free:** limited requests per day. Cache TMDB responses in the Worker and browser.
- **GitHub Pages:** public repository, static files only, 1 GB site size, soft limit of 100 GB traffic per month. No server code and no secrets in the site files.
- **TMDB:** free for non-commercial use. Check the terms if the app becomes commercial.

---

## Phase 1 — Add every movie (P0)

Today only 437 films are bundled for demo mode. Live mode should make the whole TMDB catalog available.

- [x] **Make live TMDB the default when the Worker URL is set.** Keep the bundled catalog as the offline/demo fallback. (S) Verified in the browser: when `VITE_TMDB_PROXY_URL` is set, the app detects live mode through `/configuration` and fetches TMDB lists from the Worker.
- [x] **Expand the Worker proxy allowlist** for all needed TMDB reads: full search pages, discover with filters and sorting, collections, person credits, similar and recommended films, external IDs. (M) Done and deployed (commit `2f218cf`, Worker version `60249855-fc55-4bab-952a-0557bad520ce`). Added `collection/:id`, `person/:id`, `person/:id/movie_credits`, `combined_credits`, `external_ids`, `movie/:id/similar`, `recommendations`, `external_ids`, and `find/:external_id` to the Worker, Vercel and local dev proxies. Live Worker checks passed for all new routes with the correct CORS origin; `movie/603/credits` still returns `400`.
- [x] **Load results in pages.** Add "Load more" or infinite scroll on Discover and search. Keep each request small. (M) Done for live TMDB search and Discover browse, with pagination and caching; page 2 checked through the Worker.
- [x] **Cache movie details and lists** in browser storage with a short time limit, cache posters/backdrops through the service worker, and cache common TMDB responses in the Worker. This keeps usage inside the free Worker daily limit. (M) Done (commit `9ae0ae8`, Worker version `172da542-a6ea-4a54-96c7-03eaad01adad`). Browser cache keeps the short time limits and now prunes expired or invalid entries, caps at 160 entries and 1.5 million characters, and frees half the cache on quota errors. The service worker caches TMDB images (320 entries, 30 days) and app page chunks are precached for offline use. Worker cache uses 24 hours for configuration, genres and provider lists; 12 hours for movie, collection and person details; 6 hours for watch providers, lists, search, discover and similar/recommended films; query parameters are sorted so one request maps to one cache entry. Live headers verified: configuration, genre and provider list `max-age=86400`; movie, collection and person `max-age=43200`; watch providers, trending, search and similar `max-age=21600`. Two entries cached before deploy kept the old 6-hour header until they expire.
- [x] **Fix missing or thin metadata.** Backfill runtime, genres, overview, certification, director, cast and providers when a live result is opened. Hide or block films that cannot be scored honestly. (M) Done (commit `2f218cf`). `fetchLiveMovie` refetches full TMDB details when cached metadata is thin (runtime, genres, overview, directors, cast, certification or provider data missing), and candidate generation already drops films without runtime, poster/backdrop or genres. Live check: a thin `tmdb-603` cache entry refetched from the Worker and then showed and stored runtime, rating `R`, director, cast and providers; reload used the enriched cache without another detail request.
- [x] **Add missing curated demo films** (for example *Poor Things* and *The Holdovers*) by refreshing the catalog script, or retire the fixed demo list once live mode is default. (S) Done (commit `9ae0ae8`). Regenerated the catalog to 437 films and added Anatomy of a Fall, Poor Things, The Holdovers and When Harry Met Sally...; matched the Unicode title for Once Upon a Time… in Hollywood and fixed Killers of the Flower Moon's zero rating and votes. The catalog script now uses IMDb votes when TMDB votes are low or zero, retries dataset queries, and aborts instead of writing a partial catalog. Verified in the demo Discover search in Chrome: Poor Things and The Holdovers both appear.
- [x] **Shrink the app download.** Split routes and the catalog into lazy-loaded chunks so the first load does not ship all 433 films and every page. (M) Done. All pages load lazily with a boot splash fallback, and the 437-film catalog is a separate lazy chunk loaded only in demo mode or after sign-in. The landing hero uses 6 fixed poster records. The first load still ships only the entry and landing chunks. The service worker precaches the app shell, page chunks and seed catalog so an offline reload works; build: main JS fell from about 1.8 MB to 730 KB, the catalog is a separate 744 KB chunk, and page chunks are 4–41 KB. Local live-mode guest landing loaded only the Landing chunk and did not request the catalog.
- [x] **Test with odd cases.** Very old films, very new releases, documentaries, anime, non-English titles, films with no providers, films with no runtime. (S) Done. Demo: search and scoring passed for very old (Pinocchio), very new (Poor Things), documentary (Harry Potter 20th Anniversary), anime (Spirited Away) and non-English (Parasite) titles; old-film ranking passed with the year floor lowered to 1920. Demo catalog has no zero-provider or zero-runtime films. Live TMDB (Worker and deployed site): Metropolis (1927, 2h 28m, German), Spider-Man: Brand New Day (2026), Free Solo (Documentary), Spirited Away (anime, Japanese), Parasite (Korean), Werwulf (no US providers; shows "Not available in US right now.") and Avengers: Secret Wars (runtime 0, no providers; shows "Runtime Unknown", hides the runtime chip and predicted fit). Live candidate pool for 1920–1935 returned 40 films; a no-runtime film was excluded from candidates, a no-provider film was kept, and a service filter rejects films without providers. Added Documentary to the Discover genre chips.

**Finish line:** Any film in TMDB can be searched, opened, added to a watchlist, swiped, revealed, rated and seen in history. New releases appear without rebuilding the app. The demo fallback still works offline.

---

## Phase 2 — Letterboxd import (P1)

Letterboxd has no official write API for this use. Use the data export that every user can download: **Settings → Data → Export your data**.

- [x] **Build the import screen.** Add "Import from Letterboxd" on Onboarding and Personal Profile. Explain how to download the export ZIP, then accept the ZIP by file picker or drag and drop. (M)
- [x] **Read the export in the browser.** Parse `ratings.csv`, `watched.csv`, `watchlist.csv`, `diary.csv` and `reviews.csv` from the ZIP. Do not upload the raw file to our server. (M)
- [x] **Match films to TMDB.** Match by title and year first. For ambiguous or close matches, show a short list and let the user pick. Show counts for matched, unmatched and skipped. (L)
- [x] **Preview before applying.** Show how many ratings, watched films and watchlist items will be added. Let the user choose **merge** (default) or **replace**. Never overwrite a newer local rating unless the user confirms. (M)
- [x] **Apply the data to the taste profile.** Convert 0.5–5 star ratings to 0.5–5 in our scale; 4.5–5 stars can suggest favorites. Add watched dates, diary entries and watchlist items. Imported ratings must feed the recommendation engine immediately. (M)
- [x] **Keep an undo snapshot.** Store the previous taste state for 24 hours so one click can revert an import. (S)
- [x] **Import for each partner separately.** Alex imports their export while signed in as Alex; Sam does the same on their account. A shared import is out of scope. (S)
- [x] **Add tests.** CSV parsing, ZIP reading, duplicate handling, rating conversion, merge vs replace, undo, and files with missing optional parts. (M)

**Finish line:** A user can upload their Letterboxd export, check the matches, apply the import, see their ratings and watched films in SceneMate, and undo the import. Their next movie night uses the imported taste.

**Status:** Complete and deployed (commit `48da3a5`). Checked in the browser on Onboarding and Profile in demo mode, and on Profile in live TMDB mode (search, pick list, apply, undo). Matching retries without the year when TMDB's year results are not a confident match, and an ambiguous pick list shows only exact-title films when they exist (commit `b1fa19e`). Unit tests cover CSV, ZIP, matching, matching fallback, exact-title picks, merge/replace, undo and missing optional files. Automated browser tests are still in Phase 6.

**Limits to state in the UI:** Letterboxd exports do not include "liked" flags. Reviews and diary entries become history only, not ratings unless they also appear in `ratings.csv`. Files that are not valid Letterboxd exports are rejected with a clear message.

---

## Phase 3 — Watch online: real watch links (P1)

Provider names are shown today, but they do not always take the user to the film. This phase makes "where to watch" useful.

- [x] **Return real provider links from TMDB.** Request watch/provider links (for example the TMDB or JustWatch watch page) and keep the region correct. (S)
- [x] **Make provider chips open the watch link** for the chosen film and region. Show "Not available in your region" clearly when there is no offer. (S)
- [x] **Add a "Where to watch" block on Reveal and Movie Details** with one main "Watch now" button and the other services listed below it. (S)
- [x] **Filter by "on my services"** in Discover and Watchlist. Sort the watchlist by shortest runtime or newest availability. (M)
- [x] **Refresh provider data** instead of showing stale offers, and label the update date. (S)

**Finish line:** From Reveal, Movie Details or Watchlist, a user can tap the provider and open the correct film page on that service for their region.

**Status:** Complete and deployed. Provider data refreshes when older than 12 hours, and the update date is shown.

---

## Phase 4 — Online play polish (P2)

Two-device nights are the core online feature. This phase makes them feel finished over long distances.

- [x] **Presence and lobby states.** Show partner online/offline, ready state, and "waiting for partner" clearly. Recover smoothly after a page refresh. (M) Done. Added `/src/lib/presence.ts`, `/src/hooks/usePresenceHeartbeat.ts` and `/src/lib/presence.test.ts`. Lobby shows partner online/offline, ready/not-ready, last seen and specific waiting messages. Swipe shows partner online/offline and keeps the same-device turn in session storage across a refresh. Reveal shows partner online/offline and confirmed/not-confirmed state and sends heartbeats. New rooms start with only the host as seen/ready. Playwright tests cover offline/online/ready/waiting states and refresh in the lobby, Swipe and Reveal.
- [x] **Invite links that work for new users.** If an invited person is not signed in, send them to sign in/sign up and then into the room. (M) Done. Added `/src/lib/authRedirect.ts` and `/src/lib/authRedirect.test.ts`. Root and protected routes save the intended path with query and hash, Landing shows which invite is waiting and keeps it through sign-up and email confirmation, and Onboarding returns to the invite after finishing or choosing Finish later. A signed-out room link sends the partner to sign in and then straight into the lobby. A new user can sign up from a room link: the host can create a two-device room before a partner is connected, and the lobby then calls the new `joinSessionByInvite` backend path to connect the new account to the host as partner and add them to the lobby in one step. The host sees the new partner appear online. A partner invite link still sends a new user through sign-up and onboarding to the couple form with the code prefilled. Applied `join_session_by_invite` to the live Supabase project and verified it in a live API join check.
- [x] **Scheduled movie nights.** Pick a date and time, show it in both time zones, and show the next scheduled night on Home. (M) Done. Added `/src/lib/schedule.ts` and `/src/lib/schedule.test.ts`. Movie Night Setup has an optional local date and time picker; the lobby shows the scheduled night in the current user's time zone and the partner's time zone (short zone label and IANA zone). Home shows the earliest future scheduled lobby with both time zones and an Open room button. Added profile timezone storage and session schedule fields in the local and Supabase backends, plus `supabase/schema.sql` columns. A future scheduled room does not auto-start when both partners are ready; the lobby waits for the scheduled time, and the host sees a Start early button. Browser tests cover scheduling a demo night, both times in Lobby and Home, blocked early auto-start and host early start. Applied the schedule columns to the live Supabase project and verified a scheduled cloud room could be created and loaded.
- [x] **Optional notifications.** Email or web push when a partner invites you, starts a night, or confirms a film. Add only after the basic flow is solid. (L) Done. Added a Profile switch with browser permission request. While SceneMate is open, realtime profile, couple and session changes trigger browser notifications for partner invite connection, room invites and joins, night starts and film confirmations. For closed-app delivery, added the `push_subscriptions` table with row-level security and `save_push_subscription` RPC, service worker push handling in `public/push-sw.js`, Web Push subscription helpers in `src/lib/push.ts`, and the `send-push` Supabase Edge Function with VAPID secrets. The app calls `send-push` on partner actions and the function validates membership and sends to the other member's subscriptions. Verified live with two temporary cloud accounts in real Chrome profiles: A enabled notifications, closed the app page, B joined with an invite code, `send-push` returned `sent: 1`, and A's service worker showed "Partner connected". Other session events passed live server checks with `sent: 0` and no subscriptions. Browser tests cover open-app browser notifications with a stub; unit tests cover event detection, notification preferences and Web Push helpers. Email delivery is not included; desktop Web Push depends on the browser and operating-system push service.
- [x] **Shared watchlist and ratings in real time.** Partner changes appear without a refresh. (S) Done. Added Supabase Realtime subscriptions for the signed-in profile, partner profile and couple row. The app subscribes in cloud and demo modes, so shared watchlist and partner rating changes refresh without a reload. Added `profiles` and `couples` to the Realtime publication with full replica identity in `supabase/schema.sql`, and applied the Realtime section to the live Supabase project. Verified with two temporary live accounts in two isolated browser contexts: couple connection, shared watchlist and partner rating changes appeared without a reload; temporary users were deleted. Browser test covers the flow in demo mode, and `supabaseBackend.realtime.test.ts` covers the cloud channel filters and cleanup.
- [x] **Privacy and data controls.** Export all my data, delete my account, explain what is stored in the browser and what is stored in the cloud. (M) Done. Extended the account export to format version 2 with push notification devices, notification preference and pending offline swipes, while keeping partner taste data out. Added `src/lib/privacy.ts` and tests for per-user local cleanup, full local app cleanup and movie-cache cleanup. Sign-out and account deletion now clear personal local data for that user, including offline copies, pending swipes, notification setup, streaming-service choices and the 24-hour Letterboxd undo snapshot. Added a Privacy & data dialog in Profile that explains browser storage (storage keys and local demo data) and cloud storage (Supabase Auth, profile/taste, couple data, sessions, invites, push subscriptions), with a Clear browser data control. Updated the delete-account dialog to name invite codes, push subscriptions and local cached data. Browser test covers export JSON fields, the privacy dialog and clearing demo browser data. Live check with two temporary cloud accounts confirmed export-visible push device fields, full deletion of the first account's rows (auth user, profile, couple, session, invite, push row) while the partner stayed intact and could sign in, and removal of the partner's remaining rows on delete; temporary users were deleted.
- [x] **Room cleanup.** Old lobbies and unfinished nights expire or can be deleted by the host. (S) Done. Unfinished rooms expire after 7 days without activity, confirmed history stays, and a future scheduled lobby does not expire. The host can delete an unfinished room from the lobby or History. Added room cleanup helpers and tests, the host delete dialog and backend support, and the `delete_session` RPC in `supabase/schema.sql`. Applied `delete_session` to the live Supabase project and verified host-only delete for an unfinished room, with temporary test users removed.

**Finish line:** Two partners in different homes can plan a night, get invited, swipe live, reveal, confirm and see the shared history update on both devices without manual refreshes.

---

## Phase 5 — Better recommendations (P2)

- [ ] **Build an evaluation set.** Collect real session logs (with consent) and measure top-pick like rate, both-like rate, mutual-match rate, undo rate and time to pick. Use it to tune weights and the fairness penalty. (L)
- [ ] **Calibrate confidence.** Check that "strong pick" sessions are actually liked more often than "close call" sessions. Adjust thresholds using data, not intuition. (M)
- [ ] **Use imported data as a signal.** Let Letterboxd watch dates and diary frequency improve recency, rewatch and discovery scoring. (S)
- [ ] **Optional local semantic model.** Test a small sentence-embedding model on-device or in an optional service and compare with the current feature-hash embeddings. Keep it free of paid AI APIs. (L)
- [ ] **More mood language.** Cover more ways people describe a mood, and test false positives. (M)
- [ ] **Explain and control.** Show why a film was filtered out ("too long", "horror", "already watched") and let the user relax one rule from Reveal. Some of this exists; make it consistent everywhere. (S)

**Finish line:** Engine changes are backed by numbers from real sessions. Users see fewer bad picks and understand why a film was chosen or skipped.

---

## Phase 6 — Launch quality (P2)

- [x] **Automated browser tests.** Cover sign-up, join couple, same-device night, two-device night, Letterboxd import, watchlist and rating. (L) Done. Added `/playwright.config.ts` and six Playwright tests in `tests/e2e/app.spec.ts` with `npm run test:e2e`. The config starts a local demo Vite server with empty Supabase variables. All six tests pass: sign-up and onboarding; invite code and couple join across two pages; same-device night from lobby through pass-device swipes to two confirmations; two-device night with Alex and Sam on two pages; Letterboxd ZIP import of ratings, watched films and watchlist; watchlist add/view and movie rating. Needs `npx playwright install chromium` once on a new machine.
- [x] **Offline behavior.** Show a clear offline state, keep cached pages working, and queue swipes only if it is safe to do so. (M) Done. Added a clear offline banner, paused background refreshes and presence heartbeats while offline, and saved the last loaded cloud data so cached pages can render after an offline reload. Browser test covers the banner and cached page navigation. Also tested the built app offline after reload: the service worker served Home and a direct Discover deep link while offline, and the offline banner cleared on reconnect. Cloud swipes in active solo and two-device rooms save locally while offline and sync in order after reconnect, after checking that the room is still open and not expired. Same-device swipes and swipes for a partner need a connection and are not queued. Pending offline swipes can be undone, and bad or stale queued swipes are dropped on sync. Queue and reconnect sync are covered by `src/lib/offlineQueue.test.ts`.
- [x] **Accessibility pass.** Keyboard use, screen-reader labels, focus order, contrast, larger text and reduced motion. (M) Done for keyboard use, labels, focus order and contrast: added skip links and main-content focus on route change, dialog focus trapping and focus restore with labelled titles, arrow/Home/End star rating keys with roving tab index, explicit labels and state for switches/toggles/tabs, error/status live regions, visible field focus rings, stronger text and form-border contrast, a keyboard-focusable Letterboxd file input, and unique SVG gradient IDs. The browser test checks skip-link focus, star keyboard selection and dialog focus trapping plus Escape restore. A DOM audit of main pages and Profile dialogs found no unlabeled visible controls or images without alt text and found a duplicate logo gradient ID, now fixed. Existing reduced-motion CSS stays in place. Larger-text zoom is still a manual check.
- [ ] **Performance pass.** Smaller initial bundle, lazy images, faster first paint on a mid-range phone. (M)
- [x] **Error reporting and limits.** Add error tracking, rate-limit the Cloudflare Worker proxy, and handle TMDB downtime gracefully. (S) Done. Added sanitized client error tracking (`src/lib/errorReporting.ts`): global window error and unhandled-rejection listeners, a React error boundary, a 20-report local buffer with email/token/password/query/ID redaction, and cloud-only reports to Worker `POST /client-errors` (capped at 5 per minute and 20 per session; demo mode never sends reports). Added per-IP fixed-window rate limits to the Worker (`429` with `Retry-After`; defaults 60 TMDB requests and 10 error reports per minute, configurable in `wrangler.toml`), upstream timeout and error mapping, a 7-day stale edge fallback, and friendly `503`/`504` JSON. The client maps timeouts, network errors, `429` and `5xx` to friendly messages, uses a short cooldown, and falls back to stale browser cache for movie details, lists, search and providers. Privacy clear/sign-out and the Privacy dialog now cover local error reports. Checks: typecheck, build, 133 Vitest tests and 19 Playwright tests passed. Worker deployed as version `4114dc7b-1bd3-4a7e-9822-77fcd1657729` with the new rate-limit vars.
- [x] **Legal and trust pages.** Terms, privacy policy, TMDB attribution, cookie/storage notice, contact page. (S) Done. Added public `/terms`, `/privacy`, `/storage`, `/tmdb-attribution` and `/contact` pages in `src/pages/Legal.tsx`, a shared `TrustLayout` and route titles in `src/components/Layout.tsx`, and shared `TrustLinks` in `src/components/TrustLinks.tsx`. Links appear in the landing footer, signed-in app footer and Profile Privacy & data dialog. The privacy policy and storage notice list the actual browser keys, cloud data, sanitized error reports, service-worker caches and third-party providers; the TMDB page includes the required attribution sentence; contact uses the public GitHub issue tracker and security page until a monitored email exists. Added a Playwright test that opens all five pages and checks the landing footer, app footer and Privacy dialog links. Checks: typecheck, build, 133 Vitest tests and 20 Playwright tests passed.
- [ ] **Store-style install flow.** Clear install prompt, app screenshots and an offline start screen for the PWA. (S)

**Finish line:** A new user can install the app, complete onboarding, import Letterboxd, connect a partner, make a pick and recover from common errors without help.

---

## Release milestones

| Milestone | Includes | Goal |
| --- | --- | --- |
| **v0.2 Online** | Phase 0 | Real accounts and two-device nights on GitHub Pages with Supabase Free and the Worker proxy |
| **v0.3 Full catalog** | Phase 1 | Every TMDB film works and the app loads fast |
| **v0.4 Import and watch links** | Phases 2–3 | Letterboxd import and real "Watch now" links |
| **v0.5 Online polish** | Phase 4 | Scheduled nights, notifications, privacy controls |
| **v1.0 Launch** | Phases 5–6 | Data-tuned recommendations, tests, accessibility and launch pages |

---

## Start here: next five tasks

1. Run a manual screen-reader and 200% zoom pass, and add automated accessibility checks.
2. Add the performance pass: smaller first load, lazy images and faster paint on a mid-range phone.
3. Add the store-style install flow: clear install prompt, app screenshots and an offline start screen for the PWA.
4. Start the Phase 5 evaluation set: collect consented session logs and measure top-pick, both-like and mutual-match rates.
5. Set up a monitored contact email and add it to the Contact page before a wider launch.

---

## Decisions to confirm

- **"Add online"**: this roadmap treats it as both real cross-device sessions (Phase 0/4) and real watch links (Phase 3). If it means only one of these, drop the other for now.
- **Letterboxd import**: file export only. Do not scrape public profiles, because that is fragile and not allowed by Letterboxd.
- **All-free stack**: GitHub Pages for hosting, Supabase Free for login and sync, and a Cloudflare Worker Free for the TMDB proxy. Vercel is not required. The trade-offs are the Supabase 7-day pause risk, no Supabase backups, the Worker daily request limit, and public GitHub Pages hosting.
- **Cloud requirement**: local demo mode stays as a no-setup trial, but real accounts and cross-device sync require Supabase.
- **No paid AI APIs**: recommendation upgrades stay local or free. Any paid model would be a separate decision.
