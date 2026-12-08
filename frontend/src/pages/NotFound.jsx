/**
 * src/pages/NotFound.jsx
 * ----------------------
 * Shown for any address that does not match a page.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo } from '../components/common/Navbar';
import PageTitle from '../components/common/PageTitle';

const NotFound = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <PageTitle title={t('nfPageTitle')} />
      <div className="page flex flex-1 flex-col items-center justify-center py-16 text-center">
        <BrandLogo />
        <p className="token-code mt-10 text-6xl text-cobalt">404</p>
        <h1 className="mt-4 text-2xl font-semibold text-ink">{t('nfHeading')}</h1>
        <p className="mt-2 max-w-sm text-sm leading-5 text-muted">
          {t('nfDesc')}
        </p>
        <div className="mt-6 flex gap-2">
          {isAuthenticated && user ? (
            <Link to={getDashboardPath(user.role)} className="btn btn-primary">{t('nfGoPortal')}</Link>
          ) : (
            <>
              <Link to="/" className="btn btn-primary">{t('nfGoHome')}</Link>
              <Link to="/login" className="btn btn-secondary">{t('signIn')}</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default NotFound;
