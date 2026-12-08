/**
 * src/pages/ForgotPassword.jsx
 * ----------------------------
 * Ask for a password reset link by email.
 */

import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import authService from '../services/authService';
import { apiErrorMessage } from '../services/api';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';

const ForgotPassword = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();
  const { t } = useLanguage();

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
      setMessage(res.message || t('fpMsgFallback'));
      if (res.dev_preview) setResetPreview(res.dev_preview);
    } catch (err) {
      setError(apiErrorMessage(err, t('fpErrSend')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-card px-6 py-6 sm:px-12">
      <PageTitle title={t('fpTitle')} />

      <div className="flex items-center justify-between gap-3">
        <Link to="/" aria-label={t('ovPageTitle')} className="self-start">
          <BrandLogo />
        </Link>
        <LanguageSwitcher />
      </div>

      <main className="mx-auto my-auto w-full max-w-[400px] py-10">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{t('fpTitle')}</h1>
        <p className="mt-1 text-sm text-muted">
          {t('fpIntro')}
        </p>

        {message ? (
          <div role="status" className="mt-5 space-y-3 rounded-lg bg-success-tint px-4 py-3 text-sm leading-5 text-ink">
            <p>{message}</p>
            {resetPreview && (
              <p>
                {t('fpNoEmail')}{' '}
                <Link
                  to={`/reset-password/${resetPreview.uid}/${resetPreview.token}`}
                  className="font-medium text-cobalt hover:underline"
                >
                  {t('fpOpenResetLink')}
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
                {t('fpFieldEmail')}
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
              {loading ? t('fpSending') : t('fpSendResetLink')}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted">
          <Link to="/login" className="inline-flex items-center gap-1.5 font-medium text-cobalt hover:underline">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            {t('fpBackToSignIn')}
          </Link>
        </p>
      </main>
    </div>
  );
};

export default ForgotPassword;
