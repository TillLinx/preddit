# Hacker News Source Quality Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make production refresh HN-only and improve HN source coverage, ranking diversity, fault tolerance, and translation-cache regression protection.

**Architecture:** Keep the existing `RedditPost` compatibility contract for this release. Expand the HN provider internally with five official story lists, candidate metadata and deterministic selection. The provider still emits stable `Ask HN` / `Show HN` / `Hacker News` channels so `refreshFeed` can retain its exact-content cache behavior.

**Tech Stack:** Next.js 16 route handlers, TypeScript, Vitest, native `fetch`, MiniMax translation cache.

---

### Task 1: Specify HN selection behavior in tests

**Files:**
- Modify: `src/lib/hacker-news/provider.test.ts`
- Modify: `src/lib/feed/refresh.test.ts`

- [x] **Step 1: Write failing provider tests**

Add fixtures for `beststories` and `newstories`, then assert that the resulting feed retains an Ask HN story, a Show HN story, and a new relevant story when all five lanes have candidates. Add a test that one failed item response leaves the remaining valid stories available.

- [x] **Step 2: Run the targeted provider test to verify it fails**

Run: `npm test -- src/lib/hacker-news/provider.test.ts`

Expected: FAIL because Best/New lanes, quota selection, or partial item failures are not implemented.

- [x] **Step 3: Write a translation-cache regression test**

Create an unchanged `hn_` post with a stable channel and cached translation, then change only non-content HN ranking inputs in the provider fixture. Assert the translator receives the cached translation and no new translation request for that ID.

- [x] **Step 4: Run the targeted refresh test to verify it fails only if the contract is accidentally broadened**

Run: `npm test -- src/lib/feed/refresh.test.ts`

Expected: PASS against the current exact-content contract; retain this as a regression guard before provider changes.

### Task 2: Implement resilient five-lane HN collection and selection

**Files:**
- Modify: `src/lib/hacker-news/provider.ts`
- Modify: `src/lib/hacker-news/provider.test.ts`

- [x] **Step 1: Add list metadata and candidate merging**

Replace the three-list `STORY_FEEDS` with Top, Best, New, Ask and Show. Preserve every source-list membership for a candidate ID and derive the display channel from semantic Ask/Show membership, otherwise `Hacker News`.

- [x] **Step 2: Fetch with partial-success semantics**

Use `Promise.allSettled` for lists and item requests. Throw `HackerNewsError` only when all list requests fail; discard failed or malformed individual items.

- [x] **Step 3: Add deterministic quality and diversity selection**

Rank valid stories with bounded relevance, engagement, recency and list-position signals. Select up to 15 while reserving available Ask, Show and New candidates, limiting external domains, then fill remaining slots by ranked order. Use ID as the final tie-breaker.

- [x] **Step 4: Run the focused tests**

Run: `npm test -- src/lib/hacker-news/provider.test.ts src/lib/feed/refresh.test.ts`

Expected: PASS.

### Task 3: Remove Reddit RSS from the active refresh path

**Files:**
- Modify: `src/app/api/refresh/route.ts`
- Modify: `.env.example`
- Modify: `README.md`

- [x] **Step 1: Keep the route HN-only**

Construct `HackerNewsProvider` directly and remove RSS fallback/error handling from the refresh route. Do not delete the RSS provider files.

- [x] **Step 2: Update operator documentation**

Remove `PREDDIT_CONTENT_SOURCE` and `REDDIT_RSS_SUBREDDITS` from the example environment and document that Reddit is deliberately inactive until an approved API provider is available.

- [x] **Step 3: Run type and lint checks**

Run: `npx tsc --noEmit --pretty false` and `npm run lint -- --max-warnings=0`

Expected: both commands exit 0.

### Task 4: Record and verify the completed behavior

**Files:**
- Modify: `WORKLOG.md`

- [x] **Step 1: Update the durable project record**

Record the HN-only decision, five-lane collection, partial-failure behavior, stable-channel cache guarantee, and the deferred external-page extraction decision. Do not include environment values or credentials.

- [x] **Step 2: Run all verification**

Run: `npm test`, `npx tsc --noEmit --pretty false`, `npm run lint -- --max-warnings=0`, and `npm run build`.

Expected: all commands exit 0.
