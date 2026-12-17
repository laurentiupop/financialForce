# Ledgerlight

A browser app for budgeting and tracking personal investments, with an LLM assistant that answers from **your own data** (RAG).
No backend, no build step, no dependencies.

## Run

ES modules need an http origin (not `file://`):

    python3 -m http.server 8080      # then open http://localhost:8080

Open **Guide** in the app for a five-step walkthrough, or press **Load demo data** on the welcome screen
(six months of spending, budgets, goals and a portfolio; removable in one click).
The Assistant works offline out of the box. For open-ended questions, add an Anthropic API key under Settings (default model `claude-opus-5-5`, editable); Auto mode then uses Claude.

## Features

- **Overview:** income / expenses / net, savings rate, 6-month trend chart, category donut, budget bars, portfolio mix, and locally computed **insights** (budget alerts, category jumps, recurring charges, concentration and stale-price warnings).
- **Transactions:** manual entry, bank-CSV import (auto-detected columns, EU/US number formats, duplicate skipping), search, month/category filters, CSV export.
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

## Tests

    node test/unit.mjs
