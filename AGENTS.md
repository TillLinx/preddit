<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Project continuity

Read `WORKLOG.md` before making changes. It is the durable record of the product goal, current production state, architecture decisions, verification status, known limitations, and next planned work. Keep it updated after material implementation or deployment changes. Never place secrets in the worklog.

## Long-Run Execution

- Maintain a compact ledger of explicit and inferred acceptance criteria. Reconcile it after each user message, preserving compatible prior scope; persist until each criterion is met or blocked by missing authority or external state.
- When an external dependency is unavailable, continue independent work. Report only dependent outcomes as blocked, with evidence and a retry condition.
- For overlapping edits, inspect the base, current diff, and intent. Merge minimally around user changes; ask only when intent cannot be inferred safely.
- Classify recurring failures from evidence. Distinguish transient conditions from deterministic faults before retrying or changing approach.
- State verification boundaries: completed checks, unavailable checks, residual integration risk, and the strongest feasible substitute.
- Report material out-of-scope issues. Make necessary shared-module changes minimally and test affected contracts.
- After context recovery, rebuild state from the latest request, ledger, diff, and test or tool evidence.

## Visual contract

Design authority is Personal-System `knowledge/ai/design-system.md` (all projects defer to it). Read it first and check the baseline's component clauses before changing a control (menus/popovers/dropdowns/transitions: 十三 module 2; control motion references: 十六), then record the chosen pattern in `DESIGN.md` (output record only; baseline wins on conflict). Update the contract first when a design decision changes.

## Deployment (Vercel)

The project is linked to Vercel as `tilllind-s-projects/preddit` (`.vercel/project.json`); stable URL: https://preddit-indol.vercel.app. Vercel CLI is installed globally (`vercel`, v55+) and logged in. In this machine's Git Bash every Vercel CLI call needs the local proxy, otherwise it fails with `fetch failed`:

```bash
export HTTPS_PROXY=http://127.0.0.1:7890 HTTP_PROXY=http://127.0.0.1:7890
```

Release sequence:

1. Local gate: `npm test`, `npm run lint -- --max-warnings=0`, `npm run build`.
2. Environment variables (Production only; never print or commit values). Use stdin piping:
   ```bash
   vercel env ls
   printf '%s' "$VALUE" | vercel env add NAME production --yes --sensitive   # add
   printf '%s' "$NEW_VALUE" | vercel env add NAME production --yes --force  # update
   vercel env rm NAME production --yes                                      # remove
   ```
   Required production vars: `PREDDIT_ACCESS_CODE`, `DASHSCOPE_API_KEY`, `DASHSCOPE_MODEL` (`deepseek-v4.1-flash-1214`), `PRODUCT_HUNT_TOKEN`, `GITHUB_TOKEN` (configured 2026-12-20 from `gh auth token`). Local values live in `.env.local` (gitignored). Env changes take effect only after the next deployment.
   Model switching (same `DASHSCOPE_API_KEY`): `DASHSCOPE_MODEL` is the default/fallback model; the in-app eye menu beside the wordmark lets a device pick another allow-listed model (`src/lib/translation/models.ts`), sent as `model` in `/api/refresh`, validated server-side, and returned as the effective model in the response. Unknown or missing values fall back to `DASHSCOPE_MODEL`. The selection is device-local (`preddit:model:v1`); changing the model changes `translationCacheVersion` and `keywordCacheVersion`, so the next refresh retranslates once. Changing `DASHSCOPE_MODEL` itself still requires a redeploy. `DASHSCOPE_REASONING_EFFORT` is unset by default: translation and keyword extraction send `enable_thinking: false` (except `glm-5.4`, which always thinks and uses `reasoning_effort: low`, and `qwen4-35b-a3b`, which keeps thinking enabled), and discussion summaries use `reasoning_effort: high`. Set it to `low` / `high` / `max` to restore reasoning for all calls; `off` / `none` disables thinking for translation and keywords (`glm-5.4` stays at `low`, `qwen4-35b-a3b` stays enabled) and omits the field for discussion summaries.
3. Deploy: `vercel --prod --yes`. It uploads the working tree (`.vercelignore` excludes `.env*`, `minimax-api.txt`, build artifacts and local output) and ends with `Aliased https://preddit-indol.vercel.app`.
4. Post-deploy checks:
   - `https://preddit-indol.vercel.app/` returns 200; SSR HTML contains the `正在读取本地内容` skeleton and not `还没有内容`.
   - `https://preddit-indol.vercel.app/sw.js?v=8` contains `preddit-shell-v8`. When service-worker behavior changes, bump `CACHE_NAME` in `public/sw.js` and the `?v=` in `src/components/service-worker-registration.tsx` together.
   - Unauthenticated `POST /api/collect` returns 401; `GET /api/hn-link/hn_1` returns 401.
   - One authenticated `POST /api/refresh` with header `X-Preddit-Access-Code` (read from `.env.local`, never echo it) returns 200 with `translationStatus: "translated"` and the current `translationCacheVersion`; allow 60–120s.
5. Update `WORKLOG.md` (deployment date, checks) after a successful release.

Rules: never commit or print secrets (`PREDDIT_ACCESS_CODE`, `DASHSCOPE_API_KEY`, `PRODUCT_HUNT_TOKEN`, `GITHUB_TOKEN`); do not modify git config; no database or scheduled jobs.
