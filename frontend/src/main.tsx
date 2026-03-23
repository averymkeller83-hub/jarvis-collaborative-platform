import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { subscribeToPush, getToken } from './lib/api';
import './styles/variables.css';
import './styles/globals.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      refetchInterval: 30000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>
);

// Register service worker + push subscription
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(async (registration) => {
    // Only subscribe if logged in and permission granted
    if (!getToken()) return;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    try {
      const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey) return;

      const existing = await registration.pushManager.getSubscription();
      const subscription = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKey,
      });

      await subscribeToPush(subscription.toJSON());
    } catch {
      // Push subscription failed — non-critical
    }
  });
}
