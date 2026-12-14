---
name: session-handoff
description: Ensure clean session continuity when context is getting long or session is ending
---

# Session Handoff

Run this before ending a session or when context is getting long.

## Steps

1. Update the local untracked `/STATUS.md` tracker when present (never commit `STATUS.md` or `TODO.md`) with:
   - Current phase progress and in-progress items.
   - Any blockers or open questions.
2. Fold any finalized open-core decisions into evergreen `/spec/` or `/rules/`; keep in-progress proposals, handoffs, and hosted/commercial notes in `.local-repos/debugbundle-cloud/spec/` or ignored local scratch, never in public `/spec/`.
3. If mid-slice, note exactly where work stopped and what's next.

## Goal

Zero-cost handoff. The next session picks up without re-discovery.
