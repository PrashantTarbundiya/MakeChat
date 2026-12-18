import { Link } from 'react-router-dom';
import { AuthPanel, Field } from '../components/AuthPanel';
import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

export const ForgotPassword = () => {
  const [step, setStep] = useState(1); // 1: Request OTP, 2: Verify OTP, 3: Reset Password
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [attemptsLeft, setAttemptsLeft] = useState(3);
  const navigate = useNavigate();

  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (response.ok) {
        toast.remove();
        toast.success('OTP sent to your email!');
        setCountdown(105);
        setAttemptsLeft(3);
        setStep(2);
      } else {
        setError(data.error);
        toast.remove();
        toast.error(data.error);
      }
    } catch {
      setError('Failed to send OTP');
      toast.remove();
      toast.error('Failed to send OTP');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (countdown > 0) return;
    setError('');
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (response.ok) {
        toast.remove();
        toast.success('New OTP sent to your email!');
        setCountdown(105);
        setAttemptsLeft(3);
      } else {
        setError(data.error);
        toast.remove();
        toast.error(data.error);
      }
    } catch {
      setError('Failed to resend OTP');
      toast.remove();
      toast.error('Failed to resend OTP');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      const data = await response.json();
      if (response.ok) {
        toast.remove();
        toast.success('OTP verified!');
        setStep(3);
      } else {
        if (data.attemptsLeft !== undefined) {
          setAttemptsLeft(data.attemptsLeft);
        }
        setError(data.error);
        toast.remove();
        toast.error(data.error);
      }
    } catch {
      setError('Failed to verify OTP');
      toast.remove();
      toast.error('Failed to verify OTP');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      toast.remove();
      toast.error('Passwords do not match');
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword }),
      });
      const data = await response.json();
      if (response.ok) {
        toast.remove();
        toast.success('Password reset successful! Please login.');
        navigate('/login');
      } else {
        setError(data.error);
        toast.remove();
        toast.error(data.error);
      }
    } catch {
      setError('Failed to reset password');
      toast.remove();
      toast.error('Failed to reset password');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPanel
      title={['', 'Reset your password', 'Check your email', 'Choose a password'][step]}
      footer={<Link to="/login">Back to login</Link>}
    >
      {step === 1 && (
        <form onSubmit={handleRequestOtp}>
          <p>We’ll send you a code to reset your password.</p>
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button disabled={isLoading} type="submit">
            {isLoading ? 'Sending…' : 'Send code'}
          </button>
        </form>
      )}
      {step === 2 && (
        <form onSubmit={handleVerifyOtp}>
          <p>
            Enter the six-digit code sent to {email}. You have {attemptsLeft} attempts left.
          </p>
          <Field
            label="Verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
          />
          <button type="submit" disabled={isLoading}>
            {isLoading ? 'Verifying…' : 'Verify code'}
          </button>
          <button type="button" disabled={countdown > 0 || isLoading} onClick={handleResendOtp}>
            {countdown > 0
              ? 'Resend in ' + Math.floor(countdown / 60) + ':' + String(countdown % 60).padStart(2, '0')
              : 'Resend code'}
          </button>
        </form>
      )}
      {step === 3 && (
        <form onSubmit={handleResetPassword}>
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Field
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <button type="submit" disabled={isLoading}>
            {isLoading ? 'Resetting…' : 'Reset password'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </AuthPanel>
  );
};
