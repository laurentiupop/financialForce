// Offline answerer: rule-based intents over the user's own data. No network, no LLM.
// Returns { text, sources } or null when the question is outside what it can handle.
import { monthTotals, recurring, shiftMonth } from './insights.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pct = (n) => `${n.toFixed(0)}%`;

function period(q, cur) {
  if (/last month|previous month|prior month/.test(q)) return { m: shiftMonth(cur, -1), label: 'last month' };
  if (/this month|current month/.test(q)) return { m: cur, label: 'this month' };
  const iso = q.match(/\b(20\d\d)-(0[1-9]|1[0-2])\b/);
  if (iso) return { m: `${iso[1]}-${iso[2]}`, label: `${iso[1]}-${iso[2]}` };
  const name = q.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\s+(20\d\d))?/);
  if (name) {
    const mm = String(MONTHS.indexOf(name[1].slice(0, 3)) + 1).padStart(2, '0');
    let y = name[2] ? +name[2] : +cur.slice(0, 4);
    if (!name[2] && `${y}-${mm}` > cur) y -= 1;
    return { m: `${y}-${mm}`, label: `${y}-${mm}` };
  }
  return null;
}

export const HELP = `I can answer these without an API key:
• spending on a category ("How much did I spend on groceries last month?")
• total spending, income and savings for a month
• budget status ("Which budgets am I close to exceeding?")
• recurring charges and their yearly cost
• comparing this month with the previous one
• biggest spending categories
• portfolio allocation, concentration, or one holding's profit ("What is my BTC profit?")
• savings goals

Add an Anthropic API key in Settings for open-ended questions.`;

export function localAnswer(question, d, fmt, today = new Date()) {
  const q = question.toLowerCase();
  const cur = today.toISOString().slice(0, 10).slice(0, 7);
  const per = period(q, cur);
  const mt = monthTotals(d.transactions);
  const month = per?.m ?? cur;
  const label = per?.label ?? 'this month';
  const E = { income: 0, expense: 0, cats: new Map() };
  const tm = (m) => mt.get(m) ?? E;
  const hasTx = d.transactions.length > 0;
  const need = (ok, what) => (ok ? null : { text: `I don't have any ${what} yet. Add some in the matching tab, or load the demo data from the Guide.`, sources: [] });

  // category lookup
  const sing = (s) => s.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');
  const cats = [...new Set([...d.transactions.filter((t) => t.amount < 0).map((t) => t.category), ...d.budgets.map((b) => b.category)])];
  const cat = cats.filter((c) => c !== 'Income' && (q.includes(c.toLowerCase()) || q.includes(sing(c)))).sort((a, b) => b.length - a.length)[0];

  // 1. compare months
  if (/compar|versus|\bvs\b|than last month/.test(q)) {
    const g = need(hasTx, 'transactions'); if (g) return g;
    // the "previous month" in the question is the comparator, not the month to report on
    const base = period(q.replace(/previous month|prior month/g, ''), cur)?.m ?? cur;
    const a = tm(base), b = tm(shiftMonth(base, -1));
    const keys = new Set([...a.cats.keys(), ...b.cats.keys()]);
    const diffs = [...keys].map((c) => [c, (a.cats.get(c) ?? 0) - (b.cats.get(c) ?? 0)]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 5);
    return { text: `${base} vs ${shiftMonth(base, -1)}:\n• Expenses ${fmt(a.expense)} vs ${fmt(b.expense)} (${a.expense - b.expense >= 0 ? '+' : ''}${fmt(a.expense - b.expense)})\n• Income ${fmt(a.income)} vs ${fmt(b.income)}\n\nBiggest category changes:\n${diffs.map(([c, v]) => `• ${c}: ${v >= 0 ? '+' : ''}${fmt(v)}`).join('\n')}`, sources: [] };
  }

  // 2. recurring
  if (/recurring|subscription|regular (charge|payment)/.test(q) && !(cat && /(spend|spent)/.test(q))) {
    const g = need(hasTx, 'transactions'); if (g) return g;
    const rec = recurring(d.transactions);
    if (!rec.length) return { text: 'I did not find charges that repeat at a steady amount in at least 3 different months.', sources: [] };
    const total = rec.reduce((a, r) => a + r.amount, 0);
    return { text: `Recurring monthly charges (same description, steady amount, 3+ months):\n${rec.map((r) => `• ${r.name}: ${fmt(r.amount)}/month, ${fmt(r.amount * 12)}/year`).join('\n')}\n\nTotal: ${fmt(total)}/month, ${fmt(total * 12)}/year.`, sources: [] };
  }

  // 3. budgets
  if (/budget|exceed|over spend|overspend|limit/.test(q)) {
    if (!d.budgets.length) return { text: 'You have not set any budgets yet. Add some in the Budgets tab.', sources: [] };
    const rows = d.budgets.map((b) => { const s = tm(month).cats.get(b.category) ?? 0; return { b, s, p: b.monthly ? (s / b.monthly) * 100 : 0 }; }).sort((x, y) => y.p - x.p);
    const mark = (p) => (p > 100 ? 'OVER' : p >= 80 ? 'close' : 'ok');
    return { text: `Budgets for ${month}:\n${rows.map((r) => `• ${r.b.category}: ${fmt(r.s)} of ${fmt(r.b.monthly)} (${pct(r.p)}) ${mark(r.p)}`).join('\n')}\n\n${rows.filter((r) => r.p >= 80).length ? `Needs attention: ${rows.filter((r) => r.p >= 80).map((r) => r.b.category).join(', ')}.` : 'Everything is comfortably within budget.'}`, sources: [] };
  }

  // 4. goals
  if (/goal|on track|target|emergency fund/.test(q)) {
    if (!d.goals.length) return { text: 'You have no savings goals yet. Add some in the Goals tab.', sources: [] };
    return { text: d.goals.map((g) => {
      const left = Math.max(0, g.target - g.saved);
      const months = g.deadline ? Math.max(1, Math.ceil((new Date(g.deadline) - today) / 864e5 / 30.4)) : 0;
      return `• ${g.name}: ${fmt(g.saved)} of ${fmt(g.target)} (${pct(g.target ? (g.saved / g.target) * 100 : 0)})${g.deadline ? `, deadline ${g.deadline}: save about ${fmt(left / months)}/month` : ''}`;
    }).join('\n') + '\n\nI can tell you what is needed per month, but not whether you are on track unless you record your contributions in "Saved so far".', sources: [] };
  }

  // 5. portfolio / holdings
  const sym = d.holdings.find((h) => new RegExp(`\\b${h.symbol.toLowerCase().replace(/[^a-z0-9]/g, '')}\\b`).test(q));
  if (sym || /portfolio|holding|invest|allocat|concentrat|diversif|profit|p\/l|etf|stock|crypto|bond/.test(q)) {
    if (!d.holdings.length) return { text: 'You have no holdings yet. Add some in the Investments tab.', sources: [] };
    if (sym) {
      const v = sym.qty * sym.price, c = sym.qty * sym.cost;
      return { text: `${sym.symbol} (${sym.name || sym.type}): ${sym.qty} units, average cost ${fmt(sym.cost)}, last price ${fmt(sym.price)}${sym.priceDate ? ` (as of ${sym.priceDate})` : ''}.\nValue ${fmt(v)}, unrealised P/L ${fmt(v - c)} (${c ? pct(((v - c) / c) * 100) : '0%'}).\nPrices are entered by hand and may be stale.`, sources: [] };
    }
    const value = d.holdings.reduce((a, h) => a + h.qty * h.price, 0), cost = d.holdings.reduce((a, h) => a + h.qty * h.cost, 0);
    const byType = new Map();
    for (const h of d.holdings) byType.set(h.type, (byType.get(h.type) ?? 0) + h.qty * h.price);
    const top = [...d.holdings].sort((a, b) => b.qty * b.price - a.qty * a.price).slice(0, 3);
    const warn = top.filter((h) => value && (h.qty * h.price) / value > 0.4 && d.holdings.length > 1);
    return { text: `Portfolio value ${fmt(value)}, cost basis ${fmt(cost)}, unrealised P/L ${fmt(value - cost)} (${cost ? pct(((value - cost) / cost) * 100) : '0%'}).\n\nBy type:\n${[...byType].sort((a, b) => b[1] - a[1]).map(([t, v]) => `• ${t}: ${fmt(v)} (${pct((v / value) * 100)})`).join('\n')}\n\nLargest holdings:\n${top.map((h) => `• ${h.symbol}: ${pct(((h.qty * h.price) / value) * 100)}`).join('\n')}${warn.length ? `\n\nNote: ${warn.map((h) => h.symbol).join(', ')} exceeds 40% of the portfolio.` : ''}\n\nPrices are entered by hand and may be stale.`, sources: [] };
  }

  // 6. spending on a category
  if (cat && /(spend|spent|cost|much|total|pay|paid|expense)/.test(q)) {
    const g = need(hasTx, 'transactions'); if (g) return g;
    const inCat = d.transactions.filter((t) => t.category === cat && t.amount < 0);
    if (per) {
      const list = inCat.filter((t) => t.date.startsWith(per.m));
      const total = list.reduce((a, t) => a - t.amount, 0);
      return { text: `You spent ${fmt(total)} on ${cat} in ${per.m} (${label}), across ${list.length} transactions.`, sources: list.slice(0, 10).map((t) => `${t.date} ${t.description}: ${fmt(t.amount)}`) };
    }
    const ms = [shiftMonth(cur, -2), shiftMonth(cur, -1), cur];
    return { text: `${cat} spending:\n${ms.map((m) => `• ${m}: ${fmt(tm(m).cats.get(cat) ?? 0)}`).join('\n')}\n\nAsk with a month ("last month", "in March") for the transactions behind a total.`, sources: [] };
  }

  // 7. biggest categories
  if (/biggest|largest|most|top|where.*(go|went)|breakdown/.test(q) && /spend|categor|money|went|go\b/.test(q)) {
    const g = need(hasTx, 'transactions'); if (g) return g;
    const e = tm(month);
    const list = [...e.cats].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { text: `Top spending in ${month}:\n${list.map(([c, v]) => `• ${c}: ${fmt(v)} (${pct(e.expense ? (v / e.expense) * 100 : 0)})`).join('\n')}\n\nTotal expenses ${fmt(e.expense)}.`, sources: [] };
  }

  // 8. totals / income / savings
  if (/income|earn|salary|saving|saved|net|spend|spent|expens/.test(q)) {
    const g = need(hasTx, 'transactions'); if (g) return g;
    const e = tm(month), net = e.income - e.expense;
    return { text: `${month} (${label}): income ${fmt(e.income)}, expenses ${fmt(e.expense)}, net ${fmt(net)}${e.income ? `, savings rate ${pct((net / e.income) * 100)}` : ''}.`, sources: [] };
  }

  return null;
}
