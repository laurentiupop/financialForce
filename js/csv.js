// CSV parsing + bank-export column detection.
export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].reduce((a, b) =>
    firstLine.split(b).length > firstLine.split(a).length ? b : a
  );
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
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  t = t.replace(/[()\-]/g, '');
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > ld) t = t.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else t = t.replace(/,/g, ''); // 1,234.56
  const n = parseFloat(t);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

export function parseDate(s) {
  s = String(s ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); // day-first (EU)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

// -> { transactions: [...], skipped: n }. Negative amount = expense.
export function rowsToTransactions(rows) {
  if (rows.length < 2) return { transactions: [], skipped: 0 };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const find = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const iDate = find('date', 'data', 'booking');
  const iDesc = find('description', 'details', 'payee', 'memo', 'narrative', 'descri', 'name');
  const iAmt = find('amount', 'suma', 'sum', 'value', 'importo');
  const iDebit = find('debit', 'withdraw');
  const iCredit = find('credit', 'deposit');
  const iCat = find('category', 'categ');
  if (iDate < 0 || (iAmt < 0 && iDebit < 0 && iCredit < 0)) {
    throw new Error('Could not find date and amount columns. Expected headers like: Date, Description, Amount, Category.');
  }
  const out = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const date = parseDate(r[iDate]);
    let amount = iAmt >= 0 ? parseAmount(r[iAmt]) : NaN;
    if (Number.isNaN(amount) && (iDebit >= 0 || iCredit >= 0)) {
      const d = iDebit >= 0 ? parseAmount(r[iDebit]) : NaN;
      const c = iCredit >= 0 ? parseAmount(r[iCredit]) : NaN;
      amount = (Number.isNaN(c) ? 0 : Math.abs(c)) - (Number.isNaN(d) ? 0 : Math.abs(d));
    }
    if (!date || Number.isNaN(amount)) { skipped++; continue; }
    out.push({
      date,
      description: (iDesc >= 0 ? r[iDesc] : '').trim(),
      amount,
      category: (iCat >= 0 ? r[iCat] : '').trim() || 'Uncategorized',
    });
  }
  return { transactions: out, skipped };
}
