[![Competition](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/zhangchaoyi310-zz/makefun-token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/zhangchaoyi310-zz/makefun-token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Launch Radar

**Which protocols that have no token yet would be worth the most if they launched one — and what should a farmer do about each of them today?**

This entry reads the sealed DefiLlama snapshot (758 protocols, frozen 2026-11-14), scores every pre-token protocol with a comparables model, and produces a ranked board of **198 protocols** — the snapshot's full 40-protocol watchlist plus the 158 strongest early protocols below the watchlist floor — each with an implied launch value and a concrete five-step farm plan. A static, zero-network dashboard presents the board, a per-protocol detail view with the full model decomposition, filters and search, and the comparables evidence the model stands on.

## The model (radar-2)

```
implied value = TVL × comparables multiple × momentum × maturity
```

- **Comparables multiple** — for each category, the median market cap / TVL of the protocols in the snapshot that already trade a token (a category needs ≥3 traded comparables, else the global median, 0.214×, applies), clamped to [0.03, 2.5]. The market's own pricing of comparable protocols is the evidence; there is no house constant.
- **Momentum** — the snapshot's 7-day TVL change (stated in per cent), clamped to [−60%, +120%] and halved into a multiplier in [0.70, 1.60].
- **Maturity** — 0.6 on day one rising linearly to 1.0 at three years of tracked history; an unrecorded listing date counts as 365 days.

Wrapped, staked, bridged and restaked products of tokens that already trade, centralised exchanges and versioned pools are never early rows: they are not launches waiting to happen.

## Running it

Node 22, standard library only, offline and deterministic — the same snapshot in, the same bytes out:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Outputs in `out/`: `board.json` (the ranked board), `data.js` (the dashboard's dataset), `dashboard/`, `screenshots/`, and `dossier.json` (built last with the vendored `vendor/makefun-board.ts`, byte-identical to the kit's library).

## Layout

- `main.ts` — the hand-in program
- `lib/model.ts` — the comps model, the farm-plan generator, the gate checks
- `vendor/makefun-board.ts` — the kit's dossier library, vendored unchanged
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`); reads `../data.js`, makes no network calls
- `screenshots/` — real renders of the dashboard: the board, a protocol detail (Gauntlet), a filtered view (Risk Curators)

## License

MIT — see `LICENSE`.
