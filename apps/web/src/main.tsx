import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import './styles.css';
// Production precaches versioned assets for offline reopening. Database saves work independently.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register(import.meta.env.BASE_URL + 'sw.js')
    .catch((error) => console.error('Offline app shell could not be installed.', error));
}

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error(
    'SketchBoard could not find the root element required to start the web application.',
  );
}

// StrictMode intentionally surfaces unsafe React patterns before collaborative UI features are added.
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
