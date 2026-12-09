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
    labelKey: 'authRolePatient',
    username: 'rahul.kumar',
    password: 'Patient@Demo26',
    descKey: 'authDescPatient',
  },
  {
    id: 'doctor',
    labelKey: 'authRoleDoctor',
    username: 'dr.sharma',
    password: 'Doctor@Demo26',
    descKey: 'authDescDoctor',
  },
  {
    id: 'reception',
    labelKey: 'authRoleReception',
    username: 'reception.desk',
    password: 'Reception@Demo26',
    descKey: 'authDescReception',
  },
  {
    id: 'bloodbank_staff',
    labelKey: 'authRoleBloodBank',
    username: 'bloodbank.staff',
    password: 'BloodBank@Demo26',
    descKey: 'authDescBloodBank',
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
      setError(t('authErrEnterBoth'));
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
        setError(t('authErrTooMany'));
      } else if (status === 401) {
        setError(t('authErrWrongCredentials'));
      } else {
        setError(
          err.response?.data?.detail ||
            err.response?.data?.message ||
            t('authErrWrongCredentials')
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
      <PageTitle title={t('signIn')} />

      {/* Left: brand and the product */}
      <aside className="flex flex-col gap-8 border-b border-hairline bg-page px-6 py-6 sm:px-12 lg:w-[48%] lg:border-b-0 lg:border-r lg:px-14 lg:py-8">
        <Link to="/" className="self-start" aria-label={t('ovPageTitle')}>
          <BrandLogo />
        </Link>

        <div className="hidden w-full lg:block">
          <h2 className="text-2xl font-medium tracking-[-0.015em] text-ink">{t('authHeroTitle')}</h2>
          <p className="mt-1 text-sm text-muted">
            {t('authHeroText')}
          </p>
          <QueuePreview className="mt-5 w-full max-w-[560px]" />
        </div>

        {IS_DEMO_MODE ? (
          <div className="flex items-start gap-3 rounded-lg bg-warning-tint px-4 py-3 text-xs text-ink">
            <TriangleAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{t('sandboxNotice')}</span>
          </div>
        ) : (
          <p className="text-xs text-faint">{t('authStaffNotice')}</p>
        )}
      </aside>

      {/* Right: sign-in form */}
      <main className="flex flex-1 flex-col px-6 py-6 sm:px-12 lg:px-14 lg:py-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            {t('authBackHospital')}
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-10">
          <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink">{t('signIn')}</h1>
          <p className="mt-1 text-sm text-muted">
            {IS_DEMO_MODE ? t('authDemoSubtitle') : t('authDirectSubtitle')}
          </p>

          {IS_DEMO_MODE && (
            <div className="mt-5">
              <p className="label-meta">{t('authDemoAccounts')}</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl bg-raised p-1 sm:grid-cols-4" role="group" aria-label={t('authDemoAccounts')}>
                {SANDBOX_ROLES.map((role) => {
                  const selected = activeRole === role.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleSelectRole(role)}
                      aria-pressed={selected}
                      className={`flex h-9 items-center justify-center rounded-lg px-2 text-sub font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'bg-card text-cobalt shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {t(role.labelKey)}
                    </button>
                  );
                })}
              </div>
              {currentRoleInfo && (
                <p className="mt-2 text-xs text-faint">{t(currentRoleInfo.descKey)}</p>
              )}
            </div>
          )}

          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sub text-danger">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="username" className="label">{t('authFieldUsername')}</label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={formData.username}
                onChange={handleChange}
                placeholder={t('authPlaceholderUsername')}
                className="input"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="label mb-0">{t('authFieldPassword')}</label>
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
                  aria-pressed={showPassword}
                  aria-label={showPassword ? t('authHidePassword') : t('authShowPassword')}
                  className="absolute inset-y-1 right-1 cursor-pointer rounded-md px-2.5 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  {showPassword ? t('authHidePassword') : t('authShowPassword')}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary btn-lg w-full">
              {loading ? t('authSigningIn') : t('authBtnSignIn')}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {t('authNewPatient')}{' '}
            <Link to="/register" className="font-medium text-cobalt hover:underline">
              {t('authLinkRegister')}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Login;
