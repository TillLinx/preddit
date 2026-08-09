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