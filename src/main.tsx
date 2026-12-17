import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { LazyMotion, domAnimation } from 'motion/react';
import OrdoDomus from './OrdoDomus.tsx';
import { initObservability, ObservabilityErrorBoundary } from './lib/observability';

import './index.css';

initObservability();

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Service worker registration failure should not block rendering
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ObservabilityErrorBoundary fallback={<div role="alert">Falha inesperada ao carregar o Ordo Domus.</div>}>
      <LazyMotion features={domAnimation} strict>
        <OrdoDomus />
      </LazyMotion>
    </ObservabilityErrorBoundary>
  </StrictMode>,
);
