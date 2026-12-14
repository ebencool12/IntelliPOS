import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './lib/pwaInstall'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)

// Register Enterprise PWA Service Worker for Offline App Shell
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        console.log('[IntelliPOS PWA] Service Worker active:', reg.scope)
        // Always check for a newer worker so offline mode never runs an outdated build
        reg.update().catch(() => {})
      })
      .catch((err) => console.warn('[IntelliPOS PWA] Service Worker registration failed:', err));
  });
}

