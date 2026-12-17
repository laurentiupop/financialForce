// Calls the Anthropic Messages API directly from the browser with the user's own key.
// (A static no-build app has no server to hold a key, so the key lives in localStorage.)
const SYSTEM = `You are a personal finance assistant inside a budgeting and investment-tracking app.
You answer using ONLY the CONTEXT snippets supplied with each question; they were retrieved from the user's own data.
Rules:
- If the context does not contain what is needed, say so plainly and say what data would help. Never invent transactions, prices or balances.
- Do arithmetic carefully and show the figures you used. Prefer the summary snippets (monthly summary, category total, portfolio summary) for totals; individual transaction snippets may be only a partial sample.
- Investment prices are entered manually and may be stale; mention that when it matters.
- You provide information and analysis, not regulated financial advice. For buy/sell/tax decisions, lay out considerations and trade-offs rather than directing the user.
- Be concise. Use the currency given in the context.`;

export async function ask({ apiKey, model, question, context, overview, history }) {
  if (!apiKey) throw new Error('Add your Anthropic API key in Settings first.');
  const user = `${overview}\n\nCONTEXT (retrieved from the user's data):\n${context || '(nothing relevant retrieved)'}\n\nQUESTION: ${question}`;
  const messages = [...history.slice(-6), { role: 'user', content: user }];

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model, max_tokens: 4096, system: SYSTEM, messages }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `API error ${res.status}`);
  if (data.stop_reason === 'refusal') throw new Error('The model declined to answer this request.');
  return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
