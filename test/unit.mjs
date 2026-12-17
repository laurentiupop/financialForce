import assert from 'node:assert';
import { parseCSV, rowsToTransactions, parseAmount } from '../js/csv.js';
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
assert.ok(demo.transactions.length > 100 && demo.transactions.every((t) => t.date <= '2026-12-17' && t.demo));
const names = recurring(demo.transactions).map((r) => r.name);
for (const n of ['Netflix', 'Spotify', 'FitLife Gym', 'Rent']) assert.ok(names.includes(n), `recurring: ${n}`);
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
assert.match(ask('How much did I earn this month?').text, /income 3200\.00/);
assert.equal(ask("What is my cat's name?"), null);
assert.match(localAnswer('how much did I spend on groceries', { transactions: [], budgets: [], holdings: [], goals: [], notes: [] }, fmt, today)?.text ?? 'no-cat-ok', /./);
assert.match(localAnswer('which budgets am I over', { transactions: [], budgets: [], holdings: [], goals: [], notes: [] }, fmt, today).text, /not set any budgets/);
console.log('unit OK');
