import { useRef, useState, type KeyboardEvent } from 'react';
import { TABS, tabForKey, type TabId } from './tabs';

const EMPTY: Record<TabId, { title: string; body: string }> = {
  waterfall: {
    title: 'No requests recorded',
    body: 'Recorded requests will appear here on a shared time axis.',
  },
  issues: {
    title: 'No issues to show',
    body: 'Bottlenecks found in a recording will be listed here, with evidence and a suggested fix.',
  },
  compare: {
    title: 'No saved sessions',
    body: 'Save a session before and after a change to see whether it helped.',
  },
};

export function App() {
  const [active, setActive] = useState<TabId>('waterfall');
  const buttons = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const onKeyDown = (event: KeyboardEvent) => {
    const next = tabForKey(active, event.key);
    if (!next) return;
    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  };

  return (
    <div className="app">
      <header className="tabs" role="tablist" aria-label="NetworkLens views" onKeyDown={onKeyDown}>
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            ref={(element) => { buttons.current[id] = element; }}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-controls={`view-${id}`}
            tabIndex={active === id ? 0 : -1}
            onClick={() => setActive(id)}
          >
            {label}
          </button>
        ))}
      </header>
      {TABS.map(({ id }) => (
        <section
          key={id}
          className="view"
          role="tabpanel"
          id={`view-${id}`}
          aria-labelledby={`tab-${id}`}
          hidden={active !== id}
        >
          <div className="empty">
            <h1>{EMPTY[id].title}</h1>
            <p>{EMPTY[id].body}</p>
          </div>
        </section>
      ))}
    </div>
  );
}
