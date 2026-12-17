// CSV parsing + bank-statement import: preamble lines, EU/US formats, Debit/Credit columns,
// automatic categorisation when the statement has no category column.

export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  // delimiter = the one that appears most across the first lines (a preamble has few, the table has many)
  const sample = text.split(/\r?\n/).slice(0, 12).join('\n');
  const count = (d) => sample.split(d).length - 1;
  const delim = [',', ';', '\t'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

export function parseAmount(s) {
  if (typeof s === 'number') return s;
  let t = String(s ?? '').trim().replace(/[^\d,.\-()]/g, '');
  if (!/\d/.test(t)) return NaN;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()\-]/g, '');
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > ld) t = t.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else t = t.replace(/,/g, ''); // 1,234.56
  const n = parseFloat(t);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

// monthFirst: true for US-style MM/DD/YYYY files (decided per file, see rowsToTransactions)
export function parseDate(s, monthFirst = false) {
  s = String(s ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    const [d, mo] = monthFirst ? [m[2], m[1]] : [m[1], m[2]];
    return `${m[3]}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return null;
}

// ---- categorisation for statements that have no category column
const RULES = [
  ['Groceries', ['lidl', 'rewe', 'aldi', 'edeka', 'kaufland', 'penny', 'carrefour', 'tesco', 'mega image', 'supermarket', 'whole foods', 'trader joe']],
  ['Eating out', ['restaurant', 'cafe', 'café', 'pizzeria', 'pizza', 'sushi', 'burger', 'mcdonald', 'starbucks', 'bistro', 'coffee', 'bakery', 'chipotle', 'doordash', 'takeaway']],
  ['Subscriptions', ['netflix', 'spotify', 'disney', 'youtube', 'icloud', 'gym', 'fitness', 'subscription', 'prime video']],
  ['Transport', ['uber', 'bolt', 'taxi', 'shell', 'fuel', 'petrol', 'transit', 'train', 'bahn', 'metro', 'parking', 'gas station']],
  ['Utilities', ['electricity', 'water', 'energy', 'vodafone', 'telekom', 'internet', 'orange', 'telecom', 'comcast', 'utility']],
  ['Housing', ['rent', 'mortgage', 'landlord']],
  ['Insurance', ['insurance', 'allianz', 'geico']],
  ['Travel', ['airline', 'ryanair', 'lufthansa', 'wizz', 'booking.com', 'hotel', 'airbnb', 'flight']],
  ['Health', ['pharmacy', 'apotheke', 'doctor', 'clinic', 'dental', 'cvs']],
  ['Cash', ['atm', 'cash withdrawal']],
  ['Shopping', ['amazon', 'zara', 'h&m', 'ikea', 'store', 'shop', 'target', 'walmart']],
];
const rx = (w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
const COMPILED = RULES.map(([cat, words]) => [cat, words.map(rx)]);

export function categorize(description, amount) {
  if (amount > 0) return /refund|reversal|cashback/i.test(description) ? 'Refunds' : 'Income';
  for (const [cat, res] of COMPILED) if (res.some((r) => r.test(description))) return cat;
  return 'Uncategorized';
}

// -> { transactions, skipped, categorised }. Negative amount = expense.
export function rowsToTransactions(rows) {
  const norm = (c) => String(c ?? '').trim().toLowerCase();
  // header = first row (within 15) that has a date column and an amount/debit/credit column
  const hi = rows.slice(0, 15).findIndex((r) => {
    const h = r.map(norm);
    return h.some((c) => /date|data\b/.test(c)) && h.some((c) => /amount|suma|importo|debit|credit|withdraw|deposit/.test(c));
  });
  if (hi < 0) throw new Error('Could not find a header row with date and amount columns. Expected headers like: Date, Description, Amount, Category.');
  const head = rows[hi].map(norm);
  const find = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const iDate = head.findIndex((h) => /date|data\b/.test(h) && !/value|valuta/.test(h)) >= 0
    ? head.findIndex((h) => /date|data\b/.test(h) && !/value|valuta/.test(h)) : find('date');
  const iDesc = find('description', 'details', 'payee', 'memo', 'narrative', 'reference', 'purpose', 'descri', 'name');
  const iAmt = head.findIndex((h) => /amount|suma|importo/.test(h));
  const iDebit = find('debit', 'withdraw');
  const iCredit = find('credit', 'deposit');
  const iCat = find('category', 'categ');
  const body = rows.slice(hi + 1);

  // US files (MM/DD/YYYY) are recognised when any date has a "month" part above 12
  const monthFirst = body.some((r) => { const m = String(r[iDate] ?? '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}/); return m && +m[2] > 12; });

  const out = [];
  let skipped = 0, categorised = 0;
  for (const r of body) {
    const date = parseDate(r[iDate], monthFirst);
    let amount = iAmt >= 0 ? parseAmount(r[iAmt]) : NaN;
    if (Number.isNaN(amount) && (iDebit >= 0 || iCredit >= 0)) {
      const d = iDebit >= 0 ? parseAmount(r[iDebit]) : NaN;
      const c = iCredit >= 0 ? parseAmount(r[iCredit]) : NaN;
      if (!(Number.isNaN(d) && Number.isNaN(c))) amount = (Number.isNaN(c) ? 0 : Math.abs(c)) - (Number.isNaN(d) ? 0 : Math.abs(d));
    }
    if (!date || Number.isNaN(amount)) { skipped++; continue; }
    const description = (iDesc >= 0 ? r[iDesc] : '').trim().replace(/\s{2,}/g, ' ');
    let category = (iCat >= 0 ? r[iCat] : '').trim();
    if (!category) { category = categorize(description, amount); if (category !== 'Uncategorized') categorised++; }
    out.push({ date, description, amount, category });
  }
  return { transactions: out, skipped, categorised };
}
