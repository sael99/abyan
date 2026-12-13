import { createRoot } from 'react-dom/client';
import { lazy, Suspense } from 'react';
import './index.css';
import './correspondence-glass.css';

const App = lazy(() => import('./App'));
const citizenUrl = import.meta.env.VITE_ABYAN_CITIZEN_URL
  || (import.meta.env.DEV ? 'http://127.0.0.1:5174/citizen' : '');

if (citizenUrl && /^\/citizen\/?$/.test(window.location.pathname)) {
  window.location.replace(citizenUrl);
} else {
  createRoot(document.getElementById('root')!).render(
    <Suspense fallback={<p role="status" className="p-6 text-center">جارٍ تحميل الصفحة…</p>}>
      <App />
    </Suspense>,
  );
}
