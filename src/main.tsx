import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/fraunces';
import './index.css';
import App from './App';
import { AppProvider } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installErrorTracking } from './lib/errorReporting';
import { initInstallPrompt } from './lib/installPrompt';
import { reloadOnServiceWorkerUpdate } from './lib/serviceWorkerUpdate';

installErrorTracking();
initInstallPrompt();
reloadOnServiceWorkerUpdate();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AppProvider>
      <App />
    </AppProvider>
  </ErrorBoundary>,
);
