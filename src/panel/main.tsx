import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
const event = chrome.devtools.network.onRequestFinished;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App
      listen={(receive) => {
        const listener = (request: chrome.devtools.network.Request) =>
          receive(request as Parameters<typeof receive>[0]);
        event.addListener(listener);
        return () => event.removeListener(listener);
      }}
    />
  </StrictMode>,
);
