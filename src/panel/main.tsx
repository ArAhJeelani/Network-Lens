import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
const event = chrome.devtools.network.onRequestFinished;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      listen={(receive) => {
        let boundary = 0;
        let navigation = crypto.randomUUID();
        const next = () => {
          boundary = Date.now();
          navigation = crypto.randomUUID();
        };
        const nav = chrome.devtools.network.onNavigated;
        nav.addListener(next);
        const listener = (request: chrome.devtools.network.Request) =>
          receive({
            ...request,
            ...(Date.parse(request.startedDateTime) < boundary ? {} : { navigation }),
          } as Parameters<typeof receive>[0]);
        event.addListener(listener);
        return () => {
          event.removeListener(listener);
          nav.removeListener(next);
        };
      }}
    />
  </StrictMode>,
);
