// Dependency-free inline SVG charts.
const fmt = (v: number) => Math.round(v).toLocaleString('ko-KR');

export function hbar(items: { label: string; value: number; tag?: string }[], opts: { unit: string; aria?: string }): string {
  const max = Math.max(1, ...items.map((i) => i.value));
  const rowH = 40, w = 760, labelW = 250, barW = w - labelW - 150;
  const h = items.length * rowH + 8;
  const rows = items.map((it, i) => {
    const y = i * rowH + 8, bw = Math.max(2, (it.value / max) * barW);
    return `<g><text x="0" y="${y + 22}" class="c-label">${esc(it.label)}</text>
      <rect x="${labelW}" y="${y + 6}" width="${bw}" height="24" rx="4" class="c-bar ${i === 0 ? 'c-bar--strong' : ''}"></rect>
      <text x="${labelW + bw + 8}" y="${y + 23}" class="c-value">${fmt(it.value)}${it.tag ? ` · ${esc(it.tag)}` : ''}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart chart--hbar" role="img" aria-label="${esc(opts.aria ?? `Emissions by source (${opts.unit})`)}">${rows}</svg>`;
}

export function lines(points: { year: number; a: number; b: number }[], labels: { a: string; b: string; aria?: string }): string {
  const w = 720, h = 300, pl = 56, pr = 16, pt = 16, pb = 34;
  const vals = points.flatMap((p) => [p.a, p.b]);
  const max = Math.max(...vals) * 1.05, min = Math.min(0, Math.min(...vals) * 0.9);
  const x = (i: number) => pl + (i * (w - pl - pr)) / Math.max(1, points.length - 1);
  const y = (v: number) => pt + (1 - (v - min) / (max - min || 1)) * (h - pt - pb);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const v = min + t * (max - min);
    return `<line x1="${pl}" x2="${w - pr}" y1="${y(v)}" y2="${y(v)}" class="c-grid"/><text x="${pl - 8}" y="${y(v) + 4}" class="c-axis" text-anchor="end">${fmt(v)}</text>`;
  }).join('');
  const path = (k: 'a' | 'b') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[k])}`).join(' ');
  const dense = points.length > 8;
  const show = (p: { year: number }, i: number) => !dense || i === 0 || i === points.length - 1 || p.year % 5 === 0;
  const dots = points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.b)}" r="${dense ? 2.5 : 4}" class="c-dot"/>${show(p, i) ? `<text x="${x(i)}" y="${y(p.b) - 10}" class="c-value" text-anchor="middle">${fmt(p.b)}</text>` : ''}`).join('');
  const xs = points.map((p, i) => (show(p, i) ? `<text x="${x(i)}" y="${h - 10}" class="c-axis" text-anchor="middle">${p.year}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="${esc(labels.aria ?? `${labels.a} / ${labels.b}`)}">${grid}
    <path d="${path('a')}" class="c-line c-line--target"/><path d="${path('b')}" class="c-line c-line--plan"/>${dots}${xs}</svg>`;
}

export function columns(points: { label: string; value: number }[], unit: string, aria?: string): string {
  const w = 720, h = 280, pl = 56, pr = 16, pt = 24, pb = 34;
  const max = Math.max(0, ...points.map((p) => p.value)), min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const y = (v: number) => pt + ((max - v) / span) * (h - pt - pb);
  const bw = ((w - pl - pr) / points.length) * 0.6;
  const cols = points.map((p, i) => {
    const cx = pl + ((i + 0.5) * (w - pl - pr)) / points.length;
    const top = Math.min(y(p.value), y(0)), hh = Math.abs(y(p.value) - y(0));
    const neg = p.value < 0;
    return `<rect x="${cx - bw / 2}" y="${top}" width="${bw}" height="${Math.max(1, hh)}" rx="3" class="c-col ${neg ? 'c-col--neg' : ''}"><title>${esc(p.label)}: ${p.value.toFixed(2)} ${unit}</title></rect>
      <text x="${cx}" y="${neg ? top + hh + 14 : top - 6}" class="c-value" text-anchor="middle">${neg ? '−' : ''}${Math.abs(p.value).toFixed(1)}</text>
      <text x="${cx}" y="${h - 10}" class="c-axis" text-anchor="middle">${esc(p.label)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="${esc(aria ?? `Cumulative cash flow (${unit})`)}"><line x1="${pl}" x2="${w - pr}" y1="${y(0)}" y2="${y(0)}" class="c-zero"/>${cols}</svg>`;
}

export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
