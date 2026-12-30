import { endpoint, finding, type Detector, type Row } from './types';
const advice = {
  JavaScript: 'Check code splitting, tree shaking and unused dependencies.',
  CSS: 'Remove unused rules and split page-specific styles.',
  Image: 'Check responsive sizing, compression, WebP or AVIF and lazy loading.',
  Font: 'Subset fonts and check unused weights.',
  JSON: 'Check pagination, unnecessary fields and response compression.',
  HTML: 'Check inline data, markup volume and compression.',
  Other: 'Check compression and whether the full payload is needed.',
};
function kind(r: Row) {
  const t = (r.mimeType + ' ' + r.resourceType).toLowerCase();
  if (/javascript|ecmascript|\bscript\b/.test(t)) return 'JavaScript';
  if (/css|stylesheet/.test(t)) return 'CSS';
  if (t.includes('image')) return 'Image';
  if (/font|woff/.test(t)) return 'Font';
  if (/html|document/.test(t)) return 'HTML';
  if (/json|xhr|fetch/.test(t)) return 'JSON';
  return 'Other';
}
export const oversized: Detector = (rows, c) => {
  const out = [];
  for (const r of rows) {
    const type = kind(r),
      limit = c.sizes[type],
      decoded = r.decodedSize ?? null;
    const wire = !r.cached && r.transferSize !== null && r.transferSize >= limit;
    if (!wire && (decoded === null || decoded < limit)) continue;
    out.push(
      finding([r], {
        category: 'Size',
        severity: wire ? 'Medium' : 'Low',
        confidence: 'High',
        title: 'Large ' + type + ' · ' + endpoint(r),
        rule: (wire ? 'Transferred' : 'Decoded') + ' ≥ ' + limit + ' bytes',
        measured: { transferBytes: r.transferSize, decodedBytes: decoded },
        explanation:
          (wire ? 'Transfer size' : 'Decoded size') +
          ' reached the review threshold. ' +
          (r.cached || r.transferSize === 0 ? 'Cache reuse is possible. ' : '') +
          'Size alone does not establish waste.',
        recommendation: advice[type],
      }),
    );
  }
  return out;
};
