/**
 * src/App.jsx
 * -----------
 * Root Application Component with React Router and Role-Based Route Protection.
 */

import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { LanguageProvider } from './context/LanguageContext';

// Screens in the entry bundle: the public site and the first page of sign-in.
import HospitalOverview from './pages/public/HospitalOverview';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

// Every other page is fetched when it is opened, so the first load stays small.
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const PatientDashboard = lazy(() => import('./pages/patient/PatientDashboard'));
const DoctorDashboard = lazy(() => import('./pages/doctor/DoctorDashboard'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const ReceptionDashboard = lazy(() => import('./pages/reception/ReceptionDashboard'));
const AdminDoctorManagement = lazy(() => import('./pages/admin/AdminDoctorManagement'));
const DoctorList = lazy(() => import('./pages/patient/DoctorList'));
const MyTokens = lazy(() => import('./pages/patient/MyTokens'));
const BookTokenPage = lazy(() => import('./pages/patient/BookTokenPage'));
const BookSlotCheckoutPage = lazy(() => import('./pages/patient/BookSlotCheckoutPage'));
const PatientJourneyPage = lazy(() => import('./pages/patient/PatientJourneyPage'));
const PublicDisplayScreen = lazy(() => import('./pages/public/PublicDisplayScreen'));
const BedManagementDashboard = lazy(() => import('./pages/beds/BedManagementDashboard'));
const BloodStockDashboard = lazy(() => import('./pages/bloodbank/BloodStockDashboard'));
const DonorRegistrationPage = lazy(() => import('./pages/bloodbank/DonorRegistrationPage'));
const BloodRequestPage = lazy(() => import('./pages/bloodbank/BloodRequestPage'));
const MedicalRecordsPage = lazy(() => import('./pages/records/MedicalRecordsPage'));
const CreateRecordPage = lazy(() => import('./pages/records/CreateRecordPage'));
const BillingPage = lazy(() => import('./pages/billing/BillingPage'));
const GenerateInvoicePage = lazy(() => import('./pages/billing/GenerateInvoicePage'));

// Route Guard & Shared Page Chrome
import ProtectedRoute from './components/common/ProtectedRoute';
import PageLoader from './components/common/PageLoader';
import ErrorBoundary from './components/common/ErrorBoundary';

// Helper component that redirects /dashboard to role-specific dashboard
const RoleDispatcher = () => {
  const { user, isAuthenticated, loading, getDashboardPath } = useAuth();

  if (loading) return <PageLoader label="Checking your session" />;

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={getDashboardPath(user.role)} replace />;
};

// Starts each page from the top when moving between routes
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ScrollToTop />
            <ErrorBoundary>
              {/* A page's code is fetched on first visit; the loader covers that moment */}
              <Suspense fallback={<PageLoader label="Loading page" />}>
              <Routes>
              {/* Public Hospital Overview, Doctor Browse & Authentication Routes */}
              <Route path="/" element={<HospitalOverview />} />
              <Route path="/doctors" element={<DoctorList />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password/:uid/:token" element={<ResetPassword />} />

              {/* Role Dispatcher Route */}
              <Route path="/dashboard" element={<RoleDispatcher />} />

              {/* Module 1: Patient OPD & Personal Care Portal */}
              <Route element={<ProtectedRoute allowedRoles={['patient']} />}>
                <Route path="/patient/dashboard" element={<PatientDashboard />} />
                <Route path="/patient/book-token" element={<BookTokenPage />} />
                <Route path="/patient/book-slot" element={<BookSlotCheckoutPage />} />
                <Route path="/patient/book-slot/:doctorId" element={<BookSlotCheckoutPage />} />
                <Route path="/patient/doctors" element={<DoctorList />} />
                <Route path="/patient/tokens" element={<MyTokens />} />
              </Route>

              {/* Unified Care Journey Timeline (Patient & Care Staff) */}
              <Route element={<ProtectedRoute allowedRoles={['patient', 'doctor', 'reception', 'bloodbank_staff', 'admin']} />}>
                <Route path="/patient/journey" element={<PatientJourneyPage />} />
                <Route path="/patient/journey/:patientId" element={<PatientJourneyPage />} />
              </Route>

              {/* Module 1: Doctor Consultation & Live Clinic Queue */}
              <Route element={<ProtectedRoute allowedRoles={['doctor']} />}>
                <Route path="/doctor/dashboard" element={<DoctorDashboard />} />
              </Route>

              {/* Front-Desk Reception Portal */}
              <Route element={<ProtectedRoute allowedRoles={['reception', 'admin']} />}>
                <Route path="/reception/dashboard" element={<ReceptionDashboard />} />
              </Route>

              {/* Module 1: Clinic Queue TV Display (Reception & Admin Lobby Control) */}
              <Route element={<ProtectedRoute allowedRoles={['admin', 'reception']} hideNavbar={true} />}>
                <Route path="/display/:doctorId" element={<PublicDisplayScreen />} />
                <Route path="/display" element={<PublicDisplayScreen />} />
              </Route>

              {/* Executive Hospital Administration */}
              <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                <Route path="/admin/dashboard" element={<AdminDashboard />} />
                <Route path="/admin/analytics" element={<AdminDashboard />} />
                <Route path="/admin/manage" element={<AdminDoctorManagement />} />
                <Route path="/admin/beds" element={<BedManagementDashboard />} />
                <Route path="/admin/bloodbank" element={<BloodStockDashboard />} />
              </Route>

              {/* Module 2: Hospital-Wide Bed & Ward Management (Admin & Reception) */}
              <Route element={<ProtectedRoute allowedRoles={['admin', 'reception']} />}>
                <Route path="/beds" element={<BedManagementDashboard />} />
                <Route path="/beds/inpatients" element={<BedManagementDashboard />} />
              </Route>

              {/* Module 3: Blood Bank Inventory Management & Donors (Admin & Blood Bank Staff) */}
              <Route element={<ProtectedRoute allowedRoles={['admin', 'bloodbank_staff']} />}>
                <Route path="/bloodbank" element={<BloodStockDashboard />} />
                <Route path="/bloodbank/stock" element={<BloodStockDashboard />} />
                <Route path="/bloodbank/donors" element={<DonorRegistrationPage />} />
              </Route>

              {/* Module 3: Blood Requisitions (Patients, Reception, Blood Bank & Admin; doctors request via OPD queue) */}
              <Route element={<ProtectedRoute allowedRoles={['admin', 'patient', 'bloodbank_staff', 'reception']} />}>
                <Route path="/bloodbank/requests" element={<BloodRequestPage />} />
              </Route>

              {/* Module 4: Medical Records, Prescriptions & Lab Reports */}
              <Route element={<ProtectedRoute allowedRoles={['patient', 'doctor', 'admin']} />}>
                <Route path="/records" element={<MedicalRecordsPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['doctor', 'admin']} />}>
                <Route path="/records/new" element={<CreateRecordPage />} />
              </Route>

              {/* Module 5: Billing, Invoices & PDF Receipts (Reception & Admin; Patient owns view/pay) */}
              <Route element={<ProtectedRoute allowedRoles={['patient', 'reception', 'admin']} />}>
                <Route path="/billing" element={<BillingPage />} />
              </Route>
              <Route element={<ProtectedRoute allowedRoles={['reception', 'admin']} />}>
                <Route path="/billing/new" element={<GenerateInvoicePage />} />
              </Route>

              {/* Unknown addresses get a real 404 page */}
              <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
            </ErrorBoundary>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}

export default App;
