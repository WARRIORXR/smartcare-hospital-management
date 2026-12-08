/**
 * src/pages/Register.jsx
 * ----------------------
 * Patient self-registration. Only patients can register themselves; staff
 * accounts are created by an administrator. Password rules match the API's.
 */

import React, { useState } from 'react';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from '../components/common/Navbar';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import PageTitle from '../components/common/PageTitle';
import { apiErrorMessage } from '../services/api';
import { BLOOD_GROUPS } from '../utils/blood';

const Register = () => {
  const { user, isAuthenticated, register, getDashboardPath } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    phone: '',
    password: '',
    password_confirm: '',
    gender: '',
    blood_group: '',
    date_of_birth: '',
    address: '',
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated && user) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (
      !formData.first_name.trim() ||
      !formData.last_name.trim() ||
      !formData.username.trim() ||
      !formData.email.trim() ||
      !formData.password ||
      !formData.password_confirm
    ) {
      setError(t('regErrRequiredFields'));
      return;
    }

    if (formData.password !== formData.password_confirm) {
      setError(t('regErrPasswordsMismatch'));
      return;
    }

    if (formData.password.length < 8) {
      setError(t('regErrPasswordTooShort'));
      return;
    }

    try {
      setLoading(true);
      const loggedUser = await register({
        ...formData,
        gender: formData.gender || '',
        blood_group: formData.blood_group === 'unknown' ? '' : formData.blood_group || '',
        date_of_birth: formData.date_of_birth || null,
      });
      navigate(getDashboardPath(loggedUser.role), { replace: true });
    } catch (err) {
      console.error('Registration failed:', err);
      setError(apiErrorMessage(err, t('regErrRegisterFailed')));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-page px-4 py-6 sm:px-6 lg:px-8">
      <PageTitle title={t('regPageTitle')} />

      <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 pb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          {t('authBackHospital')}
        </Link>
        <LanguageSwitcher />
      </header>

      <main className="mx-auto my-auto w-full max-w-xl space-y-6 pb-8">
        <div className="flex flex-col items-center space-y-2 text-center">
          <BrandLogo />
          <h1 className="pt-1 text-2xl font-semibold tracking-[-0.02em] text-ink">{t('regTitle')}</h1>
          <p className="max-w-md text-sm text-muted">{t('regIntro')}</p>
        </div>

        <div className="card space-y-5 p-6 sm:p-8">
          <p className="text-xs text-muted">{t('regRequiredNote')}</p>

          {error && (
            <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sm leading-[18px] text-danger">
              {error}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-first-name" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regFirstName')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <input
                  id="reg-first-name"
                  type="text"
                  name="first_name"
                  autoComplete="given-name"
                  required
                  value={formData.first_name}
                  onChange={handleChange}
                  placeholder={t('regPlaceholderFirstName')}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="reg-last-name" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regLastName')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <input
                  id="reg-last-name"
                  type="text"
                  name="last_name"
                  autoComplete="family-name"
                  required
                  value={formData.last_name}
                  onChange={handleChange}
                  placeholder={t('regPlaceholderLastName')}
                  className="input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-username" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regUsername')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <input
                  id="reg-username"
                  type="text"
                  name="username"
                  autoComplete="username"
                  required
                  value={formData.username}
                  onChange={handleChange}
                  placeholder={t('regPlaceholderUsername')}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regEmail')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <input
                  id="reg-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  placeholder={t('regPlaceholderEmail')}
                  className="input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-phone" className="mb-1.5 block text-xs font-semibold text-ink">
                {t('regPhone')} <span className="font-normal text-muted">({t('regOptionalTag')})</span>
              </label>
              <input
                id="reg-phone"
                type="tel"
                name="phone"
                autoComplete="tel"
                aria-describedby="reg-phone-hint"
                value={formData.phone}
                onChange={handleChange}
                placeholder={t('regPlaceholderPhone')}
                className="input"
              />
              <p id="reg-phone-hint" className="mt-1 text-xs text-muted">{t('regPhoneHint')}</p>
            </div>

            <fieldset className="space-y-3 rounded-xl bg-raised p-4">
              <legend className="px-1 text-sm font-semibold text-ink">
                {t('regMedical')}{' '}
                <span className="ml-1 rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-muted">
                  {t('regOptionalTag')}
                </span>
              </legend>
              <p id="reg-medical-hint" className="text-xs leading-[18px] text-muted">
                {t('regMedicalHint')}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="reg-gender" className="mb-1 block text-xs font-semibold text-ink">
                    {t('regGender')}
                  </label>
                  <select
                    id="reg-gender"
                    name="gender"
                    aria-describedby="reg-medical-hint"
                    value={formData.gender}
                    onChange={handleChange}
                    className="input"
                  >
                    <option value="">{t('regSelectGender')}</option>
                    <option value="M">{t('regGenderM')}</option>
                    <option value="F">{t('regGenderF')}</option>
                    <option value="O">{t('regGenderO')}</option>
                    <option value="prefer_not_to_say">{t('regGenderPreferNot')}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-blood-group" className="mb-1 block text-xs font-semibold text-ink">
                    {t('regBloodGroup')}
                  </label>
                  <select
                    id="reg-blood-group"
                    name="blood_group"
                    aria-describedby="reg-medical-hint"
                    value={formData.blood_group}
                    onChange={handleChange}
                    className="input"
                  >
                    <option value="">{t('regSelectBloodGroup')}</option>
                    <option value="unknown">{t('regBloodGroupUnknown')}</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-dob" className="mb-1 block text-xs font-semibold text-ink">
                    {t('regDob')}
                  </label>
                  <input
                    id="reg-dob"
                    type="date"
                    name="date_of_birth"
                    aria-describedby="reg-medical-hint"
                    value={formData.date_of_birth}
                    onChange={handleChange}
                    className="input"
                  />
                </div>
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-password" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regPassword')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    required
                    aria-describedby="reg-password-rule"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder={t('regPlaceholderPassword')}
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
              <div>
                <label htmlFor="reg-password-confirm" className="mb-1.5 block text-xs font-semibold text-ink">
                  {t('regConfirmPassword')}
                  <span aria-hidden="true" className="text-danger"> *</span>
                </label>
                <div className="relative">
                  <input
                    id="reg-password-confirm"
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="password_confirm"
                    autoComplete="new-password"
                    required
                    value={formData.password_confirm}
                    onChange={handleChange}
                    placeholder={t('regPlaceholderConfirm')}
                    className="input pr-16"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-pressed={showConfirmPassword}
                    aria-label={showConfirmPassword ? t('authHidePassword') : t('authShowPassword')}
                    className="absolute inset-y-1 right-1 cursor-pointer rounded-md px-2.5 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
                  >
                    {showConfirmPassword ? t('authHidePassword') : t('authShowPassword')}
                  </button>
                </div>
              </div>
            </div>
            <p id="reg-password-rule" className="text-xs text-muted">
              {t('regPasswordRule')}
            </p>

            <p className="rounded-lg bg-raised px-3 py-2 text-xs leading-[18px] text-muted">
              {t('regFamilyNote')}
            </p>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-lg w-full"
            >
              {loading ? t('regCreatingAccount') : t('regCreateAccount')}
            </button>
          </form>

          <div className="border-t border-hairline pt-4 text-center text-sm text-muted">
            <span>{t('regAlreadyRegistered')} </span>
            <Link to="/login" className="font-medium text-cobalt hover:underline">
              {t('regLinkSignIn')}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Register;
