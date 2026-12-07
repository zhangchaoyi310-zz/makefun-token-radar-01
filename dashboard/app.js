// Token Launch Radar dashboard. Zero network: every figure comes from
// window.RADAR, the data.js the hand-in program writes beside this page.
// State can be deep-linked by hash for reproducible views:
//   #detail=<slug>   open one protocol's detail
//   #cat=<category>  start with a category filter applied
'use strict';

const R = window.RADAR;
const $ = (id) => document.getElementById(id);
const watch = new Set(R.watchlist);
const bySlug = new Map(R.rows.map((r) => [r.slug, r]));

const money = (n) => {
  if (n === null || n === undefined) return '—';
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + n;
};
const pct = (n) => (n === null || n === undefined ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%');
const pctClass = (n) => (n === null || n === undefined ? '' : n > 0 ? 'pos' : n < 0 ? 'neg' : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---- header, model note, stats -------------------------------------------
$('snapmeta').textContent =
  `Snapshot: ${R.source} · as of ${R.as_of} · watchlist floor ${money(R.floor_usd)} · computed offline, deterministically`;
$('modelver').textContent = 'model ' + R.model_version;
$('modelnote').innerHTML =
  `Global median mcap/TVL across all traded protocols in the snapshot: <b>${R.global_multiple.toFixed(3)}&times;</b>. ` +
  `The watchlist (${R.watchlist_size} protocols at or above the floor) is always carried whole; ` +
  `below it the radar adds the ${R.early_size} strongest early protocols by implied value. ` +
  `Wrapped, staked, bridged and restaked products of tokens that already trade are never early rows — they are not launches.`;

const totalProtocols = R.rows.length + R.live_size;
$('stats').innerHTML = [
  [R.board_size, 'protocols on the board'],
  [R.watchlist_size + ' / ' + R.watchlist_size, 'watchlist covered'],
  [R.early_size, 'early rows below the floor'],
  [R.categories.reduce((n, c) => n + c.comps, 0), 'traded comparables priced'],
  [R.live_size, 'largest traded, for context'],
].map(([v, k]) => `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');

// ---- filters ---------------------------------------------------------------
const cats = [...new Set(R.rows.map((r) => r.category).filter(Boolean))].sort();
const chains = [...new Set(R.rows.flatMap((r) => r.chains))].sort();
for (const c of cats) $('cat').insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`);
for (const c of chains) $('chain').insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`);

let selected = null;

function visibleRows() {
  const q = $('q').value.trim().toLowerCase();
  const cat = $('cat').value;
  const chain = $('chain').value;
  const watchOnly = $('watchonly').checked;
  const sort = $('sort').value;
  let rows = R.rows.filter((r) =>
    (!q || r.name.toLowerCase().includes(q) || r.slug.includes(q)) &&
    (!cat || r.category === cat) &&
    (!chain || r.chains.includes(chain)) &&
    (!watchOnly || watch.has(r.slug)));
  const key = {
    implied: (r) => r.implied_value_usd,
    tvl: (r) => r.tvl_usd,
    change: (r) => r.change_7d ?? -Infinity,
    age: (r) => r.age_days ?? -1,
    ratio: (r) => r.implied_value_usd / r.tvl_usd,
  }[sort];
  rows = [...rows].sort((a, b) => key(b) - key(a) || (a.slug < b.slug ? -1 : 1));
  return rows;
}

function renderBoard() {
  const rows = visibleRows();
  $('count').textContent = `${rows.length} of ${R.board_size} shown`;
  $('board').querySelector('tbody').innerHTML = rows.map((r) => `
    <tr class="row${r.slug === selected ? ' sel' : ''}" data-slug="${esc(r.slug)}">
      <td class="num">${r.rank}</td>
      <td><span class="name">${esc(r.name)}</span><br><span class="slug">${esc(r.slug)}</span></td>
      <td>${esc(r.category ?? '—')}</td>
      <td>${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ' +' + (r.chains.length - 3) : ''}</td>
      <td class="num">${money(r.tvl_usd)}</td>
      <td class="num ${pctClass(r.change_7d)}">${pct(r.change_7d)}</td>
      <td class="num"><b>${money(r.implied_value_usd)}</b></td>
      <td class="num">${(r.implied_value_usd / r.tvl_usd).toFixed(3)}&times;</td>
      <td class="num">${r.age_days === null ? '—' : r.age_days + 'd'}</td>
      <td>${watch.has(r.slug) ? '<span class="badge">watchlist</span>' : '<span class="badge early">early</span>'}</td>
    </tr>`).join('');
  for (const tr of $('board').querySelectorAll('tr.row')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug, true));
  }
}

// ---- detail ------------------------------------------------------------------
function openDetail(slug, scroll) {
  const r = bySlug.get(slug);
  if (!r) return;
  selected = slug;
  renderBoard();
  const m = r.model;
  const catComp = R.categories.find((c) => c.category === r.category);
  const multipleSource = catComp && catComp.multiple !== null
    ? `category median of ${catComp.comps} traded ${esc(r.category)} protocols`
    : `global median (only ${catComp ? catComp.comps : 0} traded comparable${catComp && catComp.comps === 1 ? '' : 's'} in this category)`;
  const maxTvl = Math.max(...R.rows.map((x) => x.tvl_usd));
  const d = $('detail');
  d.hidden = false;
  d.innerHTML = `
    <h2>${esc(r.name)} <span class="pill">rank #${r.rank} of ${R.board_size}</span>
      ${watch.has(r.slug) ? '<span class="badge">watchlist</span>' : '<span class="badge early">early radar</span>'}</h2>
    <div class="grid">
      <div>
        <h3>The protocol</h3>
        <dl class="kv">
          <dt>Slug</dt><dd>${esc(r.slug)}</dd>
          <dt>Category</dt><dd>${esc(r.category ?? '—')}</dd>
          <dt>Chains</dt><dd>${esc(r.chains.join(', ') || '—')}</dd>
          <dt>TVL</dt><dd>${money(r.tvl_usd)} (${r.tvl_usd.toLocaleString('en-US')} USD)</dd>
          <dt>7d TVL change</dt><dd>${pct(r.change_7d)}</dd>
          <dt>Tracked since</dt><dd>${esc(r.listed_at ?? 'not recorded')} (${r.age_days === null ? 'age unknown, modelled as 365d' : r.age_days + ' days'} at snapshot)</dd>
          <dt>Token</dt><dd>none yet — that is the point of the radar</dd>
        </dl>
        <h3>Why this value</h3>
        <div class="decomp">
          <div class="line"><span>TVL</span><span>${money(r.tvl_usd)}</span></div>
          <div class="line"><span>&times; comparables multiple</span><span>${m.base_multiple.toFixed(4)}&times;</span></div>
          <div class="line"><span>&times; momentum (${pct(m.growth_pct)} 7d, halved)</span><span>${m.growth_multiplier.toFixed(4)}&times;</span></div>
          <div class="line"><span>&times; maturity (${r.age_days === null ? 'unknown age' : r.age_days + ' days'})</span><span>${m.maturity_multiplier.toFixed(4)}&times;</span></div>
          <div class="line total"><span>implied launch value</span><span>${money(r.implied_value_usd)}</span></div>
        </div>
        <p class="note">The ${m.base_multiple.toFixed(3)}&times; multiple is the ${multipleSource}.
        Implied / TVL of ${(r.implied_value_usd / r.tvl_usd).toFixed(3)}&times; is where this protocol would
        price if its token traded like its category already does.</p>
        <div class="bar" title="TVL against the board's largest"><i style="width:${Math.max(1.5, (r.tvl_usd / maxTvl) * 100)}%"></i></div>
        <p class="note">TVL bar against the board's largest protocol.</p>
      </div>
      <div>
        <h3>Farm plan — what to do about it</h3>
        <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>
    </div>`;
  if (scroll) d.scrollIntoView({ block: 'start' });
}

// ---- evidence tables ---------------------------------------------------------
$('comps').querySelector('tbody').innerHTML = R.categories.map((c) => `
  <tr><td>${esc(c.category)}</td><td class="num">${c.comps}</td>
  <td class="num">${c.multiple === null ? '—' : c.multiple.toFixed(4) + '&times;'}</td>
  <td>${c.multiple === null ? 'global median applies' : 'category median'}</td></tr>`).join('');

$('live').querySelector('tbody').innerHTML = R.live.map((p) => `
  <tr><td><span class="name">${esc(p.name)}</span><br><span class="slug">${esc(p.slug)}</span></td>
  <td>${esc(p.category ?? '—')}</td><td class="num">${money(p.tvl_usd)}</td>
  <td class="num">${money(p.mcap_usd)}</td><td class="num">${p.multiple === null ? '—' : p.multiple.toFixed(3) + '&times;'}</td>
  <td class="num ${pctClass(p.change_7d)}">${pct(p.change_7d)}</td></tr>`).join('');

$('foot').textContent = `Data: ${R.source}. Board computed ${R.as_of} by model ${R.model_version}; ` +
  `${totalProtocols} protocols considered for these views.`;

// ---- wiring --------------------------------------------------------------------
for (const id of ['q', 'cat', 'chain', 'sort', 'watchonly']) {
  $(id).addEventListener('input', renderBoard);
  $(id).addEventListener('change', renderBoard);
}

// Hash deep links (also how the hand-in screenshots were framed).
const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
if (hash.get('cat') && cats.includes(hash.get('cat'))) $('cat').value = hash.get('cat');
if (hash.get('q')) $('q').value = hash.get('q');
renderBoard();
if (hash.get('detail') && bySlug.has(hash.get('detail'))) {
  openDetail(hash.get('detail'), true);
} else {
  openDetail(R.rows[0].slug, false);
  if (hash.get('cat') || hash.get('q')) $('boardcard').scrollIntoView();
}
