import { lazyFeature } from './utils/lazyFeature.jsx';
import { GoogleCallback } from './pages/GoogleCallback.jsx';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster, toast } from 'react-hot-toast'
import { registerServiceWorker } from './utils/pwa.js'
import './index.css'
import GoogleAnalytics from './components/GoogleAnalytics.jsx'
import { Login } from './pages/Login.jsx'
import { Signup } from './pages/Signup.jsx'
import { ForgotPassword } from './pages/ForgotPassword.jsx'
import { Suspense, useState } from 'react'

const App = lazyFeature(() => import('./App.jsx'), 'MakeChat');
const LandingPage = lazyFeature(() => import('./pages/LandingPage.jsx'), 'the home page');

export const Root = () => {
  const [user, setUser] = useState(() => {
    try {
      return localStorage.getItem('token') ? JSON.parse(localStorage.getItem('user')) : null;
    } catch {
      return null;
    }
  });

  return (
      <BrowserRouter>
        <GoogleAnalytics />
        <Toaster
          position="top-right"
          containerStyle={{ top: 'var(--notice-top, 16px)' }}
          toastOptions={{
            duration: 4000,
            style: {
              background: 'rgba(15, 16, 20, 0.9)',
              color: '#ffffff',
              borderRadius: '24px',
              padding: '16px 20px',
              fontSize: '14px',
              fontWeight: '600',
              letterSpacing: '-0.01em',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              boxShadow: '0 0 50px rgba(0,0,0,0.5)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
            },
            success: {
              iconTheme: { primary: '#10b981', secondary: 'transparent' },
            },
            error: {
              iconTheme: { primary: '#ef4444', secondary: 'transparent' },
            },
          }}
        />
        <Suspense fallback={<div role="status">Loading…</div>}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={!user ? <Login onLogin={setUser} /> : <Navigate to="/chat" replace />} />
            <Route path="/signup" element={!user ? <Signup onSignup={setUser} /> : <Navigate to="/chat" replace />} />
            <Route path="/forgot-password" element={!user ? <ForgotPassword /> : <Navigate to="/chat" replace />} />
            <Route path="/auth/google/callback" element={<GoogleCallback user={user} onLogin={setUser} />} />
            <Route path="/share/:token" element={<App user={user} isShared={true} />} />
            <Route path="/chat/:chatId?" element={user ? <App user={user} /> : <Navigate to="/login" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
  );
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)

registerServiceWorker((applyUpdate) => {
  toast(
    (t) => (
      <div className="flex items-center gap-3 text-sm">
        <span>New MakeChat version ready.</span>
        <button
          type="button"
          onClick={() => {
            toast.dismiss(t.id);
            applyUpdate();
          }}
          className="rounded-lg bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-1 text-emerald-300 font-medium hover:bg-emerald-500/30"
        >
          Update
        </button>
      </div>
    ),
    { id: 'pwa-update', duration: Infinity },
  );
});
