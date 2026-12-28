import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './styles/global.css';
import './styles/theme.css';
import './styles/premium.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Elemento #root non trovato');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
