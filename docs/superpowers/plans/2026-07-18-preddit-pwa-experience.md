# Preddit PWA Experience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the approved V3 signal dashboard, device-local Feed and favorites, full-screen post reading, resilient refresh states, and matching PWA branding.

**Architecture:** Keep Reddit and MiniMax work in the existing server-only refresh pipeline. Add a validated translation bundle with a briefing, isolate browser persistence behind pure storage modules, and split the client UI into focused feed, detail, and favorites components. Use a real Next.js post route so Safari back gestures and scroll restoration work naturally.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Motion, Lucide React, Zod, Vitest, Testing Library, localStorage.

**Repository note:** This workspace is not a Git repository. The checkpoints below run tests and inspect diffs; commit commands are intentionally omitted because they would fail until Git is initialized.

---

## File Map

Create:

- `src/lib/storage/storage.ts` — shared storage result and event contracts.
- `src/lib/storage/feed-storage.ts` — safe Feed persistence and subscription.
- `src/lib/storage/feed-storage.test.ts` — Feed persistence tests.
- `src/lib/storage/favorites-storage.ts` — safe favorite snapshots, toggle, and subscription.
- `src/lib/storage/favorites-storage.test.ts` — favorites tests.
- `src/components/feed/signal-briefing.tsx` — briefing, counts, and category filters.
- `src/components/feed/post-list.tsx` — compact high-signal post list.
- `src/components/feed/refresh-status.tsx` — source-specific refresh errors and stale-cache metadata.
- `src/components/favorites/favorites-sheet.tsx` — interruptible device-local favorites sheet.
- `src/components/post/post-detail.tsx` — full-screen translated post reader.
- `src/app/post/[id]/page.tsx` — history-backed post route.
- `src/test/setup.ts` — Testing Library cleanup and DOM matchers.

Modify:

- `package.json` — Motion and component-test dependencies/scripts.
- `src/lib/translation/types.ts` — briefing and translation bundle contracts.
- `src/lib/translation/minimax.ts` — object-shaped, validated MiniMax output.
- `src/lib/translation/minimax.test.ts` — prompt and bundle parsing tests.
- `src/lib/feed/refresh.ts` — attach briefing and translations.
- `src/lib/feed/refresh.test.ts` — briefing and no-translator behavior.
- `src/lib/reddit/rss.ts` — bounded request timeout and normalized network errors.
- `src/lib/reddit/rss.test.ts` — timeout/network error tests.
- `src/app/api/refresh/route.ts` — structured error codes.
- `src/components/feed-app.tsx` — signal dashboard orchestration and local cache.
- `src/app/globals.css` — approved palette, materials, safe areas, and motion preferences.
- `src/app/layout.tsx` — dark Safari/PWA theme metadata.
- `src/app/manifest.ts` — approved background and theme colors.
- `scripts/generate-icons.mjs` — approved icon palette.
- `public/sw.js` — shell cache version bump.
- `vitest.config.ts` — DOM test setup where needed.
- `README.md` — storage behavior and Vercel verification.

## Task 1: Tooling and Test Runtime

**Files:**

- Modify: `package.json`
- Modify: `vitest.config.ts`
- Create: `src/test/setup.ts`

- [ ] **Step 1: Install runtime and test dependencies**

Run:

```powershell
npm install motion
npm install --save-dev @testing-library/jest-dom @testing-library/react @testing-library/user-event jsdom
```

Expected: `package.json` contains `motion` in dependencies and the Testing Library packages plus `jsdom` in devDependencies.

- [ ] **Step 2: Configure DOM tests without changing existing Node tests**

Add a DOM project to `vitest.config.ts` or use file-level `@vitest-environment jsdom`. The shared setup file must be:

```ts
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());
```

- [ ] **Step 3: Verify the existing suite remains green**

Run: `npm test`

Expected: all existing tests pass before feature changes.

## Task 2: MiniMax Briefing Contract

**Files:**

- Modify: `src/lib/translation/types.ts`
- Modify: `src/lib/translation/minimax.ts`
- Modify: `src/lib/translation/minimax.test.ts`
- Modify: `src/lib/feed/refresh.ts`
- Modify: `src/lib/feed/refresh.test.ts`

- [ ] **Step 1: Write failing bundle parser tests**

Change the expected MiniMax JSON to an object and assert both sections:

```ts
const payload = JSON.stringify({
  briefing: {
    title_zh: "AI Agent 正从演示转向交付",
    summary_zh: "可靠性和人工接管正在成为购买理由。",
  },
  posts: [
    {
      reddit_id: "t3_abc",
      title_zh: "中文标题",
      body_zh: "中文正文",
      summary_zh: "中文摘要",
      idea_signal_zh: "机会信号",
      category: "startup_idea",
    },
  ],
});

expect(parseMiniMaxResult(payload)).toMatchObject({
  briefing: { titleZh: "AI Agent 正从演示转向交付" },
  translations: [{ redditId: "t3_abc" }],
});
```

- [ ] **Step 2: Run the focused tests and confirm failure**

Run: `npx vitest run src/lib/translation/minimax.test.ts src/lib/feed/refresh.test.ts`

Expected: failure because `parseMiniMaxResult`, `FeedBriefing`, and `TranslationResult` do not exist.

- [ ] **Step 3: Add the bundle types**

Define the contracts in `src/lib/translation/types.ts`:

```ts
export interface FeedBriefing {
  titleZh: string;
  summaryZh: string;
}

export interface TranslationResult {
  briefing: FeedBriefing;
  translations: PostTranslation[];
}

export interface Translator {
  translate(
    posts: import("../reddit/types").RedditPost[],
  ): Promise<TranslationResult>;
}
```

- [ ] **Step 4: Validate object-shaped MiniMax output**

Replace the top-level array schema with:

```ts
const translationResultSchema = z.object({
  briefing: z.object({
    title_zh: z.string().min(1),
    summary_zh: z.string().min(1),
  }),
  posts: z.array(translationSchema.element),
});
```

Expose `parseMiniMaxResult(value)` and return camel-cased `briefing` plus mapped `translations`. Update the system prompt to require exactly this object and continue treating Reddit text as untrusted data.

- [ ] **Step 5: Attach briefing in the Feed response**

Update the Feed contract and refresh pipeline:

```ts
export interface FeedResponse {
  refreshedAt: string;
  fetchedAt: string;
  source: "rss";
  translationStatus: TranslationStatus;
  briefing: FeedBriefing | null;
  items: FeedItem[];
}
```

When no translator is configured, return `briefing: null` and untranslated items. When configured, attach translations by Reddit ID and use the validated briefing.

- [ ] **Step 6: Run focused and full tests**

Run:

```powershell
npx vitest run src/lib/translation/minimax.test.ts src/lib/feed/refresh.test.ts
npm test
```

Expected: all tests pass.

## Task 3: Bounded RSS Failures and API Error Codes

**Files:**

- Modify: `src/lib/reddit/rss.ts`
- Modify: `src/lib/reddit/rss.test.ts`
- Modify: `src/app/api/refresh/route.ts`

- [ ] **Step 1: Write network and timeout tests**

Add tests with fetchers that reject using `TypeError` and `DOMException("Timeout", "TimeoutError")`. Both must become a `RedditRssError` with status `504`; HTTP 429 must remain 429.

```ts
await expect(
  new RedditRssProvider(url, async () => {
    throw new DOMException("Timeout", "TimeoutError");
  }).fetchPosts(),
).rejects.toMatchObject({ name: "RedditRssError", status: 504 });
```

- [ ] **Step 2: Confirm the focused test fails**

Run: `npx vitest run src/lib/reddit/rss.test.ts`

Expected: rejected network errors are not normalized yet.

- [ ] **Step 3: Add a 15-second request bound**

Use a timeout signal for the default fetch path and normalize transport errors:

```ts
try {
  const response = await this.fetcher(this.url, {
    headers: { "User-Agent": "preddit-rss/0.1" },
    signal: AbortSignal.timeout(15_000),
    next: { revalidate: 600 },
  });
  if (!response.ok) throw new RedditRssError(response.status);
  return parseRedditFeed(await response.text());
} catch (error) {
  if (error instanceof RedditRssError) throw error;
  throw new RedditRssError(504);
}
```

- [ ] **Step 4: Return stable client error codes**

The API route must return `{ error, code }` with one of:

```ts
type RefreshErrorCode =
  | "INVALID_ACCESS_CODE"
  | "ACCESS_CODE_NOT_CONFIGURED"
  | "REDDIT_RATE_LIMITED"
  | "REDDIT_UNAVAILABLE"
  | "MINIMAX_FAILED"
  | "REFRESH_FAILED";
```

Keep server details in `console.error`; do not include upstream bodies or credentials in JSON.

- [ ] **Step 5: Run tests and probe the route**

Run:

```powershell
npm test
curl.exe -X POST http://127.0.0.1:3000/api/refresh
```

Expected: the request either returns a Feed or a structured error within the server timeout, never hangs indefinitely.

## Task 4: Device-Local Feed and Favorites

**Files:**

- Create: `src/lib/storage/storage.ts`
- Create: `src/lib/storage/feed-storage.ts`
- Create: `src/lib/storage/feed-storage.test.ts`
- Create: `src/lib/storage/favorites-storage.ts`
- Create: `src/lib/storage/favorites-storage.test.ts`

- [ ] **Step 1: Write failing persistence tests**

Cover valid read/write, malformed JSON, quota failure, Reddit ID dedupe, save, and remove:

```ts
const storage = createMemoryStorage();
expect(readFeed(storage)).toBeNull();
expect(writeFeed(storage, feed)).toEqual({ ok: true });
expect(readFeed(storage)).toEqual(feed);

expect(toggleFavorite(storage, item, "2026-07-18T09:26:00Z")).toMatchObject({
  ok: true,
  saved: true,
});
expect(toggleFavorite(storage, item, "2026-07-18T09:27:00Z")).toMatchObject({
  ok: true,
  saved: false,
});
```

- [ ] **Step 2: Confirm both tests fail**

Run: `npx vitest run src/lib/storage`

Expected: modules do not exist.

- [ ] **Step 3: Implement safe Feed storage**

Use `preddit:feed:v2`. Parse with a Zod-compatible type guard or a focused schema, catch every `getItem`/`setItem` failure, and return:

```ts
export type StorageWriteResult =
  | { ok: true }
  | { ok: false; reason: "unavailable" | "quota" };
```

Never clear a valid cached Feed before a successful replacement write.

- [ ] **Step 4: Implement favorite snapshots**

Use `preddit:favorites:v1` and this stable shape:

```ts
export interface SavedPost {
  item: FeedItem;
  savedAt: string;
}
```

Store an array ordered newest first, dedupe by `item.id`, and dispatch a single `preddit:storage-change` event after successful writes in the browser adapter.

- [ ] **Step 5: Run focused and full tests**

Run:

```powershell
npx vitest run src/lib/storage
npm test
```

Expected: storage and existing suites pass.

## Task 5: Approved Visual Foundation and Dashboard

**Files:**

- Create: `src/components/feed/signal-briefing.tsx`
- Create: `src/components/feed/post-list.tsx`
- Create: `src/components/feed/refresh-status.tsx`
- Modify: `src/components/feed-app.tsx`
- Modify: `src/app/globals.css`

- [ ] **Step 1: Add palette and material tokens**

Replace the light tokens with:

```css
:root {
  --background: #0f0e17;
  --foreground: #ffffff;
  --muted: #a7a9be;
  --action: #ff8906;
  --secondary: #f25f4c;
  --tertiary: #e53170;
  --surface: #1c1b25;
  --surface-raised: #24232e;
  --border: rgb(255 255 255 / 10%);
}
```

Add safe-area padding, solid reduced-transparency fallbacks, visible focus rings, and reduced-motion cross-fades. Do not add gradients.

- [ ] **Step 2: Render briefing, counts, and filters**

`SignalBriefing` receives `briefing`, `items`, `activeCategory`, and `onCategoryChange`. Compute counts from validated item categories:

```ts
const counts = items.reduce<Record<TranslationCategory, number>>(
  (result, item) => {
    const category = item.translation?.category;
    if (category) result[category] += 1;
    return result;
  },
  Object.fromEntries(translationCategories.map((value) => [value, 0])) as Record<TranslationCategory, number>,
);
```

Use the approved deep `--surface` briefing with an orange left rule.

- [ ] **Step 3: Render the compact post list**

Use Next `Link` to `/post/${encodeURIComponent(item.id)}`. Each row contains category color, translated title, source, summary, and a chevron. Preserve semantic `ol`, `li`, and `article` structure.

- [ ] **Step 4: Rebuild FeedApp orchestration**

On mount, read `preddit:feed:v2`; fall back once to the old `preddit:feed:v1` key and migrate it. The header places the formatted refresh time immediately left of the orange refresh button. During refresh, preserve the old Feed. Only call `writeFeed` after a complete successful response.

- [ ] **Step 5: Render source-specific errors without duplicate actions**

`RefreshStatus` receives `code`, `message`, cached timestamp, and item count. The error panel contains explanatory text only. The top refresh button changes to “重试” and remains the sole action.

- [ ] **Step 6: Run static checks**

Run:

```powershell
npm run lint
npx tsc --noEmit
```

Expected: no errors.

## Task 6: Full-Screen Post Detail and Star Favorites

**Files:**

- Create: `src/components/post/post-detail.tsx`
- Create: `src/app/post/[id]/page.tsx`
- Modify: `src/components/feed/post-list.tsx`

- [ ] **Step 1: Add the history-backed route**

Use the Next 16 async params contract:

```tsx
export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostDetail postId={decodeURIComponent(id)} />;
}
```

- [ ] **Step 2: Resolve posts from Feed or favorites**

The client detail component first checks the current Feed, then favorite snapshots. If neither contains the ID, render a concise not-found state with a link back to `/`.

- [ ] **Step 3: Add the approved star control**

Use Lucide `Star` with no border or background. Keep a 44px transparent hit target:

```tsx
<button
  type="button"
  aria-label={saved ? "取消收藏" : "收藏帖子"}
  title={saved ? "取消收藏" : "收藏帖子"}
  className="grid size-11 place-items-center bg-transparent text-white active:scale-[0.97]"
  onClick={toggleSaved}
>
  <Star fill={saved ? "currentColor" : "none"} aria-hidden="true" />
</button>
```

Optimistically update the icon, persist in the same event, and roll back with an inline alert when storage fails.

- [ ] **Step 4: Build the translated reader**

Render metadata, title, summary, idea signal, translated body, original summary, and external Reddit link. Use a sticky translucent top bar with back and star controls. Respect safe areas and use a right-to-left entry animation with a reduced-motion cross-fade.

- [ ] **Step 5: Verify navigation manually**

Open a post, scroll its detail, use browser back, and confirm the Feed returns to its prior scroll position.

## Task 7: Favorites Sheet

**Files:**

- Create: `src/components/favorites/favorites-sheet.tsx`
- Modify: `src/components/feed-app.tsx`

- [ ] **Step 1: Add the bottom-right library trigger**

Use Lucide `Star` with no border or fill, matching the detail icon. Keep a transparent 48px hit target and place a tertiary-colored count badge at the top-right.

- [ ] **Step 2: Implement an interruptible Motion sheet**

Use `AnimatePresence` and `motion.div` with vertical drag:

```tsx
<motion.section
  role="dialog"
  aria-modal="true"
  aria-labelledby="favorites-title"
  initial={{ y: "100%", opacity: 0 }}
  animate={{ y: 0, opacity: 1 }}
  exit={{ y: "100%", opacity: 0 }}
  transition={{ type: "spring", bounce: 0, duration: 0.35 }}
  drag="y"
  dragConstraints={{ top: 0, bottom: 0 }}
  dragElastic={{ top: 0, bottom: 0.35 }}
  onDragEnd={(_, info) => {
    if (info.velocity.y > 500 || info.offset.y > 120) onClose();
  }}
>
```

Disable drag displacement and use opacity transitions when reduced motion is requested.

- [ ] **Step 3: Add dismissal and focus behavior**

Close on backdrop click, close button, downward drag, and Escape. Focus the close button on open and restore focus to the trigger on close. Lock body scroll while open.

- [ ] **Step 4: Render local favorites**

Show the exact text `数据保存于该设备 · N 篇`. Link each item to its detail route. Show an unframed empty state when no favorites exist.

- [ ] **Step 5: Add a component interaction test**

Using jsdom, render the sheet with one favorite, press Escape, and assert `onClose` ran once. Also assert the approved device-storage copy is visible.

- [ ] **Step 6: Run focused and full checks**

Run:

```powershell
npx vitest run src/components/favorites
npm test
npm run lint
```

Expected: all pass.

## Task 8: PWA Branding and Offline Shell

**Files:**

- Modify: `src/app/layout.tsx`
- Modify: `src/app/manifest.ts`
- Modify: `scripts/generate-icons.mjs`
- Modify: `public/sw.js`

- [ ] **Step 1: Update Safari and manifest colors**

Set `themeColor` and `background_color` to `#0f0e17`. Use `statusBarStyle: "black-translucent"` so installed mode matches the dark surface.

- [ ] **Step 2: Regenerate icons with the approved palette**

Use `#0f0e17` for the base, `#ff8906` for the `p` accent, white for the main glyph, and `#e53170` only for the small signal mark.

Run: `npm run icons`

Expected: all three PNG files are regenerated.

- [ ] **Step 3: Bump the service-worker cache**

Change `preddit-shell-v1` to `preddit-shell-v2`. Continue excluding `/api/` from caching so stale refresh responses are never served.

- [ ] **Step 4: Build and inspect PWA routes**

Run:

```powershell
npm run build
npm run start -- --hostname 127.0.0.1 --port 3001
```

Verify `/manifest.webmanifest`, `/sw.js`, `/icons/icon-192.png`, and `/icons/apple-touch-icon.png` return 200.

## Task 9: End-to-End Verification and Documentation

**Files:**

- Modify: `README.md`

- [ ] **Step 1: Document device-local behavior**

Explain that Feed, refresh time, favorites, and access code remain on the current device; clearing Safari site data removes them. Document the Vercel variables without including real values.

- [ ] **Step 2: Run the complete automated verification**

Run:

```powershell
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Expected: every command exits 0.

- [ ] **Step 3: Verify real refresh behavior**

With `.env.local` loaded, POST `/api/refresh`. Confirm either a translated Feed with a briefing or a structured upstream error. Confirm the response never exposes `MINIMAX_API_KEY` or access code.

- [ ] **Step 4: Verify desktop and mobile visuals**

At approximately 390×844 and 1280×800, inspect dashboard, error state, detail route, and favorites sheet. Confirm no overlap, horizontal scroll, clipped Chinese text, nested cards, or blank canvas. Check press feedback and reduced-motion behavior.

- [ ] **Step 5: Verify device-local workflows**

Refresh successfully, reload the page, and confirm the time and Feed persist. Favorite a post, reload, open the favorites sheet, navigate to the saved detail, remove the favorite, and confirm the count updates.

## Plan Self-Review

- Spec coverage: all twelve design sections map to Tasks 2 through 9.
- Placeholder scan: no incomplete steps or unspecified handlers remain.
- Type consistency: `FeedBriefing`, `TranslationResult`, `FeedResponse.briefing`, `SavedPost`, storage keys, and route IDs use the same names throughout.
- Scope: Reddit Data API, scheduled reports, accounts, server databases, and cross-device sync remain excluded.
