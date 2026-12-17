// Dependency-free SVG charts. Colours come from CSS classes/variables so themes apply.
export const PALETTE = ['#e8a33d', '#2bb39b', '#6c8cff', '#e0607e', '#a678de', '#7ac74f', '#f0793a', '#4ec3e0'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// items: [{label, value, fmt}] -> donut + legend (top 7 + "Other")
export function donut(items, { size = 150, thick = 24, center = '' } = {}) {
  items = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = items.reduce((a, i) => a + i.value, 0);
  if (!total) return '<p class="muted">Nothing to chart yet.</p>';
  if (items.length > 8) {
    const rest = items.slice(7);
    items = [...items.slice(0, 7), { label: 'Other', value: rest.reduce((a, i) => a + i.value, 0), fmt: '' }];
  }
  const r = (size - thick) / 2, c = size / 2, C = 2 * Math.PI * r;
  let off = 0;
  const arcs = items.map((i, n) => {
    const len = (i.value / total) * C;
    const s = `<circle r="${r}" cx="${c}" cy="${c}" fill="none" stroke="${PALETTE[n % PALETTE.length]}" stroke-width="${thick}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${c} ${c})"><title>${esc(i.label)} ${esc(i.fmt)}</title></circle>`;
    off += len;
    return s;
  }).join('');
  const legend = items.map((i, n) => `<li><i style="background:${PALETTE[n % PALETTE.length]}"></i><span>${esc(i.label)}</span><b>${((i.value / total) * 100).toFixed(0)}%</b></li>`).join('');
  return `<div class="donut"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Breakdown chart">
    <circle r="${r}" cx="${c}" cy="${c}" fill="none" class="donut-track" stroke-width="${thick}"/>${arcs}
    <text x="${c}" y="${c + 5}" text-anchor="middle" class="donut-center">${esc(center)}</text></svg><ul class="legend">${legend}</ul></div>`;
}

// rows: [{label, a (income), b (expenses)}]
export function bars(rows, fmt) {
  const W = 560, H = 190, pad = 8, bw = 17;
  const max = Math.max(1, ...rows.flatMap((r) => [r.a, r.b]));
  const slot = (W - pad * 2) / rows.length;
  const g = rows.map((r, i) => {
    const x = pad + i * slot + slot / 2;
    const ha = (r.a / max) * (H - 44), hb = (r.b / max) * (H - 44);
    return `<rect class="b-in" x="${x - bw - 1}" y="${H - 24 - ha}" width="${bw}" height="${Math.max(ha, 0)}" rx="3"><title>${esc(r.label)} income ${esc(fmt(r.a))}</title></rect>
      <rect class="b-out" x="${x + 1}" y="${H - 24 - hb}" width="${bw}" height="${Math.max(hb, 0)}" rx="3"><title>${esc(r.label)} expenses ${esc(fmt(r.b))}</title></rect>
      <text x="${x}" y="${H - 7}" text-anchor="middle" class="axis">${esc(r.label)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Income and expenses by month">
    <line x1="0" x2="${W}" y1="${H - 24}" y2="${H - 24}" class="axis-line"/>${g}</svg>
    <div class="key"><span><i class="k-in"></i>Income</span><span><i class="k-out"></i>Expenses</span></div>`;
}
