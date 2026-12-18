import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthPanel, Field, GoogleSignIn } from '../components/AuthPanel';
import { saveSession } from '../utils/session';

export function Login({ onLogin }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function handleSubmit(event) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      const response = await fetch(import.meta.env.VITE_API_URL + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fields.get('email').trim(), password: fields.get('password') }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(
          response.status === 401
            ? 'Check your email and password.'
            : response.status === 429
              ? 'Too many attempts. Please try again later.'
              : 'Sign-in is temporarily unavailable.',
        );
        return;
      }
      saveSession(data);
      onLogin(data.user);
    } catch {
      setError('Could not finish signing in. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }
  return (
    <AuthPanel
      title="Welcome back"
      footer={
        <>
          New to MakeChat? <Link to="/signup">Create an account</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} aria-busy={pending}>
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@example.com" />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
        />
        <Link className="auth-forgot" to="/forgot-password">
          Forgot password?
        </Link>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Log in'}
        </button>
      </form>
      <GoogleSignIn onLogin={onLogin} disabled={pending} />
    </AuthPanel>
  );
}
