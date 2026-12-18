import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import {BrandingProvider} from './features/branding/BrandingContext';
import {initOfflineEngine} from './offline/sync';
import './style.css';
initOfflineEngine();
if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><BrandingProvider><App/></BrandingProvider></React.StrictMode>);
