import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const LAST_UPDATED = '23 December 2026';
const REPO_URL = 'https://github.com/IcySilver23/scenemate';
const ISSUES_URL = 'https://github.com/IcySilver23/scenemate/issues';
const SECURITY_URL = 'https://github.com/IcySilver23/scenemate/security';
const TMDB_URL = 'https://www.themoviedb.org/';
const TMDB_TERMS_URL = 'https://www.themoviedb.org/documentation/api/terms-of-use';
const TMDB_PRIVACY_URL = 'https://www.themoviedb.org/privacy-policy';
const JUSTWATCH_URL = 'https://www.justwatch.com/';
const SUPABASE_PRIVACY_URL = 'https://supabase.com/privacy';
const CLOUDFLARE_PRIVACY_URL = 'https://www.cloudflare.com/privacypolicy/';
const YOUTUBE_PRIVACY_URL = 'https://policies.google.com/privacy';
const GITHUB_PRIVACY_URL = 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement';

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="link">
      {children}
    </a>
  );
}

function LegalArticle({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return (
    <article className="panel p-5 sm:p-8 lg:p-10">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="font-display mt-2 text-balance text-[2.2rem] font-medium leading-[1.02] tracking-[-0.03em] text-cream sm:text-[2.8rem]">{title}</h1>
      <p className="mt-3 max-w-[740px] text-sm leading-relaxed text-muted">{intro}</p>
      <p className="mt-2 text-[11px] text-faint">Last updated: {LAST_UPDATED}</p>
      <div className="mt-7 space-y-7 text-[13.5px] leading-relaxed text-cream/80">{children}</div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-[1.35rem] font-medium leading-tight tracking-[-0.015em] text-cream">{title}</h2>
      <div className="mt-2.5 space-y-3">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-brand/80">
      {items.map((item, index) => <li key={index}>{item}</li>)}
    </ul>
  );
}

function Callout({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-brand/25 bg-brand/[0.07] p-4 text-[13px] leading-relaxed text-cream/90">
      {children}
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalArticle
      eyebrow="Legal and trust"
      title="Terms of use"
      intro="These terms explain the rules for using SceneMate. SceneMate is a free tool that helps people choose a movie or show together. It does not host movies or shows, sell streaming access or guarantee that a title is available."
    >
      <Section title="1. About SceneMate">
        <p>SceneMate gives movie and show suggestions based on the tastes, swipes, mood notes and filters that you and your partner enter. Picks are suggestions only. You decide what to watch.</p>
        <p>SceneMate has two modes. Local demo mode keeps accounts and data in this browser. Cloud mode uses Supabase for sign-in and sync. Live movie and show data comes from TMDB through a small proxy, and demo show data comes from TVMaze.</p>
      </Section>

      <Section title="2. Who can use SceneMate">
        <p>You must be at least 13 years old to create an account. If you are under 18, use SceneMate only with permission from a parent or guardian. You must follow the laws that apply to you.</p>
      </Section>

      <Section title="3. Your account">
        <Bullets items={[
          'Keep your password private. Do not reuse a password that protects other accounts.',
          'You are responsible for activity under your account. Sign out on devices that you do not control.',
          'In cloud mode, Supabase handles sign-in and password reset. SceneMate never stores your password.',
          'Local demo mode is not secure for real use. Demo accounts and password-like hashes live in browser storage on this device.',
        ]} />
      </Section>

      <Section title="4. Acceptable use">
        <p>Use SceneMate for personal movie and show nights and related planning. Do not:</p>
        <Bullets items={[
          'Break the law, harass people, or upload malicious files or code.',
          'Try to access another user’s account or data, or bypass security, rate limits or access controls.',
          'Scrape the service, send automated bulk requests, or overload the service or its providers.',
          'Impersonate someone else or misuse invite codes, rooms or share links.',
          'Use the service in a way that harms other users or the people who provide the underlying data and hosting.',
        ]} />
        <p>We may rate-limit, block or remove access to protect SceneMate, its users or its providers.</p>
      </Section>

      <Section title="5. Your content and nights">
        <p>You keep ownership of what you enter, such as your display name, taste answers, ratings, watchlist, mood notes and swipes. You give SceneMate permission to store and process that content only to run the service for you and, where you share a couple or room, with the people in it.</p>
        <p>Your connected partner can see your profile and taste data and shared couple data. People who join your night can see its room data, swipes and result. Do not put sensitive personal information in your display name, mood notes or other shared fields.</p>
        <p>Old lobbies and unfinished nights expire after 7 days. You can delete an unfinished room in the lobby and delete your cloud account in Profile.</p>
      </Section>

      <Section title="6. Movie and show data and third-party links">
        <p>Movie metadata, artwork and lists come from TMDB. Demo show data and images come from TVMaze. Live watch provider data comes from TMDB and JustWatch. Trailers and watch links can open YouTube, TMDB or a streaming provider. SceneMate does not control those sites, and their terms and privacy policies apply.</p>
        <p>See <Link to="/tmdb-attribution" className="link">TMDB attribution</Link> for details. SceneMate is not endorsed or certified by TMDB.</p>
      </Section>

      <Section title="7. Availability and changes">
        <p>SceneMate is free and provided as it is. It may be slow, unavailable, change or stop at any time. Free hosting and database plans can pause or reach their limits, and cached title or provider details can be out of date. We do not promise uptime, backups or that any feature will stay available.</p>
        <p>Recommendations use local estimates. They can be wrong, incomplete or surprising. Check title details, ratings, content warnings and availability with the provider before you watch.</p>
      </Section>

      <Section title="8. Ending use, suspension and deletion">
        <p>You can stop using SceneMate at any time. In Profile you can sign out, clear browser data, export your data or delete your cloud account. In demo mode, Clear browser data erases local demo data on this device.</p>
        <p>We may suspend or remove access if these terms are broken, if an account puts the service or other users at risk, or if the service is discontinued. Deleting an account removes data as described in the <Link to="/privacy" className="link">Privacy policy</Link>.</p>
      </Section>

      <Section title="9. Disclaimers and liability">
        <p>SceneMate is provided “as is” and “as available”, without warranties of any kind. To the extent the law allows, SceneMate and its maintainers are not liable for indirect or consequential losses, lost data, missed nights, or losses that come from recommendations, third-party sites or streaming availability.</p>
        <p>Nothing in these terms limits rights that cannot be limited by law. If a rule in these terms is not enforceable, the other rules still apply.</p>
      </Section>

      <Section title="10. Changes to these terms">
        <p>We may update these terms when the service changes. The date at the top of this page shows the latest version. If you continue to use SceneMate after an update, the new terms apply. If you do not agree, stop using SceneMate and delete your account.</p>
      </Section>

      <Section title="11. Contact">
        <p>Questions about these terms? Use the <Link to="/contact" className="link">Contact page</Link> or open an issue in the <ExternalLink href={ISSUES_URL}>SceneMate GitHub repository</ExternalLink>.</p>
      </Section>
    </LegalArticle>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalArticle
      eyebrow="Legal and trust"
      title="Privacy policy"
      intro="This policy explains what SceneMate stores, why it stores it and how you can control it. SceneMate does not sell personal data and does not use advertising or analytics trackers."
    >
      <Section title="1. Short version">
        <Bullets items={[
          'Demo mode keeps accounts and personal data in this browser only.',
          'Cloud mode stores your account and night data in Supabase so you and your partner can sync.',
          'Recommendations run in your browser. We do not send your taste profile to an AI service.',
          'Anonymous session evaluation logs are saved only when you and your partner both turn them on in Profile. You can turn this off at any time, and we then remove the logs from your sessions.',
          'You can export your data, clear browser data, sign out or delete your cloud account in Profile.',
          'Cloud mode can send a short sanitized error report to the SceneMate Worker log. It has no email, tokens, passwords, query strings or route IDs.',
        ]} />
      </Section>

      <Section title="2. Local demo mode">
        <p>Demo mode has no cloud account. Demo accounts (with password-like hashes), tastes, couple data, nights and settings stay in <code className="text-cream">localStorage</code> on this browser. If both demo partners turn on evaluation logs, anonymous session logs also stay in this browser only. Nothing is sent to Supabase or the SceneMate error-report endpoint.</p>
        <p>The app may still make public requests for catalog configuration, artwork and live data to TMDB, TVMaze or the catalog proxy, and service-worker caches store app files and artwork. Clear browser data in Profile or clear site data in your browser to remove local demo data.</p>
      </Section>

      <Section title="3. Cloud account data">
        <p>When cloud sync is enabled, Supabase stores:</p>
        <Bullets items={[
          <><strong className="text-cream">Account:</strong> email address, sign-in data and password handling. Supabase handles your password; SceneMate never stores it.</>,
          <><strong className="text-cream">Profile:</strong> display name, email, region, time zone, taste answers, ratings, favourites, dislikes, watchlist and watched titles. It also stores your evaluation consent switch, which is off by default.</>,
          <><strong className="text-cream">Couple data:</strong> shared watchlist, joint watched history, successful picks and member IDs.</>,
          <><strong className="text-cream">Nights:</strong> room code, filters, mood notes, swipes, results, confirmations, undo count, schedule times and, only when both members opt in, an anonymous evaluation log (title IDs, swipe decisions, confidence signals, weights, timing and fairness penalty; no names, emails, room code or user IDs).</>,
          <><strong className="text-cream">Invites and push:</strong> short-lived invite codes, and for devices where notifications are on, the push endpoint, browser encryption keys and timestamps.</>,
        ]} />
      </Section>

      <Section title="4. Browser storage on your device">
        <p>SceneMate keeps an offline copy of your profile, partner name, couple and recent nights, plus pending offline swipes. It also stores your notification choice, evaluation consent choice, streaming-service choices, your choice to hide the install banner, a 24-hour Letterboxd import undo snapshot, local error reports (newest 20, sanitized), title caches and service-worker app files.</p>
        <p>Supabase stores your cloud sign-in session in browser storage so you stay signed in. See the <Link to="/storage" className="link">Cookies and storage notice</Link> for the keys, purposes and removal rules.</p>
      </Section>

      <Section title="5. Error reports">
        <p>SceneMate uses error reports to find bugs and recover from crashes. In cloud mode the app may send a short report to the SceneMate Cloudflare Worker endpoint <code className="text-cream">POST /client-errors</code>, where it appears in Worker logs. The report can include the error name and message, stack trace, a route shape such as <code className="text-cream">/movie/:id</code>, source (for example browser, React or catalog service) and a few technical fields such as a status code.</p>
        <p>Before sending, the app removes emails, bearer tokens, JSON Web Tokens, passwords, secret fields, query strings and route IDs. Reports never include partner data or taste data. Sending is capped at 5 reports per minute and 20 per session. Demo mode keeps reports only in this browser.</p>
      </Section>

      <Section title="6. How and why we use data">
        <Bullets items={[
          'Run SceneMate: sign you in, save your taste, sync couple data and nights, and show shared rooms.',
          'Make recommendations: ranking and taste models run in your browser with your profile and session data.',
          'Evaluate recommendation quality: if you and your partner both opt in, we measure top-pick like rate, both-like rate, mutual-match rate, undo rate and time to pick from anonymous session logs, then use the aggregate numbers to tune scoring weights and the fairness penalty.',
          'Send notifications: only if you turn them on, using the browser push subscription for that device.',
          'Keep the service safe and reliable: rate limits, abuse prevention and sanitized error logs.',
          'Respond to you: answer support, privacy or legal requests that you send through the contact page.',
        ]} />
        <p>We do not sell personal data. We do not use your taste profile, mood notes or nights for advertising. We do not use third-party analytics or advertising cookies.</p>
      </Section>

      <Section title="7. Who can see data">
        <Bullets items={[
          'You can see and export your own account, profile, taste, sessions, push devices and pending offline swipes.',
          'Your connected partner can see your profile and taste data, shared couple data and shared nights. Partner taste data is not included in your export.',
          'Other signed-in users cannot read your rows. Supabase row-level security limits access. The project owner uses the service role only to read consented anonymous evaluation logs and aggregate the metrics.',
          'Service providers process data to run the service: Supabase (database, auth and realtime), Cloudflare (catalog proxy, rate limits and error logs), TMDB and JustWatch (movie and provider data), TVMaze (show data), YouTube (trailers) and GitHub Pages (static hosting).',
          'We may disclose data if the law requires it or if needed to protect users, the service or its providers.',
        ]} />
      </Section>

      <Section title="8. Other sites and international processing">
        <p>These providers may process data in countries other than yours. Their own privacy policies apply:</p>
        <Bullets items={[
          <><ExternalLink href={SUPABASE_PRIVACY_URL}>Supabase privacy policy</ExternalLink></>,
          <><ExternalLink href={CLOUDFLARE_PRIVACY_URL}>Cloudflare privacy policy</ExternalLink></>,
          <><ExternalLink href={TMDB_PRIVACY_URL}>TMDB privacy policy</ExternalLink></>,
          <><ExternalLink href={YOUTUBE_PRIVACY_URL}>YouTube and Google privacy policy</ExternalLink></>,
          <><ExternalLink href={GITHUB_PRIVACY_URL}>GitHub privacy statement</ExternalLink></>,
        ]} />
        <p>When you open a watch link or trailer, the third-party site receives your request and may use cookies or similar technology under its own policy.</p>
      </Section>

      <Section title="9. How long data is kept">
        <Bullets items={[
          'Local browser data stays until you sign out, clear browser data, delete your account or clear site data in your browser. The Letterboxd undo snapshot expires after 24 hours. Title caches are pruned and kept at most 7 days past freshness for downtime fallback. Local error reports are capped at 20.',
          'Cloud account data stays while your account exists. Deleting your cloud account removes your Supabase Auth account, profile and taste data, sessions, invite codes, shared couple row and push subscriptions. Your partner keeps their own account, but shared lists and history are deleted. Turning evaluation logs off removes evaluation logs from your sessions; a new night is logged only after both partners opt in again.',
          'Push subscriptions are removed when you turn notifications off, sign out, delete your account or clear browser data.',
          'Old lobbies and unfinished nights expire after 7 days. Invite codes expire and are marked used after connection.',
          'Sanitized error reports sent to the Worker appear in Worker logs and are kept under Cloudflare’s log retention settings. SceneMate does not store them in its own database.',
        ]} />
      </Section>

      <Section title="10. Your choices and rights">
        <Bullets items={[
          <>Use <strong className="text-cream">Export my data</strong> in Profile to download your account data as JSON.</>,
          <>Correct your profile details in Profile at any time.</>,
          <>Use <strong className="text-cream">Clear browser data</strong> in the Privacy &amp; data dialog to remove local personal data and caches on this device. For cloud accounts, your cloud account stays active.</>,
          <>Use <strong className="text-cream">Delete account</strong> in Account &amp; security to permanently delete your cloud account and related data.</>,
          <>Turn browser notifications off in Profile to remove the push subscription.</>,
          <>Turn <strong className="text-cream">Share anonymous session logs</strong> off in Profile to stop evaluation logging and remove evaluation logs from your sessions.</>,
          <>In local demo mode, use <strong className="text-cream">Clear browser data</strong> to erase all demo data.</>,
        ]} />
        <p>If you are in the EEA or UK, you may have rights to access, correct, export, delete, restrict or object to processing. You can use the Profile controls or contact us. We may need to confirm that a request relates to you before we act on it. Do not send passwords or tokens in a public request.</p>
      </Section>

      <Section title="11. Children">
        <p>SceneMate is not directed at children under 13. Do not create an account if you are under 13. If you believe a child under 13 created an account, contact us through the <Link to="/contact" className="link">Contact page</Link> and we will take steps to remove it.</p>
      </Section>

      <Section title="12. Security">
        <p>SceneMate uses Supabase row-level security, keeps the TMDB read token only in the Worker, and strips sensitive fields from error reports. No service is fully secure. Use a strong, unique password and sign out on shared devices. Tell us privately if you find a security problem; see the <Link to="/contact" className="link">Contact page</Link>.</p>
      </Section>

      <Section title="13. Changes to this policy">
        <p>We may update this policy when the service changes. The date at the top of this page shows the latest version. Material changes will be shown on this page. If you continue to use SceneMate after an update, the updated policy applies.</p>
      </Section>

      <Section title="14. Contact">
        <p>For privacy questions or requests, use the <Link to="/contact" className="link">Contact page</Link>. For general bugs or fixes, the <ExternalLink href={ISSUES_URL}>GitHub issue tracker</ExternalLink> is public, so do not post personal data there.</p>
      </Section>
    </LegalArticle>
  );
}

export function TmdbAttributionPage() {
  return (
    <LegalArticle
      eyebrow="Legal and trust"
      title="TMDB attribution"
      intro="SceneMate uses movie data and artwork from TMDB, and show data from TMDB in live mode and TVMaze in demo mode. This page explains what comes from these sources and the limits of that data."
    >
      <Callout>
        <strong className="font-bold text-cream">This product uses the TMDB API but is not endorsed or certified by TMDB.</strong>
      </Callout>

      <Section title="What comes from TMDB">
        <Bullets items={[
          'Movie and TV show titles, release dates, overviews, runtimes or episode lengths, genres, keywords, ratings, cast and crew details.',
          'Poster and backdrop artwork loaded from image.tmdb.org.',
          'Popular, top-rated, now-playing, on-the-air, upcoming, trending and search lists in live mode.',
          'Region-aware watch provider data when live mode is on. TMDB supplies this data through JustWatch.',
        ]} />
        <p>SceneMate is not affiliated with TMDB or JustWatch. TMDB and JustWatch names and marks belong to their owners.</p>
      </Section>

      <Section title="Demo catalog and sample providers">
        <p>The bundled demo catalog uses real movie metadata and artwork from TMDB through a public mirror. Demo-mode streaming providers are representative sample data, not verified availability. Demo listings stop at 2023, and trailer keys and real upcoming release dates can be missing.</p>
        <p>Live mode uses current TMDB data. Availability differs by region and can change at any time. Always check the streaming service before you watch.</p>
        <p>The bundled demo catalog also includes shows from TVMaze, with metadata and images from TVMaze (tvmaze.com). SceneMate is not endorsed by TVMaze.</p>
      </Section>

      <Section title="Watch links and trailers">
        <p>“Watch now” links open TMDB or JustWatch provider pages in a new tab. SceneMate does not host movies or shows, sell streaming access or receive payment from providers. Trailers use an embedded YouTube player when TMDB has a trailer key; otherwise the trailer button opens a YouTube search. YouTube and streaming providers have their own terms and privacy policies.</p>
      </Section>

      <Section title="Accuracy and caching">
        <p>TMDB data can be incomplete or out of date. SceneMate caches title details, lists and providers in the browser and at the Worker edge to reduce requests. Cached data can stay up to 7 days past its fresh time as a fallback when TMDB is down. If something is wrong, check the title on TMDB and open a GitHub issue using the <Link to="/contact" className="link">Contact page</Link>.</p>
      </Section>

      <Section title="TMDB terms and privacy">
        <p>Use of TMDB data through SceneMate is also subject to TMDB’s rules. Read the <ExternalLink href={TMDB_TERMS_URL}>TMDB API terms of use</ExternalLink> and the <ExternalLink href={TMDB_PRIVACY_URL}>TMDB privacy policy</ExternalLink>. Visit <ExternalLink href={TMDB_URL}>themoviedb.org</ExternalLink> for the TMDB website.</p>
      </Section>

      <Section title="Other names">
        <p>Letterboxd is a separate service. SceneMate imports a Letterboxd export file that you choose in your browser and does not upload that file to SceneMate’s servers. Letterboxd is not affiliated with SceneMate. JustWatch and YouTube are also separate services.</p>
        <p>See the <Link to="/privacy" className="link">Privacy policy</Link> and <Link to="/terms" className="link">Terms of use</Link> for more information.</p>
      </Section>
    </LegalArticle>
  );
}

export function StorageNoticePage() {
  return (
    <LegalArticle
      eyebrow="Legal and trust"
      title="Cookies and storage notice"
      intro="This notice lists what SceneMate keeps in your browser and what it sends to service providers. SceneMate does not use advertising or analytics cookies."
    >
      <Section title="Cookies and server logs">
        <p>SceneMate does not set cookies for advertising, analytics or tracking. The app does not use third-party analytics scripts.</p>
        <p>Hosting and service providers can process normal request data such as IP address, browser type, time and requested page. This happens on GitHub Pages (static files), Supabase (sign-in and sync), Cloudflare (catalog proxy, rate limits and error logs), TMDB and JustWatch (movie and provider data), TVMaze (show data) and YouTube (trailers). Those providers handle the data under their own policies listed in the <Link to="/privacy" className="link">Privacy policy</Link>.</p>
      </Section>

      <Section title="Local storage on this device">
        <p>SceneMate uses browser local storage for these items:</p>
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08]">
          <table className="w-full min-w-[620px] border-collapse text-left text-[12.5px] leading-relaxed">
            <caption className="sr-only">Local storage keys, what they hold and when they are removed</caption>
            <thead className="bg-white/[0.04] text-[11px] uppercase tracking-[0.12em] text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Key or area</th>
                <th scope="col" className="px-4 py-3 font-bold">What it holds</th>
                <th scope="col" className="px-4 py-3 font-bold">When it is removed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-cream/75">
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.demo.db.v1<br />scenemate.demo.session.v1</td>
                <td className="px-4 py-3">Demo accounts (with password-like hashes), demo tastes, couple data, nights, optional anonymous evaluation logs and the signed-in demo user.</td>
                <td className="px-4 py-3">Clear browser data, or clear site data in your browser.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.offline.v1.&lt;userId&gt;</td>
                <td className="px-4 py-3">Offline copy of your profile, partner name, couple and recent nights.</td>
                <td className="px-4 py-3">Sign out, Clear browser data, account deletion or a newer snapshot.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.offline.swipes.v1.&lt;userId&gt;</td>
                <td className="px-4 py-3">Swipes made offline that are waiting to sync.</td>
                <td className="px-4 py-3">After sync or drop, sign out, Clear browser data or account deletion.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.myservices.v1.&lt;userId&gt;.&lt;region&gt;</td>
                <td className="px-4 py-3">Streaming services you selected for a region.</td>
                <td className="px-4 py-3">Change the selection, sign out, Clear browser data or account deletion.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.notify.v1.&lt;userId&gt;</td>
                <td className="px-4 py-3">Your browser notification on or off choice.</td>
                <td className="px-4 py-3">Turn notifications off, sign out, Clear browser data or account deletion.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.install.dismissed.v1</td>
                <td className="px-4 py-3">Your choice to hide the install banner on the landing page.</td>
                <td className="px-4 py-3">Clear site data in your browser, or Clear browser data in local demo mode.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.letterboxd.undo.v1.&lt;userId&gt;</td>
                <td className="px-4 py-3">Previous taste snapshot so you can undo a Letterboxd import.</td>
                <td className="px-4 py-3">After 24 hours, use of undo, sign out, Clear browser data or account deletion.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.moviecache.v3.*</td>
                <td className="px-4 py-3">Public title details, lists, search results and provider data. No taste or account data. Fresh for 4 to 24 hours (up to 7 days for provider lists); stale copies stay up to 7 days past fresh time for downtime fallback. Capped at about 160 entries and 1.5 million characters.</td>
                <td className="px-4 py-3">Cache pruning, Clear browser data or clear site data.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.errors.v1</td>
                <td className="px-4 py-3">The newest 20 local error reports. Emails, tokens, passwords, query strings and route IDs are removed.</td>
                <td className="px-4 py-3">Sign out, Clear browser data, account deletion or clear site data.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">scenemate.redirect<br />scenemate.intro.&lt;sessionId&gt;.&lt;userId&gt;<br />scenemate.sameDeviceTurn.&lt;sessionId&gt;</td>
                <td className="px-4 py-3">Tab-only state in session storage: the invite page to return to, the reveal intro marker and the same-device turn.</td>
                <td className="px-4 py-3">Tab close or sign out.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-mono text-[11.5px] text-cream/90">sb-…-auth-token</td>
                <td className="px-4 py-3">Cloud sign-in session and account ID, stored by the Supabase client.</td>
                <td className="px-4 py-3">Sign out, account deletion or session expiry. Clear browser data keeps your cloud account signed in.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>Cloud mode also stores an offline snapshot and pending swipes as listed above so pages work offline. Push subscriptions are held by the browser; while notifications are on, the endpoint and encryption keys are saved in Supabase and removed when you turn notifications off, sign out, clear browser data or delete your account.</p>
      </Section>

      <Section title="Service worker caches">
        <ul className="list-disc space-y-1.5 pl-5 marker:text-brand/80">
          <li><strong className="text-cream">App shell and pages:</strong> app files, page chunks and the seed catalog are precached so SceneMate can open offline.</li>
          <li><strong className="text-cream">app-js-v1:</strong> up to 60 script files for up to 30 days.</li>
          <li><strong className="text-cream">tmdb-images-v1:</strong> up to 320 poster and backdrop images for up to 30 days. Clear browser data removes this image cache.</li>
        </ul>
        <p>Clear browser data keeps the app shell cache so SceneMate can still open offline. Clear site data in your browser removes service-worker caches as well.</p>
      </Section>

      <Section title="How to clear or control storage">
        <Bullets items={[
          'Open Profile → Privacy & data → Clear browser data to remove local personal data, local error reports and title caches on this device.',
          'Sign out in Profile to remove personal local data for that user.',
          'Use Delete account in Account & security to permanently remove your cloud account and related data.',
          'Use your browser settings to clear site data for this site. This also removes demo data and service-worker caches.',
          'Use a private window or block storage in your browser if you do not want local storage saved. Some features, such as staying signed in or offline pages, will not work.',
        ]} />
        <p>See the <Link to="/privacy" className="link">Privacy policy</Link>, <Link to="/terms" className="link">Terms of use</Link> and <Link to="/contact" className="link">Contact page</Link> for more information.</p>
      </Section>
    </LegalArticle>
  );
}

export function ContactPage() {
  return (
    <LegalArticle
      eyebrow="Legal and trust"
      title="Contact"
      intro="SceneMate is a small independent project. GitHub is the public contact channel for support, bugs, privacy questions and legal requests."
    >
      <Section title="Support, bugs and feedback">
        <p>Open an issue in the public GitHub repository for bugs, broken title data, accessibility problems, feature ideas or questions about these pages.</p>
        <div className="flex flex-wrap gap-2.5">
          <ExternalLink href={ISSUES_URL}>
            <span className="btn btn-primary btn-sm">Open a support issue</span>
          </ExternalLink>
          <ExternalLink href={REPO_URL}>
            <span className="btn btn-secondary btn-sm">View the source repository</span>
          </ExternalLink>
        </div>
        <p>Please include the page address, browser and device, what you did, what you expected and what you saw. Screenshots help if they do not show private information.</p>
      </Section>

      <Section title="Protect your privacy">
        <Callout>
          GitHub issues are public. Never post your password, sign-in tokens, invite codes, private account details or personal screenshots. Describe the problem without secrets.
        </Callout>
        <p>For account or privacy requests, you can first use the controls in Profile: Export my data, Clear browser data or Delete account. If you cannot sign in, open an issue with only your GitHub contact and a short note that you need account help. Do not include your email address or other personal data in the public issue.</p>
      </Section>

      <Section title="Security reports">
        <p>If you find a security problem, do not post exploit details in a public issue. Use the private vulnerability report option on the <ExternalLink href={SECURITY_URL}>GitHub security page</ExternalLink> if it is available, or open a short public issue asking for a private channel. Include only enough detail to start a private conversation.</p>
      </Section>

      <Section title="Privacy and legal requests">
        <p>For privacy requests, data questions, corrections or legal notices, open an issue titled “Privacy request” or “Legal request” without personal details. We may ask you to confirm the request through a private channel before we act on it.</p>
        <p>For details about what data is stored and how to delete it, read the <Link to="/privacy" className="link">Privacy policy</Link> and <Link to="/storage" className="link">Cookies and storage notice</Link>. For the rules of use, read the <Link to="/terms" className="link">Terms of use</Link>.</p>
      </Section>

      <Section title="Response times">
        <p>This is a volunteer project. We answer on a best-effort basis and cannot promise a response time. There is no emergency or phone support. For urgent account safety, sign out of all devices in Profile and change your password through password reset.</p>
      </Section>

      <Section title="Movie and show data and attribution">
        <p>SceneMate is not endorsed or certified by TMDB. For movie data corrections, see the <Link to="/tmdb-attribution" className="link">TMDB attribution</Link> page. TMDB also has its own <ExternalLink href={TMDB_URL}>website and data correction tools</ExternalLink>.</p>
      </Section>
    </LegalArticle>
  );
}
