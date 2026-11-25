import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { AppFeedbackProvider } from './contexts/AppFeedbackContext';
import { AuthProvider } from './contexts/AuthContext';
import { LocaleProvider } from './contexts/LocaleContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AntdProvider from './providers/AntdProvider';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root was not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <ErrorBoundary>
      <LocaleProvider>
        <AccessibilityProvider>
          <ThemeProvider>
            <AppFeedbackProvider>
              <AuthProvider>
                <AntdProvider>
                  <App />
                </AntdProvider>
              </AuthProvider>
            </AppFeedbackProvider>
          </ThemeProvider>
        </AccessibilityProvider>
      </LocaleProvider>
    </ErrorBoundary>
  </StrictMode>
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js').catch((error) => {
      console.warn('Service worker registration failed:', error);
    });
  });
}
