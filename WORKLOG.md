# Preddit Worklog

Last updated: 2026-07-24 (Asia/Shanghai)

## Product goal

Preddit is a private, mobile-first external startup-information aggregator: it surfaces product launches, customer and market evidence, funding, AI projects, and operator discussions. It is deployed on Vercel and installed from Safari with Add to Home Screen.

The core workflow is manual refresh rather than scheduled reports:

1. Collect and normalize current items from external sources.
2. Deduplicate, score, diversify, and mark recent discoveries versus continuing signals.
3. Reuse device-local translations by source-text fingerprint; send only cache misses to MiniMax.
4. Generate or reuse one cross-post Chinese briefing.
5. Save the latest feed, translation cache, seen IDs, refresh time, access code, and favorites on the user's device.

## Production

- Stable production URL: https://preddit-indol.vercel.app
- Vercel project: `tilllind-s-projects/preddit`
- Latest production deployment: `dpl_72N6ePBJDCWQdtvtNwbCTL5BwWno` is Ready and aliased to the stable URL.
- Active production collection sources are Hacker News, TechCrunch RSS, GitHub repository search, and Product Hunt's official GraphQL API.
- The production home and `sw.js?v=7` returned HTTP 200 after deployment; unauthenticated collection correctly returned HTTP 401.
- Latest measured end-to-end refresh after optimization: about 48 seconds. MiniMax latency varies.
- Vercel refresh route: Node.js runtime, dynamic, `maxDuration = 240`.
- Production refresh is protected by `PREDDIT_ACCESS_CODE`. Never commit or print its value.
- MiniMax API key is server-only. Never expose it to the browser or commit its value.

## Current implementation

### Sources

- Production collection is intentionally Reddit-free. The Reddit RSS provider remains in the source tree only as a future approved-API migration reference; it is not part of `/api/collect` or the production refresh path.
- `/api/collect` fetches HN Top, Best, New, Ask, and Show lists; TechCrunch Startups, AI, and Venture RSS feeds; and GitHub's repository search API for newly created AI projects. Source failures are isolated, and the whole collection fails only when every configured source is unavailable.
- Product Hunt is enabled through a sensitive server-side `PRODUCT_HUNT_TOKEN` in Vercel. `GITHUB_TOKEN` is optional but recommended to improve GitHub Search API rate limits.
- HN expands its candidate set to 30, preserving Ask/Show/New coverage and limiting repeated external domains. The cross-source collector outputs up to 20 items, with source quotas and overflow only for remaining high-quality signals.
- Selection requires an actionable startup/AI signal rather than popularity alone. It combines launch, customer/market, funding, pain-point, AI, freshness, evidence density, bounded engagement, source trust, corroboration, and source diversity. Generic high-engagement stories without a decision-relevant signal are excluded.
- HN display channels are derived only from stable `Ask HN` and `Show HN` title prefixes; movement between Top, Best, and New cannot change a cached post's channel or cause unnecessary MiniMax translation work.
- HN external pages are not fetched during refresh. Most linked stories therefore use their HN title unless the story has HN text; arbitrary external-page extraction remains deferred because it needs dedicated SSRF, redirect, robots/rights, and latency controls.
- Hacker News items now use the story's safe HTTP/HTTPS `url` as the outbound permalink. Ask HN or other items without a safe external URL fall back to the HN discussion page.
- Detail pages also repair older device-cached HN discussion permalinks by resolving the story's current external URL through the official Firebase API. This avoids sending stale cached items to HN's rate-limit "Sorry" page; Ask HN items without an external URL still link to their discussion.
- All providers use the shared `RedditPost` normalized contract so an approved Reddit API provider can be added without rewriting the UI, storage, or translation pipeline.

### Translation and briefing

- MiniMax model is configured through `MINIMAX_MODEL`; the current environment has used `MiniMax-M2.5-highspeed`.
- Posts are translated in chunks of 3 with up to 5 requests running concurrently.
- The translation prompt treats source content as untrusted data, preserves names/numbers/URLs, prohibits invented facts, and requests Chinese title, body, summary, idea signal, evidence, signal strength (`strong`/`watch`/`context`), and category.
- JSON responses are schema-validated, IDs must correspond exactly, Markdown fences and small surrounding commentary are tolerated, and invalid chunks are retried/split into smaller chunks.
- Translation ID validation accepts the safe provider-namespaced IDs used by Hacker News, TechCrunch, GitHub, and Product Hunt. It no longer rejects every newly added non-HN source before a MiniMax request is made.
- After cache-miss translations finish, MiniMax receives bounded Chinese summaries, evidence, categories, and source labels for one global briefing. Cached raw source bodies are not sent again for briefing synthesis.
- The briefing has a separate 25-second request deadline. If it times out or returns invalid structure, the app returns a conservative briefing assembled from verified per-post summaries instead of failing the entire refresh.
- Accuracy is more important than minimizing latency. Do not remove source-grounding, ID validation, or the second-stage briefing without discussing the tradeoff.
- The browser persists up to 180 validated translation entries for 30 days and up to 400 seen IDs. A translation cache key includes prompt/model version plus source, ID, channel, permalink, title, and body, but excludes ranking/engagement metadata and `updatedAt`; ranking movement or a new comment count does not force retranslation.
- The client sends only cache entries applicable to the newly collected set. If all selected source text is unchanged and the set is the same in a different order, the cached briefing is reused with zero MiniMax calls. If only part of the feed changed, MiniMax receives raw text only for cache misses plus a bounded Chinese-summary briefing context. Invalid, malformed, duplicate, mismatched, stale, or oversized cache input is ignored rather than trusted.

### PWA and local data

- The app has a web manifest, generated icons, Apple touch icon, and service worker.
- Feed data is persisted in `localStorage` (primary) with an IndexedDB fallback (`preddit` database, `feed` object store) for quota-exceeded devices. Legacy `preddit:feed:v1` keys are migrated to the current `v2` key on first load and removed after successful migration.
- Current service-worker cache name: `preddit-shell-v7`. Static CSS, JavaScript, and image requests can use only their own cached response; only document navigations may receive the offline HTML fallback. Increment it when shell caching behavior or critical visual assets need forced refresh.
- Generated PWA, Apple touch, and maskable icon assets use the current black/cyan palette. Their manifest URLs include `v=5` so installed clients request the refreshed icon files.
- Latest feed, refresh time, favorites, optional access code, translation cache, and seen-ID history are stored in browser `localStorage`; IndexedDB serves as a secondary feed store when `localStorage` is full; there is no application database and no cross-device sync.
- Clearing Safari website data removes local feed/favorite data.
- Favorites use one consistent star icon in detail and library interactions.
- Hacker News detail pages lazily fetch up to three valid top-level comments in HN's ranked display order and ask MiniMax for a brief Chinese `热门讨论` summary. Results are cached locally per post and do not add work to the main feed refresh.
- The selected feed category is encoded in the home URL (for example `/?category=ai_trend`). Returning from a post detail therefore restores both the selected category and the browser history scroll position. Unknown category values safely fall back to `all`.
- Opening a post from the feed or favorites uses the already-held local post record in an immediate client-side detail layer. It writes `/post/[id]` through the native History API, restores the previous feed state on browser back, and leaves direct detail URLs as standalone routes for reloads and shared links.

### UI decisions already approved

- The visual skin is a monochromatic dark-blue HUD reading surface: the existing briefing is the one primary display plane, posts remain an open continuous signal stream, and existing controls use compact dark-blue key plates without outer borders. No dashboard data, status bars, clocks, or product modules were added.
- Error panels (`RefreshStatus`) and storage-quota alerts have dismiss (close) buttons. `PostList` is wrapped with `React.memo` to avoid unnecessary re-renders.
- The `preddit` wordmark uses restrained blue luminance against the page surface. It has no scan texture, underline/readout trace, enclosing frame, or colored leading-letter treatment.
- Refresh time is inline to the left of the refresh button.
- The header preserves `preddit`, refresh time, and icon-only actions in the order refresh, favorites, then access lock. The three compact controls use a 6px radius and tooltips; the former `AI 与创业信号` tagline and redundant post `查看详情` CTA were removed; whole-row post navigation remains intact.
- The `preddit` wordmark uses a local industrial display-font fallback stack rather than the feed's monospace text. The briefing eyebrow reads `DAILY BRIEFING`.
- The briefing is a restrained dark reading plane rather than a card with nested frames; it keeps one existing `今日简报` label.
- Favorites library opens as a bottom sheet and says `数据保存于该设备`.
- The favorites sheet uses native vertical scrolling. Full-sheet swipe-to-dismiss is intentionally absent because it intercepted touch scrolling and hid newer saved items; close remains available via the close button, backdrop, and Escape.
- The favorites count is a bare cyan number at the star corner, not a filled badge.
- Post-detail and favorites star controls use the same dark-blue key material as the feed actions.
- Detail-page Chinese body text is 13px.
- Product Hunt source tags use `PH · Product launches` for compact scanning; the outbound action continues to use the full `Product Hunt` name.
- `入选依据` has a normal blank-line gap unless it immediately follows `创业信号`, where the established compact spacing is retained.
- When refresh fails, the header refresh action becomes retry; there is no duplicate retry button inside the error panel.
- Detail routes use one declarative horizontal entry transition when motion is allowed; reduced-motion clients immediately reset the horizontal transform, and the existing return direction is retained. Feed and favorites entries start that transition from a local detail layer rather than waiting for the dynamic route; direct detail URLs retain the standalone route.

## Verification completed

- Instant in-app detail deployment `dpl_72N6ePBJDCWQdtvtNwbCTL5BwWno` is Ready and aliased to `https://preddit-indol.vercel.app`. It opens feed and favorite items from their known local records, writes the canonical detail URL with native history, and keeps modified-click/direct-link behavior on the standalone route. The complete test suite (121 tests), zero-warning ESLint, local production build, and Vercel production build passed. Browser preview was intentionally skipped at the user's request.
- Detail-transition simplification deployment `dpl_Gf7hHeiiTX1DvwvRa2jVria4vj7a` is Ready and aliased to `https://preddit-indol.vercel.app`. It removes `src/app/post/[id]/loading.tsx` and the companion skeleton CSS, leaving only the established detail slide. Local and Vercel production builds passed. Production Browser verification navigated from the actual feed to an actual detail route, found no loading-skeleton element or loading text, and found no console warnings or errors.
- Header polish and detail-route loading deployment `dpl_C8uwocrAKXJBsHogEznxTvNSU3gL` is Ready and aliased to `https://preddit-indol.vercel.app`. It moves the favorites action into the header, applies the revised action order and 6px control radius, strengthens the wordmark, and replaces `今日简报` with `DAILY BRIEFING`.
- It also adds `src/app/post/[id]/loading.tsx`, enabling Next.js partial prefetch and immediate visible feedback when an uncached dynamic detail route needs a server response. The detail page's data loading remains non-blocking after the route becomes visible.
- TypeScript, scoped zero-warning ESLint, and local/Vercel Next.js production builds passed. Production Browser verification at desktop and 390x844 confirmed the header order, nonblank rendering, `DAILY BRIEFING`, a working favorites sheet, a real detail-route navigation, and no application console warnings or errors. The Vercel CLI's post-deploy inspect and error-log requests timed out locally; the Ready deployment output and production alias/browser response confirm availability. The detail response was fast enough that the new transient loading UI was not captured in production.
- Favorites scrolling repair deployment `dpl_HT4ADkKe3HoRuwhEvNohRotQuyyJ` is Ready and aliased to `https://preddit-indol.vercel.app`. It removes the sheet-level Framer Motion vertical drag and explicitly enables touch `pan-y` scrolling on the existing bounded `overflow: auto` container.
- The focused favorites-sheet test, TypeScript, ESLint with zero warnings, and local/Vercel Next.js production builds passed. Production Chrome verification confirms that the favorites panel opens correctly; that browser profile has zero saved items, so a real long-list touch gesture was not rerun without altering device-local user data. Vercel's one-hour production error-log scan returned no logs.
- Source-label and detail-spacing deployment `dpl_GfwMjRajEvhvaBWLqgNh6ZMMESwH` is Ready and aliased to `https://preddit-indol.vercel.app`. The Product Hunt source-label component regression test passed, together with TypeScript, ESLint with zero warnings, and local/Vercel Next.js production builds.
- Browser verification on the production alias passed at the default desktop viewport and 390x844: page identity, nonblank rendering, no framework overlay, a direct detail navigation interaction, and no relevant console errors. The available cached feed had no Product Hunt row or no-signal evidence detail, so those exact populated data states remain covered by the shared-label test and the adjacent CSS selector rather than a production screenshot.
- The one-hour Vercel production error-log scan after deployment returned no errors.
- Multi-source MiniMax ID compatibility repair deployment `dpl_Eqs7RTSYhfMzg4NFmPA9mJR9jsM8` is Ready and aliased to `https://preddit-indol.vercel.app`. It fixes the deterministic `invalid_request` failure where the former HN/Reddit-only ID validator rejected `techcrunch_*`, `github_*`, and `producthunt_*` IDs and surfaced `中文翻译暂时不可用`.
- The targeted MiniMax suite passed with 43 tests, including TechCrunch, GitHub, and Product Hunt identifier regression coverage. TypeScript, ESLint with zero warnings, local Next.js production build, and the Vercel production build passed.
- The production page loaded normally in the in-app browser. That browser did not have an access code configured, so no authenticated production refresh was submitted and no access code was read or transmitted during this repair verification.
- The one-hour Vercel production error-log scan after deployment returned no errors.
- External-information aggregation deployment `dpl_DAK3HBbMN7rgkBVMVWQPGRDjJfVv` is Ready and aliased to `https://preddit-indol.vercel.app`.
- Product Hunt enablement deployment `dpl_FedL9z9vUpvC3LsAmgAEnvdoEQ8p` is Ready and aliased to `https://preddit-indol.vercel.app`. The developer token was validated against the official GraphQL endpoint without logging its value, then stored only as Vercel's sensitive `PRODUCT_HUNT_TOKEN`.
- A local no-MiniMax collection with Product Hunt enabled received 12 Product Hunt posts and selected 10 while HN was temporarily unavailable; TechCrunch and GitHub continued to return results. This confirms source isolation and the Product Hunt provider's live schema/authentication path.
- Local production build, TypeScript, and ESLint with zero warnings passed. All 23 test files passed in grouped Vitest runs, including cache fingerprints, cache expiry, collection-token integrity, aggregate quality/diversity, provider parsers, and legacy HN/detail/storage behavior.
- A local development collection with MiniMax deliberately disabled reached 57 live candidates and selected 20 mixed-source items: HN received 30 and selected 13, TechCrunch received 18 and selected 4, and GitHub received 12 and selected 3. The follow-on refresh accepted the signed collection and returned 20 `not_configured` items with correct new/continuing/cache stats, without a MiniMax call.
- Production verification: `GET /` returned 200 with HTML, `GET /sw.js?v=7` returned 200 and `preddit-shell-v7`, and unauthenticated `POST /api/collect` returned 401. Vercel's one-hour log query showed only those expected 200/401 requests and no application errors.
- Chrome desktop and 390x844 empty-feed checks render without overlap or clipping. The Chrome extension detached before a populated-state check; populated discovery/status rendering is covered by component/route/unit tests. Playwright Edge could not retain a screenshot session, so it was not used as verification evidence.
- An authenticated production collection/refresh was deliberately not invoked from this session because the access code was not read or transmitted. The deployed path is covered by the local no-MiniMax end-to-end request; MiniMax-backed production latency remains a post-deploy user check.
- Service-worker recovery deployment `dpl_8ZMfkhAPvP5FjpAw6VPUe632yHfy` is Ready and aliased to `https://preddit-indol.vercel.app`. It fixes the v5 cache fallback that could serve the cached home document to a failed stylesheet or script request, causing an unstyled white page. The v6 worker keeps static asset caching, clears prior shell caches on activation, and the client reloads once when the replacement worker takes control.
- Production verification confirmed `/sw.js?v=6` serves `preddit-shell-v6`; the live home document links to `/_next/static/chunks/0l-puv-2t5a07.css`, which returns HTTP 200 with `Content-Type: text/css; charset=utf-8`. Vercel's production build passed compilation and TypeScript checks. The browser-side offline fallback branch cannot be reproduced against a healthy network without intentionally severing it.
- Detail-motion and PWA-icon deployment `dpl_5NZ1XWFayxZoi7NriDMbasaJNaid` is Ready and aliased to `https://preddit-indol.vercel.app`.
- This update passed 93 tests across 15 suites, TypeScript, ESLint with zero warnings, and the Next.js 16.2.10 production build locally and on Vercel.
- Production checks at 390x844 used cached feed data only: the favorites count is unfilled, the new `v=5` icon asset is served from production, and a directly opened detail route is visible at `x = 0` before returning to the feed. Both reduced-motion and `no-preference` branches were exercised; browser navigation does not expose an intermediate entry frame, so the normal slide trajectory remains a physical-device visual check. No refresh or MiniMax request was made; physical iOS safe-area verification remains unavailable.
- Final visual-hierarchy and detail-route repair deployment `dpl_4mZdDjpq2GkQFSKFeVpvmboXZq25` is Ready and aliased to `https://preddit-indol.vercel.app`.
- This update passed 93 tests across 15 suites, TypeScript, ESLint with zero warnings, and the Next.js 16.2.10 production build locally and on Vercel.
- Production checks at desktop and 390x844 used cached feed data only: the home feed has a plain contrast-based wordmark, borderless shadow-free key fills, and no repeated header/briefing/table rules; the favorites sheet opens and closes correctly; a directly opened detail route renders at `x = 0` and its return action restores the feed. No browser console errors were observed. A populated detail page was not opened because its discussion summary may call MiniMax; physical iOS safe-area verification remains unavailable.
- Borderless-control and scanline-wordmark refinement deployment `dpl_HrFFqsM1Xtk4dZwAzC27nzJXsq8e` is Ready and aliased to `https://preddit-indol.vercel.app`.
- The local and Vercel Next.js 16.2.10 production builds passed. Production desktop and 390x844 cached-feed checks confirmed filled controls and tags no longer have outer borders, the refreshed wordmark has no enclosing frame, refresh time remains complete, and the browser console has no application errors.
- Blue HUD skin production deployment `dpl_ANVm16dozpHeDBUJSyTJ8H1JtxZD` is Ready and aliased to `https://preddit-indol.vercel.app`.
- This update passed 93 tests across 32 suites, TypeScript, ESLint with zero warnings, and the Next.js 16.2.10 production build locally and on Vercel.
- Production Browser checks used existing cached feed data only and did not call `/api/refresh` or MiniMax. Desktop and 390x844 checks confirmed the icon-only refresh control with a complete refresh time, one briefing label, no `AI 与创业信号` tagline or `查看详情` CTA, blue favorites sheet, direct post links, and no application console errors. A physical iOS Safari safe-area inset was not available in this environment.
- Mobile header and font-alignment deployment `dpl_1263MjEyuhBLHa73z8qW4Q3MERK8` is Ready and aliased to `https://preddit-indol.vercel.app`.
- This update passed 92 tests across 14 files, TypeScript, ESLint, and the Next.js 16.2.10 production build locally and on Vercel. Production Browser checks at 390x844 confirmed the shared monospace stack for feed rows, favorites, and post detail; the detail header has explicit `padding-bottom: 0`. Visual QA used cached data only and did not call `/api/refresh` or MiniMax. A physical iOS Safari safe-area inset was not available in this environment.
- Terminal-skin production deployment `dpl_HAvGBN3yuwKCqxmuJfAdWd1Ry86x` is Ready and aliased to `https://preddit-indol.vercel.app`.
- Terminal-skin update passed: 92 tests across 14 files, TypeScript, ESLint, and the Next.js 16.2.10 production build. Production Browser checks at 390x844 passed for the populated feed, favorites sheet, and a post-detail navigation; no framework error overlay or application console errors were observed. The only console warnings were the browser's reduced-motion notices.
- Vercel deployment inspection confirmed the production alias. The one-hour error-log query returned no logs.
- HN-first production deployment `dpl_iDscbmMfTjN9c2hpvNR99hMViEKs` is Ready and aliased to `https://preddit-indol.vercel.app`.
- The Vercel production build passed with Next.js 16.2.10. Direct HTTP verification from this environment timed out, so availability was verified through Vercel deployment inspection rather than a browser response.
- HN-first source-quality implementation passed: 92 tests across 14 files, TypeScript, ESLint, and the Next.js 16.2.10 production build.
- Translation-cache regression coverage passed for complete reuse, partial reuse, source-change invalidation, malformed/oversized input, and full-set briefing synthesis.
- HN-first source-quality coverage now includes Top/Best/New/Ask/Show collection, reserved channel diversity, partial list/item failures, stable channel behavior, direct HN route selection, and unchanged HN translation reuse.
- Full suite after translation-cache implementation passed: 86 tests across 13 files. TypeScript, ESLint, and the Next.js production build passed.
- Translation-cache deployment `dpl_4HQQWg2V65tpR9MMurbLYQmtabNU` is Ready and aliased to `https://preddit-indol.vercel.app`.
- Feed-category navigation regression tests passed: valid/invalid URL parsing and category URL generation.
- Browser interaction verification passed for `讨论`: opening the sixth filtered post at `scrollY=818` and returning preserved `?category=discussion`, the active filter, and `scrollY=818`; no application console errors were observed.
- Full suite after the category-return repair passed: 80 tests across 12 files. TypeScript, ESLint, and the Next.js production build also passed.
- Category-return repair deployment `dpl_GNymn3Ey8PZFT8y1WdqLxK41CNCh` is Ready and aliased to `https://preddit-indol.vercel.app`.
- HN cached-link repair regression suite passed: 5 tests covering external URL recovery, already-current URLs, Ask HN fallback, lookup failure, and unsafe URLs.
- Full suite after the HN detail-link repair passed: 77 tests across 11 files.
- TypeScript (`npx tsc --noEmit --pretty false`) and ESLint (`npm run lint -- --max-warnings=0`) passed after the repair.
- Local and Vercel production builds passed with Next.js 16.2.10.
- Production deployment `dpl_G8JnvWxF9iYAuRPSRzV5d7BmhevE` is Ready and aliased to `https://preddit-indol.vercel.app`. Direct HTTP verification from the local environment timed out after deployment, so the alias state was verified through Vercel rather than a browser response.
- The user subsequently confirmed the repaired HN detail-page outbound-link behavior in production.
- Full suite previously passed: 66 tests across 9 files.
- After the latest timeout/logo fixes, targeted MiniMax suite passed: 38 tests.
- TypeScript (`npx tsc --noEmit`) passed.
- ESLint (`npm run lint`) passed.
- Vercel production build passed.
- Production `/sw.js` contains `preddit-shell-v4`.
- Production refresh returned HTTP 200, source `hackernews`, and 15 translated items in about 48 seconds.
- HN outbound-link regression tests cover external URLs and missing/unsafe URL fallback. Discussion-provider tests cover ranked ordering, invalid/deleted comments, the three-comment limit, and empty discussions.

## Improvement batch — 2026-07-22

### Changes

1. **IndexedDB feed fallback** — `src/lib/storage/idb-storage.ts` added. Feed is written to both `localStorage` and IndexedDB after each successful refresh. On load, if `localStorage` has no feed, the app attempts legacy `v1` migration, then falls back to IndexedDB.
2. **Dismiss controls** — `RefreshStatus` and storage-alert now have close (×) buttons with `onDismiss` callbacks. CSS added for `.error-dismiss` and `.storage-alert-dismiss`.
3. **React.memo PostList** — `PostList` component wrapped with `memo` to skip re-renders when `items` reference is unchanged.
4. **CSP fix** — `next.config.ts` `script-src` now includes `'unsafe-inline'` (required for Next.js hydration inline scripts). `connect-src` simplified to `'self'` (all external API calls are server-side).
5. **Translation cache bug fix** — The merged `/api/refresh` path previously stripped `fingerprint` from cached entries (setting it to `""`), causing `reusableTranslationsForPosts` to reject every entry and forcing full MiniMax retranslation on every refresh. Fixed by passing `cachedTranslations` directly with original fingerprints preserved. Unused `reusable` variable and `reusableTranslationsForPosts` import removed.

### Verification

- TypeScript: zero errors.
- Full test suite: 23 files, 119 tests, all passed.
- Core cache chain audited end-to-end: client `readTranslationCacheFromBrowser` → server `cachedTranslations` passthrough → `reusableTranslationsForPosts` triple validation (cacheVersion + postId + fingerprint) → `enrichPosts` full/partial reuse → MiniMax `translate` filters by `reusableIds`.
- Briefing cache: `feedSignature` + `cacheVersion` double validation confirmed intact.
- CSP `'unsafe-inline'` verified: React hydration works, buttons are interactive.
- Deployed to Vercel production: `https://preddit-indol.vercel.app`.

## Known limitations and risks

- Reddit RSS is deliberately inactive because Vercel cannot reliably fetch it. Reddit community coverage will not return until an approved API provider is implemented.
- HN, TechCrunch, and GitHub have different editorial and technical biases. The deterministic score is deliberately conservative but needs periodic calibration against the user's actual saves, clicks, and false positives; it is not a semantic fact-checker.
- Product Hunt is active through its server-side token. GitHub works without a token but can hit unauthenticated Search API limits; configure a server-side `GITHUB_TOKEN` before relying on it for frequent refreshes.
- MiniMax latency and structured-output reliability vary. The fallback briefing prevents completed translations from being discarded, but per-post translation failures can still make a refresh fail after bounded retries.
- Translation reuse is exact-source-text based. Semantically similar posts with different IDs/URLs are still translated independently; title/body/permalink changes invalidate a cached translation, while ranking and engagement changes do not.
- Refresh remains a synchronous HTTP request. It is acceptable under the current 240-second function budget, but a future durable job/polling architecture may be preferable if sources or item counts grow materially.
- No server database means saved items do not sync across devices and can be lost with browser storage. This is currently intentional. IndexedDB provides a secondary store for feed data only; translation cache and favorites remain `localStorage`-only.
- This directory was not a Git repository at the last check, so deployment history currently lives in Vercel rather than commits.

## Next planned work

### Later: Reddit API application

The user plans to log into Reddit in the built-in Chrome browser in a future session and wants step-by-step help understanding the application form. Before submitting:

1. Browse and verify Reddit's current developer/API policy and the exact form requirements; policies are time-sensitive.
2. Help choose the correct non-commercial/personal application type and accurately describe Preddit as a private, manual-refresh personal reading and translation tool.
3. State that data is used to fetch selected public startup/AI discussions, translate/summarize for one user, and is not resold or used for model training.
4. Confirm callback/redirect URI requirements based on the API flow actually selected.
5. Avoid overclaiming functionality or request volume. Document intended subreddits, expected manual refresh frequency, caching/deduplication, and attribution/link-back behavior.
6. Store client credentials only in local/Vercel server environment variables. Never place them in client code, screenshots, worklogs, or chat output.
7. Implement a new provider behind the existing normalized provider interface, retain the HN provider as a parallel source, then verify against Vercel production.

### Later product work

- Review several real production refreshes against saved/clicked items, then tune source quotas, quality thresholds, and the new-discovery target from observed relevance and diversity rather than intuition.
- Add `GITHUB_TOKEN` if GitHub rate limits are observed, and monitor Product Hunt's live contribution and API access before changing its source quota.
- Evaluate safe, allowlisted external-page metadata extraction only after defining SSRF, redirect, content-size, robots/rights, and latency policies.
- Evaluate whether a standard MiniMax model improves translation accuracy over highspeed using a fixed bilingual benchmark before changing production.
- Consider durable refresh jobs only when synchronous latency becomes materially disruptive.
- Consider optional encrypted/server sync only if cross-device favorites become important; preserve device-local mode.

## Continuation checklist for a new session

1. Read this file and `README.md`.
2. Inspect current files before editing; Next.js 16.2.10 local docs in `node_modules/next/dist/docs/` are authoritative for framework APIs.
3. Do not expose `.env.local`, `minimax-api.txt`, Vercel secrets, or the access code.
4. Treat https://preddit-indol.vercel.app as the stable user-facing address; preview deployment URLs are disposable.
5. Run relevant tests, TypeScript, lint, and build before production deployment.
6. After deployment, verify both the production alias and one authenticated `/api/refresh` request.
