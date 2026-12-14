import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import './styles.css';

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
