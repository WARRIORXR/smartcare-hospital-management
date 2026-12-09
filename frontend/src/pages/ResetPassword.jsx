/**
 * src/pages/ResetPassword.jsx
 * ---------------------------
 * Set a new password after opening a reset link.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import authService from '../services/authService';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';

const ResetPassword = () => {
  const { uid, token } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError(t('rpErrMismatch'));
      return;
    }

    setLoading(true);
    try {
      await authService.confirmPasswordReset({
        uid,
        token,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setSuccess(true);
      timerRef.current = setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      const data = err.response?.data;
      if (data?.new_password) {
        setError(Array.isArray(data.new_password) ? data.new_password[0] : data.new_password);
      } else {
        setError(err?.response?.status === 400 ? t('rpErrInvalid') : (data?.detail || t('rpErrInvalid')));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-card px-6 py-6 sm:px-12">
      <PageTitle title={t('rpTitle')} />

      <div className="flex items-center justify-between gap-3">
        <Link to="/" aria-label={t('ovPageTitle')} className="self-start">
          <BrandLogo />
        </Link>
        <LanguageSwitcher />
      </div>

      <main className="mx-auto my-auto w-full max-w-[400px] py-10">
        <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink">{t('rpTitle')}</h1>
        <p className="mt-1 text-sm text-muted">
          {t('rpIntro')}
        </p>

        {success ? (
          <p role="status" className="mt-5 rounded-lg bg-success-tint px-4 py-3 text-sm leading-5 text-ink">
            {t('rpSuccess')}
          </p>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sub text-danger">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="new-password" className="label">
                {t('rpFieldNewPassword')}
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNewPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="input pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-xs font-medium text-cobalt hover:underline"
                >
                  {showNewPw ? t('regHide') : t('regShow')}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirm-password" className="label">
                {t('rpFieldConfirmPassword')}
              </label>
              <div className="relative">
                <input
                  id="confirm-password"
                  type={showConfirmPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-xs font-medium text-cobalt hover:underline"
                >
                  {showConfirmPw ? t('regHide') : t('regShow')}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? t('rpSaving') : t('rpSavePassword')}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted">
          <Link to="/login" className="inline-flex items-center gap-1.5 font-medium text-cobalt hover:underline">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            {t('rpBackToSignIn')}
          </Link>
        </p>
      </main>
    </div>
  );
};

export default ResetPassword;
