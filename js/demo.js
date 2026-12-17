// Deterministic demo dataset (12 months ending today). Everything is tagged demo:true so it can be removed.
export function rng(seed) {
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
  const day = () => 2 + Math.floor(r() * 26);
  const todayStr = today.toISOString().slice(0, 10);
  const tx = [];
  const add = (y, m, d, description, amount, category) => {
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (date <= todayStr) tx.push({ date, description, amount: c2(amount), category, demo: true });
  };

  for (let i = 11; i >= 0; i--) {
    const d0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;

    // income: salary (with a raise 6 months ago), occasional freelance work, one tax refund
    add(y, m, 1, 'Salary ACME GmbH', i <= 5 ? 3200 : 3050, 'Income');
    if (r() < 0.5) add(y, m, 20, pick(['Freelance invoice: logo design', 'Freelance invoice: website fix', 'Freelance invoice: consulting']), between(300, 900), 'Income');
    if (i === 8) add(y, m, 15, 'Tax refund', 380, 'Income');

    // fixed monthly costs
    add(y, m, 2, 'Rent', i <= 3 ? -950 : -920, 'Housing');
    add(y, m, 3, 'FitLife Gym', -29.9, 'Subscriptions');
    add(y, m, 5, 'Monthly transit pass', -49, 'Transport');
    add(y, m, 8, 'Electricity & water', -between(78, 96), 'Utilities');
    add(y, m, 10, 'Mobile phone plan', -19.9, 'Utilities');
    add(y, m, 12, 'Netflix', -12.99, 'Subscriptions');
    add(y, m, 14, 'Spotify', -10.99, 'Subscriptions');
    if (m % 3 === 1) add(y, m, 6, 'Car insurance (quarterly)', -186, 'Insurance');

    // variable spending
    for (let k = 0; k < 8; k++) add(y, m, day(), pick(['Lidl', 'Rewe', 'Aldi', 'Edeka']), -between(14, 58), 'Groceries');
    for (let k = 0; k < 5; k++) add(y, m, day(), pick(['Café Central', 'Pizzeria Roma', 'Sushi Bar', 'Burger Lab']), -between(8, 34), 'Eating out');
    for (let k = 0; k < 2; k++) add(y, m, day(), 'Fuel', -between(34, 55), 'Transport');
    add(y, m, day(), pick(['Bookshop', 'Clothes Store', 'Home Depot']), -between(30, 110), 'Shopping');
    if (r() < 0.4) add(y, m, day(), 'Pharmacy', -between(6, 28), 'Health');
    if (r() < 0.7) add(y, m, day(), 'ATM cash withdrawal', -pick([40, 50, 60, 100]), 'Cash');

    // one-offs
    if (i === 4) { add(y, m, 9, 'Flight to Lisbon', -between(180, 260), 'Travel'); add(y, m, 10, 'Hotel Lisbon', -between(300, 420), 'Travel'); }
    if (i === 1) add(y, m, 16, 'Train tickets to Vienna', -between(70, 120), 'Travel');
    if (i === 7) add(y, m, 11, 'Online course: data analysis', -49, 'Education');
    if (m === 5 || m === 11) { add(y, m, 18, 'Birthday gift', -between(40, 90), 'Gifts'); add(y, m, 24, 'Gift shop', -between(30, 80), 'Gifts'); }
    if (i === 0) add(y, m, 2, 'Electronics Store', -289, 'Shopping'); // trips the "category jumped" insight
  }

  const dl = (months) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + months, 1)).toISOString().slice(0, 10);
  return {
    transactions: tx,
    budgets: [['Housing', 1200], ['Groceries', 350], ['Eating out', 120], ['Transport', 150], ['Shopping', 150], ['Utilities', 120], ['Subscriptions', 75], ['Health', 50]]
      .map(([category, monthly]) => ({ category, monthly, demo: true })),
    holdings: [
      { symbol: 'VWCE', name: 'Vanguard FTSE All-World UCITS ETF', type: 'etf', qty: 42, cost: 98.4, price: 121.3 },
      { symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', qty: 6, cost: 150, price: 232.1 },
      { symbol: 'MSFT', name: 'Microsoft Corp.', type: 'stock', qty: 5, cost: 310, price: 430 },
      { symbol: 'AGGH', name: 'Global aggregate bond ETF', type: 'bond', qty: 120, cost: 4.9, price: 4.7 },
      { symbol: 'SGLD', name: 'Physical gold ETC', type: 'other', qty: 20, cost: 48, price: 62 },
      { symbol: 'BTC', name: 'Bitcoin', type: 'crypto', qty: 0.05, cost: 28000, price: 91000 },
      { symbol: 'CASH', name: 'Savings account', type: 'cash', qty: 1500, cost: 1, price: 1 },
    ].map((h) => ({ ...h, priceDate: todayStr, demo: true })),
    goals: [
      { name: 'Emergency fund', target: 9600, saved: 4200, deadline: dl(12), demo: true },
      { name: 'Summer trip', target: 1800, saved: 650, deadline: dl(6), demo: true },
      { name: 'Home deposit', target: 30000, saved: 8500, deadline: dl(36), demo: true },
    ],
    notes: [
      {
        title: 'My investment policy',
        text: 'Goal: build a 6-month emergency fund first, then invest monthly into a broad world index ETF.\n\nRisk tolerance: moderate. Horizon: 20+ years for retirement savings. I do not want a single position above 40% of the portfolio, and crypto should stay under 10%.\n\nRebalance once a year, in January, and never sell in a panic during market drops.',
        demo: true,
      },
      {
        title: 'Accounts and taxes',
        text: 'Salary lands on the current account on the 1st. Savings account (CASH) holds the emergency fund at about 2.5% interest.\n\nFreelance income is irregular; set aside 30% of each invoice for taxes. The yearly tax return is filed in spring and last year produced a refund.',
        demo: true,
      },
      {
        title: 'Monthly routine',
        text: 'First weekend of the month: import the bank statement, check budgets, move the planned amount to the emergency fund, then invest the monthly ETF amount.\n\nCancel any subscription I have not used in 60 days.',
        demo: true,
      },
    ],
  };
}
