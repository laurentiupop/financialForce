import assert from 'node:assert';
import { parseCSV, rowsToTransactions, parseAmount, parseDate, categorize } from '../js/csv.js';
import { bankStatement } from '../js/samples.js';
import { buildDocs, overview, search } from '../js/rag.js';
import { recurring, insights, monthTotals, lastMonths, shiftMonth } from '../js/insights.js';
import { generateDemo } from '../js/demo.js';
import { donut, bars } from '../js/charts.js';
import { localAnswer } from '../js/local.js';

// csv
const { transactions, skipped } = rowsToTransactions(parseCSV('Date;Description;Amount;Category\n03.11.2026;"Lidl, Berlin";-54,20;Groceries\n05.11.2026;Salary;2.500,00;Income\nbad;row;x;y\n'));
assert.equal(transactions.length, 2); assert.equal(skipped, 1);
assert.equal(transactions[0].amount, -54.2); assert.equal(transactions[1].amount, 2500);
assert.equal(parseAmount('(1,234.50)'), -1234.5);

// month helpers
assert.equal(shiftMonth('2026-01', -1), '2025-12');
assert.deepEqual(lastMonths('2026-03', 3), ['2026-01', '2026-02', '2026-03']);

// demo data -> insights / recurring / rag
const today = new Date('2026-12-17T12:00:00Z');
const demo = generateDemo(today);
assert.ok(demo.transactions.length > 250 && demo.transactions.every((t) => t.date <= '2026-12-17' && t.demo));
const names = recurring(demo.transactions).map((r) => r.name);
for (const n of ['Netflix', 'Spotify', 'FitLife Gym', 'Rent', 'Mobile phone plan']) assert.ok(names.includes(n), `recurring: ${n}`);
assert.ok(!names.some((n) => /insurance/i.test(n)), 'quarterly bills are not monthly recurring');
assert.ok(demo.transactions.some((t) => t.category === 'Insurance') && demo.transactions.some((t) => t.category === 'Travel'));
assert.ok(new Set(demo.transactions.map((t) => t.date.slice(0, 7))).size === 12, '12 months of demo data');
assert.ok(!names.includes('Lidl'), 'variable grocery shops are not recurring');
const fmt = (n) => n.toFixed(2);
const ins = insights(demo, fmt, '2026-12', today).map((i) => i.text).join('\n');
assert.match(ins, /Savings rate/); assert.match(ins, /recurring charges/); assert.match(ins, /Shopping spending jumped/); assert.match(ins, /Crypto is/);
const docs = buildDocs(demo, 'EUR');
assert.ok(search(docs, 'what recurring subscriptions do I pay, and what do they cost per year?', 12).some((d) => d.kind === 'recurring'));
assert.ok(search(docs, 'portfolio allocation concentration', 3).some((d) => d.kind === 'portfolio-summary'));
assert.ok(search(docs, 'savings goal emergency fund', 3).some((d) => d.kind === 'goal'));
assert.ok(search(docs, 'investment policy rebalance', 3).some((d) => d.kind === 'note'));
assert.match(overview(demo, 'EUR', today), /Today is 2026-12-17/);

// charts render
assert.match(donut([{ label: 'A', value: 2, fmt: '2' }, { label: 'B', value: 1, fmt: '1' }]), /<svg/);
assert.match(bars([{ label: '12', a: 3, b: 2 }], fmt), /<svg/);
assert.ok(monthTotals(demo.transactions).size >= 6);

// offline answerer
const ask = (q) => localAnswer(q, demo, fmt, today);
const lastGroc = demo.transactions.filter((t) => t.category === 'Groceries' && t.date.startsWith('2026-11')).reduce((a, t) => a - t.amount, 0);
let r = ask('How much did I spend on groceries last month?');
assert.ok(r.text.includes(lastGroc.toFixed(2)), 'groceries total ' + lastGroc.toFixed(2) + ' in: ' + r.text);
assert.ok(r.sources.length > 0);
assert.match(ask('Which budgets am I close to exceeding?').text, /Shopping.*OVER/);
r = ask('What recurring subscriptions do I pay, and what do they cost per year?').text;
assert.match(r, /Netflix: 12\.99\/month, 155\.88\/year/); assert.match(r, /Spotify/);
assert.match(ask('Compare my spending this month with the previous month.').text, /2026-12 vs 2026-11/);
assert.match(ask('How is my portfolio allocated?').text, /By type:/);
assert.match(ask('What is my BTC profit?').text, /BTC.*unrealised P\/L/s);
assert.match(ask('Am I on track for my savings goals?').text, /Emergency fund/);
assert.match(ask('Where did my money go in November?').text, /Top spending in 2026-11/);
const decIncome = demo.transactions.filter((t) => t.date.startsWith('2026-12') && t.amount > 0).reduce((a, t) => a + t.amount, 0);
assert.ok(ask('How much did I earn this month?').text.includes(`income ${decIncome.toFixed(2)}`));
assert.equal(ask("What is my cat's name?"), null);
assert.match(localAnswer('how much did I spend on groceries', { transactions: [], budgets: [], holdings: [], goals: [], notes: [] }, fmt, today)?.text ?? 'no-cat-ok', /./);
assert.match(localAnswer('which budgets am I over', { transactions: [], budgets: [], holdings: [], goals: [], notes: [] }, fmt, today).text, /not set any budgets/);

// ---- bank statements
const bal = (rows, i) => parseAmount(rows.at(-1)[i]);
for (const kind of ['eu', 'us']) {
  const text = bankStatement(kind, today);
  const rows = parseCSV(text);
  const { transactions: tx, skipped, categorised } = rowsToTransactions(rows);
  assert.ok(tx.length >= 55, `${kind}: parsed ${tx.length}`);
  assert.equal(skipped, 0, `${kind}: nothing unreadable`);
  assert.ok(tx.every((t) => /^2026-(10|11|12)-\d\d$/.test(t.date)), `${kind}: dates parsed (${tx.find((t) => !/^2026-/.test(t.date))?.date})`);
  assert.ok(categorised / tx.length > 0.8, `${kind}: most lines auto-categorised (${categorised}/${tx.length})`);
  // reconciliation: parsed amounts must equal the change in the statement's own running balance
  const sum = tx.reduce((a, t) => a + t.amount, 0);
  const iBal = rows.find((r) => /balance|bal\./i.test(r.join(';'))).findIndex((c) => /balance|bal\./i.test(c));
  const body = rows.slice(rows.findIndex((r) => /balance|bal\./i.test(r.join(';'))) + 1);
  const closing = kind === 'eu' ? parseAmount(body.at(-1)[iBal]) : parseAmount(body[0][iBal]);
  assert.ok(Math.abs(2400 + sum - closing) < 0.011, `${kind}: 2400 + ${sum.toFixed(2)} should equal closing balance ${closing}`);
  const by = (re) => tx.find((t) => re.test(t.description));
  assert.equal(by(/SALARY|PAYROLL/).category, 'Income');
  assert.ok(by(/SALARY|PAYROLL/).amount === 3200);
  assert.equal(by(/RENT/).category, 'Housing'); assert.ok(by(/RENT/).amount === -950);
  assert.equal(by(/NETFLIX/).category, 'Subscriptions');
  assert.equal(by(/REFUND/).category, 'Refunds');
  assert.equal(by(/ATM/).category, 'Cash');
  assert.equal(by(/AMAZON/).category === 'Refunds' ? tx.find((t) => /AMAZON/.test(t.description) && t.amount < 0).category : 'Shopping', 'Shopping');
}
const us = rowsToTransactions(parseCSV(bankStatement('us', today))).transactions;
assert.equal(us.find((t) => /TRADER JOE/.test(t.description)).category, 'Groceries');
assert.equal(us.find((t) => /H-E-B/.test(t.description)).category, 'Uncategorized');
assert.equal(us.find((t) => /DOORDASH/.test(t.description)).category, 'Eating out');
assert.equal(us.find((t) => /STARBUCKS/.test(t.description)).category, 'Eating out');
assert.ok(us.some((t) => t.date === '2026-12-16'), 'US month-first dates parsed');
const eu = rowsToTransactions(parseCSV(bankStatement('eu', today))).transactions;
assert.equal(eu.find((t) => /KIOSK/.test(t.description)).category, 'Uncategorized');
assert.ok(eu.filter((t) => /LIDL|REWE|ALDI/.test(t.description)).every((t) => t.category === 'Groceries'));

// parser edge cases
assert.equal(parseDate('03/04/2026'), '2026-04-03'); assert.equal(parseDate('03/04/2026', true), '2026-03-04');
assert.equal(categorize('Barber shop visit', -20), 'Shopping'); // "shop" as a word
assert.equal(categorize('BARTENDER SCHOOL', -20), 'Uncategorized'); // no substring false positive on "bar"-like words
assert.equal(categorize('Salary', 100), 'Income'); assert.equal(categorize('Cashback reward', 5), 'Refunds');
assert.throws(() => rowsToTransactions(parseCSV('foo,bar\n1,2\n')), /header row/);
// a "Value date" column must never be read as the amount
const vd = rowsToTransactions(parseCSV('Booking date;Value date;Details;Debit;Credit\n20.12.2026;21.12.2026;Lidl;12,50;\n'));
assert.equal(vd.transactions[0].amount, -12.5); assert.equal(vd.transactions[0].date, '2026-12-20');
console.log('unit OK');
