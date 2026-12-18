import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { AuthPanel, Field, GoogleSignIn } from '../components/AuthPanel';
import { saveSession } from '../utils/session';

export const Signup = ({ onSignup }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/send-signup-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await response.json();
      if (response.ok) {
        toast.remove();
        toast.success('OTP sent to your email!');
        setStep(2);
      } else {
        toast.remove();
        toast.error(data.error || 'Failed to send OTP');
      }
    } catch {
      toast.remove();
      toast.error('Server error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, otp }),
      });

      const data = await response.json();
      if (response.ok) {
        saveSession(data);
        toast.remove();
        toast.success('Account created successfully!');
        onSignup(data.user);
      } else {
        toast.remove();
        toast.error(data.error || 'Signup failed');
      }
    } catch {
      toast.remove();
      toast.error('Server error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPanel
      title={step === 1 ? 'Create an account' : 'Check your email'}
      footer={
        <>
          Already have an account? <Link to="/login">Log in</Link>
        </>
      }
    >
      {step === 1 ? (
        <>
          <form onSubmit={handleSendOtp}>
            <Field
              label="Name"
              autoComplete="name"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Field
              label="Password"
              type="password"
              autoComplete="new-password"
              placeholder="Choose a password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" disabled={isLoading}>
              {isLoading ? 'Sending code…' : 'Continue'}
            </button>
          </form>
          <GoogleSignIn onLogin={onSignup} disabled={isLoading} />
        </>
      ) : (
        <form onSubmit={handleVerifyOtp}>
          <p>Enter the six-digit code sent to {email}.</p>
          <Field
            label="Verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
          />
          <button type="submit" disabled={isLoading}>
            {isLoading ? 'Verifying…' : 'Create account'}
          </button>
          <button type="button" onClick={() => setStep(1)}>
            Back to details
          </button>
        </form>
      )}
    </AuthPanel>
  );
};
