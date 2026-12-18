import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { consumeGoogleReturn, exchangeGoogleCode } from '../utils/googleAuth';
import { saveSession } from '../utils/session';
import { AuthPanel } from '../components/AuthPanel';

export function GoogleCallback({ user, onLogin }) {
  const task = useRef(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (user) return;
    let active = true;
    // Strict Mode remounts effects. Attach both to a single code exchange.
    task.current ??= Promise.resolve().then(() => {
      const query = window.makechatGoogleReturn;
      delete window.makechatGoogleReturn;
      return exchangeGoogleCode(consumeGoogleReturn(query, sessionStorage));
    });
    task.current
      .then((data) => {
        if (!active) return;
        saveSession(data);
        onLogin(data.user);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [user, onLogin]);
  if (user) return <Navigate to="/chat" replace />;
  return (
    <AuthPanel
      title={error ? 'Sign-in interrupted' : 'Signing in with Google'}
      footer={<Link to="/login">Back to login</Link>}
    >
      {error ? <p role="alert">{error}</p> : <p role="status">Checking your Google account…</p>}
    </AuthPanel>
  );
}
