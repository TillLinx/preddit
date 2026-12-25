# Preddit Worklog

Last updated: 2026-12-25 (Asia/Shanghai)

## Product goal

Preddit is a private, mobile-first external startup-information aggregator: it surfaces product launches, customer and market evidence, funding, AI projects, and operator discussions. It is deployed on Vercel and installed from Safari with Add to Home Screen.

The core workflow is manual refresh rather than scheduled reports:

1. Collect and normalize current items from external sources.
2. Deduplicate, score, diversify, and mark recent discoveries versus continuing signals.
3. Reuse device-local translations by source-text fingerprint; send only cache misses to the translation model (Alibaba Cloud Bailian / DashScope).
4. Extract or reuse one cross-post Chinese keyword digest (term + supporting post ids).
5. Save the latest feed, translation cache, seen IDs, refresh time, access code, and favorites on the user's device.

## Production

- Stable production URL: https://preddit-indol.vercel.app
- Vercel project: `tilllind-s-projects/preddit`
- Latest production deployment (2026-12-23): `https://preddit-hr77j3eto-tilllind-s-projects.vercel.app`, Ready and aliased to the stable URL. Deployment steps live in `AGENTS.md` → Deployment.
- Active production collection sources are Hacker News, TechCrunch RSS, GitHub repository search, and Product Hunt's official GraphQL API.
- The production home and `sw.js?v=8` returned HTTP 200 after deployment; unauthenticated collection correctly returned HTTP 401.
- Latest measured end-to-end refresh: 12.7 seconds on production Vercel on 2026-12-25 (20 items, `deepseek-v4.1-flash-1214`, thinking disabled for translation and keywords); 18.0 seconds locally on the same day. Earlier high-effort baseline: about 43 seconds locally on 2026-12-20. Model latency varies.
- Vercel refresh route: Node.js runtime, dynamic, `maxDuration = 240`.
- Production refresh is protected by `PREDDIT_ACCESS_CODE`. Never commit or print its value.
- Alibaba Cloud Bailian (DashScope) API key is server-only. Never expose it to the browser or commit its value.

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

### Translation and keyword digest

- Translation and keyword extraction run through Alibaba Cloud Bailian's OpenAI-compatible DashScope endpoint (`https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`) with `DASHSCOPE_API_KEY` and `DASHSCOPE_MODEL` (default `deepseek-v4.1-flash-1214`). Since 2026-12-25 translation and keyword requests send `enable_thinking: false`; discussion summaries keep `reasoning_effort: high`. Setting `DASHSCOPE_REASONING_EFFORT` to `low`/`high`/`max` sends that `reasoning_effort` for all calls; `off`/`none` disables thinking for translation/keywords and omits the field for discussion summaries. Thinking tokens count against `max_completion_tokens`. Swapping the model only requires editing `DASHSCOPE_MODEL` and redeploying with the same key; the cache version includes the model name so the next refresh retranslates once. Translation cache version is `${TRANSLATION_PROMPT_VERSION}:${DASHSCOPE_MODEL}` (current: `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`).
- Posts are translated in chunks of 3 with up to 5 requests running concurrently.
- The translation prompt treats source content as untrusted data, preserves names/numbers/URLs, prohibits invented facts, and requests Chinese title, body, summary, idea signal, evidence, signal strength (`strong`/`watch`/`context`), and category.
- JSON responses are schema-validated, IDs must correspond exactly, Markdown fences and small surrounding commentary are tolerated, and invalid chunks are retried/split into smaller chunks.
- Translation ID validation accepts the safe provider-namespaced IDs used by Hacker News, TechCrunch, GitHub, and Product Hunt. It no longer rejects every newly added non-HN source before a MiniMax request is made.
- After cache-miss translations finish, the translation model receives bounded Chinese summaries, evidence, categories, and source labels and extracts 6–10 keywords: `{"keywords":[{"term","post_ids"}]}`. Each keyword must be supported by at least one input post id. This replaced the former free-text daily briefing (2026-12-23 user decision). Cached raw source bodies are not sent again for keyword extraction.
- The keyword digest has a separate 60-second request deadline and tolerant parsing: unknown post ids are dropped, terms are trimmed/merged by case-and-space-insensitive key and capped at 16 chars, at most 12 keywords survive. If the request times out or returns invalid structure, the refresh still succeeds with `keywords: []` and the home page shows a visible neutral fallback line (`关键词暂不可用 · 本轮按分类浏览`).
- The keyword digest cache version is `${KEYWORD_PROMPT_VERSION}:${model}` (current: `2026-12-23-keywords-v1:deepseek-v4.1-flash-1214`), separate from the per-post translation cache version so changing the keyword prompt never forces retranslation. Cached digests are reused only when all translations are reusable and the feed signature matches.
- Accuracy is more important than minimizing latency. Do not remove source-grounding, ID validation, or the second-stage keyword extraction without discussing the tradeoff.
- The browser persists up to 180 validated translation entries for 30 days and up to 400 seen IDs. A translation cache key includes prompt/model version plus source, ID, channel, permalink, title, and body, but excludes ranking/engagement metadata and `updatedAt`; ranking movement or a new comment count does not force retranslation.
- The client sends only cache entries applicable to the newly collected set. If all selected source text is unchanged and the set is the same in a different order, the cached keyword digest is reused with zero model calls. If only part of the feed changed, the translation model receives raw text only for cache misses plus a bounded Chinese-summary context for keyword extraction. Invalid, malformed, duplicate, mismatched, stale, or oversized cache input is ignored rather than trusted.

### PWA and local data

- The app has a web manifest, generated icons, Apple touch icon, and service worker.
- Feed data is persisted in `localStorage` (primary) with an IndexedDB fallback (`preddit` database, `feed` object store) for quota-exceeded devices. Legacy `preddit:feed:v1` keys are migrated to the current `v2` key on first load and removed after successful migration.
- Current service-worker cache name: `preddit-shell-v8`. Hashed `/_next/static/*` and `/icons/*` assets are cache-first; documents and other same-origin GETs stay network-first with offline cache fallback; `_rsc` requests bypass the worker. Only document navigations may receive the offline HTML fallback; a static asset failure never returns HTML. Increment the cache name when shell caching behavior or critical visual assets need forced refresh.
- Generated PWA, Apple touch, and maskable icon assets use the current black/cyan palette. Their manifest URLs include `v=5` so installed clients request the refreshed icon files.
- Latest feed, refresh time, favorites, optional access code, translation cache, and seen-ID history are stored in browser `localStorage`; IndexedDB serves as a secondary feed store when `localStorage` is full; there is no application database and no cross-device sync.
- Clearing Safari website data removes local feed/favorite data.
- Favorites use one consistent star icon in detail and library interactions.
- Hacker News detail pages lazily fetch up to three valid top-level comments in HN's ranked display order and ask the translation model for a brief Chinese `热门讨论` summary. Results are cached locally per post and do not add work to the main feed refresh.
- The selected feed category is encoded in the home URL (for example `/?category=ai_trend`). Returning from a post detail therefore restores both the selected category and the browser history scroll position. Unknown category values safely fall back to `all`.
- Opening a post from the feed or favorites uses the already-held local post record in an immediate client-side detail layer. It writes `/post/[id]` through the native History API, restores the previous feed state on browser back, and leaves direct detail URLs as standalone routes for reloads and shared links.

### UI decisions already approved

- The visual skin is a monochromatic dark-blue HUD reading surface: the keyword heat card is the one primary display plane, posts remain an open continuous signal stream, and existing controls use compact dark-blue key plates without outer borders. No dashboard data, status bars, clocks, or product modules were added.
- Error panels (`RefreshStatus`) and storage-quota alerts have dismiss (close) buttons. `PostList` is wrapped with `React.memo` to avoid unnecessary re-renders.
- The `preddit` wordmark uses restrained blue luminance against the page surface. It has no scan texture, underline/readout trace, enclosing frame, or colored leading-letter treatment.
- Refresh time is inline to the left of the refresh button.
- The header preserves `preddit`, refresh time, and icon-only actions in the order refresh, favorites, then access lock. The three compact controls use a 6px radius and tooltips; the former `AI 与创业信号` tagline and redundant post `查看详情` CTA were removed; whole-row post navigation remains intact.
- The `preddit` wordmark uses a local industrial display-font fallback stack rather than the feed's monospace text. The former `DAILY BRIEFING` eyebrow and `今日简报` briefing card retired 2026-12-23.
- The keyword heat card is a flat `--surface` card with a conclusion heading (`今日关键 · 词1 / 词2`), a mono caption (`按覆盖篇数` · `本轮 N 篇`), and ranked keyword rows: bar length is post coverage, green `M 强` / amber `K 观察` counts mark attention-worthy keywords (strong wins over watch, no badge for context-only). v1 is read-only (no click-to-filter). Refresh time appears only in the header, not the caption (2026-12-23 user dedupe).
- Favorites library opens as a bottom sheet and says `数据保存于该设备`.
- The favorites sheet uses native vertical scrolling. Full-sheet swipe-to-dismiss is intentionally absent because it intercepted touch scrolling and hid newer saved items; close remains available via the close button, backdrop, and Escape.
- The favorites count is a bare cyan number at the star corner, not a filled badge.
- Post-detail and favorites star controls use the same dark-blue key material as the feed actions.
- Detail-page Chinese body text is 13px.
- Product Hunt source tags use `PH · Prod launches` for compact scanning; the outbound action continues to use the full `Product Hunt` name.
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

## Provider switch — 2026-12-20

### Changes

1. **Translation provider switched to Alibaba Cloud Bailian (DashScope)** — `src/lib/translation/minimax.ts` is replaced by `src/lib/translation/dashscope.ts` (`DashScopeTranslator`, `DashScopeError`). Endpoint: `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`. Env vars: `DASHSCOPE_API_KEY` and `DASHSCOPE_MODEL` (`deepseek-v4.1-flash-1214`); every request sends `reasoning_effort: "high"`. Error envelopes `{ error: { code, message } }` are normalized without exposing upstream detail. Response bodies are capped at 256 KiB because non-streaming thinking responses include `reasoning_content`. Briefing timeout raised to 60s, discussion timeout to 30s, discussion output budget to 4096 tokens.
2. **Briefing truncation fix** — the server no longer slices the briefing `summary_zh` at 300 characters mid-sentence. The prompt asks for at most 600 characters in complete sentences; `boundBriefingSummary` accepts up to 1,000 characters and, if a safety cap is ever hit, cuts at the last sentence boundary (or appends an ellipsis when no boundary exists). Verified live: the 20-item briefing summary was 560 characters and ended with `。`.
3. **Cache and protocol updates** — `TRANSLATION_PROMPT_VERSION` bumped to `2026-12-20-signal-v2`; default model constant `DEFAULT_DASHSCOPE_MODEL = "deepseek-v4.1-flash-1214"`; collection token signing falls back to `DASHSCOPE_API_KEY`; refresh error code `MINIMAX_FAILED` renamed `TRANSLATION_FAILED`; unconfigured notice reads `翻译服务尚未配置，当前显示原文`.
4. **Docs and config** — `.env.example`, `README.md`, and this worklog now reference the new provider and env names. `.env.local` was updated locally (gitignored).

### Verification

- Live DashScope probe confirmed `deepseek-v4.1-flash-1214` with `reasoning_effort: "high"` returns HTTP 200 on the pay-as-you-go compatible endpoint.
- `npx vitest run`: 23 files, 126 tests passed (48 DashScope tests, including long-briefing and sentence-boundary coverage).
- `npx tsc --noEmit`, `npm run lint -- --max-warnings=0`, and `npm run build` passed.
- Local `next dev` end-to-end: authenticated `POST /api/refresh` returned HTTP 200 in 42.5s with 20/20 items translated and a 560-character briefing ending with `。`; `GET /api/discussion/hn_48981136` returned HTTP 200 with a 3-comment summary. Local probe used HN and TechCrunch only (`GITHUB_TOKEN` and `PRODUCT_HUNT_TOKEN` are not in local `.env.local`).
- Production Vercel env vars and deployment: pending user confirmation.

## Performance, UI and content-fetch optimization — 2026-12-20

### Changes

1. **Client runtime slimmed** — removed `motion` (framer-motion) and Tailwind CSS (zero utility usage; `postcss.config.mjs` deleted). Detail slide-in and favorites sheet now use CSS transform/opacity transitions (220ms/240ms `cubic-bezier(.32,.72,0,1)`, reduced-motion falls back to a 120ms fade); closing waits for the transition before history/back. Home page weight dropped from ~245KB to ~205KB gzip (JS+CSS); CSS dropped from 21KB to 15KB raw.
2. **Navigation and data-path speed** — category filter uses `history.replaceState` (preserves existing `history.state`, adds `predditCategory`) and popstate restores category from the URL; no RSC request per filter click (verified zero network requests). Feed and favorites snapshot parsing is cached per snapshot string; `PostDetail` skips feed parsing when `initialItem` is provided; detail links use `prefetch={false}`; `Intl.DateTimeFormat` is module-level.
3. **Hydration and direct-route states** — server-rendered shell shows a neutral skeleton until hydrated (no flash of `还没有内容…`); direct `/post/[id]` loads show `正在读取本地内容…`, fall back to IndexedDB when localStorage has no feed, and only show `找不到这篇帖子` after local data is confirmed missing.
4. **Service worker** — `preddit-shell-v8` (`/sw.js?v=8`): `/_next/static/*` and `/icons/*` cache-first; documents/RSC remain network-first with offline cache fallback; `_rsc` requests bypass the worker so cached router payloads cannot reference stale hashed chunks.
5. **UI and layout aligned to `DESIGN.md`** — new root `DESIGN.md` records the contract (system sans for reading text, monospace for time/numbers/labels, six-step type scale 11/12/13/15/18/22, 4px spacing, 42rem centered column, 49em measure, no gradients/shadows/blur, motion parameters, preserved approved decisions). Home: one horizontal row of category chips with counts replaces the duplicated three-column signal counters; post rows show source + category + new + time with thin-line separators instead of the decorative timeline. Detail: 22px H1, 15px summary, 13px/1.8 body, flat signal/evidence/discussion blocks with semantic left hairlines, original post summary collapsed in `<details>`, solid sticky bar, Escape closes the overlay, background feed is inert and body scroll is locked.
6. **Content fetching quality** — TechCrunch RSS titles are HTML-entity decoded (`&#8217;` etc.). GitHub provider runs three topic searches in parallel (`artificial-intelligence`, `llm`, `ai-agents`), requires a description ≥20 chars, and drops `awesome` lists. HN item fetch concurrency 8→12. Signal detection strips URLs before keyword matching (an `openai` path segment no longer counts as AI), weights titles ×2, tightens pain vocabulary, excludes generic Ask HN questions without a commercial signal, and keeps topic-filtered GitHub projects with descriptions.
7. **External page metadata enrichment (simplified, user-approved)** — after selection, posts with body <160 chars and an eligible external URL get a bounded metadata fetch: `og/meta` title and description (≤200 chars) + article/main first paragraph (≤400 chars), joined into body ≤800 chars. Safeguards: http/https only; private/loopback/link-local/CGNAT/multicast IP rejection including IPv6 and IPv4-mapped forms; DNS validated once and the connection pinned to that address via a custom `lookup` (honors `autoSelectFamily` `all: true`); manual redirects ≤3 with re-validation per hop; 5s per-request timeout, 8s total budget, 192KB body cap, HTML-only; concurrency 4; blocked hosts (HN, GitHub, social/video, Reddit); 1h in-memory cache; failures silent. `/api/hn-link/[id]` server route restores outbound-link repair for stale HN discussion permalinks under CSP `connect-src 'self'`.

### Verification

- `npx vitest run`: 25 files, 139 tests passed (added entity decoding, URL-stripped relevance, Ask HN/GitHub relevance, external-page extraction/SSRF/redirect/pinning, GitHub multi-query).
- `npx tsc --noEmit`, `npm run lint -- --max-warnings=0`, `npm run build`: passed.
- Production build served locally + headless Edge CDP: home gzip 245KB→205KB; SSR HTML shows skeleton / detail loading state (no misleading empty/missing text); category click 0 network requests and URL mirrors `?category=`; detail overlay opens with background inert and closes on Escape; favorites sheet toggles visible/hidden with `inert` when closed; no horizontal overflow at 390px; desktop 1440 and mobile 390 screenshots reviewed.
- Live refresh: HTTP 200 in 54.5s with enrichment enabled; `dyz.io` metadata filled a previously empty HN body; GitHub returned 5 items; TechCrunch titles decoded; math-paper URL false positive and `Intentional Typos` Ask HN excluded; `/api/hn-link/hn_50941287` returned 200 with the external URL and 401 without the access code.
- Production release (2026-12-20): added `DASHSCOPE_API_KEY`, `DASHSCOPE_MODEL`, `GITHUB_TOKEN` to Vercel Production, removed stale `MINIMAX_API_KEY`/`MINIMAX_MODEL`, deployed with `vercel --prod`. Verified on https://preddit-indol.vercel.app: home 200 with SSR skeleton, `/sw.js?v=8` serves `preddit-shell-v8`, unauthenticated `/api/collect` and `/api/hn-link/...` return 401, authenticated `/api/refresh` returned 200 in 82s with 20/20 translated items and `translationCacheVersion` `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`.
- Not done: refresh chunk/concurrency tuning (kept 3 posts/chunk, 5 concurrent, `reasoning_effort: "high"` per user setting) — benchmark later. Git commit/push not performed.

## Design system alignment and mobile-app redesign — 2026-12-22

- Contract: `DESIGN.md` rewritten to defer to Personal-System `knowledge/ai/design-system.md` (contract A–H). Deep-blue monochrome HUD skin and pure-black base retired. Tokens now use the baseline nine-step neutral gray (`--bg #0d0f12`, `--surface #161a1f`, `--surface2 #1c2128`, `--line #23282f`, `--line2 #2f353d`, `--ink #e8ebee`, `--ink2 #c2c8cf`, `--mut #8b949e`, `--dim #6b7280`) plus semantic roles: green `#3fb950` (new-discovery badge, strong signal bar/label, new count, active favorite star), amber `#d29922` (watch signal, storage alert), red `#f85149` (error panels), neutral (structure, active chip, context signal, hot-discussion block). User ruling 2026-12-22: gradients, shadows and backdrop blur are allowed; used for the sticky app bar and detail bar (translucent + blur), favorites backdrop blur + sheet shadow, and the briefing card gradient.
- Tags: source tag is a neutral chip (surface2 + border, 4px/8px padding, 3px radius); category stays plain muted text; new discovery is a green badge with a dot; time is right-aligned mono. Detail meta and favorites list use the same chip.
- Mobile PWA: sticky blurred app bar with safe-area-top (92% base + blur); briefing card 6px radius; chips 40px min-height (horizontal scroll below 640px, wrap at ≥640px); one column geometry for feed, detail bar, detail article and favorites sheet (42rem, 16px padding <640px / 24px ≥640px, content 624px = 48 full-width chars; old 42rem/40rem/49em mix removed); `html { scrollbar-gutter: stable }` removes the overlay-open horizontal jump; access-code input 18px on narrow screens (iOS zoom); manifest/layout theme color `#0d0f12`; icons regenerated in the new palette (`?v=6`). Signal blocks carry a text level (强 / 观察 / 背景) in addition to color; context bar and evidence rule use `--dim` (≥3:1 on the surfaces); hot-discussion block is a plain neutral card.
- Verification: `npx vitest run` 25 files / 141 tests passed; `npm run lint -- --max-warnings=0`; `npm run build`; local production build + headless Edge CDP at 1440×900 and 390×844 with mock feed (screenshots in gitignored `output/redesign/`): feed, briefing, rows, detail bar/back button, detail article and favorites sheet all share left edge 401px in both feed and overlay states; chips no longer clip on desktop (`flex-wrap`), tag and badge heights both 21px, sticky header stays at top after scroll, no horizontal overflow at 390px, signal labels render `创业信号 · 强/观察/背景`.
- Released 2026-12-22: `https://preddit-4y3jsqu7z-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; manifest theme/background `#0d0f12` with icons `?v=6`; deployed CSS carries `--bg #0d0f12`, backdrop-filter and `#3fb950`; unauthenticated `POST /api/collect` and `GET /api/hn-link/hn_1` return 401; authenticated `POST /api/refresh` returned 200 `translationStatus: "translated"`, cache version `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items. Real-device safe-area and iOS focus-zoom behavior are not yet confirmed on a phone.
- Follow-up fixes from real-phone feedback (deployed 2026-12-22): reading paragraphs justified (`text-align: justify; text-justify: inter-ideograph`; `text-justify` is ignored by Safari, harmless) on briefing body, post summaries, and detail summary/signal/body/discussion/evidence; "原帖摘要" foreign source excerpt and untranslated fallback text (`.is-raw` on post list summary and detail body) stay left-aligned; headings, tags and buttons untouched. Source tag abbreviations: GitHub→GH, TechCrunch→TC, Product Hunt→PH (detail outbound button still uses the full name). `.post-meta` split into a wrapping left tag group and a right-aligned non-wrapping time (`line-height: 21px`), so long tags no longer push the time onto its own line. `DESIGN.md` updated (justify rule, abbreviations, lucide-react registered with 6 icons); `AGENTS.md` visual contract points to the Personal-System baseline as authority. Personal-System `design-system.md` C section gained the justified-text clause and `design-taste.md` recorded the preference.
- Follow-up verification: `npx vitest run` 25 files / 143 tests passed (label-compression test and raw-fallback class test added); `npm run lint -- --max-warnings=0`; `npm run build`; local 390×844 screenshots (`output/redesign/mobile-home-check.png`, `mobile-meta-check.png`, `mobile-detail-check.png`): computed `text-align: justify` on briefing/summary/detail body, `GH · AI projects` row fits with time at top-right (right edge 374px = content edge), `PH · Product launches` keeps time top-right while the 新发现 badge wraps under the tag group, no horizontal overflow.
- Follow-up release (first deploy `preddit-fjh8zeka5`, then raw-fallback fix): final `https://preddit-bwjm47yhb-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app. Post-deploy checks on the first deploy: home 200 with SSR skeleton; CSS chunk carries `text-align:justify` and `post-meta-tags`; `sw.js?v=8` serves `preddit-shell-v8`; manifest theme `#0d0f12`; unauthenticated `/api/collect` and `/api/hn-link/hn_1` return 401; authenticated `POST /api/refresh` returned 200 `translated`, cache `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items. Checks on the final deploy: home 200 with skeleton, CSS carries `is-raw` as well, sw v8, 401s; authenticated refresh not re-run (same env, verified on the earlier deploy same day).

## Motion polish — 2026-12-22

- 做法参考 Personal-System `knowledge/ai/design-system.md` 十六节（React Bits）的 Rubber Segment 与 Pulse Heart；vanilla 实现，不装依赖（不引入 motion／hugeicons）。
- 分类 chip 选中板：新增 `.category-thumb` 单一高亮块，`CategoryFilter` 按按钮 offset 测量定位；选中变化时 WAAPI 三关键帧滑动（280ms `cubic-bezier(.32,.72,0,1)`，前缘 88%／后缘 38% 错拍，横向拉伸封顶 112%、途中高度 94%、落位复原）；中途改选从当前帧矩阵接管；`resize` 与 `ResizeObserver` 无动画重定位；reduced motion 直接跳位；选中分类无对应 chip 时隐藏高亮块。高亮块盖在 chip 底板之上、文字之下（`.category-filter` 加 `isolation: isolate`，按钮 `> span` z-index 2），激活 chip 自身边框与底色透明由高亮块承载。筛选内容仍同帧立即切换。
- 收藏星标点按反馈：`favorite-button` 的星标包进 `.favorite-star` span，收藏成功后在 span 上播放 29 点采样弹簧（刚度 1024、阻尼 28.8、质量 1 → ω=32、ζ≈0.45，320ms）：收藏压到 0.8 回弹峰值约 1.04，取消压到 0.9 回弹约 1.02；只动 transform；连点从当前帧 scale 接管；存储失败回滚不播放；reduced motion 跳过。
- 新文件：`src/lib/motion.ts`（关键帧纯函数与参数：`buildChipThumbKeyframes` / `buildStarPulseKeyframes` / `prefersReducedMotion`）。`DESIGN.md` 动效节与变更记录已先行登记参数。
- Verification: `npx vitest run` 28 files / 156 tests passed（新增 motion、category-filter、favorite-button 三个测试文件共 13 个用例）；`npx tsc --noEmit`；`npm run lint -- --max-warnings=0`；`npm run build`。Local production build + headless Edge CDP at 1440×900 and 390×844 with mock feed（最终代码 10 项断言全过，证据在 gitignored `output/motion-check/results-2.json` 与 `*-paused.png` 冻中段截图）：thumb 与激活 chip 对齐误差 ≤0.11px；280ms 三帧全 transform；首帧即过滤内容；星标关键帧 min 0.8 / max 1.0415，取消 min 0.9 / max 1.0207；连点在飞 scale 0.86 接管无跳变（连续帧差 0）；reduced motion 下 chip 零动画直达、星标零动画；移动端横向滚动内滑动正常且页面无横向溢出；无 console 错误。
- Not done: iOS 真机观感未验证；git commit/push 与 Vercel 部署未执行，等用户指示。

## Detail focus, favorites return, PH label — 2026-12-22

- Product Hunt 标签频道名缩为 `Prod launches`（`PH · Prod launches`）；映射在 `src/lib/posts/sources.ts` 的 `tagChannels`，未映射频道回落原 subreddit；详情外链按钮仍用全名 `Product Hunt`。
- 详情初始焦点：`PostDetail` 覆盖层打开时聚焦 H1 标题（`tabIndex=-1`，`.detail-article h1:focus { outline: none }`），不再聚焦返回键；修复移动端首次进入详情时返回键被 `:focus-visible` 描出焦点环。键盘 Tab 的 focus-visible 描边不变。
- 收藏库往返：`FeedApp` 记录详情来源（`returnToFavoritesRef`），从收藏库打开的详情在 popstate 关闭后重新打开收藏库；从信息流打开的不受影响。
- 契约：`DESIGN.md` 布局（帖子行标签、详情焦点、收藏库重开）与变更记录已更新。
- Verification: `npx vitest run` 30 files / 160 tests passed（新增 `post-detail.test.tsx` 焦点用例、`feed-app.test.tsx` 收藏库往返 3 用例含前进导航，更新 post-list 标签断言）；`npx tsc --noEmit`；`npm run lint -- --max-warnings=0`；`npm run build`。Local production build + headless Edge CDP（1440×900 与 390×844，mock feed）14 项断言全过（证据在 gitignored `output/motion-check/results-3.json`、`mobile-detail-noring.png`、`mobile-favorites-reopened.png`）：双端标签 `PH · Prod launches`；详情打开 activeElement 为 H1、零 focus-visible 按钮；收藏库打开→进详情→返回→收藏库重开（连续两次）、从信息流打开返回不重开；关闭收藏库正常；键盘 Tab 描边仍在；无 console 错误。
- Released 2026-12-22: `https://preddit-nu2ft8m8f-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `2e67fdb` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; deployed CSS chunk contains `.category-thumb` and `.detail-article h1:focus{outline:none}`; deployed JS chunk contains `Prod launches`; unauthenticated `POST /api/collect` and `GET /api/hn-link/hn_1` return 401; authenticated `POST /api/refresh` (merged-path body with `seenIds`) returned 200 in 41.3s with `translationStatus: "translated"`, cache version `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items from hackernews/techcrunch/github/producthunt. Note for future checks: an empty `{}` refresh body falls into the legacy HN path and fails with 502 `TRANSLATION_FAILED` ("Translation accepts at most 25 posts"); the app always sends `seenIds`.
- Not done: iOS 真机 Safari 的焦点行为未实测。

## Wordmark signal sweep — 2026-12-22

- 契约先行：`DESIGN.md` 动效节登记「wordmark 常驻信号扫光」（2026-12-22 用户裁定，同日两次调参）：底字 `--ink2`，绿单带（`--green #3fb950`）105°／宽约字宽 45%／软边／glow 0；待机峰值 70% 不透明度，待机 4s 一趟 1.1s 匀速；刷新中（`refreshStage` 非空）1.8s/趟；刷新成功 0.9s 峰值 100% 闪一趟后回待机（`animationend` 收尾）；页面不可见或覆盖层（详情、收藏库）打开时暂停；不做 hover；只此层允许 `background-position` 绘制动画；reduced-motion 不降级（用户裁定）；回退条件改为「绿色以外的彩色／glow／待机周期 <3s／与刷新脱钩」；绿色职责表加 wordmark 扫光带。
- 实现：`feed-app.tsx` 给 `<h1 className="wordmark">` 叠 `<span className="wordmark-sheen" aria-hidden="true">preddit</span>`；`data-motion=idle|scanning|done` 由 `refreshStage` / `wordmarkFlash` 派生；`data-paused=true` 由 `pageHidden || activePost !== null || favoritesOpen` 派生；刷新成功调用 `flashWordmark()`，done 由高光层的原生 `animationend`（`wordmark-sheen-flash`）收尾，1600ms 暂停感知兜底计时器（暂停时每 400ms 重排，不在暂停中清除）；`visibilitychange` 维护 `pageHidden`。`globals.css`：`.feed-brand h1` 底字 `--ink2`；`.wordmark-sheen` 用 `-webkit-background-clip: text` + 透明填充 + 300% 背景上 105° 绿色软边带（stops 42.5%／50%／57.5%），三条 keyframes（idle 4s 停到 72.5% 再扫 1.1s／scan 1.8s／flash 0.9s）；h1 尺寸、字重不变，祖先无 transform／will-change。
- 测试：`feed-app.test.tsx` 新增 3 例（可访问名仅一个 preddit ＋ 详情/收藏库打开暂停、关闭恢复；`visibilitychange` 运行时切换 hidden/visible；刷新成功 idle→scanning→done→「animationend」→idle，刷新失败回 idle 不闪）。
- Verification: `npx vitest run` 30 files / 163 tests passed；`npx tsc --noEmit`；`npm run lint -- --max-warnings=0`；`npm run build`。Local production build + headless Edge CDP（1440×900 与 390×844、mock feed，三轮合计 24 项断言：`results-4.json` 9、`results-5.json` 8、`results-6.json` 7）：h1 与 sheen 同框 22px、高光层 `aria-hidden`、底字 rgb(194,200,207)、idle 4s linear、绿带 `rgba(63 185 80 / .7)` 50% 处、scan 1.8s、done 0.9s 用 `rgb(63 185 80)` 且经 animationend 回 idle、收藏库与详情打开暂停/关闭恢复、移动端无溢出、无 console 错误；放大冻结帧 `wordmark-tuned-*.png`。
- 亮度/可读性：首版白叠白在 `--ink` 上仅 +16/+23 级，用户真机反馈「太低调、像看流星」；按顾问复核调参（底字 `--ink2`、待机 4s／1.1s、带宽 45%、刷光改 `--green` 70%／100%，峰值 70% 不提以保留待机与完成幅度差）。
- Released 2026-12-22: `https://preddit-5odlxnpli-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `e1d4d95` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; deployed CSS carries `.wordmark-sheen` and `wordmark-sheen-idle/scan/flash`; deployed JS chunk carries `wordmark-sheen-flash`; unauthenticated `POST /api/collect`, `GET /api/hn-link/hn_1`, `POST /api/refresh` return 401; authenticated `POST /api/refresh` (merged-path body) returned 200 in 34.8s with `translationStatus: "translated"`, cache version `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items from hackernews/techcrunch/github/producthunt.
- Released 2026-12-22 (tune, 绿带版): `https://preddit-3mbzbom6p-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `ab08fb9` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; deployed CSS carries `--ink2` wordmark color, `#3fb950b3` green band, `42.5%–57.5%` stops and `72.5%` idle hold on a 4s cycle; unauthenticated `POST /api/collect`, `GET /api/hn-link/hn_1`, `POST /api/refresh` return 401; authenticated `POST /api/refresh` (merged-path body) returned 200 in 34.5s with `translationStatus: "translated"`, cache version `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items from hackernews/techcrunch/github/producthunt.
- Not done: 调参后 iPhone 真机复看未做（首版已被用户确认在 iPhone Safari 可见、渲染正常）。

## Solid top bars & iOS 26 standalone status bar — 2026-12-22

- 用户裁定：去掉吸顶毛玻璃（参考 Hyperliquid 顶部现状）。`globals.css`：`.feed-header` 与 `.detail-bar` 的 `background: var(--bar-bg)` ＋ `-webkit-backdrop-filter / backdrop-filter: blur(16px) saturate(140%)` 改为 `background: var(--bg)`；`--bar-bg` token 删除；文件头注释同步。`DESIGN.md` 色彩与职责登记改为三处（收藏库遮罩 `blur(4px)` 与弹层顶投影、简报卡渐变保留），布局两处改「实底 `--bg`」，变更记录已记。
- 追加（同日，用户真机反馈 PWA 里仍是模糊）：根因是 iOS 26 对主屏 standalone 的 Liquid Glass 顶部「scroll edge effect」——`apple-mobile-web-app-status-bar-style: black-translucent` 让页面画到状态栏下，系统往那一条叠模糊；Safari 内无此带，与缓存/部署无关（已核线上 CSS 无 blur、首页 no-store；彻底重开 PWA 仍复现）。无 CSS/meta 开关可关；修法：`layout.tsx` 的 `statusBarStyle` 改 `"default"`（内容从状态栏下方开始，状态栏由 `theme-color #0d0f12` 上色，manifest `theme_color` 已一致），`other["apple-mobile-web-app-capable"]="yes"` 补齐；保留 `viewport-fit=cover`；`globals.css` 末尾加 `@media (display-mode: standalone) { html { min-height: calc(100% + env(safe-area-inset-top)); } }` 给 black-translucent 旧安装补底部白条（新安装 inset=0 空转）。**iOS 只在添加主屏图标时读取这些 meta 并缓存：现有图标必须删除后重新添加才生效。**
- Verification: `npx vitest run` 30 files / 163 tests passed；`npx tsc --noEmit`；`npm run lint -- --max-warnings=0`；`npm run build`。Local production build + headless Edge CDP 6 项断言全过（`output/motion-check/results-7.json`、`header-solid-scrolled.png`）：`.feed-header` / `.detail-bar` `backdropFilter` 为 `none`、`background` 为 `rgb(13, 15, 18)`、滚动 520px 后 header 仍 `top=0` 实底遮挡、`.sheet-backdrop` 仍 `blur(4px)`、移动端同样实底无溢出、无 console 错误。
- Released 2026-12-22 (status-bar fix): `https://preddit-42c0qduqw-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `6a7050d` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; head emits `apple-mobile-web-app-status-bar-style: default` (zero `black-translucent`), `theme-color #0d0f12`, both `apple-mobile-web-app-capable` and `mobile-web-app-capable`, `viewport-fit=cover`; `sw.js?v=8` serves `preddit-shell-v8`; unauthenticated `POST /api/collect`, `GET /api/hn-link/hn_1`, `POST /api/refresh` return 401; authenticated `POST /api/refresh` (merged-path body) returned 200 in 38.7s with `translationStatus: "translated"`, cache version `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, 20 items from hackernews/techcrunch/github/producthunt.
- 用户 2026-12-22 确认：按指引删旧图标重加后主屏 PWA 顶部恢复正常（原话「好了」）；机制与修法已同步 Personal-System `design-system.md` B 节与全局记忆 `ios-pwa-status-bar-liquid-glass`。

## Keyword heat digest — 2026-12-23

- User decision: replace the `DAILY BRIEFING` text card with a keyword heat list that answers at a glance what today's key topics are and which ones deserve attention. Consultant reviewed direction: the four-step gray tile heatmap was rejected (adjacent gray steps are imperceptible and conflict with 4.5:1 text contrast), a max-signal badge was rejected (saturates and overloads 强), and mobile 3-column tiles could not fit terms. Final form: ranked keyword rows — bar length = post coverage, green `M 强` / amber `K 观察` counts = attention markers (strong wins over watch, context-only rows carry no badge).
- Data: second-stage model call now returns `{"keywords":[{"term","post_ids"}]}` (`buildKeywordMessages`); `parseKeywordDigest` drops unknown post ids, merges terms by case/space-insensitive key, caps terms at 16 chars and keywords at 12; failures return `keywords: []` (no category fallback — the category chips already cover that) and the home page shows `关键词暂不可用 · 本轮按分类浏览` (`.keyword-heat-fallback`). Removed the briefing schema, `parseTranslationResult`, `boundBriefingSummary`, `postSchema` and the fallback briefing.
- Cache/protocol: `KEYWORD_PROMPT_VERSION` + `keywordCacheVersion(model)` are separate from the translation cache version; `CachedBriefing` → `CachedKeywords`, `FeedResponse.briefing` → `keywords` + `keywordCacheVersion`; `/api/refresh` merged path reads and validates `cachedKeywords` (old `cachedBriefing` ignored); `isFeedResponse` tolerates legacy device feeds without keywords, which render no card until the next refresh; a failed digest (`[]`) is not sent back as cache, so the next refresh retries.
- UI: `src/lib/feed/keyword-heat.ts` (coverage, strong/watch counts, ratio, sort count → strong → code-point term, `signalBadge`) and `src/components/feed/keyword-heat.tsx` (heading `今日关键 · 词1 / 词2`, mono caption `按覆盖篇数 / 本轮 N 篇 / 更新 时间`, rows, aria-hidden bars with min 2px width). `globals.css`: `.briefing` removed, `.keyword-heat*` added; card is flat `--surface` (briefing gradient registration retired), bars `--mut` fill on `--line` track, square corners. Loading copy changed to `正在翻译与提炼关键词…`; `DESIGN.md` contract updated first; README updated.
- Verification: `npx vitest run` 32 files / 177 tests passed; `npx tsc --noEmit`; `npm run lint -- --max-warnings=0`; `npm run build`. Local production build + headless Edge CDP (1440×900 and 390×844 via `Emulation.setDeviceMetricsOverride`, mock 20-item feed with 8 keywords): 31/31 assertions (title, caption, order, green/amber badges, bar colors/radius/proportions, min width, 18/13/11 type scale, flat surface card, no overlap, no horizontal overflow, no page errors, fallback line, legacy feed renders neither card nor briefing). Screenshots in gitignored `output/keyword-check/` (`desktop-keyword-heat.png`, `mobile-keyword-heat.png`, `mobile-fallback.png`, `results.json`). Local real refresh: 200 in 43.0s, 20 items, 10 keywords, all post ids valid (`strong 0 / watch 16 / context 4`).
- Released 2026-12-23: `https://preddit-p8bn7p6l8-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `25b2c75` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; deployed CSS carries `.keyword-heat-title`, `.keyword-heat-fallback`, `.keyword-bar-fill` and no `.briefing`; deployed JS chunk carries `今日关键`, `keyword-heat-fallback`, `cachedKeywords`, `正在翻译与提炼关键词`; unauthenticated `POST /api/collect`, `GET /api/hn-link/hn_1`, `POST /api/refresh` return 401; authenticated `POST /api/refresh` returned 200 in 51s with `translationStatus: "translated"`, `translationCacheVersion` `2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, `keywordCacheVersion` `2026-12-23-keywords-v1:deepseek-v4.1-flash-1214`, 20 items from mixed sources, 10 keywords with all post ids valid (`strong 0 / watch 17 / context 3`, so all badges amber 观察).
- Not done: click-to-filter (v1 read-only, recorded in `DESIGN.md` 未确认项); iPhone real-device look of the card pending user confirmation.

## Refresh-time caption dedupe — 2026-12-23

- User feedback (production screenshot): refresh time appeared twice — header `上次 12/23 14:49` and keyword card caption `更新 12/23 14:49`. Decision: keep the header time (inline beside the refresh button, approved design), remove the caption time. `KeywordHeat` no longer takes `refreshedAt`; formatter and caption span removed; `feed-app.tsx` stops passing it; component test locks the caption to two spans; `DESIGN.md` caption contract and changelog updated.
- Verification: `npm test` 32 files / 177 tests passed; `npm run lint -- --max-warnings=0`; `npm run build`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; unauthenticated `POST /api/collect` and `GET /api/hn-link/hn_1` return 401. Authenticated refresh was not rerun (no refresh-path change; verified earlier the same day).
- Released 2026-12-23: `https://preddit-hr77j3eto-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `66e2f8a` on `origin/main`.

## Refresh latency: thinking disabled — 2026-12-25

- Baseline measured on a pinned 20-item set (local): collect+enrich 6–9s, 7 translation chunks (3 posts/chunk, 5 concurrent) 17.9–22.1s, keyword extraction 19.0–36.9s (single request, `reasoning_effort: high`); ~43–53s total.
- Benchmark (same pinned 20 posts, two rounds per arm, live DashScope `deepseek-v4.1-flash-1214`; all arms passed schema and exact-ID checks with 7/7 chunks, 20/20 items, 0 retries):
  - Translation: high c5 17.9/22.1s; high c7 24.3/14.8s; low c7 13.0/17.0s; thinking off c7 4.9/4.8s.
  - Keywords (fixed translations): high 36.9/19.0s; low 13.6/8.5s; thinking off 1.46/1.40s. Every arm returned 10 valid keywords; thinking-off coverage 13/20 and 10/20 (high: 15/20 and 11/20).
  - Quality gates: thinking-off translations were faithful in a 5-post spot check; summaries and evidence were slightly shorter (empty evidence 3 vs 1, empty idea_signal 4 vs 2). Signal/category label noise matched the high-effort noise floor (high self-consistency 12/20, thinking off 11/20, high vs thinking off 13/20). Concurrency 5→7 showed no consistent gain (19.6s vs 20.0s average) and was not changed.
- User chose option B: translation and keyword extraction both run with thinking disabled; discussion summaries keep `reasoning_effort: high`.
- Implementation: `src/lib/translation/dashscope.ts` `request()` takes a thinking config. `fastThinking()` defaults to `{ enable_thinking: false }` for translation and keywords; `discussionThinking()` keeps `reasoning_effort: "high"`. `DASHSCOPE_REASONING_EFFORT` set to `low`/`high`/`max` restores that `reasoning_effort` for all calls; `off`/`none` disables thinking for translation/keywords and omits the field for discussion. Prompt, model, cache versions, chunk size (3), concurrency (5), and the discussion path are unchanged. Docs updated: `README.md`, `.env.example`, `AGENTS.md`, `DESIGN.md`.
- Verification: `npm test` 32 files / 177 tests passed; `npx tsc --noEmit`; `npm run lint -- --max-warnings=0`; `npm run build`. Local `next start` authenticated `POST /api/refresh` returned 200 in 18.0s with `translationStatus: "translated"`, 20/20 translated items, 9 valid keywords, cache versions `2026-12-20-signal-v2:deepseek-v4.1-flash-1214` and `2026-12-23-keywords-v1:deepseek-v4.1-flash-1214` (local sources: hackernews 13, github 7).
- Released 2026-12-25: `https://preddit-5tlo9rbvn-tilllind-s-projects.vercel.app`, aliased to https://preddit-indol.vercel.app; source commit `d87cab7` on `origin/main`. Post-deploy checks: home 200 with SSR skeleton and no misleading empty text; `sw.js?v=8` serves `preddit-shell-v8`; unauthenticated `POST /api/collect` and `GET /api/hn-link/hn_1` return 401; authenticated `POST /api/refresh` returned 200 in 12.7s with `translationStatus: "translated"`, 20/20 translated items, 10 keywords from hackernews/github/producthunt/techcrunch, cache versions unchanged (`2026-12-20-signal-v2:deepseek-v4.1-flash-1214`, `2026-12-23-keywords-v1:deepseek-v4.1-flash-1214`).

## Known limitations and risks

- Reddit RSS is deliberately inactive because Vercel cannot reliably fetch it. Reddit community coverage will not return until an approved API provider is implemented.
- HN, TechCrunch, and GitHub have different editorial and technical biases. The deterministic score is deliberately conservative but needs periodic calibration against the user's actual saves, clicks, and false positives; it is not a semantic fact-checker.
- Product Hunt is active through its server-side token. GitHub runs three topic searches per refresh without a token and can hit unauthenticated Search API limits (HTTP 403, observed locally); `GITHUB_TOKEN` is now configured in Vercel Production (2026-12-20, from `gh auth token`). Refresh the Vercel value if the gh CLI token is rotated.
- External page enrichment is best-effort: target sites may return 403 or non-HTML to Vercel egress, and the refresh proceeds with the original title-only body.
- Translation-model latency and structured-output reliability vary (a 20-item refresh took about 18 seconds locally on 2026-12-25 with thinking disabled; the high-reasoning baseline took about 43 seconds on 2026-12-20). The fallback briefing prevents completed translations from being discarded, but per-post translation failures can still make a refresh fail after bounded retries.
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

- **Small UI fixes recorded 2026-12-20 (addressed in the 2026-12-22 redesign):** desktop column geometry is now unified to 42rem (was 42rem/40rem/49em); access-code input is 18px below 640px to prevent iOS focus zoom (still to confirm on a real iPhone).
- Review several real production refreshes against saved/clicked items, then tune source quotas, quality thresholds, and the new-discovery target from observed relevance and diversity rather than intuition.
- Monitor Product Hunt's live contribution and GitHub token limits (`GITHUB_TOKEN` configured 2026-12-20 from `gh auth token`) before changing source quotas.
- External-page metadata enrichment is live (simplified, 2026-12-20); expand only after revisiting robots/rights and egress-blocked sites.
- Evaluate whether another Bailian model improves translation accuracy or latency using a fixed bilingual benchmark before changing production.
- Consider durable refresh jobs only when synchronous latency becomes materially disruptive.
- Consider optional encrypted/server sync only if cross-device favorites become important; preserve device-local mode.

## Continuation checklist for a new session

1. Read this file and `README.md`.
2. Inspect current files before editing; Next.js 16.2.10 local docs in `node_modules/next/dist/docs/` are authoritative for framework APIs.
3. Do not expose `.env.local`, `minimax-api.txt`, Vercel secrets, or the access code.
4. Treat https://preddit-indol.vercel.app as the stable user-facing address; preview deployment URLs are disposable.
5. Run relevant tests, TypeScript, lint, and build before production deployment.
6. Follow `AGENTS.md` → Deployment (proxy, env commands, deploy, post-deploy checks) and update this worklog after a release.
