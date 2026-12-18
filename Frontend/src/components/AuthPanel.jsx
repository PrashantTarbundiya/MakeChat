import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import googleIcon from '../assets/apps/google.svg';
import { authorizationUrl, exchangeGoogleCode } from '../utils/googleAuth';
import { GoogleOAuthProvider, useGoogleLogin, useGoogleOAuth } from '@react-oauth/google';
import { Eye, EyeOff, MessageCircle } from 'lucide-react';
import { saveSession } from '../utils/session';
import './authPanel.css';

export function AuthPanel({ title, children, footer }) {
  const [logo, setLogo] = useState(true);
  return (
    <main className="mc-auth">
      <section aria-labelledby="auth-heading">
        <Link className="auth-brand" to="/">
          {logo ? (
            <img src="/makechat.png" alt="" width={31} height={31} onError={() => setLogo(false)} />
          ) : (
            <MessageCircle size={24} />
          )}
          MakeChat
        </Link>
        <h1 id="auth-heading">{title}</h1>
        {children}
        <footer>{footer}</footer>
      </section>
    </main>
  );
}

export function Field({ label, type = 'text', ...props }) {
  const [visible, show] = useState(false);
  return (
    <label className="auth-field">
      {label}
      <span>
        <input type={visible ? 'text' : type} {...props} required />
        {type === 'password' && (
          <button
            type="button"
            className="auth-eye"
            aria-label={visible ? 'Hide password' : 'Show password'}
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </span>
    </label>
  );
}

export function GoogleSignIn(props) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) return null;
  // Only enable same-tab sign-in on origins with the callback registered at Google.
  const redirect =
    location.origin === 'http://localhost:5173' || import.meta.env.VITE_GOOGLE_REDIRECT === 'true';
  if (redirect)
    return (
      <GoogleButton
        {...props}
        start={() =>
          authorizationUrl(clientId, location.origin, sessionStorage).then((url) => location.assign(url))
        }
      />
    );
  return (
    <GoogleOAuthProvider clientId={clientId}>
      <PopupButton {...props} />
    </GoogleOAuthProvider>
  );
}

function PopupButton({ onLogin, disabled }) {
  const { scriptLoadedSuccessfully } = useGoogleOAuth();
  const active = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function fail(reason) {
    setPending(false);
    setError(reason);
  }
  const popup = useGoogleLogin({
    flow: 'auth-code',
    ux_mode: 'popup',
    overrideScope: true,
    scope: 'openid email profile',
    onError: () => fail('Google sign-in did not finish. Please try again.'),
    onNonOAuthError: ({ type }) =>
      fail(type === 'popup_closed' ? '' : 'Allow popups for MakeChat and try again.'),
    onSuccess: async ({ code }) => {
      if (!active.current) return;
      try {
        const data = await exchangeGoogleCode({ code });
        if (!active.current) return;
        saveSession(data);
        onLogin(data.user);
      } catch (e) {
        fail(e.message);
      }
    },
  });
  if (!scriptLoadedSuccessfully) return null;
  return (
    <GoogleButton
      disabled={disabled}
      pending={pending}
      error={error}
      start={() => {
        setPending(true);
        setError('');
        try {
          popup();
        } catch {
          fail('Reload the page to try Google sign-in again.');
        }
      }}
    />
  );
}

function GoogleButton({ disabled, pending, error, start }) {
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  async function handleClick() {
    setProblem('');
    try {
      const redirect = start();
      if (redirect) {
        setStarting(true);
        await redirect;
      }
    } catch {
      setStarting(false);
      setProblem('Allow session storage for this site to sign in with Google.');
    }
  }
  return (
    <>
      <div className="auth-divider">or</div>
      <div className="auth-google">
        <button type="button" disabled={disabled || pending || starting} onClick={handleClick}>
          <img width="18" height="18" src={googleIcon} alt="" />
          {pending || starting ? 'Signing in with Google…' : 'Continue with Google'}
        </button>
      </div>
      {(problem || error) && <p role="alert">{problem || error}</p>}
    </>
  );
}
