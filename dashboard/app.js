// Token Radar dashboard (model radar-2). Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own inputs and the protocol's farm
// plan, a live-token view, a model sandbox and the methodology. No network:
// every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', status: 'all',
    sort: 'implied', dir: -1, tab: 'board', selected: null,
    sandbox: { mode: 'category', growth: 0.5, active: false }
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The model, recomputed in the page from the same figures board.json carries, so
  // the page's arithmetic and the board's data are visibly the same. The sandbox may
  // switch the multiple to a flat 0.25 or change the growth weight; the board then
  // re-ranks live and says so.
  function impliedOf(row, mode, growthWeight) {
    var multiple = mode === 'flat' ? 0.25 : row.category_multiple;
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * growthWeight;
    var age = row.age_days === null ? DATA.model.unknown_age_days : row.age_days;
    var maturity = DATA.model.maturity_floor + (Math.min(Math.max(age, 0), DATA.model.maturity_days) / DATA.model.maturity_days) * DATA.model.maturity_range;
    var breadth = row.breadth_multiplier;
    return {
      implied: Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturity * breadth)),
      multiple: multiple, growthPct: growth, growthMult: growthMult, maturity: maturity, breadth: breadth
    };
  }

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\'s own page.';
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var extra = p.chains.length > 1 ? ' It also runs on ' + p.chains.slice(1, 3).join(' and ') + ' — the same position counts there too.' : '';
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: "Open the protocol's own docs and announcements first and look for a points program — only trust links on its official site, never a link someone sent you." + extra, cost: 'nothing to check', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  var watchlistSet = new Set();

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('status')) state.status = params.get('status');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.status !== 'all') params.set('status', state.status);
    if (state.sort !== 'implied') params.set('sort', state.sort);
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var h = params.toString();
    history.replaceState(null, '', h ? '#' + h : '#');
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (state.status === 'watchlist' && !watchlistSet.has(r.slug)) return false;
      if (state.status === 'early' && watchlistSet.has(r.slug)) return false;
      return true;
    });
    var sb = state.sandbox;
    var scored = rows.map(function (r) {
      var v = impliedOf(r, sb.active ? sb.mode : 'category', sb.active ? sb.growth : DATA.model.growth_weight);
      return { row: r, implied: v.implied };
    });
    var key = state.sort;
    scored.sort(function (a, b) {
      var d = 0;
      if (key === 'implied') d = a.implied - b.implied;
      else if (key === 'tvl') d = a.row.tvl_usd - b.row.tvl_usd;
      else if (key === 'change') d = (a.row.change_7d || 0) - (b.row.change_7d || 0);
      else d = a.row.rank - b.row.rank;
      return d * state.dir;
    });
    return scored;
  }

  function renderDetail(row) {
    var v = impliedOf(row, state.sandbox.active ? state.sandbox.mode : 'category', state.sandbox.active ? state.sandbox.growth : DATA.model.growth_weight);
    var steps = farmSteps(row);
    var math = 'TVL ' + fmtUsd(row.tvl_usd) + ' x category multiple ' + v.multiple.toFixed(3) +
      '\n  x growth ' + v.growthMult.toFixed(4) + ' (7d ' + fmtPct(row.change_7d) + ', clamped ' + DATA.model.growth_floor + '..' + DATA.model.growth_cap + '%)' +
      '\n  x maturity ' + v.maturity.toFixed(4) + ' (age ' + fmtAge(row.age_days) + ')' +
      '\n  x breadth ' + v.breadth.toFixed(2) + ' (' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ')' +
      '\n= implied value ' + fmtUsd(v.implied);
    var box = el('section', { class: 'detail', 'aria-label': 'Protocol detail' });
    box.appendChild(el('h2', { text: '#' + row.rank + ' — ' + row.name }));
    box.appendChild(el('p', { class: 'meta', text: (row.category || 'Uncategorised') + ' · ' + row.chains.join(', ') + ' · tracked since ' + (row.listed_at || 'unknown') + ' · ' + (watchlistSet.has(row.slug) ? 'on the watchlist' : 'early radar') }));
    var kv = el('div', { class: 'kv' });
    kv.appendChild(el('div', {}, el('b', { text: fmtUsd(v.implied) }), el('span', { text: 'Implied launch value' })));
    kv.appendChild(el('div', {}, el('b', { text: fmtUsd(row.tvl_usd) }), el('span', { text: 'TVL' })));
    kv.appendChild(el('div', {}, el('b', { text: fmtPct(row.change_7d) }), el('span', { text: 'TVL change, 7 days' })));
    kv.appendChild(el('div', {}, el('b', { text: fmtAge(row.age_days) }), el('span', { text: 'Age on DefiLlama' })));
    kv.appendChild(el('div', {}, el('b', { text: v.multiple.toFixed(3) + 'x' }), el('span', { text: 'Category multiple (mcap/TVL)' })));
    kv.appendChild(el('div', {}, el('b', { text: row.risk_level }), el('span', { text: 'Risk level' })));
    box.appendChild(kv);
    box.appendChild(el('h3', { text: 'How the value is worked out' }));
    box.appendChild(el('pre', { class: 'math', text: math }));
    if (row.risk_flags.length) {
      var note = el('p', { class: 'risknote' });
      note.appendChild(el('b', { text: 'Risk flags: ' }));
      note.appendChild(document.createTextNode(row.risk_flags.join(' · ')));
      box.appendChild(note);
    }
    box.appendChild(el('h3', { text: 'Farm plan — 7 steps' }));
    var ol = el('ol', { class: 'farm' });
    steps.forEach(function (s) {
      ol.appendChild(el('li', { text: s }));
    });
    box.appendChild(ol);
    var links = el('p', {});
    links.appendChild(document.createTextNode('Verify on DefiLlama: defillama.com/protocol/' + row.slug + ' — open it yourself; this page makes no network requests. '));
    links.appendChild(el('button', { class: 'linklike', text: 'Close detail', onclick: function () { state.selected = null; writeHash(); render(); } }));
    box.appendChild(links);
    return box;
  }

  function renderBoard() {
    var frag = document.createDocumentFragment();
    var scored = filteredRows();
    var total = scored.length;
    frag.appendChild(el('p', { class: 'count', text: 'Showing ' + total + ' of ' + DATA.rows.length + ' pre-token protocols' + (state.sandbox.active ? ' · sandbox ranking active (not the submitted board)' : '') }));
    var table = el('table', { class: 'board' });
    var head = el('thead');
    var hr = el('tr');
    function sortTh(label, key) {
      var b = el('button', {
        text: label + (state.sort === key ? (state.dir === -1 ? ' ↓' : ' ↑') : ''),
        onclick: function () {
          if (state.sort === key) state.dir = -state.dir;
          else { state.sort = key; state.dir = key === 'rank' ? 1 : -1; }
          writeHash(); render();
        }
      });
      var th = el('th', { class: key === 'implied' || key === 'tvl' || key === 'change' ? 'num' : '' });
      th.appendChild(b);
      return th;
    }
    hr.appendChild(sortTh('#', 'rank'));
    hr.appendChild(el('th', { text: 'Protocol' }));
    hr.appendChild(el('th', { text: 'Category' }));
    hr.appendChild(el('th', { text: 'Chains' }));
    hr.appendChild(sortTh('TVL', 'tvl'));
    hr.appendChild(sortTh('7d', 'change'));
    hr.appendChild(sortTh('Implied value', 'implied'));
    hr.appendChild(el('th', { text: 'Risk' }));
    head.appendChild(hr);
    table.appendChild(head);
    var body = el('tbody');
    var maxImplied = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    scored.slice(0, 200).forEach(function (item) {
      var r = item.row;
      var tr = el('tr', {
        tabindex: '0',
        class: state.selected === r.slug ? 'sel' : '',
        onclick: function () { state.selected = r.slug; writeHash(); render(); },
        onkeydown: function (e) { if (e.key === 'Enter') { state.selected = r.slug; writeHash(); render(); } }
      });
      tr.appendChild(el('td', { text: String(r.rank) }));
      var nameTd = el('td');
      nameTd.appendChild(el('span', { class: 'name', text: r.name }));
      nameTd.appendChild(document.createTextNode(' '));
      nameTd.appendChild(el('span', { class: 'slug', text: r.slug }));
      nameTd.appendChild(document.createTextNode(' '));
      nameTd.appendChild(el('span', { class: 'tag ' + (watchlistSet.has(r.slug) ? 'watch' : 'early'), text: watchlistSet.has(r.slug) ? 'Watchlist' : 'Early' }));
      tr.appendChild(nameTd);
      tr.appendChild(el('td', { text: r.category || '—' }));
      tr.appendChild(el('td', { text: r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }));
      var chg = el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'up' : 'down'), text: fmtPct(r.change_7d) });
      tr.appendChild(chg);
      var imp = el('td', { class: 'num' });
      imp.appendChild(el('div', { text: fmtUsd(item.implied) }));
      var bar = el('div', { class: 'bar' });
      bar.appendChild(el('i', { style: 'width:' + Math.max(2, Math.round(item.implied / maxImplied * 100)) + '%' }));
      imp.appendChild(bar);
      tr.appendChild(imp);
      tr.appendChild(el('td', {}, el('span', { class: 'risk ' + r.risk_level, text: r.risk_level })));
      body.appendChild(tr);
    });
    table.appendChild(body);
    frag.appendChild(table);
    if (total > 200) frag.appendChild(el('p', { class: 'count', text: 'First 200 rows shown — narrow the search or a filter to see the rest.' }));
    return frag;
  }

  function renderLive() {
    var frag = document.createDocumentFragment();
    frag.appendChild(el('p', { class: 'count', text: 'Protocols that already trade, shown with the market\u2019s own values — never mixed into the ranked board.' }));
    var table = el('table', { class: 'board' });
    var head = el('thead');
    var hr = el('tr');
    ['#', 'Protocol', 'Category', 'Chains', 'TVL', 'Market cap', '7d'].forEach(function (h, i) {
      hr.appendChild(el('th', { class: i >= 4 ? 'num' : '', text: h }));
    });
    head.appendChild(hr);
    table.appendChild(head);
    var body = el('tbody');
    DATA.live.forEach(function (p, i) {
      var tr = el('tr');
      tr.appendChild(el('td', { text: String(i + 1) }));
      tr.appendChild(el('td', {}, el('span', { class: 'name', text: p.name }), document.createTextNode(' '), el('span', { class: 'slug', text: p.slug })));
      tr.appendChild(el('td', { text: p.category || '—' }));
      tr.appendChild(el('td', { text: p.chains.slice(0, 3).join(', ') }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(p.tvl_usd) }));
      tr.appendChild(el('td', { class: 'num', text: fmtUsd(p.mcap_usd) }));
      tr.appendChild(el('td', { class: 'num ' + (p.change_7d === null ? '' : p.change_7d >= 0 ? 'up' : 'down'), text: fmtPct(p.change_7d) }));
      body.appendChild(tr);
    });
    table.appendChild(body);
    frag.appendChild(table);
    return frag;
  }

  function renderMethod() {
    var frag = document.createDocumentFragment();
    var sec = el('section', { class: 'method' });
    sec.appendChild(el('h2', { text: 'How the radar works (model radar-2)' }));
    sec.appendChild(el('p', { text: 'The board ranks pre-token protocols by an implied launch value. The multiple is not a guess: it is the median market-cap-to-TVL ratio of the live-token protocols in the same category, measured from this very snapshot. A DEX is priced like the DEXs that already trade; a lending protocol like the lending protocols that already trade.' }));
    var t = el('table');
    var head = el('tr');
    head.appendChild(el('th', { text: 'Category' }));
    head.appendChild(el('th', { text: 'Median mcap / TVL' }));
    t.appendChild(head);
    Object.keys(DATA.category_multiples).sort(function (a, b) { return DATA.category_multiples[b] - DATA.category_multiples[a]; }).forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(el('td', { text: c }));
      tr.appendChild(el('td', { text: DATA.category_multiples[c].toFixed(3) + 'x' }));
      t.appendChild(tr);
    });
    sec.appendChild(t);
    sec.appendChild(el('p', { text: 'Global median across all live-token protocols: ' + DATA.global_multiple.toFixed(3) + 'x. Categories with fewer than 3 live-token protocols fall back to it. Multiples are clamped to 0.05x–1.50x.' }));
    sec.appendChild(el('p', { text: 'Implied value = TVL × category multiple × growth (7d change clamped −60%..+120%, weight 0.5) × maturity (0.6 + age up to 3 years × 0.4) × breadth (1 + 0.02 per extra chain, up to 5). Age unknown counts as 365 days. Every row carries its own risk flags: fast TVL falls, young listings, single-chain exposure and small TVL.' }));
    sec.appendChild(el('p', { text: 'What this is not: a prediction. An implied value is what a token would be worth if the market priced this protocol like its category peers — many protocols never launch a token at all. Do your own research, never pay to claim an airdrop, and never trust a link that is not on the protocol\u2019s own site.' }));
    frag.appendChild(sec);
    var sb = el('section', { class: 'sandbox' });
    sb.appendChild(el('h2', { text: 'Model sandbox — try the model yourself' }));
    sb.appendChild(el('p', { text: 'Change the model and the board re-ranks live. The submitted board always uses the category multiples above; the sandbox is for testing what the model is sensitive to.' }));
    var modeLab = el('label', { text: 'Multiple mode ' });
    var modeSel = el('select', {
      onchange: function (e) { state.sandbox.mode = e.target.value; state.sandbox.active = true; writeHash(); render(); }
    });
    modeSel.appendChild(el('option', { value: 'category', text: 'Category median (submitted model)' }));
    modeSel.appendChild(el('option', { value: 'flat', text: 'Flat 0.25x (starter model)' }));
    modeSel.value = state.sandbox.mode;
    modeLab.appendChild(modeSel);
    sb.appendChild(modeLab);
    var gLab = el('label', { text: 'Growth weight ' });
    var gOut = el('output', { text: state.sandbox.growth.toFixed(2) });
    var gRange = el('input', {
      type: 'range', min: '0', max: '1', step: '0.05', value: String(state.sandbox.growth),
      oninput: function (e) { state.sandbox.growth = parseFloat(e.target.value); gOut.textContent = state.sandbox.growth.toFixed(2); state.sandbox.active = true; render(); }
    });
    gLab.appendChild(gRange);
    gLab.appendChild(document.createTextNode(' '));
    gLab.appendChild(gOut);
    sb.appendChild(gLab);
    sb.appendChild(el('button', {
      text: 'Reset to the submitted model',
      onclick: function () { state.sandbox = { mode: 'category', growth: 0.5, active: false }; render(); }
    }));
    frag.appendChild(sb);
    return frag;
  }

  function render() {
    watchlistSet = new Set(DATA.rows.filter(function (r) { return r.watchlist; }).map(function (r) { return r.slug; }));
    app.setAttribute('aria-busy', 'false');
    app.innerHTML = '';
    var wrap = el('div', { class: 'wrap' });
    var hero = el('header', { class: 'hero' });
    hero.appendChild(el('h1', { html: 'Token Radar<span class="dot">.</span>' }));
    hero.appendChild(el('p', { class: 'sub', text: 'Pre-token protocols ranked by implied launch value — priced like the tokens in their own category that already trade. Snapshot ' + DATA.as_of + ' · DefiLlama · model ' + DATA.model_version }));
    wrap.appendChild(hero);
    var stats = el('div', { class: 'stats' });
    var totalImplied = DATA.rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0);
    var top = DATA.rows[0];
    [
      [fmtUsd(totalImplied), 'Total implied value, board'],
      [String(DATA.board_size), 'Protocols ranked'],
      [String(DATA.watchlist_size), 'On the watchlist'],
      [String(DATA.early_size), 'Early radar finds'],
      [top ? top.name : '—', 'Top rank'],
      [DATA.as_of, 'Snapshot date']
    ].forEach(function (pair) {
      var d = el('div', { class: 'stat' });
      d.appendChild(el('b', { text: pair[0] }));
      d.appendChild(el('span', { text: pair[1] }));
      stats.appendChild(d);
    });
    wrap.appendChild(stats);
    var tabs = el('div', { class: 'tabs' });
    [['board', 'Board'], ['live', 'Live tokens'], ['method', 'Model & sandbox']].forEach(function (pair) {
      tabs.appendChild(el('button', {
        text: pair[1], 'aria-pressed': state.tab === pair[0] ? 'true' : 'false',
        onclick: function () { state.tab = pair[0]; state.selected = null; writeHash(); render(); }
      }));
    });
    wrap.appendChild(tabs);
    if (state.tab === 'board') {
      var controls = el('div', { class: 'controls' });
      var qLab = el('label', { text: 'Search' });
      qLab.appendChild(el('input', {
        type: 'search', value: state.q, placeholder: 'Name or slug…',
        oninput: function (e) { state.q = e.target.value; render(); }
      }));
      controls.appendChild(qLab);
      var cats = ['all'].concat(Object.keys(DATA.category_multiples).sort());
      var catLab = el('label', { text: 'Category' });
      var catSel = el('select', { onchange: function (e) { state.category = e.target.value; writeHash(); render(); } });
      cats.forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c === 'all' ? 'All categories' : c })); });
      catSel.value = state.category;
      catLab.appendChild(catSel);
      controls.appendChild(catLab);
      var chains = ['all'];
      DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); }); });
      chains.sort();
      var chLab = el('label', { text: 'Chain' });
      var chSel = el('select', { onchange: function (e) { state.chain = e.target.value; writeHash(); render(); } });
      chains.forEach(function (c) { chSel.appendChild(el('option', { value: c, text: c === 'all' ? 'All chains' : c })); });
      chSel.value = state.chain;
      chLab.appendChild(chSel);
      controls.appendChild(chLab);
      var stLab = el('label', { text: 'List' });
      var stSel = el('select', { onchange: function (e) { state.status = e.target.value; writeHash(); render(); } });
      [['all', 'Watchlist + early'], ['watchlist', 'Watchlist only'], ['early', 'Early radar only']].forEach(function (pair) {
        stSel.appendChild(el('option', { value: pair[0], text: pair[1] }));
      });
      stSel.value = state.status;
      stLab.appendChild(stSel);
      controls.appendChild(stLab);
      wrap.appendChild(controls);
      var selected = state.selected ? DATA.rows.filter(function (r) { return r.slug === state.selected; })[0] : null;
      if (selected) wrap.appendChild(renderDetail(selected));
      wrap.appendChild(renderBoard());
    } else if (state.tab === 'live') {
      wrap.appendChild(renderLive());
    } else {
      wrap.appendChild(renderMethod());
    }
    var foot = el('footer', { text: 'Source: ' + DATA.source + '. Snapshot date ' + DATA.as_of + '. Floor $' + DATA.floor_usd.toLocaleString('en-US') + '. Implied values are model estimates, not predictions — many protocols never launch a token. No data leaves your browser: the page makes no network requests.' });
    wrap.appendChild(foot);
    app.appendChild(wrap);
  }

  readHash();
  render();
})();
