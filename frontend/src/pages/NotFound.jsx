/**
 * src/pages/NotFound.jsx
 * ----------------------
 * Shown for any address that does not match a page.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/Navbar';
import PageTitle from '../components/common/PageTitle';

const NotFound = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <PageTitle title="Page not found" />
      <div className="page flex flex-1 flex-col items-center justify-center py-16 text-center">
        <BrandLogo />
        <p className="token-code mt-10 text-6xl text-cobalt">404</p>
        <h1 className="mt-4 text-2xl font-semibold text-ink">We could not find that page</h1>
        <p className="mt-2 max-w-sm text-sm leading-5 text-muted">
          The address does not match anything in SmartCare. Check the link you followed, or head back to the start.
        </p>
        <div className="mt-6 flex gap-2">
          {isAuthenticated && user ? (
            <Link to={getDashboardPath(user.role)} className="btn btn-primary">Go to my portal</Link>
          ) : (
            <>
              <Link to="/" className="btn btn-primary">Go to home</Link>
              <Link to="/login" className="btn btn-secondary">Sign in</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default NotFound;
