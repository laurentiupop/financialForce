// Deterministic, local analysis (no LLM): monthly totals, recurring charges, insights.
const r2 = (n) => Math.round(n * 100) / 100;

export const monthOf = (d) => d.slice(0, 7);

export function shiftMonth(m, delta) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + delta, 1)).toISOString().slice(0, 7);
}
export const lastMonths = (m, n) => Array.from({ length: n }, (_, i) => shiftMonth(m, i - (n - 1)));

export function monthTotals(transactions) {
  const map = new Map();
  for (const t of transactions) {
    const m = monthOf(t.date);
    const e = map.get(m) ?? { income: 0, expense: 0, cats: new Map() };
    if (t.amount >= 0) e.income += t.amount;
    else {
      e.expense += -t.amount;
      e.cats.set(t.category, (e.cats.get(t.category) ?? 0) + -t.amount);
    }
    map.set(m, e);
  }
  return map;
}

// Same description, near-constant amount, seen in >= 3 different months.
export function recurring(transactions) {
  const groups = new Map();
  for (const t of transactions) {
    if (t.amount >= 0) continue;
    const k = (t.description || '').toLowerCase().replace(/[\d#*]+/g, '').replace(/\s+/g, ' ').trim();
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const out = [];
  for (const list of groups.values()) {
    const months = new Set(list.map((t) => monthOf(t.date)));
    if (months.size < 3 || list.length > months.size * 1.5) continue;
    // monthly cadence only: consecutive occurrences at most 2 months apart (quarterly bills are not "monthly")
    const idx = [...months].map((m) => +m.slice(0, 4) * 12 + +m.slice(5, 7)).sort((a, b) => a - b);
    if (idx.some((v, i) => i && v - idx[i - 1] > 2)) continue;
    const amts = list.map((t) => -t.amount);
    const avg = amts.reduce((a, b) => a + b, 0) / amts.length;
    if (amts.every((a) => Math.abs(a - avg) / avg <= 0.1)) {
      out.push({ name: list[0].description, amount: r2(avg), months: months.size, category: list[0].category });
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}

// -> [{level: 'good'|'warn'|'info', text}]
export function insights({ transactions, budgets, holdings, goals = [] }, fmt, month, today = new Date()) {
  const out = [];
  const mt = monthTotals(transactions);
  const cur = mt.get(month);
  const prev = mt.get(shiftMonth(month, -1));

  if (cur && cur.income > 0) {
    const rate = (cur.income - cur.expense) / cur.income;
    out.push({
      level: rate >= 0.2 ? 'good' : rate < 0 ? 'warn' : 'info',
      text: `Savings rate in ${month}: ${(rate * 100).toFixed(0)}% (${fmt(cur.income - cur.expense)} kept of ${fmt(cur.income)} earned).`,
    });
  }

  for (const b of budgets) {
    const spent = cur?.cats.get(b.category) ?? 0;
    const pct = b.monthly ? (spent / b.monthly) * 100 : 0;
    if (pct > 100) out.push({ level: 'warn', text: `${b.category} is over budget: ${fmt(spent)} of ${fmt(b.monthly)} (${pct.toFixed(0)}%).` });
    else if (pct >= 80) out.push({ level: 'warn', text: `${b.category} is at ${pct.toFixed(0)}% of its budget (${fmt(spent)} of ${fmt(b.monthly)}).` });
  }

  if (cur && prev) {
    let best = null;
    for (const [c, v] of cur.cats) {
      const delta = v - (prev.cats.get(c) ?? 0);
      if (delta > 50 && v > 1.3 * (prev.cats.get(c) ?? 0) && (!best || delta > best.delta)) best = { c, v, delta };
    }
    if (best) out.push({ level: 'info', text: `${best.c} spending jumped by ${fmt(best.delta)} versus last month (now ${fmt(best.v)}).` });
  }

  const rec = recurring(transactions);
  if (rec.length) {
    const monthly = rec.reduce((a, r) => a + r.amount, 0);
    out.push({ level: 'info', text: `${rec.length} recurring charges detected, about ${fmt(monthly)}/month (${fmt(monthly * 12)}/year): ${rec.slice(0, 4).map((r) => r.name).join(', ')}${rec.length > 4 ? '…' : ''}.` });
  }

  const value = holdings.reduce((a, h) => a + h.qty * h.price, 0);
  if (value > 0) {
    const top = holdings.map((h) => ({ h, w: (h.qty * h.price) / value })).sort((a, b) => b.w - a.w)[0];
    if (top.w > 0.4 && holdings.length > 1) out.push({ level: 'warn', text: `${top.h.symbol} is ${(top.w * 100).toFixed(0)}% of your portfolio. Consider whether that concentration is intended.` });
    const crypto = holdings.filter((h) => h.type === 'crypto').reduce((a, h) => a + h.qty * h.price, 0) / value;
    if (crypto > 0.2) out.push({ level: 'warn', text: `Crypto is ${(crypto * 100).toFixed(0)}% of your portfolio, a high-volatility share.` });
    const stale = holdings.filter((h) => h.priceDate && (today - new Date(h.priceDate)) / 864e5 > 30);
    if (stale.length) out.push({ level: 'info', text: `Prices for ${stale.map((h) => h.symbol).join(', ')} are over 30 days old. Update them for accurate values.` });
  }

  for (const g of goals) {
    if (!g.deadline || g.saved >= g.target) continue;
    const days = (new Date(g.deadline) - today) / 864e5;
    const monthsLeft = Math.max(1, Math.ceil(days / 30.4));
    out.push({ level: days < 0 ? 'warn' : 'info', text: days < 0
      ? `Goal "${g.name}" passed its deadline with ${fmt(g.target - g.saved)} still to save.`
      : `Goal "${g.name}": save about ${fmt((g.target - g.saved) / monthsLeft)}/month to reach ${fmt(g.target)} by ${g.deadline}.` });
  }

  if (!out.length) out.push({ level: 'info', text: 'Add transactions, budgets and holdings to get automatic insights here.' });
  return out;
}
