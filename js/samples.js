// Realistic bank-statement samples generated relative to "today", so they always look recent.
// EU style: semicolon separated, preamble lines, DD.MM.YYYY, Debit/Credit columns, 1.234,56 numbers, no categories.
// US style: comma separated, MM/DD/YYYY, one signed Amount column, quoted thousands, newest first, no categories.
import { rng } from './demo.js';

const c2 = (n) => Math.round(n * 100) / 100;

function events(today) {
  const r = rng(7);
  const between = (a, b) => c2(a + r() * (b - a));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const day = () => 2 + Math.floor(r() * 26);
  const todayStr = today.toISOString().slice(0, 10);
  const ev = [];
  const add = (y, m, d, eu, us, amt) => {
    const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (date <= todayStr) ev.push({ date, eu, us, amt: c2(amt) });
  };
  for (let i = 2; i >= 0; i--) {
    const d0 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
    const y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
    add(y, m, 1, 'SALARY ACME GMBH', 'ACH DEPOSIT ACME CORP PAYROLL', 3200);
    add(y, m, 2, 'STANDING ORDER RENT', 'ONLINE PMT LANDLORD RENT', -950);
    add(y, m, 3, 'DIRECT DEBIT FITLIFE GYM', 'PLANET FITNESS MONTHLY FEE', -29.9);
    add(y, m, 8, 'DIRECT DEBIT STADTWERKE ELECTRICITY', 'ELECTRONIC PMT CITY ELECTRICITY', -between(78, 96));
    add(y, m, 12, 'DIRECT DEBIT NETFLIX.COM', 'NETFLIX.COM 866-579-7172 CA', -12.99);
    add(y, m, 14, 'DIRECT DEBIT SPOTIFY AB', 'SPOTIFY USA 877-7781161', -10.99);
    for (let k = 0; k < 7; k++) {
      add(y, m, day(), `CARD PAYMENT ${pick(['LIDL BERLIN', 'REWE MARKT', 'ALDI SUED', 'KIOSK 24'])} ${1000 + Math.floor(r() * 8999)}`,
        `POS DEBIT ${pick(['WHOLE FOODS #1042 AUSTIN TX', 'TRADER JOE S #55 AUSTIN TX', 'H-E-B #221 AUSTIN TX'])}`, -between(12, 62));
    }
    for (let k = 0; k < 4; k++) {
      add(y, m, day(), `CARD PAYMENT ${pick(['CAFE CENTRAL', 'PIZZERIA ROMA', 'SUSHI BAR'])}`,
        pick(['CHECKCARD STARBUCKS #882', 'DOORDASH*PIZZA PLACE', 'POS DEBIT CHIPOTLE 1741']), -between(7, 32));
    }
    add(y, m, day(), 'CARD PAYMENT SHELL TANKSTELLE', 'SHELL OIL 5744', -between(34, 55));
    add(y, m, day(), 'UBER *TRIP HELP.UBER.COM', 'UBER *TRIP HELP.UBER.COM', -between(8, 24));
    add(y, m, day(), 'CARD PAYMENT AMAZON EU SARL', 'AMAZON.COM*2K4 AMZN.COM/BILL WA', -between(15, 90));
    add(y, m, day(), 'ATM CASH WITHDRAWAL BERLIN', 'ATM WITHDRAWAL CHASE 0212', -pick([40, 60, 100]));
    if (i === 1) {
      add(y, m, 20, 'TRANSFER FROM J. MUELLER INVOICE 2026-014', 'ZELLE FROM J MUELLER', 650);
      add(y, m, 22, 'REFUND AMAZON EU SARL', 'REFUND AMAZON.COM', 24.99);
    }
  }
  return ev.sort((a, b) => a.date.localeCompare(b.date));
}

const pad = (n) => String(n).padStart(2, '0');
const withThousands = (s, sep) => s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
const euNum = (n) => { const [i, f] = Math.abs(n).toFixed(2).split('.'); return `${withThousands(i, '.')},${f}`; };
const usNum = (n) => { const [i, f] = n.toFixed(2).split('.'); return `${withThousands(i, ',')}.${f}`; };

export function bankStatement(kind, today = new Date()) {
  const ev = events(today);
  let bal = 2400;
  const rows = ev.map((e) => { bal = c2(bal + e.amt); return { ...e, bal }; });
  const [y0, m0, d0] = [ev[0].date.slice(0, 4), ev[0].date.slice(5, 7), ev[0].date.slice(8, 10)];
  const [y1, m1, d1] = [today.getUTCFullYear(), pad(today.getUTCMonth() + 1), pad(today.getUTCDate())];

  if (kind === 'eu') {
    const dm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}`;
    return [
      'Account holder;A. EXAMPLE (SAMPLE DATA)',
      'IBAN;DE00 0000 0000 0000 0000 00',
      `Period;${d0}.${m0}.${y0} - ${d1}.${m1}.${y1}`,
      '',
      'Booking date;Value date;Transaction details;Debit;Credit;Balance',
      ...rows.map((e) => [dm(e.date), dm(e.date), e.eu, e.amt < 0 ? euNum(e.amt) : '', e.amt > 0 ? euNum(e.amt) : '', `${e.bal < 0 ? '-' : ''}${euNum(e.bal)}`].join(';')),
    ].join('\n') + '\n';
  }
  const md = (s) => `${s.slice(5, 7)}/${s.slice(8, 10)}/${s.slice(0, 4)}`;
  const q = (s) => (s.includes(',') ? `"${s}"` : s);
  return ['Date,Description,Amount,Running Bal.',
    ...[...rows].reverse().map((e) => [md(e.date), q(e.us), q(usNum(e.amt)), q(usNum(e.bal))].join(',')),
  ].join('\n') + '\n';
}
