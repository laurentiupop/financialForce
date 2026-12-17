// Local RAG: turn the user's data into text documents, index with BM25, retrieve top-k.
// Aggregate documents (monthly/category totals, portfolio summary, recurring charges, goals)
// exist because plain row retrieval cannot answer "how much did I spend on X" questions.
import { recurring } from './insights.js';

const r2 = (n) => Math.round(n * 100) / 100;
const monthOf = (d) => d.slice(0, 7);

export function buildDocs({ transactions, budgets, holdings, notes, goals = [] }, cur) {
  const docs = [];
  const add = (kind, text, boost = 0) => docs.push({ id: docs.length, kind, text, boost });

  for (const t of transactions) {
    add('transaction', `Transaction ${t.date}: ${t.description || '(no description)'} | category ${t.category} | ${t.amount < 0 ? 'expense' : 'income'} ${r2(Math.abs(t.amount))} ${cur}`);
  }

  const byMonth = new Map();
  for (const t of transactions) {
    const m = monthOf(t.date);
    const e = byMonth.get(m) ?? { income: 0, expense: 0, cats: new Map() };
    if (t.amount >= 0) e.income += t.amount;
    else {
      e.expense += -t.amount;
      e.cats.set(t.category, (e.cats.get(t.category) ?? 0) + -t.amount);
    }
    byMonth.set(m, e);
  }
  const budgetBy = new Map(budgets.map((b) => [b.category.toLowerCase(), b.monthly]));
  for (const [m, e] of [...byMonth].sort((a, b) => a[0].localeCompare(b[0]))) {
    const cats = [...e.cats].sort((a, b) => b[1] - a[1]);
    add('monthly-summary',
      `Monthly summary ${m}: income ${r2(e.income)} ${cur}, expenses ${r2(e.expense)} ${cur}, net ${r2(e.income - e.expense)} ${cur}. ` +
      `Spending by category: ${cats.map(([c, v]) => `${c} ${r2(v)}`).join(', ') || 'none'}.`, 1);
    for (const [c, v] of cats) {
      const b = budgetBy.get(c.toLowerCase());
      add('category-month', `Category total ${m} ${c}: spent ${r2(v)} ${cur}${b ? `, budget ${b} ${cur} (${r2((v / b) * 100)}% used)` : ''}.`, 0.5);
    }
  }

  for (const b of budgets) add('budget', `Budget: category ${b.category} monthly limit ${b.monthly} ${cur}.`);

  for (const r of recurring(transactions)) {
    add('recurring', `Recurring monthly charge: ${r.name}, about ${r.amount} ${cur} per month (${r2(r.amount * 12)} ${cur} per year), category ${r.category}, seen in ${r.months} months.`, 0.7);
  }

  for (const g of goals) {
    add('goal', `Savings goal "${g.name}": target ${g.target} ${cur}, saved so far ${g.saved} ${cur} (${g.target ? r2((g.saved / g.target) * 100) : 0}%)${g.deadline ? `, deadline ${g.deadline}` : ''}.`, 0.7);
  }

  let value = 0, cost = 0;
  const byType = new Map();
  for (const h of holdings) {
    const v = h.qty * h.price, c = h.qty * h.cost;
    value += v; cost += c;
    byType.set(h.type, (byType.get(h.type) ?? 0) + v);
    add('holding', `Holding ${h.symbol} (${h.name || h.symbol}), type ${h.type}: ${h.qty} units, avg cost ${h.cost} ${cur}, last price ${h.price} ${cur}${h.priceDate ? ` (as of ${h.priceDate})` : ''}, ` +
      `value ${r2(v)} ${cur}, unrealised P/L ${r2(v - c)} ${cur} (${c ? r2(((v - c) / c) * 100) : 0}%).`);
  }
  if (holdings.length) {
    add('portfolio-summary',
      `Portfolio summary: total value ${r2(value)} ${cur}, cost basis ${r2(cost)} ${cur}, unrealised P/L ${r2(value - cost)} ${cur} (${cost ? r2(((value - cost) / cost) * 100) : 0}%). ` +
      `Allocation by type: ${[...byType].map(([t, v]) => `${t} ${value ? r2((v / value) * 100) : 0}%`).join(', ')}. ` +
      `Largest holding weights: ${holdings.map((h) => [h.symbol, value ? (h.qty * h.price) / value : 0]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, w]) => `${s} ${r2(w * 100)}%`).join(', ')}. Prices are entered manually and may be stale.`, 1);
  }

  for (const n of notes) {
    let buf = '';
    const flush = () => { if (buf.trim()) add('note', `Note "${n.title}": ${buf.trim()}`); buf = ''; };
    for (const p of (n.text || '').split(/\n{2,}/)) { if ((buf + p).length > 600) flush(); buf += p + '\n\n'; }
    flush();
  }
  return docs;
}

// Always-included context: today's date and the current month at a glance.
export function overview({ transactions, budgets }, cur, today = new Date()) {
  const day = today.toISOString().slice(0, 10);
  const m = day.slice(0, 7);
  const spent = new Map();
  let income = 0, expense = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== m) continue;
    if (t.amount >= 0) income += t.amount;
    else { expense -= t.amount; spent.set(t.category, (spent.get(t.category) ?? 0) - t.amount); }
  }
  const lines = [`Today is ${day}. Currency: ${cur}.`, `Current month ${m}: income ${r2(income)}, expenses ${r2(expense)}.`];
  for (const b of budgets) lines.push(`Budget ${b.category}: ${r2(spent.get(b.category) ?? 0)} of ${b.monthly} spent this month.`);
  return lines.join('\n');
}

// ---- BM25
export const tokenize = (s) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];

export function search(docs, query, k = 12) {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !docs.length) return [];
  const toks = docs.map((d) => tokenize(d.text));
  const avg = toks.reduce((a, t) => a + t.length, 0) / docs.length || 1;
  const df = new Map();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const k1 = 1.5, b = 0.75, N = docs.length;
  const scored = docs.map((d, i) => {
    const tf = new Map();
    for (const w of toks[i]) tf.set(w, (tf.get(w) ?? 0) + 1);
    let s = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * toks[i].length) / avg)));
    }
    return { d, s: s > 0 ? s + d.boost : 0 };
  });
  return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.d);
}
