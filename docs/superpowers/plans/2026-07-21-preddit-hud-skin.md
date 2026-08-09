# Preddit HUD Skin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current orange/pink terminal treatment with the approved monochromatic blue HUD skin while preserving Preddit's existing reading flow and controls.

**Architecture:** This is a CSS-led refit. `src/app/globals.css` owns the visual tokens, material treatment, responsive behavior, and component presentation; existing feed, detail, and favorites markup remain in place. Two narrow JSX changes remove user-rejected duplicate visual affordances: the header tagline/refresh text and the redundant post CTA.

**Tech Stack:** Next.js 16.2.10 App Router, React 19, TypeScript, Tailwind CSS import layer, Lucide, Motion, Vitest, Testing Library, Vercel.

---

## File Structure

- Modify: `src/app/globals.css` — replace terminal palette and box/rule rhythm with the dark-blue instrument material across feed, favorites, and detail states.
- Modify: `src/components/feed-app.tsx` — remove the visible `AI 与创业信号` tagline and the visible refresh text while preserving the lock, refresh-time, and icon refresh layout/behavior.
- Modify: `src/components/feed/post-list.tsx` — remove the redundant `查看详情` link and arrow while keeping the title link's existing row-wide hit area.
- Create: `src/components/feed/post-list.test.tsx` — regression coverage for one direct post link and no redundant CTA.
- Modify: `WORKLOG.md` — replace the outdated orange/pink skin decision and record the completed blue HUD deployment verification.

## Task 1: Lock In Navigation and Header Simplifications

**Files:**
- Create: `src/components/feed/post-list.test.tsx`
- Modify: `src/components/feed/post-list.tsx`
- Modify: `src/components/feed-app.tsx`

- [ ] **Step 1: Read the current Next.js CSS guidance before touching application code.**

Run:

```powershell
Get-Content -Raw node_modules\next\dist\docs\01-app\01-getting-started\11-css.md
```

Expected: the CSS guide is read; no framework API or routing change is needed for this task.

- [ ] **Step 2: Add the failing post-navigation regression test.**

Create `src/components/feed/post-list.test.tsx` with:

```tsx
/** @vitest-environment jsdom */

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FeedItem } from "@/lib/feed/refresh";

import { PostList } from "./post-list";

const item: FeedItem = {
  id: "hn_42",
  subreddit: "Ask HN",
  title: "Original title",
  author: "alice",
  permalink: "https://news.ycombinator.com/item?id=42",
  publishedAt: "2026-07-21T01:00:00.000Z",
  updatedAt: "2026-07-21T01:00:00.000Z",
  body: "Original body",
  thumbnailUrl: null,
  source: "hackernews",
  translation: {
    redditId: "hn_42",
    titleZh: "中文标题",
    bodyZh: "中文正文",
    summaryZh: "中文摘要",
    ideaSignalZh: "中文信号",
    category: "discussion",
  },
};

describe("PostList", () => {
  it("uses its title link as the only detail affordance", () => {
    render(<PostList items={[item]} />);

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("中文标题");
    expect(links[0]).toHaveAttribute("href", "/post/hn_42");
    expect(screen.queryByText("查看详情")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the focused test and confirm it fails on the current duplicate CTA.**

Run:

```powershell
npm test -- src/components/feed/post-list.test.tsx
```

Expected: FAIL because the current row renders two links and still contains `查看详情`.

- [ ] **Step 4: Remove only the redundant post CTA.**

In `src/components/feed/post-list.tsx`:

```tsx
import Link from "next/link";
```

Delete the `ArrowUpRight` import and delete this complete `Link` block after the post summary:

```tsx
<Link
  href={`/post/${encodeURIComponent(item.id)}`}
  className="post-open"
  aria-label={`查看详情：${item.translation?.titleZh ?? item.title}`}
>
  查看详情 <ArrowUpRight size={15} strokeWidth={1.8} />
</Link>
```

Leave the title `Link` and its CSS row-wide pseudo-element target in place.

- [ ] **Step 5: Remove unwanted header text without changing header actions.**

In `src/components/feed-app.tsx`, keep the `h1`, lock button, `refresh-time`, refresh button, callbacks, `aria-label`, and loading icon exactly as they are. Delete only these visual text nodes:

```tsx
<span className="feed-tagline">AI 与创业信号</span>
```

```tsx
<span>{loadState === "error" ? "重试" : "刷新"}</span>
```

The refresh button stays accessible because its existing `aria-label` remains `刷新内容` or `重试`; the icon and refresh time keep their current positions.

- [ ] **Step 6: Run the focused regression test.**

Run:

```powershell
npm test -- src/components/feed/post-list.test.tsx
```

Expected: PASS with exactly one detail link, a correct encoded route, and no `查看详情` copy.

## Task 2: Apply the Blue HUD Material System

**Files:**
- Modify: `src/app/globals.css`

- [ ] **Step 1: Replace terminal tokens with the approved monochrome palette.**

Replace the current orange/pink root variables with this token base, retaining the existing system monospace stack:

```css
:root {
  --background: #000000;
  --foreground: #a8c8e8;
  --muted: #8797a9;
  --border: #1e3a47;
  --surface: #0a0f16;
  --surface-raised: #101a23;
  --accent: #a8c8e8;
  --accent-mid: #6eb9e3;
  --key-fill: #153648;
  --danger: #6eb9e3;
  --font-terminal: ui-monospace, "SFMono-Regular", "Cascadia Mono",
    "Roboto Mono", Menlo, Monaco, Consolas, "Liberation Mono", monospace;
}
```

Remove `--pink` and every selector that uses it. Reassign category, error, selected, and discussion accents through the blue tokens so no orange, red, pink, yellow, or green remains.

- [ ] **Step 2: Establish the quiet instrument surface and accessible interaction baseline.**

Keep `body` readable and add only low-opacity material effects. Use a page-level dark blue falloff and a faint scan texture; do not add a visible dashboard grid, decorative orb, image, or card frame.

```css
body {
  min-height: 100dvh;
  margin: 0;
  overflow-x: hidden;
  background:
    linear-gradient(180deg, rgb(18 37 50 / 34%), transparent 18rem),
    repeating-linear-gradient(0deg, rgb(168 200 232 / 1.8%) 0 1px, transparent 1px 5px),
    var(--background);
  color: var(--foreground);
  font-family: var(--font-terminal);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}

button:focus-visible,
a:focus-visible,
input:focus-visible {
  outline: 2px solid var(--accent-mid);
  outline-offset: 3px;
}
```

Keep Chinese reading text at normal letter spacing. Reserve increased tracking for short metadata/key labels only.

- [ ] **Step 3: Rework the header as a wordmark plus physical action keys.**

Replace the header's terminal borders and generic outline buttons with an open header. The wordmark has no enclosing frame; it gets restrained luminance/scan treatment. All small controls use low-radius blue key plates.

```css
.feed-header {
  position: relative;
  display: flex;
  min-height: 4.25rem;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.2rem 0 0.8rem;
}

.feed-header::after {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--border), transparent 82%);
  content: "";
}

.feed-brand h1 {
  margin: 0;
  color: var(--accent);
  font-size: 1.35rem;
  font-weight: 500;
  line-height: 1.1;
  text-shadow: 0 0 0.7rem rgb(110 185 227 / 24%);
}

.feed-brand-accent {
  color: var(--accent-mid);
}

.icon-button,
.favorite-button,
.refresh-button,
.favorites-trigger {
  border: 1px solid rgb(110 185 227 / 42%);
  border-radius: 1px;
  background: rgb(21 54 72 / 72%);
  color: var(--accent);
}

.refresh-button {
  display: inline-grid;
  width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  padding: 0;
  background: var(--key-fill);
  color: var(--accent);
  box-shadow: inset 0 0 0 1px rgb(168 200 232 / 10%), 0 0 1rem rgb(110 185 227 / 12%);
}

.refresh-time {
  color: var(--muted);
  font-size: 0.7rem;
  letter-spacing: 0.04em;
  white-space: nowrap;
}
```

Remove `.feed-tagline`, `.refresh-button span`, and desktop refresh-copy styling because the corresponding JSX has been removed.

- [ ] **Step 4: Turn the existing briefing into the sole visual reading plane.**

Replace its boxed terminal-card treatment with depth inside the current section. The label is the one existing `今日简报` label, rendered as a short key; it is not duplicated.

```css
.briefing {
  position: relative;
  isolation: isolate;
  margin: 1.45rem 0 1.15rem;
  overflow: hidden;
  background:
    linear-gradient(135deg, rgb(31 65 82 / 34%), transparent 58%),
    repeating-linear-gradient(0deg, rgb(168 200 232 / 2%) 0 1px, transparent 1px 4px),
    var(--surface);
  box-shadow: inset 0 1px rgb(168 200 232 / 18%), inset 0 -1px rgb(42 78 92 / 72%), 0 1.4rem 3rem rgb(0 0 0 / 28%);
  padding: 1.1rem 1.15rem 1.2rem;
}

.briefing > p {
  display: inline-block;
  margin: 0 0 0.7rem;
  border: 1px solid rgb(110 185 227 / 42%);
  border-radius: 1px;
  background: rgb(21 54 72 / 74%);
  padding: 0.25rem 0.5rem;
  color: var(--accent);
  font-size: 0.67rem;
  font-weight: 500;
  letter-spacing: 0.1em;
}

.briefing h2 {
  margin: 0;
  color: var(--foreground);
  font-size: 1.08rem;
  font-weight: 500;
  line-height: 1.5;
}

.briefing div {
  margin-top: 0.55rem;
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.7;
  white-space: pre-line;
}
```

Do not add an outer border, a second inset border, mock readouts, or a new heading.

- [ ] **Step 5: Bind existing signal controls into one sparse instrument strip.**

Keep all count and category buttons. Remove the individual-card look by using a shared strip with only internal separators; use compact Design 1 key plates for category/filter buttons.

```css
.signal-controls {
  margin: 0 0 0.35rem;
}

.signal-counts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 0.8rem;
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
}

.signal-counts button {
  display: grid;
  min-width: 0;
  min-height: 3.8rem;
  align-content: center;
  justify-items: start;
  border: 0;
  border-left: 1px solid var(--border);
  border-radius: 0;
  background: transparent;
  padding: 0.55rem 0.65rem;
  color: var(--foreground);
}

.signal-counts button:first-child {
  border-left: 0;
}

.signal-counts strong,
.signal-counts button[data-category="pain_point"] strong,
.signal-counts button[data-category="ai_trend"] strong {
  color: var(--accent-mid);
}

.category-filter button,
.post-meta span,
.favorites-list span {
  border: 1px solid rgb(110 185 227 / 28%);
  border-radius: 1px;
  background: rgb(21 54 72 / 60%);
  color: var(--accent);
}

.category-filter button.is-active {
  border-color: var(--accent-mid);
  background: var(--key-fill);
  color: var(--foreground);
  font-weight: 500;
}
```

- [ ] **Step 6: Make the post list a continuous signal stream rather than a Markdown-rule stack.**

Remove the per-row bottom border and the `.post-open` CSS. Preserve the existing title-link pseudo-element so the complete row remains clickable. Use one dim vertical trace and a small node anchor per row; do not introduce colored category variants.

```css
.post-list {
  position: relative;
  margin: 0;
  padding: 0;
  list-style: none;
}

.post-list::before {
  position: absolute;
  top: 1.35rem;
  bottom: 1.35rem;
  left: 0.18rem;
  width: 1px;
  background: linear-gradient(var(--border), transparent 96%);
  content: "";
}

.post-list > li {
  border: 0;
}

.post-row {
  position: relative;
  padding: 1.12rem 0 1.3rem 1rem;
}

.post-category-mark {
  top: 1.47rem;
  bottom: auto;
  left: 0;
  width: 0.42rem;
  height: 0.42rem;
  border: 1px solid var(--accent-mid);
  border-radius: 50%;
  background: var(--background);
}

.post-category-mark[data-category] {
  background: var(--background);
}

.post-meta {
  gap: 0.5rem;
  color: var(--muted);
  font-size: 0.68rem;
  letter-spacing: 0.04em;
}

.post-meta span {
  padding: 0.12rem 0.34rem;
  font-weight: 500;
}

.post-row h2 {
  margin: 0.45rem 0 0;
  color: var(--foreground);
  font-size: 1rem;
  font-weight: 500;
  line-height: 1.5;
}

.post-row p {
  margin: 0.42rem 0 0;
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.6;
}
```

- [ ] **Step 7: Carry the same material into forms, favorites, and detail pages.**

Replace every remaining `var(--pink)`, orange hover color, bright white card, or rounded generic panel in `globals.css` with blue tokens. Keep all current DOM and interactions.

Apply these constraints while editing the existing selectors:

```css
.favorites-sheet,
.detail-bar,
.post-detail {
  background: rgb(10 15 22 / 94%);
}

.favorites-sheet {
  border: 0;
  border-top: 1px solid var(--border);
  border-radius: 0;
  box-shadow: 0 -1rem 3rem rgb(0 0 0 / 52%), inset 0 1px rgb(168 200 232 / 12%);
}

.detail-signal,
.detail-discussion {
  border: 0;
  border-left: 1px solid var(--accent-mid);
  background: linear-gradient(90deg, rgb(21 54 72 / 40%), transparent 72%);
  padding: 0.9rem 1rem;
}

.favorites-count {
  border-color: var(--background);
  border-radius: 1px;
  background: var(--key-fill);
  color: var(--accent);
}
```

Keep the existing `env(safe-area-inset-top)` header padding, `env(safe-area-inset-bottom)` footer padding, backdrop-reduction media query, and reduced-motion behavior. Remove the obsolete mobile rule that only hid `.refresh-button span`; the button is icon-only at every viewport now.

- [ ] **Step 8: Check the CSS for palette and structural regressions.**

Run:

```powershell
rg -n "#ff8906|#f25f4c|#e53170|var\(--pink\)|post-open|feed-tagline|refresh-button span" src\app\globals.css src\components
```

Expected: no styling references to legacy orange/pink, no `.post-open`, no `feed-tagline`, and no refresh-text selector. Existing unrelated source-code mentions of `refresh` are expected.

## Task 3: Verify, Deploy, and Record the Result

**Files:**
- Modify: `WORKLOG.md`

- [ ] **Step 1: Run the complete automated validation set.**

Run each command separately:

```powershell
npm test
```

```powershell
npx tsc --noEmit --pretty false
```

```powershell
npm run lint -- --max-warnings=0
```

```powershell
npm run build
```

Expected: every command exits with code `0`. Do not trigger `/api/refresh`; visual work must not cause a MiniMax request.

- [ ] **Step 2: Deploy the linked Vercel project to production.**

Read `C:\Users\Admin\.codex\plugins\cache\openai-curated\vercel\11c74d6b\skills\vercel-cli\SKILL.md`, then run:

```powershell
npx vercel --prod --yes
```

Expected: Vercel reports a Ready production deployment and the existing `preddit` project alias is updated. Do not print environment variables or the access code.

- [ ] **Step 3: Perform production visual and interaction QA instead of relying on a local desktop preview.**

At `https://preddit-indol.vercel.app`, use existing cached feed data only and verify at desktop plus 390 x 844:

- Header order is wordmark, lock, existing refresh time, icon-only refresh; there is no `AI 与创业信号` or visible `刷新` text.
- Briefing appears once as a dark reading plane without a nested frame or invented HUD content.
- Signal counts/categories are one restrained strip; source labels, lock, refresh, and favorite controls use short dark-blue keys.
- Posts read as an open continuous stream; there is no per-row `查看详情` CTA and clicking a row still opens its detail.
- Detail and favorites use the blue material without the previous blank mobile header band, orange/pink accent, clipped text, or overlapping controls.
- Browser console has no application errors. Reduced-motion notices alone are not application errors.

- [ ] **Step 4: Update the durable worklog only after successful deployment and QA.**

In `WORKLOG.md`, replace the outdated `UI decisions already approved` bullet that describes the orange/pink terminal skin with:

```markdown
- The visual skin is a monochromatic dark-blue HUD reading surface: the existing briefing is the one primary display plane, posts remain an open continuous signal stream, and existing controls use compact dark-blue key plates. No new dashboard data, status bars, clocks, or product modules were added.
- The header preserves `preddit`, lock, refresh time, and icon-only refresh in that order. The former `AI 与创业信号` tagline and redundant post `查看详情` CTA were removed; whole-row post navigation remains intact.
```

Add the actual Vercel deployment ID, test counts, build/lint/typecheck outcomes, production viewport checks, and any unavailable physical-iOS verification boundary to `Verification completed`. Do not claim a real refresh unless one was actually performed.

- [ ] **Step 5: Do not make a Git commit.**

This workspace is not a Git repository. Preserve all unrelated user changes and report the modified files and deployed URL instead of running `git commit`.

## Plan Self-Review

- **Spec coverage:** Task 1 keeps the current actions while removing the user-rejected tagline, refresh text, and CTA. Task 2 covers the approved blue palette, Design 1 keys, Design 2 briefing/wordmark material, open post stream, favorites/detail skin, and explicit anti-pattern exclusions. Task 3 covers non-refresh regression safety, mobile/detail validation, deployment, and durable worklog updates.
- **No fabricated UI:** Every HUD treatment is attached to an existing element. The plan creates no new headings, metrics, time display, media, or status content.
- **Navigation safety:** The test protects the existing title link and verifies the redundant CTA is removed. The existing `h2 a::after` row-wide hit area is explicitly retained.
- **Placeholder scan:** This plan contains no unresolved work markers or undefined component/API names. Every CSS variable referenced by the supplied snippets is defined in the token base or already retained from the stylesheet.
- **Repository boundary:** The plan does not modify HN sourcing, refresh requests, MiniMax translation caching, local storage, PWA configuration, or deployment secrets.
