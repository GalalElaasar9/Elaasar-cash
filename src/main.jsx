import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './design-system/tokens.css';
import './index.css';
import { initPwaInstallCapture, registerPwaServiceWorker } from './utils/pwaInstall';

initPwaInstallCapture();
registerPwaServiceWorker();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
