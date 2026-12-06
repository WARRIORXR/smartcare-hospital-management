/**
 * src/pages/patient/PatientDashboard.jsx
 * --------------------------------------
 * Patient portal home: the current OPD token as a printed pass, shortcuts
 * to the rest of the portal, the patient's details and queue alerts.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { CalendarClock, ChevronRight, Droplets, FileText, Receipt, Stethoscope } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import authService from '../../services/authService';
import opdService from '../../services/opdService';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import TokenTicket from '../../components/common/TokenTicket';
import { formatTime } from '../../utils/format';

const GENDER_LABEL = { M: 'Male', F: 'Female', O: 'Other' };
const TOKEN_STATUS = { waiting: 'Waiting', called: 'Called', in_progress: 'In consultation' };
const PRIORITY_BADGE = { emergency: ['Emergency', 'badge-danger'], senior_citizen: ['Senior citizen', 'badge-warning'] };

const DetailRow = ({ label, value }) => (
  <div className="flex items-center justify-between gap-4 px-5 py-3">
    <dt className="text-sm text-muted">{label}</dt>
    <dd className="text-sm font-medium text-ink">{value}</dd>
  </div>
);

const PatientDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [activeToken, setActiveToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);

  const loadLivePatientState = useCallback(async () => {
    try {
      const [notifData, tokensData] = await Promise.all([
        opdService.getNotifications(),
        opdService.getMyTokens().catch(() => []),
      ]);
      const notifList = Array.isArray(notifData) ? notifData : notifData?.results || [];
      setNotifications(notifList);

      const tokenList = Array.isArray(tokensData) ? tokensData : tokensData?.results || [];
      const live = tokenList.find((tk) => ['waiting', 'called', 'in_progress'].includes(tk.status));
      setActiveToken(live || null);
    } catch (err) {
      console.error('Could not fetch live patient updates', err);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user || user.role !== 'patient') return undefined;

    const fetchInitial = async () => {
      try {
        const data = await authService.getProfile();
        setProfile(data.profile);
      } catch (err) {
        console.error('Could not fetch patient profile', err);
      } finally {
        setLoading(false);
      }
      await loadLivePatientState();
    };

    fetchInitial();
  }, [isAuthenticated, user, loadLivePatientState]);

  // Queue position and alerts every 5 seconds, while the tab is visible
  usePolling(loadLivePatientState, 5000, isAuthenticated && user?.role === 'patient');

  if (authLoading) return <PageLoader />;
  if (!isAuthenticated || !user || user.role !== 'patient') {
    return <Navigate to="/dashboard" replace />;
  }

  const handleMarkNotificationRead = async (id) => {
    try {
      setNotifLoading(true);
      await opdService.markNotificationRead(id);
      await loadLivePatientState();
    } catch (err) {
      console.error('Failed to mark notification read', err);
    } finally {
      setNotifLoading(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      setNotifLoading(true);
      await opdService.markAllNotificationsRead();
      await loadLivePatientState();
    } catch (err) {
      console.error('Failed to mark all notifications read', err);
    } finally {
      setNotifLoading(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const patientCode = profile?.patient_id || user?.patient_id || 'Not issued';

  const quickLinks = [
    {
      icon: CalendarClock,
      title: 'Book a token or slot',
      text: 'Same-day queue tokens and advance slots up to 30 days ahead.',
      path: '/patient/book-token',
    },
    { icon: FileText, title: t('medicalRecordsTitle'), text: 'Prescriptions, visit notes and lab reports.', path: '/records' },
    { icon: Receipt, title: t('billingTitle'), text: 'Invoices, payments and PDF receipts.', path: '/billing' },
    { icon: Stethoscope, title: 'Doctors', text: 'Rooms, fees and ratings for each specialist.', path: '/patient/doctors' },
    { icon: Droplets, title: 'Request blood', text: 'Ask the blood bank for units, urgent or planned.', path: '/bloodbank/requests' },
  ];

  const called = activeToken && (activeToken.status === 'called' || activeToken.status === 'in_progress');
  const ahead = Number(activeToken?.tokens_ahead ?? 0);
  const statusLabel = TOKEN_STATUS[activeToken?.status] || 'Active';
  const priority = PRIORITY_BADGE[activeToken?.priority];

  return (
    <div className="page py-8 space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('patientPortal')}</h1>
          <p className="page-desc">Your queue position, records and bills in one place.</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/patient/journey')} className="btn btn-secondary">
            Care journey
          </button>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
            {t('navBookToken')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {loading ? (
            <PageLoader label="Loading your token" />
          ) : activeToken ? (
            <section>
              <h2 className="text-sm font-semibold text-ink">Your current token</h2>
              <TokenTicket
                className="mt-3 w-full max-w-[460px]"
                tokenCode={activeToken.token_code}
                doctorName={activeToken.doctor_name}
                department={activeToken.department_name || 'Outpatient department'}
                roomNumber={activeToken.room_number}
                notchColor="var(--color-page)"
                badge={
                  <span className={`badge ${called ? 'badge-success' : 'badge-accent'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${called ? 'bg-success' : 'bg-cobalt'}`} />
                    {statusLabel}
                  </span>
                }
                qrValue={`SMARTCARE|TOKEN:${activeToken.token_code}|PATIENT:${patientCode}|ROOM:${activeToken.room_number || 'OPD'}|DATE:${activeToken.appointment_date || ''}`}
                facts={[
                  { label: 'Position', value: called ? 'Being called' : ahead === 0 ? 'You are next' : `${ahead} ahead` },
                  { label: 'Est. wait', value: called ? 'Now' : `~${activeToken.estimated_wait_minutes ?? ahead * 10} min` },
                  {
                    label: 'Priority',
                    value: priority ? priority[0] : 'Normal',
                  },
                ]}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => navigate('/patient/tokens')} className="btn btn-secondary">
                  {t('navMyPasses')}
                </button>
                <span className="text-xs text-faint">Position refreshes every 5 seconds.</span>
              </div>
            </section>
          ) : (
            <div className="card p-6">
              <h2 className="text-base font-semibold text-ink">You have no active token</h2>
              <p className="mt-1 text-sm text-muted">Book a same-day token or an advance slot when you are ready.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
                  {t('navBookToken')}
                </button>
                <button type="button" onClick={() => navigate('/patient/tokens')} className="btn btn-secondary">
                  {t('navMyPasses')}
                </button>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">Shortcuts</h2>
            </div>
            <ul className="divide-y divide-hairline">
              {quickLinks.map(({ icon: Icon, title, text, path }) => (
                <li key={path}>
                  <button
                    type="button"
                    onClick={() => navigate(path)}
                    className="flex w-full cursor-pointer items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-raised"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-raised text-muted">
                      <Icon size={16} strokeWidth={1.5} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">{title}</span>
                      <span className="block text-xs text-muted">{text}</span>
                    </span>
                    <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-faint" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="space-y-6">
          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">Your details</h2>
              <span className="font-mono text-xs text-faint">{patientCode}</span>
            </div>
            <dl className="divide-y divide-hairline">
              <DetailRow label="Blood group" value={profile?.blood_group || user?.blood_group || 'Not recorded'} />
              <DetailRow label="Gender" value={GENDER_LABEL[profile?.gender] || 'Not recorded'} />
              <DetailRow label="Mobile" value={user?.phone || 'Not recorded'} />
            </dl>
          </div>

          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">Queue alerts</h2>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={notifLoading}
                  className="cursor-pointer text-xs font-medium text-cobalt hover:underline disabled:opacity-50"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="p-4">
              {notifications.length === 0 ? (
                <p className="text-sm leading-5 text-muted">{t('noNotifications')}</p>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto">
                  {notifications.slice(0, 6).map((n) => (
                    <li key={n.id} className={`rounded-lg px-3 py-3 ${n.is_read ? '' : 'bg-warning-tint'}`}>
                      <div className="flex items-center justify-between gap-2 text-xs text-faint">
                        <span className="font-mono">{n.token_code || 'Alert'}</span>
                        <span>{formatTime(n.created_at)}</span>
                      </div>
                      <p className="mt-1 text-sm font-medium leading-[18px] text-ink">{n.title}</p>
                      <p className="text-xs leading-[18px] text-muted">{n.message}</p>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotificationRead(n.id)}
                          disabled={notifLoading}
                          className="mt-1 cursor-pointer text-xs font-medium text-cobalt hover:underline disabled:opacity-50"
                        >
                          Mark as read
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default PatientDashboard;
