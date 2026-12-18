import { useEffect, useState } from 'react';

let deferredPrompt = null;
const listeners = new Set();

function notifyListeners() {
  for (const listener of listeners) listener();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Leave the browser's own install UI available on routes without an install button.
    deferredPrompt = event;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });
}

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export function usePwaInstall() {
  const [canInstall, setCanInstall] = useState(() => Boolean(deferredPrompt) && !isRunningStandalone());
  const [isInstalled, setIsInstalled] = useState(() => isRunningStandalone());

  useEffect(() => {
    const sync = () => {
      const installed = isRunningStandalone();
      setIsInstalled(installed);
      setCanInstall(Boolean(deferredPrompt) && !installed);
    };
    listeners.add(sync);
    sync();

    const media = window.matchMedia?.('(display-mode: standalone)');
    media?.addEventListener?.('change', sync);

    return () => {
      listeners.delete(sync);
      media?.removeEventListener?.('change', sync);
    };
  }, []);

  const installApp = async () => {
    if (!deferredPrompt) return false;
    const prompt = deferredPrompt;
    deferredPrompt = null;
    notifyListeners();
    try {
      await prompt.prompt();
      return (await prompt.userChoice)?.outcome === 'accepted';
    } catch {
      // The native install UI may already have consumed this one-shot event.
      return false;
    }
  };

  return { canInstall, isInstalled, installApp };
}

export function registerServiceWorker(onUpdateAvailable) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const isSecureLocal =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecureLocal) return;

  window.addEventListener('load', async () => {
    try {
      if (import.meta.env.DEV) {
        // Older builds registered a worker on Vite's origin, including its dev module URLs.
        const registration = await navigator.serviceWorker.getRegistration('/');
        if (registration?.active?.scriptURL === new URL('/sw.js', location.origin).href) {
          await registration.unregister();
        }
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      let updateRequested = false;
      const offerUpdate = (worker) => onUpdateAvailable?.(() => {
        updateRequested = true;
        worker.postMessage({ type: 'SKIP_WAITING' });
      });

      if (registration.waiting && navigator.serviceWorker.controller) {
        offerUpdate(registration.waiting);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            offerUpdate(installing);
          }
        });
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!updateRequested || refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    } catch (error) {
      console.error('Service worker registration failed:', error);
    }
  });
}
