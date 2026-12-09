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
import { formatDate, formatTime, GENDER_LABELS, toDateInput, tokenQrValue } from '../../utils/format';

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
  const [liveError, setLiveError] = useState(false);

  const loadLivePatientState = useCallback(async () => {
    try {
      const [notifData, tokensData] = await Promise.all([
        opdService.getNotifications({ channel: 'in_app' }),
        opdService.getMyTokens(),
      ]);
      const notifList = Array.isArray(notifData) ? notifData : notifData?.results || [];
      setNotifications(notifList);

      const tokenList = Array.isArray(tokensData) ? tokensData : tokensData?.results || [];
      const activeList = tokenList.filter((tk) => ['waiting', 'called', 'in_progress'].includes(tk.status));
      const todayStr = toDateInput();
      const todayLive = activeList.find((tk) => tk.appointment_date === todayStr);
      const upcomingSorted = [...activeList].sort((a, b) => String(a.appointment_date || '').localeCompare(String(b.appointment_date || '')));
      setActiveToken(todayLive || upcomingSorted[0] || null);
      setLiveError(false);
    } catch (err) {
      console.error('Could not fetch live patient updates', err);
      setLiveError(true);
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
      }
      await loadLivePatientState();
      setLoading(false);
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
      title: t('portalQuickBookTitle'),
      text: t('portalQuickBookText'),
      path: '/patient/book-token',
    },
    { icon: FileText, title: t('portalQuickRecordsTitle'), text: t('portalQuickRecordsText'), path: '/records' },
    { icon: Receipt, title: t('portalQuickBillingTitle'), text: t('portalQuickBillingText'), path: '/billing' },
    { icon: Stethoscope, title: t('portalQuickDoctorsTitle'), text: t('portalQuickDoctorsText'), path: '/patient/doctors' },
    { icon: Droplets, title: t('portalQuickBloodTitle'), text: t('portalQuickBloodText'), path: '/bloodbank/requests' },
  ];

  const called = activeToken && (activeToken.status === 'called' || activeToken.status === 'in_progress');
  const isFutureToken = Boolean(activeToken?.appointment_date && activeToken.appointment_date > toDateInput());
  const ahead = Number(activeToken?.tokens_ahead ?? 0);
  const statusKey =
    activeToken?.status === 'called'
      ? 'portalStatusCalled'
      : activeToken?.status === 'in_progress'
        ? 'portalStatusInProgress'
        : activeToken?.status === 'waiting'
          ? 'portalStatusWaiting'
          : null;
  const statusLabel = statusKey ? t(statusKey) : TOKEN_STATUS[activeToken?.status] || 'Active';
  const priority = PRIORITY_BADGE[activeToken?.priority];
  const priorityLabel =
    activeToken?.priority === 'emergency'
      ? t('portalPriorityEmergency')
      : activeToken?.priority === 'senior_citizen'
        ? t('portalPrioritySenior')
        : priority
          ? priority[0]
          : t('portalPriorityNormal');

  return (
    <div className="page py-8 space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('patientPortal')}</h1>
          <p className="page-desc">{t('portalDesc')}</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/patient/journey')} className="btn btn-secondary">
            {t('portalCareJourney')}
          </button>
          {activeToken ? (
            <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
              {t('navBookToken')}
            </button>
          ) : (
            <button type="button" onClick={() => navigate('/patient/doctors')} className="btn btn-secondary">
              {t('portalQuickDoctorsTitle')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {loading ? (
            <PageLoader label={t('passesLoading')} />
          ) : liveError && !activeToken ? (
            <div role="alert" className="alert alert-danger justify-between">
              <p>{t('passesErrLoadTokens')}</p>
              <button type="button" onClick={loadLivePatientState} className="btn btn-secondary btn-sm">
                Retry
              </button>
            </div>
          ) : activeToken ? (
            <section>
              <h2 className="text-sm font-medium text-ink">{t('portalCurrentToken')}</h2>
              <TokenTicket
                className="mt-3 w-full max-w-[460px]"
                tokenCode={activeToken.token_code}
                doctorName={activeToken.doctor_name}
                department={activeToken.department_name || 'OPD'}
                roomNumber={activeToken.room_number}
                notchColor="var(--color-page)"
                badge={
                  <span className={`badge ${called ? 'badge-success' : 'badge-accent'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${called ? 'bg-success' : 'bg-cobalt'}`} />
                    {statusLabel}
                  </span>
                }
                qrValue={tokenQrValue(activeToken, patientCode)}
                facts={[
                  isFutureToken
                    ? { label: t('portalFieldDate'), value: formatDate(activeToken.appointment_date) }
                    : {
                        label: t('queuePosition'),
                        value: called
                          ? t('portalPositionBeingCalled')
                          : ahead === 0
                            ? t('portalPositionYouAreNext')
                            : t('portalPositionAhead', { n: ahead }),
                      },
                  {
                    label: isFutureToken ? t('passesFieldVisitType') : t('estimatedWait'),
                    value: isFutureToken
                      ? activeToken.time_slot || t('passesTypeAdvance')
                      : called
                        ? t('portalEstWaitNow')
                        : t('portalEstWaitMins', { n: activeToken.estimated_wait_minutes ?? ahead * 10 }),
                  },
                  {
                    label: t('priorityLabel'),
                    value: priorityLabel,
                  },
                ]}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => navigate('/patient/tokens')} className="btn btn-secondary">
                  {t('navMyPasses')}
                </button>
                <span className="text-xs text-faint">{t('portalPositionRefreshes')}</span>
              </div>
            </section>
          ) : (
            <div className="card p-6">
              <h2 className="text-base font-medium text-ink">{t('portalNoActiveTokenTitle')}</h2>
              <p className="mt-1 text-sm text-muted">{t('portalNoActiveTokenText')}</p>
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
              <h2 className="card-title">{t('portalShortcuts')}</h2>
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
              <h2 className="card-title">{t('portalDetailsTitle')}</h2>
              <span className="font-mono text-xs text-faint">{patientCode}</span>
            </div>
            <dl className="divide-y divide-hairline">
              <DetailRow label={t('portalFieldBloodGroup')} value={profile?.blood_group || user?.blood_group || 'Not recorded'} />
              <DetailRow label={t('portalFieldGender')} value={GENDER_LABELS[profile?.gender] || 'Not recorded'} />
              <DetailRow label={t('portalFieldMobile')} value={user?.phone || 'Not recorded'} />
            </dl>
          </div>

          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="card-title">{t('portalAlertsTitle')}</h2>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={notifLoading}
                  className="cursor-pointer text-xs font-medium text-cobalt hover:underline disabled:opacity-50"
                >
                  {t('portalMarkAllRead')}
                </button>
              )}
            </div>
            <div className="divide-y divide-hairline">
              {notifications.length === 0 ? (
                <p className="p-5 text-sm text-muted">{t('noNotifications')}</p>
              ) : (
                <ul>
                  {notifications.slice(0, 4).map((n) => (
                    <li
                      key={n.id}
                      className={`border-b border-hairline px-5 py-3.5 last:border-b-0 ${n.is_read ? '' : 'bg-warning-tint'}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-faint">
                        <span className="font-mono">{n.token_code || 'Alert'}</span>
                        <span>{formatTime(n.created_at)}</span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-ink">{n.title}</p>
                      <p className="mt-0.5 text-sub text-muted">{n.message}</p>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotificationRead(n.id)}
                          disabled={notifLoading}
                          className="mt-1.5 cursor-pointer text-xs font-medium text-cobalt hover:underline disabled:opacity-50"
                        >
                          {t('portalMarkAsRead')}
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
