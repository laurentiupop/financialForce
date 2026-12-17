// Tutorial page content. `s` = live state so the checklist reflects what the user has actually done.
export const SAMPLE_CSV = `Date,Description,Amount,Category
2026-01-01,Salary ACME GmbH,3200.00,Income
2026-01-02,Rent,-950.00,Housing
2026-01-04,Lidl,-46.80,Groceries
2026-01-09,Netflix,-12.99,Subscriptions
2026-01-15,Café Central,-14.50,Eating out
`;

const step = (done, title, body, go, label) => `
  <li class="${done ? 'done' : ''}"><span class="tick">${done ? '✓' : ''}</span>
    <div><b>${title}</b><p class="muted">${body}</p></div>
    ${go ? `<button class="btn ${done ? 'secondary' : ''}" data-go="${go}">${label}</button>` : ''}</li>`;

export function guideHTML(s) {
  const done = [s.nTx > 0, s.nBudgets > 0, s.nHold > 0, s.asked].filter(Boolean).length;
  return `
  <header class="page"><h1>Guide</h1><p class="lede">Five minutes from empty to asking your money questions.</p></header>

  <section class="card">
    <h2>Quick start <span class="pill">${done}/4 done</span></h2>
    <div class="progress"><i style="width:${done * 25}%"></i></div>
    <ol class="steps">
      ${step(s.nTx > 0, '1 · Add some data', 'Fastest: load the demo dataset (six months of realistic spending, budgets, goals and a portfolio) and remove it later in one click. Or import your own bank CSV.', 'transactions', 'Go to Transactions')}
      ${step(s.nBudgets > 0, '2 · Set a few budgets', 'A monthly limit per category powers the progress bars and the “close to budget” warnings.', 'budgets', 'Go to Budgets')}
      ${step(s.nHold > 0, '3 · Add your holdings', 'Symbol, units, average cost and last price. Update prices inline whenever you like; nothing is fetched from the internet.', 'investments', 'Go to Investments')}
      ${step(s.asked, '4 · Ask the Assistant', 'Works right away, offline: it answers spending, budget, subscription, portfolio and goal questions from your data. Under every answer you can see what it was based on.', 'assistant', 'Open Assistant')}
      ${step(s.hasKey, '5 · Optional: add an Anthropic API key', 'Unlocks open-ended questions answered by Claude. Stored only in this browser.', 'settings', 'Open Settings')}
    </ol>
    <p><button class="btn" data-act="demo-load">Load demo data</button> <button class="btn secondary" data-act="demo-remove">Remove demo data</button></p>
  </section>

  <section class="card">
    <h2>How the Assistant answers (RAG in four steps)</h2>
    <div class="flow">
      <div><b>1 Index</b><p>Your transactions, monthly and category totals, budgets, subscriptions, goals, holdings and notes become short text snippets, in your browser.</p></div>
      <div class="arrow">→</div>
      <div><b>2 Retrieve</b><p>Your question is matched against the snippets with BM25 keyword ranking. The best 12 are picked.</p></div>
      <div class="arrow">→</div>
      <div><b>3 Ask</b><p>Only those snippets, today’s date and your question go to Claude, with instructions to use nothing else.</p></div>
      <div class="arrow">→</div>
      <div><b>4 Verify</b><p>The answer appears with a “snippets sent” list so you can check its sources.</p></div>
    </div>
    <p class="muted">Because the model only sees retrieved snippets, mention what you need in the question (a month, a category, a symbol). Use “Preview retrieval” in the Assistant to see what would be sent without spending anything.</p>
  </section>

  <section class="card">
    <h2>Questions worth asking</h2>
    <div class="cols">
      <div><h3>Spending</h3><ul>
        <li>How much did I spend on groceries last month?</li>
        <li>Compare my spending this month with the previous month.</li>
        <li>Which category grew the most over the last three months?</li></ul></div>
      <div><h3>Budgets &amp; goals</h3><ul>
        <li>Which budgets am I close to exceeding?</li>
        <li>What recurring subscriptions do I pay, and what do they cost per year?</li>
        <li>Am I on track for my savings goals?</li></ul></div>
      <div><h3>Investments</h3><ul>
        <li>How is my portfolio allocated?</li>
        <li>Is any holding too large compared with my investment policy note?</li>
        <li>What is my unrealised profit on BTC?</li></ul></div>
    </div>
  </section>

  <section class="card">
    <h2>Importing a bank statement</h2>
    <p>Export a CSV from your online banking and choose it under Transactions. The importer copes with what real banks produce:</p>
    <ul>
      <li>lines above the table (account holder, IBAN, period), found automatically;</li>
      <li>semicolon, comma or tab separators; <code>1.234,56</code> and <code>1,234.56</code> numbers; <code>31.12.2026</code>, <code>2026-12-31</code> and US <code>12/31/2026</code> dates;</li>
      <li>one signed Amount column, or separate Debit and Credit columns; Balance and Value-date columns are ignored;</li>
      <li>no Category column: categories are guessed from the description (Groceries, Transport, Subscriptions, Utilities and so on); anything unknown becomes Uncategorized, which you can see in the filters;</li>
      <li>re-importing the same file adds nothing twice.</li>
    </ul>
    <p>Two realistic samples are included so you can try it right now. Both are generated to end today.</p>
    <p><button class="btn" data-act="import-eu">Import EU sample</button> <button class="btn" data-act="import-us">Import US sample</button>
      <button class="btn secondary" data-act="stmt-eu">Download EU sample</button> <button class="btn secondary" data-act="stmt-us">Download US sample</button></p>
    <details><summary>See what the EU sample looks like</summary><pre>Account holder;A. EXAMPLE (SAMPLE DATA)
IBAN;DE00 0000 0000 0000 0000 00
Period;01.10.2026 - 17.12.2026

Booking date;Value date;Transaction details;Debit;Credit;Balance
01.10.2026;01.10.2026;SALARY ACME GMBH;;3.200,00;5.600,00
02.10.2026;02.10.2026;STANDING ORDER RENT;950,00;;4.650,00
03.10.2026;03.10.2026;DIRECT DEBIT FITLIFE GYM;29,90;;4.620,10</pre></details>
    <details><summary>Or the simplest possible file</summary><pre>${SAMPLE_CSV.trim()}</pre>
    <p><button class="btn secondary" data-act="sample">Download sample.csv</button></p></details>
  </section>

  <section class="card">
    <h2>More things to try</h2>
    <ul>
      <li><b>Overview</b> shows automatic insights (budget alerts, savings rate, recurring charges, concentration warnings) computed locally, with no API call.</li>
      <li><b>Goals</b> tracks savings targets and tells you the monthly amount needed to hit a deadline.</li>
      <li><b>Notes</b> is extra knowledge for the Assistant: your investment policy, risk tolerance, pasted fund factsheets.</li>
      <li><b>Transactions</b> can be searched, filtered by month and category, and exported back to CSV.</li>
      <li><b>Settings</b> has JSON backup and restore. Your data lives only in this browser, so back it up.</li>
    </ul>
  </section>

  <section class="card">
    <h2>Privacy &amp; limits</h2>
    <details><summary>Offline mode or Claude?</summary><p>Offline mode answers a fixed set of question types (category spending, budgets, subscriptions, comparisons, portfolio, goals) with plain calculations: instant, free, and nothing leaves your browser. Claude handles open-ended questions and advice-style reasoning, using only the snippets retrieved from your data. Pick the mode at the top of the Assistant; Auto uses Claude when a key is set.</p></details>
    <details><summary>What leaves my browser?</summary><p>In Claude mode, only when you press Ask: the retrieved snippets, today’s date and your question, sent directly to api.anthropic.com with your key. In offline mode nothing is sent anywhere. There is no other server and no market-data lookup.</p></details>
    <details><summary>Is my API key safe?</summary><p>It is kept in this browser’s localStorage and sent only to Anthropic. Anyone with access to this browser profile could read it, so use a key with a spend limit on a personal device and revoke it if in doubt.</p></details>
    <details><summary>Why is retrieval keyword-based?</summary><p>BM25 needs no model download and no extra service, and it works well on short financial snippets. It matches words, so “eating out” finds that category but “restaurants” may not. Totals are pre-computed as snippets so sums come out right.</p></details>
    <details><summary>Is this financial advice?</summary><p>No. It summarises and analyses your own numbers. For buy, sell or tax decisions, talk to a qualified professional. Investment prices are entered by hand and can be out of date.</p></details>
  </section>`;
}
