import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { Toaster } from 'react-hot-toast'
import './index.css'
import App from './App.jsx'
import GoogleAnalytics from './components/GoogleAnalytics.jsx'
import LandingPage from './pages/LandingPage.jsx'
import { Login } from './pages/Login.jsx'
import { Signup } from './pages/Signup.jsx'
import { GoogleCallback } from './pages/GoogleCallback.jsx'
import { ForgotPassword } from './pages/ForgotPassword.jsx'
import { useState, useEffect } from 'react'

const Root = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    if (token && userData) {
      setUser(JSON.parse(userData));
    }
    setLoading(false);
  }, []);

  if (loading) return <div>Loading...</div>;

  return (
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
      <BrowserRouter>
        <GoogleAnalytics />
        <Toaster
          position="top-right"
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
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={!user ? <Login onLogin={setUser} /> : <Navigate to="/chat" />} />
          <Route path="/signup" element={!user ? <Signup onSignup={setUser} /> : <Navigate to="/chat" />} />
          <Route path="/forgot-password" element={!user ? <ForgotPassword /> : <Navigate to="/chat" />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/share/:token" element={<App user={user} isShared={true} />} />
          <Route path="/chat/:chatId?" element={user ? <App user={user} /> : <Navigate to="/login" />} />
        </Routes>
      </BrowserRouter>
    </GoogleOAuthProvider>
  );
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
