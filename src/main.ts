import React from 'react';
import ReactDOM from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';
import App from './app/App';
import './index.css';
import './fonts';
import { registerServiceWorker } from './pwa/register';

// index.html ships a static SEO base for crawlers that do not run JavaScript.
// Once React runs, react-helmet-async owns those tags, so drop the static copies
// to keep exactly one title/description/canonical/robots/JSON-LD in the DOM.
document.querySelectorAll('head [data-seo]').forEach((node) => node.remove());

ReactDOM.createRoot(document.getElementById('root')!).render(
  React.createElement(
    React.StrictMode,
    null,
    React.createElement(
      HelmetProvider,
      null,
      React.createElement(App),
    ),
  ),
);

registerServiceWorker();

// Error monitoring is its own download, fetched only when a project is configured for it.
if (import.meta.env.VITE_SENTRY_DSN || import.meta.env.REACT_APP_SENTRY_DSN) void import('./instrument');
