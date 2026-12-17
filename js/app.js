import * as db from './db.js';
import { parseCSV, rowsToTransactions } from './csv.js';
import { buildDocs, overview, search } from './rag.js';
import { ask } from './llm.js';
import { localAnswer, HELP } from './local.js';
import { donut, bars } from './charts.js';
import { insights, monthTotals, lastMonths, shiftMonth } from './insights.js';
import { generateDemo } from './demo.js';
import { bankStatement } from './samples.js';
import { guideHTML, SAMPLE_CSV } from './guide.js';

const $view = document.getElementById('view');
const $side = document.getElementById('side');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);

// ---- settings & theme (localStorage, per browser)
const DEFAULTS = { apiKey: '', model: 'claude-opus-5-5', currency: 'EUR', mode: 'auto' };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } };
const getSettings = () => { try { return { ...DEFAULTS, ...JSON.parse(lsGet('finrag-settings') || '{}') }; } catch { return { ...DEFAULTS }; } };
const saveSettings = (s) => lsSet('finrag-settings', JSON.stringify(s));
function money(n) {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: getSettings().currency || 'EUR' }).format(n); }
  catch { return `${n.toFixed(2)} ${getSettings().currency}`; }
}
const cls = (n) => (n >= 0 ? 'pos' : 'neg');
const applyTheme = () => { const t = lsGet('finrag-theme'); if (t) document.documentElement.dataset.theme = t; };
applyTheme();

const load = async () => {
  const [transactions, budgets, holdings, notes, goals] = await Promise.all(['transactions', 'budgets', 'holdings', 'notes', 'goals'].map(db.all));
  return { transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)), budgets, holdings, notes, goals };
};

// ---- state
let tab = 'dashboard';
let chat = [];
let month = today().slice(0, 7);
const txf = { q: '', cat: '', month: '' };

const NAV = [
  ['dashboard', 'Overview', '◐'], ['transactions', 'Transactions', '⇄'], ['budgets', 'Budgets', '▦'],
  ['goals', 'Goals', '◎'], ['investments', 'Investments', '↗'], ['notes', 'Notes', '✎'],
  ['assistant', 'Assistant', '✦'], ['guide', 'Guide', '?'], ['settings', 'Settings', '⚙'],
];
const views = { dashboard, transactions, budgets, goals, investments, notes, assistant, guide, settings };

function renderSide() {
  $side.innerHTML = `<div class="brand">Ledger<span>light</span></div><div class="tag">your money, in plain words</div>
    <nav>${NAV.map(([id, label, g]) => `<button class="nav ${id === tab ? 'active' : ''}" data-tab="${id}"><span class="g">${g}</span>${label}</button>`).join('')}</nav>
    <div class="side-foot"><button id="theme">◑ Theme</button><div>Your data stays in this browser.</div></div>`;
}
async function render() {
  renderSide();
  $view.innerHTML = '';
  await views[tab](await load());
}
$side.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.tab) { tab = b.dataset.tab; render(); window.scrollTo(0, 0); }
  if (b?.id === 'theme') {
    const dark = document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    lsSet('finrag-theme', dark ? 'light' : 'dark'); applyTheme();
  }
});

const fd = (form) => Object.fromEntries(new FormData(form));
const on = (sel, ev, fn) => $view.querySelector(sel)?.addEventListener(ev, fn);
const head = (title, lede) => `<header class="page"><h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}</header>`;
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
}

// ---- demo data
async function loadDemo() {
  if ((await db.all('transactions')).some((t) => t.demo)) { alert('Demo data is already loaded.'); return; }
  const demo = generateDemo();
  for (const store of ['transactions', 'budgets', 'holdings', 'goals', 'notes']) await db.bulkAdd(store, demo[store]);
  tab = 'dashboard'; month = today().slice(0, 7);
  render();
}
async function removeDemo() {
  for (const s of ['transactions', 'budgets', 'holdings', 'goals', 'notes']) await db.removeWhere(s, (x) => x.demo);
  render();
}

// ---- CSV / bank-statement import (shared by file picker and sample buttons)
async function importText(text, demo = false) {
  try {
    const { transactions: tx, skipped, categorised } = rowsToTransactions(parseCSV(text));
    const key = (t) => `${t.date}|${t.description}|${t.amount}`;
    const have = new Set((await db.all('transactions')).map(key));
    const fresh = tx.filter((t) => !have.has(key(t))).map((t) => (demo ? { ...t, demo: true } : t)); // sample imports are removable with the demo data
    await db.bulkAdd('transactions', fresh);
    alert(`Imported ${fresh.length} transactions (${categorised} auto-categorised, ${tx.length - fresh.length} duplicates and ${skipped} unreadable rows skipped).`);
    tab = 'transactions'; render();
  } catch (err) { alert(err.message); }
}

// ---- global click delegate: delete, jump-to-tab, actions, example prompts
$view.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-del],[data-go],[data-act],[data-ask]');
  if (!t) return;
  if (t.tagName === 'A') e.preventDefault();
  const { del, store, go, act, ask: prompt } = t.dataset;
  if (del && store) { await db.remove(store, +del); render(); }
  else if (go) { tab = go; render(); window.scrollTo(0, 0); }
  else if (act === 'demo-load') loadDemo();
  else if (act === 'demo-remove') removeDemo();
  else if (act === 'sample') download('sample.csv', SAMPLE_CSV, 'text/csv');
  else if (act === 'stmt-eu' || act === 'stmt-us') download(`bank-statement-${act.slice(5)}.csv`, bankStatement(act.slice(5)), 'text/csv');
  else if (act === 'import-eu' || act === 'import-us') importText(bankStatement(act.slice(7)), true);
  else if (prompt) { const i = $view.querySelector('input[name=q]'); if (i) { i.value = prompt; i.focus(); } }
});
$view.addEventListener('change', async (e) => {
  if (!e.target.classList.contains('px')) return;
  const h = (await db.all('holdings')).find((x) => x.id === +e.target.dataset.id);
  const v = parseFloat(e.target.value);
  if (h && Number.isFinite(v)) { await db.put('holdings', { ...h, price: v, priceDate: today() }); render(); }
});

// ---- Overview
function dashboard(d) {
  if (!d.transactions.length && !d.holdings.length) {
    $view.innerHTML = head('Welcome', 'A budget and investment notebook you can talk to.') + `
      <div class="card ruled hero"><h2>Start with something to look at</h2>
        <p>Load a realistic demo (six months of spending, budgets, goals and a small portfolio) to explore every screen, then remove it with one click. Or begin with your own bank CSV.</p>
        <button class="btn" data-act="demo-load">Load demo data</button>
        <button class="btn secondary" data-go="transactions">Import my CSV</button>
        <button class="btn secondary" data-go="guide">Read the guide</button></div>`;
    return;
  }
  const mt = monthTotals(d.transactions);
  const cur = mt.get(month) ?? { income: 0, expense: 0, cats: new Map() };
  const net = cur.income - cur.expense;
  const budgetBy = new Map(d.budgets.map((b) => [b.category.toLowerCase(), b.monthly]));
  const value = d.holdings.reduce((a, h) => a + h.qty * h.price, 0);
  const cost = d.holdings.reduce((a, h) => a + h.qty * h.cost, 0);
  const cats = [...cur.cats].sort((a, b) => b[1] - a[1]);
  const rows = lastMonths(month, 6).map((m) => ({ label: m.slice(2), a: mt.get(m)?.income ?? 0, b: mt.get(m)?.expense ?? 0 }));
  const rank = { warn: 0, good: 1, info: 2 };
  const ins = insights(d, money, month).sort((a, b) => rank[a.level] - rank[b.level]);
  const icon = { good: '▲', warn: '!', info: '·' };
  const li = (i) => `<li class="${i.level}"><span class="ic">${icon[i.level]}</span><span>${esc(i.text)}</span></li>`;

  $view.innerHTML = head('Overview', `<label style="display:inline-flex;flex-direction:row;align-items:center;gap:8px">
      <button class="btn secondary" id="pm">‹</button><input type="month" id="m" value="${esc(month)}"><button class="btn secondary" id="nm">›</button></label>`) + `
    <div class="grid">
      <div class="stat"><div class="l">Income</div><div class="v pos">${money(cur.income)}</div></div>
      <div class="stat"><div class="l">Expenses</div><div class="v">${money(cur.expense)}</div></div>
      <div class="stat"><div class="l">Net</div><div class="v ${cls(net)}">${money(net)}</div><div class="s">${cur.income ? `${((net / cur.income) * 100).toFixed(0)}% savings rate` : '&nbsp;'}</div></div>
      <div class="stat"><div class="l">Portfolio</div><div class="v">${money(value)}</div><div class="s ${cls(value - cost)}">${money(value - cost)} unrealised</div></div>
    </div>
    <div class="card"><h2>Insights <span class="pill">computed locally</span></h2>
      <ul class="insights">${ins.slice(0, 5).map(li).join('')}</ul>
      ${ins.length > 5 ? `<details class="more"><summary>${ins.length - 5} more</summary><ul class="insights" style="margin-top:8px">${ins.slice(5).map(li).join('')}</ul></details>` : ''}</div>
    <div class="two">
      <div class="card"><h2>Last 6 months</h2>${bars(rows, money)}</div>
      <div class="card"><h2>Where ${esc(month)} went</h2>${donut(cats.map(([label, value]) => ({ label, value, fmt: money(value) })), { center: money(cur.expense) })}</div>
    </div>
    <div class="two">
      <div class="card"><h2>Budgets</h2>${cats.length || d.budgets.length ? budgetBars(d.budgets, cur.cats, cats, budgetBy) : '<p class="muted">Set budgets to see progress here.</p>'}</div>
      <div class="card"><h2>Portfolio mix</h2>${d.holdings.length
        ? donut(Object.entries(d.holdings.reduce((o, h) => ({ ...o, [h.type]: (o[h.type] ?? 0) + h.qty * h.price }), {})).map(([label, v]) => ({ label, value: v, fmt: money(v) })), { center: money(value) })
        : '<p class="muted">Add holdings in Investments.</p>'}</div>
    </div>`;
  on('#m', 'change', (e) => { month = e.target.value || month; render(); });
  on('#pm', 'click', () => { month = shiftMonth(month, -1); render(); });
  on('#nm', 'click', () => { month = shiftMonth(month, 1); render(); });
}
function budgetBars(budgets, spentMap, cats, budgetBy) {
  const names = [...new Set([...budgets.map((b) => b.category), ...cats.map(([c]) => c)])];
  return names.map((c) => {
    const v = spentMap.get(c) ?? 0, b = budgetBy.get(c.toLowerCase());
    const pct = b ? (v / b) * 100 : 0;
    return `<div class="rowline"><span>${esc(c)}</span><span class="muted">${money(v)}${b ? ` / ${money(b)}` : ' · no budget'}</span></div>
      <div class="bar"><i class="${pct > 100 ? 'over' : pct > 80 ? 'warn' : ''}" style="width:${b ? Math.min(pct, 100) : 0}%"></i></div>`;
  }).join('');
}

// ---- Transactions
function txRows(d) {
  const q = txf.q.toLowerCase();
  const list = d.transactions.filter((t) =>
    (!txf.cat || t.category === txf.cat) && (!txf.month || t.date.startsWith(txf.month)) && (!q || `${t.description} ${t.category}`.toLowerCase().includes(q)));
  const total = list.reduce((a, t) => a + t.amount, 0);
  return {
    count: `${list.length} transactions · net ${money(total)}`,
    html: list.slice(0, 300).map((t) => `<tr><td>${esc(t.date)}</td><td>${esc(t.description)}</td><td>${esc(t.category)}</td>
      <td class="num ${cls(t.amount)}">${money(t.amount)}</td><td><button class="link" data-del="${t.id}" data-store="transactions" aria-label="Delete">✕</button></td></tr>`).join('')
      + (list.length > 300 ? '<tr><td colspan="5" class="muted">Showing the first 300. Narrow the filters to see more.</td></tr>' : ''),
  };
}
function transactions(d) {
  const cats = [...new Set(d.transactions.map((t) => t.category))].sort();
  const r = txRows(d);
  $view.innerHTML = head('Transactions', 'Everything you earned and spent.') + `
    <div class="card"><h2>Add</h2>
      <form class="row" id="f">
        <label>Date <input type="date" name="date" value="${today()}" required></label>
        <label>Description <input name="description"></label>
        <label>Amount (− = expense) <input name="amount" type="number" step="0.01" required></label>
        <label>Category <input name="category" list="cats" value="Uncategorized"></label>
        <datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        <button class="btn">Add</button></form></div>
    <div class="card"><h2>Import a bank statement</h2>
      <p class="muted">Export a CSV from your online banking and pick it here. It is parsed in your browser: preamble lines, EU or US dates and number formats, Debit/Credit columns and missing categories (guessed from the description) are all handled. Re-importing skips what you already have.</p>
      <input type="file" id="csv" accept=".csv,text/csv,.txt">
      <p class="muted" style="margin-top:12px">No statement handy? Try a sample (about 3 months of realistic bank lines):
        <button class="btn secondary" data-act="import-eu">Import EU sample</button>
        <button class="btn secondary" data-act="import-us">Import US sample</button>
        <a href="#" data-act="stmt-eu" style="color:var(--accent)">download EU</a> · <a href="#" data-act="stmt-us" style="color:var(--accent)">download US</a> ·
        <a href="#" data-act="sample" style="color:var(--accent)">minimal CSV</a> · <a href="#" data-go="guide" style="color:var(--accent)">format details</a></p></div>
    <div class="card"><div class="toolbar">
        <label class="grow">Search <input id="q" placeholder="description or category" value="${esc(txf.q)}"></label>
        <label>Month <input type="month" id="fm" value="${esc(txf.month)}"></label>
        <label>Category <select id="fc"><option value="">All</option>${cats.map((c) => `<option ${c === txf.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <button class="btn secondary" id="exp">Export CSV</button></div>
      <p class="muted" id="count">${r.count}</p>
      <table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th></th></tr></thead><tbody id="rows">${r.html}</tbody></table></div>`;
  const refresh = () => { const x = txRows(d); $view.querySelector('#rows').innerHTML = x.html; $view.querySelector('#count').textContent = x.count; };
  on('#q', 'input', (e) => { txf.q = e.target.value; refresh(); });
  on('#fm', 'input', (e) => { txf.month = e.target.value; refresh(); });
  on('#fc', 'change', (e) => { txf.cat = e.target.value; refresh(); });
  on('#exp', 'click', () => {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    download(`transactions-${today()}.csv`, 'Date,Description,Amount,Category\n' + d.transactions.map((t) => [t.date, q(t.description), t.amount, q(t.category)].join(',')).join('\n'), 'text/csv');
  });
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target);
    await db.put('transactions', { date: v.date, description: v.description, amount: parseFloat(v.amount), category: v.category.trim() || 'Uncategorized' });
    render();
  });
  on('#csv', 'change', async (e) => { const f = e.target.files[0]; if (f) importText(await f.text()); });
}

// ---- Budgets
function budgets(d) {
  const cats = [...new Set(d.transactions.map((t) => t.category))].filter((c) => c !== 'Income').sort();
  $view.innerHTML = head('Budgets', 'A monthly limit for each category you care about.') + `
    <div class="card"><form class="row" id="f"><label>Category <input name="category" list="bc" required></label>
        <datalist id="bc">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        <label>Monthly limit <input name="monthly" type="number" step="0.01" min="0" required></label><button class="btn">Save</button></form>
      <p class="muted">Saving an existing category updates its limit.</p></div>
    <div class="card"><table><thead><tr><th>Category</th><th class="num">Monthly</th><th></th></tr></thead>
      ${d.budgets.map((b) => `<tr><td>${esc(b.category)}</td><td class="num">${money(b.monthly)}</td><td><button class="link" data-del="${b.id}" data-store="budgets">✕</button></td></tr>`).join('')}</table></div>`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target);
    const ex = d.budgets.find((b) => b.category.toLowerCase() === v.category.trim().toLowerCase());
    await db.put('budgets', { ...(ex ?? {}), category: v.category.trim(), monthly: parseFloat(v.monthly) });
    render();
  });
}

// ---- Goals
function goals(d) {
  const t = new Date();
  $view.innerHTML = head('Goals', 'Savings targets with the monthly amount needed to reach them.') + `
    <div class="card"><form class="row" id="f"><label>Goal <input name="name" required></label>
      <label>Target <input name="target" type="number" step="0.01" min="0" required></label>
      <label>Saved so far <input name="saved" type="number" step="0.01" min="0" value="0" required></label>
      <label>Deadline <input name="deadline" type="date"></label><button class="btn">Save</button></form>
      <p class="muted">Saving an existing goal name updates it.</p></div>
    ${d.goals.length ? d.goals.map((g) => {
      const pct = g.target ? Math.min(100, (g.saved / g.target) * 100) : 0;
      const left = g.deadline ? Math.max(1, Math.ceil((new Date(g.deadline) - t) / 864e5 / 30.4)) : 0;
      return `<div class="card"><h2>${esc(g.name)} <span class="pill">${pct.toFixed(0)}%</span>
        <span style="margin-left:auto"><button class="link" data-del="${g.id}" data-store="goals">✕</button></span></h2>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <p class="muted">${money(g.saved)} of ${money(g.target)}${g.deadline ? ` · by ${esc(g.deadline)} → about ${money(Math.max(0, g.target - g.saved) / left)} per month` : ''}</p></div>`;
    }).join('') : '<div class="card"><p class="muted">No goals yet.</p></div>'}`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target);
    const ex = d.goals.find((g) => g.name.toLowerCase() === v.name.trim().toLowerCase());
    await db.put('goals', { ...(ex ?? {}), name: v.name.trim(), target: +v.target, saved: +v.saved, deadline: v.deadline || '' });
    render();
  });
}

// ---- Investments
function investments(d) {
  const value = d.holdings.reduce((a, h) => a + h.qty * h.price, 0);
  const cost = d.holdings.reduce((a, h) => a + h.qty * h.cost, 0);
  $view.innerHTML = head('Investments', 'Holdings, allocation and unrealised profit. Prices are yours to update.') + `
    <div class="grid">
      <div class="stat"><div class="l">Value</div><div class="v">${money(value)}</div></div>
      <div class="stat"><div class="l">Cost basis</div><div class="v">${money(cost)}</div></div>
      <div class="stat"><div class="l">Unrealised P/L</div><div class="v ${cls(value - cost)}">${money(value - cost)}</div><div class="s">${cost ? ((value - cost) / cost * 100).toFixed(1) : 0}%</div></div></div>
    <div class="card"><form class="row" id="f">
        <label>Symbol <input name="symbol" required size="8"></label><label>Name <input name="name"></label>
        <label>Type <select name="type"><option>stock</option><option>etf</option><option>bond</option><option>crypto</option><option>cash</option><option>other</option></select></label>
        <label>Units <input name="qty" type="number" step="any" required></label>
        <label>Avg cost / unit <input name="cost" type="number" step="any" required></label>
        <label>Last price <input name="price" type="number" step="any" required></label><button class="btn">Save</button></form>
      <p class="muted">No market-data service is contacted. Edit a price directly in the table to update it.</p></div>
    ${d.holdings.length ? `<div class="two"><div class="card"><table><thead><tr><th>Holding</th><th>Type</th><th class="num">Units</th><th class="num">Cost</th><th class="num">Price</th><th class="num">Value</th><th class="num">P/L</th><th></th></tr></thead>
      ${d.holdings.map((h) => { const v = h.qty * h.price, pl = v - h.qty * h.cost;
        return `<tr><td><b>${esc(h.symbol)}</b><div class="muted">${esc(h.name)}${h.priceDate ? ` · ${esc(h.priceDate)}` : ''}</div></td><td>${esc(h.type)}</td>
          <td class="num">${h.qty}</td><td class="num">${h.cost}</td><td class="num"><input class="px" type="number" step="any" value="${h.price}" data-id="${h.id}" aria-label="Price of ${esc(h.symbol)}"></td>
          <td class="num">${money(v)}</td><td class="num ${cls(pl)}">${money(pl)}</td><td><button class="link" data-del="${h.id}" data-store="holdings">✕</button></td></tr>`; }).join('')}</table></div>
      <div class="card"><h2>Allocation</h2>${donut(d.holdings.map((h) => ({ label: h.symbol, value: h.qty * h.price, fmt: money(h.qty * h.price) })), { center: money(value) })}</div></div>` : ''}`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target), sym = v.symbol.trim().toUpperCase();
    const ex = d.holdings.find((h) => h.symbol === sym);
    await db.put('holdings', { ...(ex ?? {}), symbol: sym, name: v.name, type: v.type, qty: +v.qty, cost: +v.cost, price: +v.price, priceDate: today() });
    render();
  });
}

// ---- Notes (extra RAG knowledge)
function notes(d) {
  $view.innerHTML = head('Notes', 'Your goals, rules and research. The Assistant can retrieve these.') + `
    <div class="card"><form id="f"><label>Title <input name="title" required></label><br>
      <label>Text <textarea name="text" required placeholder="e.g. My investment policy: invest monthly in a world ETF, keep crypto under 10%…"></textarea></label><br><button class="btn">Save note</button></form></div>
    ${d.notes.map((n) => `<div class="card"><h2>${esc(n.title)} <span style="margin-left:auto"><button class="link" data-del="${n.id}" data-store="notes">✕</button></span></h2><div style="white-space:pre-wrap">${esc(n.text)}</div></div>`).join('')}`;
  on('#f', 'submit', async (e) => { e.preventDefault(); await db.put('notes', fd(e.target)); render(); });
}

const useAI = (s) => s.mode === 'ai' || (s.mode !== 'offline' && !!s.apiKey);

// ---- Assistant (RAG)
const EXAMPLES = [
  'How much did I spend on groceries last month?',
  'Which budgets am I close to exceeding?',
  'What recurring subscriptions do I pay, and what do they cost per year?',
  'Compare my spending this month with the previous month.',
  'How is my portfolio allocated, and does it fit my investment policy note?',
  'Am I on track for my savings goals?',
];
function assistant(d) {
  const s = getSettings();
  $view.innerHTML = head('Assistant', 'Ask in plain words. Answers come only from your own data.') + `
    <div class="toolbar"><label>Answer mode <select id="mode">
        <option value="auto" ${s.mode === 'auto' ? 'selected' : ''}>Auto (Claude if a key is set, else offline)</option>
        <option value="ai" ${s.mode === 'ai' ? 'selected' : ''}>Claude (needs API key)</option>
        <option value="offline" ${s.mode === 'offline' ? 'selected' : ''}>Offline (local, no network)</option></select></label>
      <span class="muted">Now: ${useAI(s) ? 'Claude' : 'offline'}</span></div>
    <div class="chips">${EXAMPLES.map((q) => `<button class="chip" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <div class="chat" id="chat">${chat.map((m) => `<div class="msg ${m.role === 'user' ? 'user' : 'bot'} ${m.error ? 'err' : ''}">${esc(m.content)}${m.offline ? '<div class="muted">answered offline, nothing left your browser</div>' : ''}${m.sources ? `<details><summary>${m.sources.length} ${m.offline ? 'transactions behind this answer' : 'snippets sent to the model'}</summary>${m.sources.map((x) => `<div>• ${esc(x)}</div>`).join('')}</details>` : ''}</div>`).join('')}</div>
    <form class="ask" id="f"><input name="q" placeholder="Ask about your budget or investments…" autocomplete="off" required>
      <button type="button" class="btn secondary" id="pv">Preview retrieval</button><button class="btn" id="go">Ask</button></form>
    <div class="preview" id="preview"></div>
    ${s.apiKey ? '' : '<p class="muted">No API key, so common questions are answered offline. Add a key in <a href="#" data-go="settings" style="color:var(--accent)">Settings</a> for open-ended answers from Claude.</p>'}
    ${d.transactions.length || d.holdings.length ? '' : '<p class="muted">No data yet. <a href="#" data-act="demo-load" style="color:var(--accent)">Load the demo</a> to try it.</p>'}`;
  const $chat = $view.querySelector('#chat');
  on('#mode', 'change', (e) => { saveSettings({ ...getSettings(), mode: e.target.value }); render(); });
  const retrieve = (q) => search(buildDocs(d, s.currency), q, 12).map((x) => x.text);
  on('#pv', 'click', () => {
    const q = $view.querySelector('input[name=q]').value.trim();
    if (!q) return;
    const hits = retrieve(q);
    $view.querySelector('#preview').innerHTML = `<div class="card"><h2>Would send ${hits.length} snippets</h2>${hits.map((h) => `<div class="muted">• ${esc(h)}</div>`).join('') || '<p class="muted">Nothing matched. Try naming a category, month or symbol.</p>'}</div>`;
  });
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const q = fd(e.target).q.trim();
    if (!q) return;
    const btn = $view.querySelector('#go');
    btn.disabled = true; btn.textContent = '…';
    chat.push({ role: 'user', content: q });
    try {
      if (!useAI(s)) {
        const r = localAnswer(q, d, money);
        chat.push({ role: 'assistant', content: r ? r.text : HELP, sources: r?.sources?.length ? r.sources : null, offline: true });
        render();
        return;
      }
      const hits = retrieve(q);
      const answer = await ask({
        apiKey: s.apiKey, model: s.model, question: q,
        context: hits.map((h, i) => `[${i + 1}] ${h}`).join('\n'),
        overview: overview(d, s.currency),
        history: chat.slice(0, -1).filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
      });
      chat.push({ role: 'assistant', content: answer, sources: hits });
    } catch (err) {
      chat.push({ role: 'assistant', content: err.message, error: true });
    }
    render();
  });
  $chat.lastElementChild?.scrollIntoView({ block: 'end' });
}

// ---- Guide
function guide(d) {
  $view.innerHTML = guideHTML({
    hasKey: !!getSettings().apiKey, nTx: d.transactions.length, nBudgets: d.budgets.length, nHold: d.holdings.length, asked: chat.some((m) => m.role === 'user'),
  });
}

// ---- Settings
function settings(d) {
  const s = getSettings();
  const hasDemo = [d.transactions, d.budgets, d.holdings, d.goals, d.notes].some((l) => l.some((x) => x.demo));
  $view.innerHTML = head('Settings') + `
    <div class="card"><h2>Assistant</h2>
      <form id="f">
        <label>Anthropic API key <input name="apiKey" type="password" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="off"></label><br>
        <label>Model <input name="model" value="${esc(s.model)}"></label><br>
        <label>Currency (ISO code) <input name="currency" value="${esc(s.currency)}" maxlength="3"></label><br>
        <button class="btn">Save</button></form>
      <p class="muted">The key is stored in this browser only (localStorage) and sent straight to api.anthropic.com. Use a key with a spending limit, and don't use this on a shared computer.</p></div>
    <div class="card"><h2>Your data</h2>
      <p><button class="btn secondary" id="exp">Export backup (JSON)</button>
      <button class="btn secondary" data-act="${hasDemo ? 'demo-remove' : 'demo-load'}">${hasDemo ? 'Remove demo data' : 'Load demo data'}</button>
      <button class="btn secondary" id="wipe">Delete all data</button></p>
      <label>Restore backup <input type="file" id="imp" accept="application/json"></label></div>`;
  on('#f', 'submit', (e) => {
    e.preventDefault();
    const v = fd(e.target);
    saveSettings({ ...s, apiKey: v.apiKey.trim(), model: v.model.trim() || DEFAULTS.model, currency: (v.currency.trim() || 'EUR').toUpperCase() });
    render();
  });
  on('#exp', 'click', async () => download(`ledgerlight-backup-${today()}.json`, JSON.stringify(await db.exportAll(), null, 1), 'application/json'));
  on('#imp', 'change', async (e) => {
    try { await db.importAll(JSON.parse(await e.target.files[0].text())); alert('Restored.'); render(); } catch (err) { alert('Invalid backup: ' + err.message); }
  });
  on('#wipe', 'click', async () => { if (confirm('Delete ALL transactions, budgets, holdings, goals and notes?')) { await db.clearAll(); chat = []; render(); } });
}

render();
