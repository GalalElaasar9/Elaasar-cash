import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './design-system/tokens.css';
import './index.css';
import { initPwaInstallCapture, registerPwaServiceWorker } from './utils/pwaInstall';

initPwaInstallCapture();
registerPwaServiceWorker();

// Prevent accidental mouse-wheel increments/decrements on focused numeric amount inputs
document.addEventListener(
  'wheel',
  () => {
    const active = document.activeElement;
    if (active && active.tagName === 'INPUT' && active.type === 'number') {
      active.blur();
    }
  },
  { passive: true }
);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
