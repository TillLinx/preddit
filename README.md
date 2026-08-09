# Preddit

Preddit is a private, installable PWA for scanning external startup signals: product launches, customer and market evidence, funding, AI projects, and operator discussions. It aggregates Hacker News, TechCrunch RSS, and GitHub repository signals; Product Hunt is enabled only when its API token is configured. Reddit remains inactive.

## Local development

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

`MINIMAX_API_KEY` is optional. Without it the app displays the original source content. Set `PREDDIT_ACCESS_CODE` before deploying so the refresh endpoints cannot be used by the public.

Each refresh collects a bounded, source-diverse feed of up to 20 items. Selection favors concrete launch, customer, market, funding, pain-point, and AI signals with source evidence, freshness, and engagement; generic popularity alone is excluded. The device tracks recent IDs and labels new discoveries separately from continuing signals.

Translations are cached locally by source text and MiniMax prompt/model version. Unchanged items are not retranslated. When a feed changes, MiniMax receives raw text only for cache misses; the one global briefing uses bounded Chinese summaries and evidence rather than resending cached original bodies.

## Device-local data

The latest Feed, its refresh time, favorites, and the optional access code are stored only in the current browser with `localStorage`. They are not uploaded to a Preddit database and do not sync between devices. Clearing Safari website data, removing the site's storage, or using another browser removes or hides this local data.

## Checks

```bash
npm test
npm run lint
npm run build
```

## Vercel

Import the repository in Vercel, add the variables from `.env.example`, and deploy. Open the production URL in Safari and use **Add to Home Screen**.

Configure these Vercel environment variables without committing their real values:

- `PREDDIT_ACCESS_CODE`: a long private code required by the refresh endpoint in production.
- `MINIMAX_API_KEY`: the server-only MiniMax API key used for Chinese translation.
- `MINIMAX_MODEL`: the MiniMax model name; use the value supported by your account.
- `GITHUB_TOKEN` (optional): improves GitHub Search API rate limits; it remains server-only.
- `PRODUCT_HUNT_TOKEN` (optional): enables Product Hunt launch data through its official GraphQL API; it remains server-only.

After deployment, verify `/manifest.webmanifest`, `/sw.js`, and `/icons/apple-touch-icon.png` return `200`. Refresh data once before installing so the device has a local Feed to reopen.

Hacker News reads Top, Best, New, Ask, and Show lists. TechCrunch uses its Startups, AI, and Venture RSS feeds. GitHub uses its repository search API for newly created AI projects. An approved Reddit Data API provider can be added later behind the existing normalized post contract.
