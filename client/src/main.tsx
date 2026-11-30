import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { preloadScreens } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { startOutboxSync } from './offline/sync';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);

// Offline outbox: send anything saved while offline, now and whenever the network returns.
startOutboxSync();
preloadScreens();

// Service worker (production builds only; `vite dev` serves modules the worker doesn't know).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('[pwa] service worker not registered', err));
  });
}
