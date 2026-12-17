// Deterministic demo dataset (6 months ending today). Everything is tagged demo:true so it can be removed.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const c2 = (n) => Math.round(n * 100) / 100;

export function generateDemo(today = new Date()) {
  const r = rng(42);
  const between = (a, b) => c2(a + r() * (b - a));
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const todayStr = today.toISOString().slice(0, 10);
  const tx = [];
  const add = (y, m, d, description, amount, category) => {
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (date <= todayStr) tx.push({ date, description, amount: c2(amount), category, demo: true });
  };

  for (let i = 5; i >= 0; i--) {
    const d0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
    add(y, m, 1, 'Salary ACME GmbH', 3200, 'Income');
    add(y, m, 2, 'Rent', -950, 'Housing');
    add(y, m, 3, 'FitLife Gym', -29.9, 'Subscriptions');
    add(y, m, 5, 'Monthly transit pass', -49, 'Transport');
    add(y, m, 8, 'Electricity & water', -between(78, 96), 'Utilities');
    add(y, m, 12, 'Netflix', -12.99, 'Subscriptions');
    add(y, m, 14, 'Spotify', -10.99, 'Subscriptions');
    for (let k = 0; k < 8; k++) add(y, m, 2 + Math.floor(r() * 26), pick(['Lidl', 'Rewe', 'Aldi', 'Edeka']), -between(14, 58), 'Groceries');
    for (let k = 0; k < 5; k++) add(y, m, 2 + Math.floor(r() * 26), pick(['Café Central', 'Pizzeria Roma', 'Sushi Bar', 'Burger Lab']), -between(8, 34), 'Eating out');
    for (let k = 0; k < 2; k++) add(y, m, 2 + Math.floor(r() * 26), 'Fuel', -between(34, 55), 'Transport');
    add(y, m, 2 + Math.floor(r() * 26), pick(['Bookshop', 'Clothes Store', 'Home Depot']), -between(30, 110), 'Shopping');
    if (i === 0) add(y, m, 2, 'Electronics Store', -289, 'Shopping'); // trips the "category jumped" insight
    if (r() < 0.4) add(y, m, 2 + Math.floor(r() * 26), 'Pharmacy', -between(6, 28), 'Health');
  }

  const dl = (months) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + months, 1)).toISOString().slice(0, 10);
  return {
    transactions: tx,
    budgets: [['Housing', 1200], ['Groceries', 350], ['Eating out', 120], ['Transport', 150], ['Shopping', 150], ['Utilities', 120], ['Subscriptions', 75]]
      .map(([category, monthly]) => ({ category, monthly, demo: true })),
    holdings: [
      { symbol: 'VWCE', name: 'Vanguard FTSE All-World UCITS ETF', type: 'etf', qty: 42, cost: 98.4, price: 121.3 },
      { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', qty: 6, cost: 150, price: 232.1 },
      { symbol: 'AGGH', name: 'Global aggregate bond ETF', type: 'bond', qty: 120, cost: 4.9, price: 4.7 },
      { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', qty: 0.05, cost: 28000, price: 91000 },
      { symbol: 'CASH', name: 'Savings account', type: 'cash', qty: 1500, cost: 1, price: 1 },
    ].map((h) => ({ ...h, priceDate: todayStr, demo: true })),
    goals: [
      { name: 'Emergency fund', target: 9600, saved: 4200, deadline: dl(12), demo: true },
      { name: 'Summer trip', target: 1800, saved: 650, deadline: dl(6), demo: true },
    ],
    notes: [{
      title: 'My investment policy',
      text: 'Goal: build a 6-month emergency fund first, then invest monthly into a broad world index ETF.\n\nRisk tolerance: moderate. Horizon: 20+ years for retirement savings. I do not want a single position above 40% of the portfolio, and crypto should stay under 10%.\n\nRebalance once a year, in January, and never sell in a panic during market drops.',
      demo: true,
    }],
  };
}
