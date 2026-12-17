import * as db from './db.js';
import { parseCSV, rowsToTransactions } from './csv.js';
import { buildDocs, overview, search } from './rag.js';
import { ask } from './llm.js';

const $view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toISOString().slice(0, 10);

// ---- settings (localStorage, per browser)
const DEFAULTS = { apiKey: '', model: 'claude-opus-5-5', currency: 'EUR' };
const getSettings = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('finrag-settings') || '{}') }; } catch { return { ...DEFAULTS }; } };
const saveSettings = (s) => { try { localStorage.setItem('finrag-settings', JSON.stringify(s)); } catch { /* storage blocked */ } };
const money = (n) => new Intl.NumberFormat(undefined, { style: 'currency', currency: getSettings().currency || 'EUR' }).format(n);
const cls = (n) => (n >= 0 ? 'good' : 'bad');

const load = async () => ({
  transactions: (await db.all('transactions')).sort((a, b) => b.date.localeCompare(a.date)),
  budgets: await db.all('budgets'),
  holdings: await db.all('holdings'),
  notes: await db.all('notes'),
});

let tab = 'dashboard';
let chat = []; // {role, content, sources?, error?}
let month = today().slice(0, 7);

const views = { dashboard, transactions, budgets, investments, notes, assistant, settings };
async function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $view.innerHTML = '';
  await views[tab](await load());
}
document.getElementById('tabs').addEventListener('click', (e) => {
  if (e.target.dataset.tab) { tab = e.target.dataset.tab; render(); }
});
$view.addEventListener('click', async (e) => {
  const { del, store } = e.target.dataset;
  if (del && store) { await db.remove(store, +del); render(); }
});
const fd = (form) => Object.fromEntries(new FormData(form));
const on = (sel, ev, fn) => $view.querySelector(sel)?.addEventListener(ev, fn);

// ---- Dashboard
function dashboard(d) {
  const tx = d.transactions.filter((t) => t.date.startsWith(month));
  const income = tx.filter((t) => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const expense = tx.filter((t) => t.amount < 0).reduce((a, t) => a - t.amount, 0);
  const spent = new Map();
  for (const t of tx) if (t.amount < 0) spent.set(t.category, (spent.get(t.category) ?? 0) - t.amount);
  const budgetBy = new Map(d.budgets.map((b) => [b.category.toLowerCase(), b.monthly]));
  const cats = [...spent].sort((a, b) => b[1] - a[1]);
  const value = d.holdings.reduce((a, h) => a + h.qty * h.price, 0);
  const cost = d.holdings.reduce((a, h) => a + h.qty * h.cost, 0);
  $view.innerHTML = `
    <div class="card"><label>Month <input type="month" id="m" value="${esc(month)}"></label></div>
    <div class="grid card">
      <div class="stat"><div class="l">Income</div><div class="v good">${money(income)}</div></div>
      <div class="stat"><div class="l">Expenses</div><div class="v bad">${money(expense)}</div></div>
      <div class="stat"><div class="l">Net</div><div class="v ${cls(income - expense)}">${money(income - expense)}</div></div>
      <div class="stat"><div class="l">Portfolio value</div><div class="v">${money(value)}</div><div class="l ${cls(value - cost)}">${money(value - cost)} P/L</div></div>
    </div>
    <div class="card"><h2>Spending vs budget</h2>
      ${cats.length ? cats.map(([c, v]) => {
        const b = budgetBy.get(c.toLowerCase());
        const pct = b ? (v / b) * 100 : 0;
        return `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between"><span>${esc(c)}</span><span class="muted">${money(v)}${b ? ` / ${money(b)}` : ' (no budget)'}</span></div>
          <div class="bar"><i class="${pct > 100 ? 'over' : pct > 80 ? 'warn' : ''}" style="width:${b ? Math.min(pct, 100) : 0}%"></i></div></div>`;
      }).join('') : '<p class="muted">No expenses this month. Add transactions or import a CSV.</p>'}
    </div>`;
  on('#m', 'change', (e) => { month = e.target.value || month; render(); });
}

// ---- Transactions
function transactions(d) {
  $view.innerHTML = `
    <div class="card"><h2>Add transaction</h2>
      <form class="row" id="f">
        <label>Date <input type="date" name="date" value="${today()}" required></label>
        <label>Description <input name="description"></label>
        <label>Amount (− expense) <input name="amount" type="number" step="0.01" required></label>
        <label>Category <input name="category" list="cats" value="Uncategorized"></label>
        <datalist id="cats">${[...new Set(d.transactions.map((t) => t.category))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        <button class="btn">Add</button>
      </form></div>
    <div class="card"><h2>Import CSV</h2>
      <p class="muted">Headers like Date, Description, Amount (or Debit/Credit), Category. Negative amounts are expenses. Parsed locally in your browser.</p>
      <input type="file" id="csv" accept=".csv,text/csv"> <span id="msg" class="muted"></span></div>
    <div class="card"><h2>${d.transactions.length} transactions</h2>
      <table><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th><th></th></tr>
      ${d.transactions.slice(0, 200).map((t) => `<tr><td>${esc(t.date)}</td><td>${esc(t.description)}</td><td>${esc(t.category)}</td>
        <td class="num ${cls(t.amount)}">${money(t.amount)}</td><td><button class="link" data-del="${t.id}" data-store="transactions">✕</button></td></tr>`).join('')}
      </table>${d.transactions.length > 200 ? '<p class="muted">Showing latest 200.</p>' : ''}</div>`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target);
    await db.put('transactions', { date: v.date, description: v.description, amount: parseFloat(v.amount), category: v.category.trim() || 'Uncategorized' });
    render();
  });
  on('#csv', 'change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const { transactions: tx, skipped } = rowsToTransactions(parseCSV(await f.text()));
      const have = new Set(d.transactions.map((t) => `${t.date}|${t.description}|${t.amount}`));
      const fresh = tx.filter((t) => !have.has(`${t.date}|${t.description}|${t.amount}`));
      await db.bulkAdd('transactions', fresh);
      alert(`Imported ${fresh.length} transactions (${tx.length - fresh.length} duplicates and ${skipped} unreadable rows skipped).`);
      render();
    } catch (err) { $view.querySelector('#msg').textContent = err.message; }
  });
}

// ---- Budgets
function budgets(d) {
  $view.innerHTML = `
    <div class="card"><h2>Monthly budget per category</h2>
      <form class="row" id="f"><label>Category <input name="category" required></label>
        <label>Monthly limit <input name="monthly" type="number" step="0.01" min="0" required></label><button class="btn">Save</button></form></div>
    <div class="card"><table><tr><th>Category</th><th class="num">Monthly</th><th></th></tr>
      ${d.budgets.map((b) => `<tr><td>${esc(b.category)}</td><td class="num">${money(b.monthly)}</td><td><button class="link" data-del="${b.id}" data-store="budgets">✕</button></td></tr>`).join('')}</table></div>`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target);
    const ex = d.budgets.find((b) => b.category.toLowerCase() === v.category.trim().toLowerCase());
    await db.put('budgets', { ...(ex ?? {}), category: v.category.trim(), monthly: parseFloat(v.monthly) });
    render();
  });
}

// ---- Investments
function investments(d) {
  const value = d.holdings.reduce((a, h) => a + h.qty * h.price, 0);
  $view.innerHTML = `
    <div class="card"><h2>Add / update holding</h2>
      <form class="row" id="f">
        <label>Symbol <input name="symbol" required size="8"></label><label>Name <input name="name"></label>
        <label>Type <select name="type"><option>stock</option><option>etf</option><option>bond</option><option>crypto</option><option>cash</option><option>other</option></select></label>
        <label>Units <input name="qty" type="number" step="any" required></label>
        <label>Avg cost / unit <input name="cost" type="number" step="any" required></label>
        <label>Last price <input name="price" type="number" step="any" required></label><button class="btn">Save</button></form>
      <p class="muted">Prices are entered by hand (no market-data service is contacted, so nothing about your holdings leaves the browser except what you ask the assistant).</p></div>
    <div class="card"><table><tr><th>Symbol</th><th>Type</th><th class="num">Units</th><th class="num">Cost</th><th class="num">Price</th><th class="num">Value</th><th class="num">P/L</th><th class="num">Weight</th><th></th></tr>
      ${d.holdings.map((h) => { const v = h.qty * h.price, pl = v - h.qty * h.cost; return `<tr><td>${esc(h.symbol)}<div class="muted">${esc(h.name)}</div></td><td>${esc(h.type)}</td>
        <td class="num">${h.qty}</td><td class="num">${h.cost}</td><td class="num">${h.price}</td><td class="num">${money(v)}</td>
        <td class="num ${cls(pl)}">${money(pl)}</td><td class="num">${value ? ((v / value) * 100).toFixed(1) : 0}%</td><td><button class="link" data-del="${h.id}" data-store="holdings">✕</button></td></tr>`; }).join('')}</table></div>`;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const v = fd(e.target), sym = v.symbol.trim().toUpperCase();
    const ex = d.holdings.find((h) => h.symbol === sym);
    await db.put('holdings', { ...(ex ?? {}), symbol: sym, name: v.name, type: v.type, qty: +v.qty, cost: +v.cost, price: +v.price });
    render();
  });
}

// ---- Notes (extra RAG knowledge: goals, strategy, fund factsheets pasted as text)
function notes(d) {
  $view.innerHTML = `
    <div class="card"><h2>Add a note</h2>
      <p class="muted">Goals, risk tolerance, investment policy, pasted articles or factsheets. The assistant can retrieve these.</p>
      <form id="f"><label>Title <input name="title" required></label><label>Text <textarea name="text" required></textarea></label><button class="btn">Save</button></form></div>
    ${d.notes.map((n) => `<div class="card"><h2>${esc(n.title)} <button class="link" data-del="${n.id}" data-store="notes">✕</button></h2><div style="white-space:pre-wrap">${esc(n.text)}</div></div>`).join('')}`;
  on('#f', 'submit', async (e) => { e.preventDefault(); await db.put('notes', fd(e.target)); render(); });
}

// ---- Assistant (RAG)
function assistant(d) {
  const s = getSettings();
  $view.innerHTML = `
    <div class="chat" id="chat">${chat.length ? chat.map((m) => `<div class="msg ${m.role === 'user' ? 'user' : 'bot'} ${m.error ? 'err' : ''}">${esc(m.content)}
      ${m.sources ? `<details><summary>${m.sources.length} snippets sent to the model</summary>${m.sources.map((x) => `<div>• ${esc(x)}</div>`).join('')}</details>` : ''}</div>`).join('')
      : '<p class="muted">Ask things like “How much did I spend on groceries last month?”, “Which budgets am I close to exceeding?” or “How is my portfolio allocated?”. Only the retrieved snippets are sent to the model, and you can inspect them under each answer.</p>'}</div>
    <form class="ask" id="f"><input name="q" placeholder="Ask about your budget or investments…" autocomplete="off" required><button class="btn">Ask</button></form>
    ${s.apiKey ? '' : '<p class="muted">Add your Anthropic API key under Settings to enable the assistant.</p>'}`;
  const $chat = $view.querySelector('#chat');
  $chat.scrollTop = $chat.scrollHeight;
  on('#f', 'submit', async (e) => {
    e.preventDefault();
    const q = fd(e.target).q.trim();
    if (!q) return;
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = '…';
    chat.push({ role: 'user', content: q });
    try {
      const docs = buildDocs(d, s.currency);
      const hits = search(docs, q, 12).map((x) => x.text);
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
}

// ---- Settings
function settings() {
  const s = getSettings();
  $view.innerHTML = `
    <div class="card"><h2>Assistant</h2>
      <form id="f">
        <label>Anthropic API key <input name="apiKey" type="password" value="${esc(s.apiKey)}" placeholder="sk-ant-…" autocomplete="off"></label><br>
        <label>Model <input name="model" value="${esc(s.model)}"></label><br>
        <label>Currency (ISO code) <input name="currency" value="${esc(s.currency)}" maxlength="3"></label><br>
        <button class="btn">Save</button></form>
      <p class="muted">The key is stored in this browser only (localStorage) and sent straight to api.anthropic.com. Use a key with a spending limit, and don't use this on a shared computer.</p></div>
    <div class="card"><h2>Your data</h2>
      <button class="btn secondary" id="exp">Export backup (JSON)</button>
      <label style="display:inline-flex">Restore backup <input type="file" id="imp" accept="application/json"></label>
      <button class="btn secondary" id="wipe">Delete all data</button></div>`;
  on('#f', 'submit', (e) => {
    e.preventDefault();
    const v = fd(e.target);
    saveSettings({ apiKey: v.apiKey.trim(), model: v.model.trim() || DEFAULTS.model, currency: (v.currency.trim() || 'EUR').toUpperCase() });
    render();
  });
  on('#exp', 'click', async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(await db.exportAll(), null, 1)], { type: 'application/json' }));
    a.download = `finance-rag-backup-${today()}.json`; a.click();
  });
  on('#imp', 'change', async (e) => {
    try { await db.importAll(JSON.parse(await e.target.files[0].text())); alert('Restored.'); render(); } catch (err) { alert('Invalid backup: ' + err.message); }
  });
  on('#wipe', 'click', async () => { if (confirm('Delete ALL transactions, budgets, holdings and notes?')) { await db.clearAll(); chat = []; render(); } });
}

render();
