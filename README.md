# Finance RAG

Browser app for budgeting and tracking personal investments, with an LLM assistant that answers from your own data (RAG).

## Run
No build step. ES modules need an http origin (not `file://`):

    cd finance-rag && python3 -m http.server 8080   # open http://localhost:8080

Then Settings → paste an Anthropic API key (default model `claude-opus-5-5`, editable).

## How it works
- **Storage:** IndexedDB in your browser (transactions, budgets, holdings, notes). Export/restore JSON in Settings.
- **Retrieval:** on each question, `js/rag.js` turns your data into text documents (rows, monthly and category totals, budgets, holdings, portfolio summary, note chunks), ranks them with BM25, and takes the top 12 plus a current-month overview. Aggregate documents exist so totals can be answered, not just row lookups.
- **Generation:** only those snippets and the question go to `api.anthropic.com` (`js/llm.js`). Each answer shows the snippets it was given.
- **Privacy:** no backend, no market-data calls; investment prices are entered by hand. The API key lives in localStorage and is sent directly from the browser, so use a spend-limited key on a personal machine.

## Limits
Retrieval is lexical (BM25), not embeddings. Information and analysis only, not financial advice.
