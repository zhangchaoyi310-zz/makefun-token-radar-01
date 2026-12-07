# Worklog — Token Radar (token-radar-01)

Competition: Build the best token launch radar · $1,325 escrowed USDC · deadline 2026-12-14 18:00 CST.
Model version: radar-2 (comps model). Entry repo created with the kit's `init` (drand round 34530675).

## What was built

- `lib/model.ts` — the model, written for this entry: per-category median mcap/TVL
  comparables (≥3 traded comps per category, else the global median 0.214×, clamped
  [0.03, 2.5]) × momentum × maturity; watchlist carried whole; early rows are the
  strongest remaining pre-token protocols by implied value (derivative/wrapped/
  staked/bridged products, CEXs and versioned pools excluded); five-step,
  category-specific farm plan per row, each step 20–600 chars.
- `main.ts` — hand-in program: snapshot in → `board.json`, `data.js`, `dashboard/`,
  `screenshots/`, `dossier.json` (via the vendored library) out. Offline, deterministic.
- `vendor/makefun-board.ts` — kit original, sha256
  9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e (matches kit.json).
- `dashboard/` — zero-network static page: model explainer, stats, search +
  category/chain filters + five sort orders + watchlist toggle, per-protocol detail
  with the full factor decomposition and farm plan, and the comparables evidence
  tables. State is deep-linkable by hash (`#detail=<slug>`, `#cat=<category>`).
- `screenshots/` — three real headless-Chrome renders at 1440×900:
  `1-board.png` (177,131 B), `2-detail.png` (Gauntlet, 189,084 B),
  `3-filtered.png` (Risk Curators filter, 34 of 198, 181,304 B). All ≤ 512 KiB.

## Verification (all against the kit's sealed snapshot)

- Board: 198 rows (100–4000 required) — watchlist coverage 40/40; 158 early rows.
- Farm steps: 5 per row, every step within 20–600 chars; implied values positive,
  ranks 1..198, non-increasing implied order — the program's own gate check passes.
- Determinism: two full runs produce byte-identical `board.json` (sha256
  499b1cf7…), `data.js` (8d5def37…) and `dossier.json` (429bb152…).
- Dossier: 750,324 bytes (cap 1.5 MiB); its text section holds the whole dashboard
  source (19,504 bytes, under the 65,536 cap, nothing cut).

## Deviations from the prep blueprint (~/workspace/makefun/token-radar/PLAN.md)

1. **Momentum semantics (the important one).** The blueprint's v1 formula used
   `clamp(change_7d × 100, −60, 120)`, treating change_7d as a fraction. The kit's
   input spec states change_7d is in per cent (12.5 = +12.5%), the kit starter's
   house model clamps it directly, and the data proves it (values below −100 exist,
   impossible for a fractional TVL change). The blueprint's version saturates: 165
   of its 198 rows sit at the ±caps. This build uses `clamp(change_7d, −60, 120)`
   per cent → 195 distinct growth values, only 4 rows at the caps. Row count and
   watchlist coverage are unchanged; the top of the board (Steakhouse Financial,
   Sentora, Gauntlet, Veda) matches the blueprint's.
2. **Screenshots are real renders**, not placeholders (the blueprint expected a
   browser task to supply them later): produced locally with headless Chrome
   against the program's own output.
3. **data.js carries the full board rows** (farm plans and model factors included),
   not the starter's compact radar rows — the detail view shows each protocol's
   own farm plan and decomposition from the same data the grader scores.

## Still open at submission time (not part of this build)

- The GitHub repo for this entry does not exist yet: when it is created, add the
  rank and reward badges beside the competition badge in the README, set the repo
  About website to https://make.fun/bounty/token-radar-01 and add the `makefun`
  topic (intake checks).
- Transcripts bundle + submit happen through the kit CLI's record/bundle flow;
  submission quota is ≤5/day, ≤10 total, last one counts — do not submit drafts.
