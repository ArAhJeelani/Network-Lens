import { useState } from 'react';
import type { Meta } from '../comparison/types';
import type { Comparison } from '../comparison/engine';
import { json, csv, markdown } from '../reports/export';
export function RecordingReport({ m }: { m: Meta }) {
  const [link, set] = useState('');
  const body = [
    '# Network Lens recording',
    m.name,
    'Origin ' + (m.origin || 'unknown'),
    'Recorded ' + new Date(m.created).toISOString(),
    'Version ' + m.version,
    'Scenario ' + m.scenario,
    'Environment ' + m.environment,
    'Cache ' + m.cache,
    'Network ' + m.network,
    'Device ' + m.device,
    'Browser ' + m.browser,
    'Requests ' + m.count,
    'Known transferred bytes ' + m.bytes + ' (' + m.missing + ' unknown)',
    'Median ms ' + (m.median ?? 'NA'),
    'P95 ms ' + (m.p95 ?? 'NA'),
    'HTTP errors ' + m.errors,
    'Diagnostic counts ' + JSON.stringify(m.diagnostics),
    'Recording duration is not a page load measurement.',
  ]
    .map((s, i) => (i ? s.replace(/[<>_*|\\\x60[\]]/g, (x) => '&#' + x.charCodeAt(0) + ';') : s))
    .join('\n\n');
  return (
    <details open>
      <summary>Recording report · {m.name}</summary>
      <textarea aria-label="Recording preview" readOnly value={body} />
      <button
        onClick={() => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([body], { type: 'text/markdown' }));
          a.download = 'network-lens-session.md';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
          set('Download requested');
        }}
      >
        Download recording summary
      </button>
      {link}
    </details>
  );
}
export function ReportExport({ c, a, b }: { c: Comparison; a: Meta; b: Meta }) {
  const [preview, set] = useState<{ format: string; body: string }>(),
    [status, notify] = useState('');
  function download() {
    if (!preview) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([preview.body], { type: 'text/plain;charset=utf-8' }));
    link.download = 'network-lens.' + preview.format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  return (
    <details>
      <summary>Export report</summary>
      <nav>
        {['json', 'csv', 'md'].map((format) => (
          <button
            key={format}
            onClick={() => {
              notify('');
              set({
                format,
                body:
                  format === 'json' ? json(c, a, b) : format === 'csv' ? csv(c) : markdown(c, a, b),
              });
            }}
          >
            Preview {format === 'md' ? 'Markdown' : format.toUpperCase()}
          </button>
        ))}
      </nav>
      {preview && (
        <>
          <textarea aria-label="Report preview" readOnly value={preview.body} />
          <button onClick={download}>Download {preview.format}</button>
          {preview.format === 'md' && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(preview.body);
                  notify('Copied');
                } catch {
                  notify('Select the preview and copy manually.');
                }
              }}
            >
              Copy Markdown
            </button>
          )}
          {status}
        </>
      )}
    </details>
  );
}
