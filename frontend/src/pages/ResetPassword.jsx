/**
 * src/pages/ResetPassword.jsx
 * ---------------------------
 * Set a new password after opening a reset link.
 */

import React, { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import authService from '../services/authService';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';

const ResetPassword = () => {
  const { uid, token } = useParams();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.');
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
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      const data = err.response?.data;
      if (data?.new_password) {
        setError(Array.isArray(data.new_password) ? data.new_password[0] : data.new_password);
      } else {
        setError(data?.detail || 'This reset link is invalid or has expired. Ask for a new one.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-card px-6 py-6 sm:px-12">
      <PageTitle title="Set a new password" />

      <div className="flex items-center justify-between gap-3">
        <Link to="/" aria-label="SmartCare Hospital home" className="self-start">
          <BrandLogo />
        </Link>
        <LanguageSwitcher />
      </div>

      <main className="mx-auto my-auto w-full max-w-[400px] py-10">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Set a new password</h1>
        <p className="mt-1 text-sm text-muted">
          At least 8 characters, with an uppercase letter, a lowercase letter and a number or symbol.
        </p>

        {success ? (
          <p role="status" className="mt-5 rounded-lg bg-success-tint px-4 py-3 text-sm leading-5 text-ink">
            Your password is changed. Taking you to sign in.
          </p>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sm leading-[18px] text-danger">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="new-password" className="label">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input"
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="label">
                Repeat the new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="input"
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? 'Saving…' : 'Save new password'}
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

export default ResetPassword;
