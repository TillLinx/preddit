# Preddit

Preddit is a private, installable PWA for scanning external startup signals: product launches, customer and market evidence, funding, AI projects, and operator discussions. It aggregates Hacker News, TechCrunch RSS, and GitHub repository signals; Product Hunt is enabled only when its API token is configured. Reddit remains inactive.

## Local development

```bash
npm install
Copy-Item .env.example .env.local
npm run dev
```

`DASHSCOPE_API_KEY` is optional. Without it the app displays the original source content. Set `PREDDIT_ACCESS_CODE` before deploying so the refresh endpoints cannot be used by the public.

Each refresh collects a bounded, source-diverse feed of up to 20 items. Selection favors concrete launch, customer, market, funding, pain-point, and AI signals with source evidence, freshness, and engagement; generic popularity alone is excluded. The device tracks recent IDs and labels new discoveries separately from continuing signals.

Translations are cached locally by source text and translation prompt/model version. Unchanged items are not retranslated. When a feed changes, the translation model (Alibaba Cloud Bailian / DashScope, `deepseek-v4.1-flash-1214` by default; translation and keywords disable thinking via `enable_thinking: false` except `glm-5.4` (low reasoning) and `qwen4-35b-a3b` (thinking kept on)) receives raw text only for cache misses; one global keyword extraction then picks the day's keywords from bounded Chinese summaries and evidence (with the supporting post ids) rather than resending cached original bodies. The home page turns those keywords into a ranked heat list: bar length is post coverage, and green/amber signal counts mark the keywords that include strong or watch signals. The eye button beside the wordmark lets the device pick another allow-listed Bailian chat model; the choice is stored locally, sent with each refresh, validated server-side against the allow-list (`src/lib/translation/models.ts`), and returned as the effective model. Switching models changes the cache versions, so the next refresh retranslates once.

## Device-local data

The latest Feed, its refresh time, favorites, and the optional access code are stored only in the current browser with `localStorage`. They are not uploaded to a Preddit database and do not sync between devices. Clearing Safari website data, removing the site's storage, or using another browser removes or hides this local data.

## UI contract

Styles, layout, and interaction follow `DESIGN.md` (type scale, spacing, color roles, motion, preserved decisions).

## Checks

```bash
npm test
npm run lint
npm run build
```

## Vercel

The project is linked to `tilllind-s-projects/preddit` and deployed with the Vercel CLI; on this machine the exact release commands, proxy setting, env-var commands, and post-deploy checks are in `AGENTS.md` → Deployment. Open the production URL in Safari and use **Add to Home Screen**.

Configure these Vercel environment variables without committing their real values:

- `PREDDIT_ACCESS_CODE`: a long private code required by the refresh endpoint in production.
- `DASHSCOPE_API_KEY`: the server-only Alibaba Cloud Bailian (DashScope) API key used for Chinese translation.
- `DASHSCOPE_MODEL`: the Bailian model code in official format; defaults to `deepseek-v4.1-flash-1214` and acts as the default/fallback for the in-app model switcher (allow-list: `src/lib/translation/models.ts`; `decision-model` is excluded because it does not generate text). Changing it switches the default model with the same `DASHSCOPE_API_KEY`; redeploy after changing, and expect one full retranslation because the cache version includes the model name.
- `DASHSCOPE_REASONING_EFFORT` (optional): unset disables thinking for translation and keywords (`enable_thinking: false`; `glm-5.4` uses `reasoning_effort: low` because it cannot disable thinking, and `qwen4-35b-a3b` keeps thinking enabled) and uses `high` for discussion summaries. Set `low` / `high` / `max` to send that `reasoning_effort` for all calls; `off` / `none` disables thinking for translation and keywords (`glm-5.4` stays at `low`, `qwen4-35b-a3b` stays enabled) and omits the field for discussion summaries.
- `GITHUB_TOKEN` (optional): improves GitHub Search API rate limits; it remains server-only.
- `PRODUCT_HUNT_TOKEN` (optional): enables Product Hunt launch data through its official GraphQL API; it remains server-only.

After deployment, verify `/manifest.webmanifest`, `/sw.js`, and `/icons/apple-touch-icon.png` return `200`. Refresh data once before installing so the device has a local Feed to reopen.

Hacker News reads Top, Best, New, Ask, and Show lists. TechCrunch uses its Startups, AI, and Venture RSS feeds. GitHub uses its repository search API for newly created AI projects. An approved Reddit Data API provider can be added later behind the existing normalized post contract.
