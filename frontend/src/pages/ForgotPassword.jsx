/**
 * src/pages/ForgotPassword.jsx
 * ----------------------------
 * Ask for a password reset link by email.
 */

import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import authService from '../services/authService';
import { apiErrorMessage } from '../services/api';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';

const ForgotPassword = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  // Sent instead of an email where no mail service is configured
  const [resetPreview, setResetPreview] = useState(null);

  if (isAuthenticated && user) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await authService.requestPasswordReset(email.trim());
      setMessage(res.message || 'If that email is registered, a reset link is on its way.');
      if (res.dev_preview) setResetPreview(res.dev_preview);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not send the reset link. Try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-card px-6 py-6 sm:px-12">
      <PageTitle title="Reset your password" />

      <div className="flex items-center justify-between gap-3">
        <Link to="/" aria-label="SmartCare Hospital home" className="self-start">
          <BrandLogo />
        </Link>
        <LanguageSwitcher />
      </div>

      <main className="mx-auto my-auto w-full max-w-[400px] py-10">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Reset your password</h1>
        <p className="mt-1 text-sm text-muted">
          Enter the email you registered with, and we will send a link to set a new password.
        </p>

        {message ? (
          <div role="status" className="mt-5 space-y-3 rounded-lg bg-success-tint px-4 py-3 text-sm leading-5 text-ink">
            <p>{message}</p>
            {resetPreview && (
              <p>
                No email leaves this demo.{' '}
                <Link
                  to={`/reset-password/${resetPreview.uid}/${resetPreview.token}`}
                  className="font-medium text-cobalt hover:underline"
                >
                  Open the reset link
                </Link>
              </p>
            )}
          </div>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sm leading-[18px] text-danger">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="email" className="label">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input"
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted">
          <Link to="/login" className="inline-flex items-center gap-1.5 font-medium text-cobalt hover:underline">
            <ArrowLeft size={16} strokeWidth={1.5} />
            Back to sign in
          </Link>
        </p>
      </main>
    </div>
  );
};

export default ForgotPassword;
