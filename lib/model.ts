// Token launch radar — the comps model (version radar-2).
//
// The question this board answers: of the protocols that have no token yet,
// which would be worth the most if they launched one, and what should a farmer
// do about each of them today?
//
// Implied value is built only from the sealed snapshot's own figures, in three
// factors:
//
//   implied = TVL x base_multiple x growth_multiplier x maturity_multiplier
//
// base_multiple is a comparables multiple, not a house constant: for each
// category, take every protocol in the snapshot that already has a token and
// compute market cap / TVL; the category's multiple is the median of those
// ratios (a category needs at least 3 traded comparables, otherwise the
// global median across all 129 traded protocols is used). The result is
// clamped to [0.03, 2.5] so one wild category cannot dominate the board.
//
// growth_multiplier reads the snapshot's change_7d, which the input spec
// states in per cent (12.5 means +12.5%): clamped to [-60, +120] per cent and
// halved into a multiplier, 1 + pct/100 x 0.5, so a hot week can lift a value
// by at most 60% and a bad one can cut it by at most 30%.
//
// maturity_multiplier rewards protocols that have survived: 0.6 on day one,
// rising linearly to 1.0 at three years (1095 days). A protocol whose listing
// date the snapshot does not record is treated as 365 days old.
//
// Selection: the snapshot's watchlist is the floor and is always carried
// whole. Below it, the early radar adds the strongest remaining pre-token
// protocols by implied value, at most EARLY_EXTRA of them. Wrapped, staked,
// bridged and restaked products of a token that already trades, centralised
// exchanges and versioned pools of another protocol are not launches waiting
// to happen, so they are never early rows (the watchlist itself already
// excludes them by its own definition).

/** One protocol record, exactly the ten fields the sealed snapshot carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** A traded protocol shown for context: the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** One category's comparables evidence, shown on the dashboard. */
export interface CategoryComp {
  category: string;
  comps: number;
  multiple: number | null; // null: too few traded comparables, global median applies
}

/** Everything data.js hands to the dashboard. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  global_multiple: number;
  categories: CategoryComp[];
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
}

export const MODEL_VERSION = 'radar-2';

/** How many early rows below the watchlist floor the board carries at most. */
export const EARLY_EXTRA = 200;

/** How many traded protocols the dashboard's context strip carries. */
const LIVE_EXTRA = 24;

const MULT_FLOOR = 0.03;
const MULT_CEIL = 2.5;
const MIN_CATEGORY_COMPS = 3;
const GROWTH_FLOOR_PCT = -60;
const GROWTH_CAP_PCT = 120;
const GROWTH_WEIGHT = 0.5;
const MATURITY_BASE = 0.6;
const MATURITY_SPAN = 0.4;
const MATURITY_DAYS = 1095;
const UNKNOWN_AGE_DAYS = 365;

const DAY_MS = 86_400_000;

/** The snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Whole days from listed_at to as_of; null when the snapshot records no date. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list. */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The comparables table: per-category median mcap/TVL plus the global median. */
export function comparables(snapshot: Snapshot): { byCategory: Map<string, number>; global: number; table: CategoryComp[] } {
  const ratiosByCategory = new Map<string, number[]>();
  const everyRatio: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    everyRatio.push(ratio);
    const key = p.category ?? '(uncategorised)';
    const list = ratiosByCategory.get(key);
    if (list) list.push(ratio);
    else ratiosByCategory.set(key, [ratio]);
  }
  const global = everyRatio.length > 0 ? medianOf(everyRatio) : 0.25;
  const byCategory = new Map<string, number>();
  const table: CategoryComp[] = [];
  for (const [category, ratios] of [...ratiosByCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const usable = ratios.length >= MIN_CATEGORY_COMPS;
    if (usable) byCategory.set(category, medianOf(ratios));
    table.push({ category, comps: ratios.length, multiple: usable ? round4(medianOf(ratios)) : null });
  }
  return { byCategory, global, table };
}

/** The three factors and the implied value one protocol earns. */
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
  comps: { byCategory: Map<string, number>; global: number },
): { implied: number; model: BoardRow['model'] } {
  const categoryMultiple = p.category !== null ? comps.byCategory.get(p.category) : undefined;
  const baseMultiple = clamp(categoryMultiple ?? comps.global, MULT_FLOOR, MULT_CEIL);
  const growthPct = clamp(p.change_7d ?? 0, GROWTH_FLOOR_PCT, GROWTH_CAP_PCT);
  const growthMultiplier = 1 + (growthPct / 100) * GROWTH_WEIGHT;
  const age = ageDays(asOf, p.listed_at);
  const effectiveAge = age ?? UNKNOWN_AGE_DAYS;
  const maturityMultiplier = MATURITY_BASE + (Math.min(effectiveAge, MATURITY_DAYS) / MATURITY_DAYS) * MATURITY_SPAN;
  const implied = Math.max(1, Math.round(p.tvl_usd * baseMultiple * growthMultiplier * maturityMultiplier));
  return {
    implied,
    model: {
      base_multiple: round4(baseMultiple),
      growth_pct: round4(growthPct),
      growth_multiplier: round4(growthMultiplier),
      maturity_multiplier: round4(maturityMultiplier),
      age_days: age,
    },
  };
}

/** A protocol with no token recorded anywhere in its snapshot entry. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const WRAPPER_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * A wrapped, staked, bridged or restaked claim on a token that already trades
 * (WBTC, a restaked ETH, an exchange's staking product), an exchange itself,
 * or a versioned pool of another protocol: none of these is a launch of its
 * own, so none of them is an early row.
 */
export function isDerivativeProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && WRAPPER_CATEGORIES.has(p.category)) return true;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return true;
  if (EXCHANGE_PREFIX.test(p.name)) return true;
  if (VERSION_SUFFIX.test(p.name)) return true;
  return false;
}

/** The board: the whole watchlist plus the strongest early rows, ranked by implied value. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const comps = comparables(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const scored: { p: SnapshotProtocol; implied: number; model: BoardRow['model'] }[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) continue;
    if (!watchlist.has(p.slug) && isDerivativeProduct(p)) continue;
    const { implied, model } = scoreProtocol(p, snapshot.as_of, comps);
    scored.push({ p, implied, model });
  }
  const byStrength = (a: { implied: number; p: SnapshotProtocol }, b: { implied: number; p: SnapshotProtocol }): number =>
    b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0);
  scored.sort(byStrength);
  const chosen = scored.filter((s) => watchlist.has(s.p.slug));
  for (const s of scored) {
    if (chosen.length >= watchlist.size + EARLY_EXTRA) break;
    if (!watchlist.has(s.p.slug)) chosen.push(s);
  }
  chosen.sort(byStrength);
  return chosen.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.model.age_days,
    implied_value_usd: s.implied,
    model: s.model,
    farm_steps: farmPlan(s.p, s.model.age_days),
  }));
}

// ---------------------------------------------------------------------------
// Farm plans. Every plan is derived from the protocol's own record — its
// category picks the actions, its main chain names where, its TVL sizes the
// position, its age sets the qualifying window. Five steps each: set up, the
// core position, the second leg, the weekly cadence, and the paper trail.
// ---------------------------------------------------------------------------

/** The chain a plan names first: the protocol's largest named chain, else a neutral phrase. */
function mainChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Position size for a farm wallet, from the protocol's own TVL. */
function positionUsd(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 10_000_000) return 75;
  return 50;
}

/** Weeks of qualifying activity, from the protocol's age: younger gets longer. */
function planWeeks(age: number | null): number {
  if (age === null) return 6;
  if (age < 180) return 8;
  if (age < 365) return 6;
  if (age < 1095) return 5;
  return 4;
}

/** The core position and its second leg, in the words of the protocol's category. */
function categoryActions(p: SnapshotProtocol, usd: number, chain: string): [string, string] {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return [
      `Supply $${usd} of USDC to ${n} on ${chain} so the wallet starts earning the supply side of the market.`,
      `Borrow about $${Math.round(usd / 3)} of USDC against that supply, then repay it in full a few days later to register a complete borrow cycle.`,
    ];
  }
  if (c.includes('dex') || c.includes('aggregator') || c.includes('swap')) {
    return [
      `Swap $${usd} of USDC into ETH (or the chain's main asset) on ${n}, then swap half back so both directions are on record.`,
      `Add $${usd} of liquidity to ${n}'s busiest USDC pair on ${chain} and leave the LP position open.`,
    ];
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) {
    return [
      `Deposit $${usd} of USDC as margin on ${n} and open one small position you can explain, sized so a liquidation cannot hurt.`,
      `Trade one small hedged pair on ${n} each week (long one market, short a correlated one) to build real volume history.`,
    ];
  }
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return [
      `Deposit $${usd} of USDC into a ${n} vault on ${chain} and keep the vault shares in the same wallet.`,
      `Split a second $${Math.round(usd / 2)} into a different ${n} vault or strategy so the wallet shows range, not one lucky click.`,
    ];
  }
  if (c.includes('stable')) {
    return [
      `Mint or deposit $${usd} of the stable asset through ${n} on ${chain} and hold the minted balance.`,
      `Use the minted stablecoin once inside ${n}'s own app (a swap, a deposit or a payment) so the position is active, not parked.`,
    ];
  }
  if (c.includes('rwa')) {
    return [
      `Mint $${usd} of ${n}'s yield asset on ${chain} and hold it in the farming wallet.`,
      `Subscribe to ${n}'s own updates and complete any holder onboarding it offers, so the wallet is a known holder before any launch.`,
    ];
  }
  if (c.includes('insurance')) {
    return [
      `Buy $${usd} of cover from ${n} on ${chain} for a position you actually hold, and keep the policy to term.`,
      `Stake $${Math.round(usd / 2)} in ${n}'s underwriting pool if it offers one, so the wallet appears on both sides of the market.`,
    ];
  }
  if (c.includes('prediction') || c.includes('gaming') || c.includes('game')) {
    return [
      `Fund the wallet with $${usd} and place positions on ${n}'s most liquid markets or games, keeping each one small.`,
      `Play or trade on ${n} at least twice a week so the account shows a pattern of real use, not a single visit.`,
    ];
  }
  if (c.includes('launchpad') || c.includes('launch')) {
    return [
      `Complete ${n}'s participation onboarding and hold $${usd} of the asset its launches ask for on ${chain}.`,
      `Take part in one ${n} launch at the smallest tier, so the wallet has a completed participation on record.`,
    ];
  }
  if (c.includes('nft') || c.includes('marketplace')) {
    return [
      `Buy one floor-priced item on ${n} with about $${Math.round(usd / 2)} and list it back at a fair price, completing a full trade cycle.`,
      `Make offers on two or three active ${n} listings each week so the wallet shows standing marketplace activity.`,
    ];
  }
  return [
    `Deposit $${usd} of USDC into ${n} on ${chain} and keep the position open.`,
    `Use one more of ${n}'s own features with a small amount (a second deposit, a vote, or its native action) so the wallet is a user, not a passer-by.`,
  ];
}

/** A protocol's farm plan: five steps, each one string the gate's 20..600 characters holds. */
export function farmPlan(p: SnapshotProtocol, age: number | null): string[] {
  const chain = mainChain(p);
  const usd = positionUsd(p);
  const weeks = planWeeks(age);
  const [core, second] = categoryActions(p, usd, chain);
  const multi = p.chains.length > 1 ? ` It also runs on ${p.chains[1]}, but one chain is enough: depth beats spread for a wallet this size.` : '';
  return [
    `Set up one fresh wallet for ${p.name} only, fund it on ${chain} with the position money plus about $10 of gas, and keep its seed phrase offline. Cost: about $10 of gas to fund. Time: 10 minutes.`,
    `${core} Cost: $${usd} of capital plus a few dollars of gas. Time: 15 minutes to set up.${multi}`,
    `${second} Cost: counted in the same position budget. Time: 15 minutes.`,
    `Repeat one qualifying action on ${p.name} every week for ${weeks} weeks (a deposit, a swap, a borrow or a vote), so the wallet appears in several weekly snapshots, not one. Cost: about $2 of gas a week. Time: 10 minutes a week for ${weeks} weeks.`,
    `Keep a farm log for ${p.name}: wallet address, dates, amounts and transaction hashes, and check only the protocol's own points or rewards page for any claim link. Cost: nothing, and never pay anyone to claim for you. Time: 5 minutes a week.`,
  ];
}

/** The traded protocols the dashboard shows as context, by market cap. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_EXTRA)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** The board, the comparables evidence and the traded context, for data.js. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const comps = comparables(snapshot);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    global_multiple: round4(comps.global),
    categories: comps.table,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape this model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const str = (x: unknown): string | null => (typeof x === 'string' ? x : null);
    return {
      slug: p.slug,
      name: p.name,
      category: str(p.category),
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: num(p.change_7d),
      mcap_usd: num(p.mcap_usd),
      listed_at: str(p.listed_at),
      gecko_id: str(p.gecko_id),
      symbol: str(p.symbol),
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null when it is. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** data.js: the dashboard's whole dataset as one script, no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
