/**
 * src/components/common/ProtectedRoute.jsx
 * -----------------------------------------
 * Route guard for signed-in pages: waits for auth, checks the role,
 * and wraps the page in the navbar shell with an error boundary.
 */

import React, { useMemo } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import Navbar from './Navbar';
import PageLoader from './PageLoader';
import ErrorBoundary from './ErrorBoundary';
import { titleForPath, usePageTitle } from './PageTitle';

const ProtectedRoute = ({ allowedRoles = [], hideNavbar = false }) => {
  const { user, isAuthenticated, loading, getDashboardPath } = useAuth();
  const location = useLocation();
  const title = useMemo(() => titleForPath(location.pathname), [location.pathname]);
  usePageTitle(title);

  if (loading) return <PageLoader label="Checking your session" />;

  if (!isAuthenticated || !user) {
    // Remember where the visitor was heading so sign-in can bring them back.
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  return (
    <div className="flex min-h-screen flex-col">
      {!hideNavbar && <Navbar />}
      <main className="flex flex-1 flex-col">
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
};

export default ProtectedRoute;
