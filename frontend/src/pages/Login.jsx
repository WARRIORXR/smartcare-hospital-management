/**
 * src/pages/Login.jsx
 * -------------------
 * Sign-in page.
 *  - Left: the product preview (queue board with the patient's token)
 *  - Right: language switcher, one-click demo accounts (when VITE_DEMO_MODE === 'true')
 *    and the sign-in form.
 */

import React, { useState, useRef } from 'react';
import { Link, useNavigate, Navigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';
import QueuePreview from '../components/common/QueuePreview';

const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

const SANDBOX_ROLES = [
  {
    id: 'patient',
    label: 'Patient',
    username: 'rahul.kumar',
    password: 'Patient@Demo26',
    desc: 'Book tokens, follow the queue, and see your records, bills and alerts.',
  },
  {
    id: 'doctor',
    label: 'Doctor',
    username: 'dr.sharma',
    password: 'Doctor@Demo26',
    desc: 'Call the next patient, write prescriptions, and admit from the queue.',
  },
  {
    id: 'reception',
    label: 'Reception',
    username: 'reception.desk',
    password: 'Reception@Demo26',
    desc: 'Issue walk-in tokens, manage beds, and settle bills.',
  },
  {
    id: 'bloodbank_staff',
    label: 'Blood bank',
    username: 'bloodbank.staff',
    password: 'BloodBank@Demo26',
    desc: 'Manage stock for eight blood groups, donors, and requests.',
  },
];

const Login = () => {
  const { user, isAuthenticated, login, getDashboardPath } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const submittingRef = useRef(false);

  const requestedRole = searchParams.get('role') || '';
  const rawNext = searchParams.get('next') || '';
  const safeNext = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const initialPreset = IS_DEMO_MODE
    ? SANDBOX_ROLES.find((r) => r.id === requestedRole) || SANDBOX_ROLES[0]
    : null;

  const [formData, setFormData] = useState({
    username: initialPreset ? initialPreset.username : '',
    password: initialPreset ? initialPreset.password : '',
  });
  const [activeRole, setActiveRole] = useState(initialPreset ? initialPreset.id : '');
  const [prevRequestedRole, setPrevRequestedRole] = useState(requestedRole);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // React to a changed ?role= query parameter (e.g. arriving from the home page)
  if (requestedRole !== prevRequestedRole) {
    setPrevRequestedRole(requestedRole);
    if (IS_DEMO_MODE && requestedRole) {
      const match = SANDBOX_ROLES.find((r) => r.id === requestedRole);
      if (match) {
        setActiveRole(match.id);
        setFormData({ username: match.username, password: match.password });
        setError('');
      }
    }
  }

  if (isAuthenticated && user) {
    return <Navigate to={safeNext || getDashboardPath(user.role)} replace />;
  }

  const handleSelectRole = (role) => {
    setActiveRole(role.id);
    setFormData({ username: role.username, password: role.password });
    setError('');
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (!formData.username.trim() || !formData.password) {
      setError('Enter both your username and password.');
      return;
    }

    submittingRef.current = true;
    try {
      setLoading(true);
      const loggedUser = await login(formData.username.trim(), formData.password);
      navigate(safeNext || getDashboardPath(loggedUser.role), { replace: true });
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        setError('Too many sign-in attempts. Wait a minute and try again.');
      } else {
        setError(
          err.response?.data?.detail ||
            err.response?.data?.message ||
            'That username and password do not match an account.'
        );
      }
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const currentRoleInfo = SANDBOX_ROLES.find((r) => r.id === activeRole);

  return (
    <div className="flex min-h-screen flex-col bg-card lg:flex-row">
      <PageTitle title="Sign in" />

      {/* Left: brand and the product */}
      <aside className="flex flex-col gap-8 border-b border-hairline bg-page px-6 py-6 sm:px-12 lg:w-[48%] lg:border-b-0 lg:border-r lg:px-14 lg:py-8">
        <Link to="/" className="self-start" aria-label="SmartCare Hospital home">
          <BrandLogo />
        </Link>

        <div className="hidden w-full lg:block">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Your visit, from token to receipt</h2>
          <p className="mt-1 text-sm text-muted">
            The same record follows you through the queue, the ward and the billing desk.
          </p>
          <QueuePreview className="mt-5 w-full max-w-[560px]" />
        </div>

        {IS_DEMO_MODE ? (
          <div className="flex items-start gap-3 rounded-lg bg-warning-tint px-4 py-3 text-xs leading-[18px] text-ink">
            <TriangleAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-warning" />
            <span>{t('sandboxNotice')}</span>
          </div>
        ) : (
          <p className="text-xs leading-[18px] text-faint">Staff accounts are issued by the hospital administrator.</p>
        )}
      </aside>

      {/* Right: sign-in form */}
      <main className="flex flex-1 flex-col px-6 py-6 sm:px-12 lg:px-14 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            Hospital overview
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-10">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Sign in</h1>
          <p className="mt-1 text-sm text-muted">
            {IS_DEMO_MODE ? 'Use your patient or staff account, or pick a demo account to fill the form.' : 'Use your patient or staff account.'}
          </p>

          {IS_DEMO_MODE && (
            <div className="mt-5">
              <p className="label-meta">Demo accounts</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {SANDBOX_ROLES.map((role) => {
                  const selected = activeRole === role.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleSelectRole(role)}
                      aria-pressed={selected}
                      className={`flex h-10 items-center justify-center rounded-lg px-2 text-sm font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-cobalt-tint text-cobalt shadow-[inset_0_0_0_1px_var(--color-accent)]'
                          : 'text-muted hover:bg-raised hover:text-ink'
                      }`}
                    >
                      {role.label}
                    </button>
                  );
                })}
              </div>
              {currentRoleInfo && (
                <p className="mt-2 text-xs leading-[18px] text-faint">{currentRoleInfo.desc}</p>
              )}
            </div>
          )}

          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sm leading-[18px] text-danger">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="username" className="label">Username</label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={formData.username}
                onChange={handleChange}
                placeholder="Your username"
                className="input"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="label mb-0">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-cobalt hover:underline"
                >
                  {t('forgotPassword')}
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={formData.password}
                  onChange={handleChange}
                  className="input pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-1 right-1 cursor-pointer rounded-md px-2.5 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? 'Signing in…' : t('signIn')}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            New patient?{' '}
            <Link to="/register" className="font-medium text-cobalt hover:underline">
              Register an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Login;
