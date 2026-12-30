import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../src/panel/App';
import { tabForKey } from '../src/panel/tabs';

describe('tabForKey', () => {
  it('moves with the arrow keys and wraps at both ends', () => {
    expect(tabForKey('waterfall', 'ArrowRight')).toBe('issues');
    expect(tabForKey('compare', 'ArrowRight')).toBe('waterfall');
    expect(tabForKey('waterfall', 'ArrowLeft')).toBe('compare');
  });

  it('supports Home and End and ignores other keys', () => {
    expect(tabForKey('issues', 'Home')).toBe('waterfall');
    expect(tabForKey('issues', 'End')).toBe('compare');
    expect(tabForKey('issues', 'a')).toBeNull();
  });
});

it('opens on the Waterfall tab with its empty state', () => {
  const html = renderToStaticMarkup(<App />);
  expect(html.match(/role="tab"/g)).toHaveLength(3);
  expect(html).toMatch(/id="tab-waterfall" aria-selected="true"/);
  expect(html).toContain('No requests recorded');
});
