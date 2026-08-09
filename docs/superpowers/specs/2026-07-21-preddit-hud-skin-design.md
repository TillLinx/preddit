# Preddit HUD Skin Design

**Status:** Implemented and deployed to production on 2026-07-21.

**Date:** 2026-07-21

## Product statement

Preddit is a quiet nocturnal signal reader, not a cockpit dashboard and not a Markdown document. The skin should make existing information feel like it is being read from one restrained dark-blue instrument surface: calm, precise, and easy to scan.

The HUD reference contributes material, rhythm, and control language. It does not contribute new modules, telemetry, labels, time displays, media, or information architecture.

## Scope and invariants

- Retain the current feed, briefing, category filter, post order, header control locations, favorites behavior, detail navigation, refresh pipeline, local storage, and MiniMax translation-cache behavior.
- Apply the skin consistently to the home feed, post detail, and favorites sheet.
- Keep the header sequence exactly: `preddit`, lock action, existing refresh time, icon refresh action.
- Hide the visible `AI 与创业信号` tagline. Do not replace it with a new subtitle or metadata label.
- Keep `今日简报` only once, using the existing briefing content.
- Remove the redundant visible `查看详情` action. The existing whole-post navigation remains the way into a detail page.
- Do not introduce fabricated data, status copy, clocks, charts, players, new source labels, new counters, or new product sections.

## Acceptance ledger

| Criterion | Status |
| --- | --- |
| Hacker News remains the sole active production source | Preserved; out of skin scope |
| Cached local translations are not sent to MiniMax again | Preserved; out of skin scope |
| Product structure and action placement remain unchanged | Completed |
| HUD is a coherent visual skin, not font replacement plus nested boxes | Completed |
| Palette is monochromatic dark blue/cyan; no orange, pink, red, yellow, or green accents | Completed |
| Header has no invented title or duplicate refresh wording | Completed |
| Post rows remain directly navigable without `查看详情` | Completed |
| Mobile detail header does not gain a blank top region | Implemented; physical iOS verification remains unavailable |
| Wordmark uses quiet luminance contrast rather than a literal scan or readout trace | Completed |
| Detail routes retain a slide-in when motion is allowed and render in the viewport when reduced motion is requested | Completed |
| PWA, Apple touch, and maskable icons use the current dark-blue/cyan palette | Completed |

## Visual hierarchy

1. **Briefing as the reading plane.** `今日简报` is the only primary display surface. It uses depth, fine texture, and a quiet internal luminance gradient similar to Design 2, without becoming a framed card or double-border panel.
2. **Posts as an incoming signal stream.** Rows remain open and continuous. Source, time, title, and summary form a compact reading rhythm instead of a stack of cards or heading-plus-rule blocks.
3. **Controls as physical keys.** The existing lock, refresh, favorite trigger, category buttons, and source markers use Design 1's short, squared, dark-blue key treatment. They are recognizably interactive without becoming generic outlined pills.
4. **Wordmark as display material.** `preddit` is a calm cyan wordmark against the dark page surface. Its depth comes from local luminance contrast, not glyph texture, a trace, a frame, or an extra title.

## Color and material tokens

```css
--bg-void: #000000;
--bg-panel: #0a0f16;
--accent-bright: #a8c8e8;
--accent-mid: #6eb9e3;
--text-secondary: #8797a9;
--line-dim: #1e3a47;
--line-border: #2a4e5c;
--key-fill: #153648;
```

- Use blue/cyan luminance, not hue changes, to establish hierarchy.
- Use `--accent-bright` for the strongest readable text and selected states; reserve `--accent-mid` for the refresh action and small active cues.
- Use a restrained dark-blue falloff only where it improves reading hierarchy. Do not use regular scanlines, ornamental traces, or glow as a substitute for contrast.
- Filled controls establish hierarchy through dark-blue luminance and negative space, not outline or drop shadow.

## Typography

- Keep the existing system monospace stack for dependable Chinese and Latin coverage; do not depend on a remote display font.
- Use wider tracking only for short Latin/technical labels and metadata. Chinese titles, summaries, body text, and favorites must retain normal tracking and readable line height.
- Keep content largely regular weight. Hierarchy comes from size, luminance, spacing, and surface contrast rather than blanket bold text.
- Do not uppercase Chinese content. Do not turn content blocks into terminal command text.

## Component treatment

### Header and wordmark

- Preserve the current horizontal layout and action order.
- The wordmark stays a normal cyan word shape. It does not receive a gradient, scan effect, underline, outer box, double outline, or fictional display readout.
- The refresh time remains immediately before the existing refresh action.
- The refresh action remains icon-only where it is icon-only today. Its key fill is the single strongest filled control in the header.
- The lock remains a compact secondary key. It does not gain a text label.

### Briefing

- Style the existing `今日简报` label as a compact dark-blue key, not a second heading or a second briefing label.
- Use Design 2's dark optical depth inside the existing briefing area through a dim surface falloff and a light cyan reading focus.
- Avoid a full enclosing frame. A local short trace or one sparse endpoint-node divider may orient the section, but it must not create a Markdown-rule rhythm.

### Signal and category controls

- Preserve every existing button and count. Visually bind the current controls into a single calm instrument strip through spacing and key surfaces, not separate metric cards.
- Active categories use controlled cyan luminance. Inactive categories remain legible on dark teal keys.
- Source/channel markers use the same short rectilinear key language at a smaller scale.

### Post stream

- Keep rows open against the page surface; do not wrap each post in a card or surround it with multiple rectangles.
- Give each row one small signal anchor, then let metadata, title, and summary breathe on a shared vertical grid.
- Use whitespace and a quiet vertical trace to establish continuity. Do not add a full-width horizontal rule after every post.
- Remove the `查看详情` link and arrow because the post is already directly clickable.

### Favorites and detail pages

- Keep the favorites trigger in its current fixed position and behavior; restyle it as a compact Design 1 key.
- Treat the bottom sheet and detail view as the same dark instrument material as the feed. Their headers retain their current actions and content; no replacement status/title strip is introduced.
- Preserve the existing mobile safe-area correction so the detail page does not show a blank band above its top rule.

## Explicit exclusions

- No outer phone frame, dashboard chrome, fake time, media viewport, weather, news ticker, playback control, or telemetry.
- No nested box-on-box treatment.
- No generic card grid, rounded dashboard tiles, repeated pill outlines, or universal double borders.
- No full-page stack of `##`-like headings and `---`-like separators.
- No orange/pink terminal carryover or unrelated decorative colors.

## Implementation boundary

The work is CSS-led. Prefer changes in `src/app/globals.css`; preserve existing markup and behavior wherever possible. The only planned product markup simplification is removing the redundant post `查看详情` action from `src/components/feed/post-list.tsx` while retaining its whole-row navigation behavior.

The refresh endpoint, HN collection/ranking, local translation cache, MiniMax requests, PWA storage, and deployment configuration are out of scope.

## Verification after implementation

- Exercise home feed, category selection, refresh control presentation, favorites sheet, post navigation, and detail favorite state without triggering an unnecessary production refresh.
- Capture desktop and mobile (including 390 x 844) views for home, detail, and favorites. Confirm no header blank band, clipped text, duplicated briefing label, invented copy, or residual orange/pink accents.
- Confirm clicking a post still opens its detail page after removing `查看详情`.
- Run the relevant test suite, TypeScript, ESLint, and production build before Vercel deployment.
- Verify the Vercel production alias after deployment. A real authenticated refresh is only needed if the skin change unexpectedly touches refresh behavior.
