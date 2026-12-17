# Ledgerlight

A browser app for budgeting and tracking personal investments, with an LLM assistant that answers from **your own data** (RAG).
No backend, no build step, no dependencies.

## Screenshots

All screenshots use the built-in demo data (Overview → **Load demo data**).

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/overview-light.png" alt="Overview in the light theme: income, expenses, net and portfolio stats, insights, 6-month chart, spending donut, budget bars and portfolio mix"></td>
    <td width="50%"><img src="docs/screenshots/overview-dark.png" alt="The same overview in the dark theme"></td>
  </tr>
  <tr>
    <td align="center"><b>Overview</b>: stats, locally computed insights, trend chart, budgets, portfolio mix (light)</td>
    <td align="center"><b>Dark theme</b>: follows the system setting, or toggle it in the sidebar</td>
  </tr>
</table>

### Assistant, answering offline

Common questions are answered locally with no API key and nothing leaving the browser. Each answer can show the transactions behind it. Add a key for open-ended questions answered by Claude.

<img src="docs/screenshots/assistant-offline.png" width="760" alt="Assistant answering questions about groceries, budgets and recurring subscriptions in offline mode">

### Importing a bank statement

A raw bank export with preamble lines, `DD.MM.YYYY` dates, Debit/Credit columns and no categories is parsed, and categories are guessed from the descriptions.

<img src="docs/screenshots/import-statement.png" width="760" alt="Transactions page after importing the EU sample statement, with categories assigned automatically">

### More

<table>
  <tr>
    <td width="40%"><img src="docs/screenshots/investments.png" alt="Investments: value, cost basis, P/L, holdings table with editable prices and allocation chart"></td>
    <td width="40%"><img src="docs/screenshots/guide.png" alt="Guide page with a live setup checklist and an explanation of how the retrieval works"></td>
    <td width="20%"><img src="docs/screenshots/mobile-overview.png" alt="Overview on a phone-sized screen"></td>
  </tr>
  <tr>
    <td align="center"><b>Investments</b>: edit prices inline</td>
    <td align="center"><b>Guide</b>: checklist and how it works</td>
    <td align="center"><b>Mobile</b></td>
  </tr>
</table>

To regenerate them: `python3 -m http.server 8080 &`, `npm i playwright-core`, then `node scripts/screenshots.mjs`.

## Run

ES modules need an http origin (not `file://`):

    python3 -m http.server 8080      # then open http://localhost:8080

Open **Guide** in the app for a five-step walkthrough, or press **Load demo data** on the welcome screen
(12 months of spending with a raise, freelance income, quarterly insurance, travel and gifts, plus budgets, three goals, seven holdings and notes; removable in one click).
The Assistant works offline out of the box. For open-ended questions, add an Anthropic API key under Settings (default model `claude-opus-5-5`, editable); Auto mode then uses Claude.

## Features

- **Overview:** income / expenses / net, savings rate, 6-month trend chart, category donut, budget bars, portfolio mix, and locally computed **insights** (budget alerts, category jumps, recurring charges, concentration and stale-price warnings).
- **Transactions:** manual entry, **bank-statement import** (finds the header below preamble lines; semicolon/comma/tab; EU `1.234,56` and US `1,234.56`; `31.12.2026`, ISO and US `12/31/2026` dates; signed Amount or Debit/Credit columns; ignores Balance and Value-date; guesses categories from the description when the statement has none; skips duplicates), search, month/category filters, CSV export.
- **Budgets, Goals** (monthly amount needed for a deadline), **Investments** (inline price updates, allocation chart), **Notes** (extra knowledge for the Assistant).
- **Assistant, two modes:** **offline** (default without a key: instant local answers for category spending, budgets, subscriptions, month comparisons, portfolio and goals, nothing leaves the browser) or **Claude** (open-ended questions). Includes example questions, **Preview retrieval** (see what would be sent, free), and a "snippets sent" list under every answer.
- **Guide:** live setup checklist, how the RAG works, example questions, CSV format, privacy FAQ.
- Light/dark theme, JSON backup/restore.

## How the Assistant works

Offline mode (`js/local.js`) matches the question to a known intent and computes the answer directly from your data. Claude mode works like this:

1. `js/rag.js` turns your data into text snippets (transactions, monthly and category totals, budgets, subscriptions, goals, holdings, portfolio summary, note chunks).
2. The question is matched with BM25 and the top 12 snippets are selected. Aggregates are pre-computed so totals come out right.
3. Only those snippets, today's date and the question go to `api.anthropic.com` (`js/llm.js`) with your key, straight from the browser.

## Privacy and limits

Data lives in IndexedDB in your browser; the API key in localStorage. Use a spend-limited key on a personal device.
Retrieval is lexical (BM25), not embeddings. Prices are entered by hand. Information and analysis only, not financial advice.

## Samples

`samples/bank-statement-eu.csv` (semicolon, preamble, Debit/Credit, `DD.MM.YYYY`) and `samples/bank-statement-us.csv` (comma, `MM/DD/YYYY`, signed amount, newest first) are fixed-date examples of real-world statement layouts, with no categories. The app can also generate fresh ones that end today (Transactions → "Import EU sample" / "Import US sample"); imported samples are tagged as demo data and vanish with "Remove demo data".

## Font

Everything is set in [Roboto](https://github.com/googlefonts/roboto) (SIL Open Font License, `fonts/LICENSE.txt`), self-hosted in `fonts/` (Latin and Latin Extended, weights 400/500/700 and 400 italic), so no request ever goes to a font CDN.

## Tests

    node test/unit.mjs

## License

Copyright (c) 2026 laurentiupop. All rights reserved. See [LICENSE](LICENSE).
The bundled Roboto font files in `fonts/` are separate and licensed under the SIL Open Font License 1.1 ([fonts/LICENSE.txt](fonts/LICENSE.txt)).
