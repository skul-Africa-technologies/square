# Ranks — scoring internals (INTERNAL, DO NOT PUBLISH)

> Internal document. Describes the hidden XP algorithm. Do not surface any of this
> to members, the frontend, the typed client, mocks, or user-facing docs.

## Principles
- Scoring is a hidden algorithm. Members see only their rank, progress and the
  13-rank ladder (states + achieved dates). No per-action XP, caps, streaks,
  sources or "ways to earn" are exposed.
- The ledger (`reputation.xp_events`) and `reputation.rank_history` are internal
  tables for integrity, audit and moderation. Admin-only visibility (audited,
  outside public gateway paths). No member UI.

## Sources & weights (tunable; live in `backend/gateway/src/reputation.config.ts`)
- message: 1 XP (>=3 words, >=15 chars), daily cap 20
- reply: 2 XP, daily cap 20
- reaction: 1 XP, daily cap 30, per-pair cap 5 (different member, account >24h,
  setup complete, not muted/blocked; self-reactions earn nothing)
- event: 25 XP
- project: 50 XP
- community: 5 XP (max 5 communities, 24h delay)
- profile: 20 XP
- badge: 30 XP
- active_day: 5 XP (>=3 qualifying actions)
- streak: 15 XP (7-day, max 1/week)
- overall daily cap: 150 XP

## Rules
- Idempotent per (user, source, sourceRef); row-locked member_progress; no
  double-award; permanent ranks (never demote); frozen state blocks awards.
- Awards are processed asynchronously; `xpTotal` is exposed with a short private
  cache (60s) so it cannot be read after every action.

## Exposure contract
- Public `GET /users/:username/rank` → `{ rank }` only.
- Owner `GET /me/rank` → rank, position, xpTotal, thresholds ladder
  (`{ key, position, minXp, state, achievedAt }`), progressPercent, xpToNext,
  frozen. Rate limited 30/min, `Cache-Control: private, max-age=60`.
- `RANK_EXPOSE_XP=false` → omit xpTotal and numeric thresholds (states only).
- Realtime `rank.updated` / `rank.up` → `{ rank, position }` only.