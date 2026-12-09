/**
 * src/pages/patient/MyTokens.jsx
 * ------------------------------
 * A patient's OPD tokens: the active one as a printed pass with its QR code
 * and live queue position, past visits beside it, and visit ratings.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Maximize2, Printer, Star, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import opdService from '../../services/opdService';
import hospitalService from '../../services/hospitalService';
import { apiErrorMessage } from '../../services/api';
import PatientJourneyModal from '../../components/common/PatientJourneyModal';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import TokenTicket from '../../components/common/TokenTicket';
import { formatDate, formatClock, formatRoom, humanize, toDateInput, tokenQrValue } from '../../utils/format';

const ACTIVE_STATUSES = ['waiting', 'called', 'in_progress'];
const STATUS_BADGE = {
  waiting: 'badge-accent',
  called: 'badge-success',
  in_progress: 'badge-success',
  completed: 'badge-success',
  admitted: 'badge-accent',
  skipped: 'badge-warning',
  cancelled: 'badge-danger',
};
// Assumes 15 minutes per patient when a doctor has not set an average.
const DEFAULT_CONSULT_MINUTES = 15;

const whenLabel = (token) =>
  [formatDate(token.appointment_date), token.time_slot ? formatClock(token.time_slot) : null].filter(Boolean).join(', ');

const STATUS_KEY = {
  waiting: 'portalStatusWaiting',
  called: 'portalStatusCalled',
  in_progress: 'portalStatusInProgress',
  completed: 'portalStatusCompleted',
  admitted: 'portalStatusAdmitted',
  skipped: 'portalStatusSkipped',
  cancelled: 'portalStatusCancelled',
};

const MyTokens = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { t, tDept } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');

  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'history'
  const [enlargedToken, setEnlargedToken] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [journeyModalOpen, setJourneyModalOpen] = useState(false);
  const [journeyPatientId, setJourneyPatientId] = useState(null);
  const [ratingToken, setRatingToken] = useState(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const showAlert = useCallback((type, message) => showToast(message, type), [showToast]);

  const statusText = (status) => (STATUS_KEY[status] ? t(STATUS_KEY[status]) : humanize(status));
  const priorityLabel = (priority) => {
    if (priority === 'emergency') return [t('portalPriorityEmergency'), 'badge-danger'];
    if (priority === 'senior_citizen') return [t('portalPrioritySenior'), 'badge-warning'];
    return null;
  };

  const ticketFacts = (token, ahead) => {
    const when = whenLabel(token);
    const isFuture = Boolean(token.appointment_date && token.appointment_date > toDateInput());
    if (token.status === 'waiting') {
      if (isFuture) {
        return [
          { label: t('passesFieldVisitType'), value: token.time_slot ? t('passesTypeAdvance') : t('passesTypeWalkIn') },
          { label: t('portalFieldDate'), value: when },
          { label: t('portalFieldQueueNo'), value: token.token_number ? `#${token.token_number}` : '—' },
        ];
      }
      const wait = ahead * (token.avg_consult_minutes || DEFAULT_CONSULT_MINUTES);
      return [
        {
          label: t('passesPositionLabel'),
          value: ahead === 0 ? t('portalPositionYouAreNext') : t('portalPositionAhead', { n: ahead }),
        },
        { label: t('btEstWait'), value: t('portalEstWaitMins', { n: wait }) },
        { label: t('portalFieldDate'), value: when },
      ];
    }
    if (token.status === 'called' || token.status === 'in_progress') {
      return [
        {
          label: t('passesPositionLabel'),
          value: token.status === 'called' ? t('portalPositionBeingCalled') : t('passesWithDoctor'),
        },
        { label: t('passesWhereLabel'), value: formatRoom(token.room_number) || t('passesClinicFallback') },
        { label: t('portalFieldDate'), value: when },
      ];
    }
    return [
      { label: t('passesFieldVisitType'), value: token.time_slot ? t('passesTypeAdvance') : t('passesTypeWalkIn') },
      { label: t('portalFieldDate'), value: when },
      { label: t('portalFieldQueueNo'), value: token.token_number ? `#${token.token_number}` : '—' },
    ];
  };

  // Only the first load reports a failure; a failed background refresh stays quiet
  const loadData = useCallback(
    async (notify = false) => {
      try {
        const tokenData = await opdService.getMyTokens();
        setTokens(Array.isArray(tokenData) ? tokenData : tokenData?.results || []);
        setLoadError(false);
      } catch (err) {
        console.error('Failed to load patient tokens', err);
        if (notify) {
          setLoadError(true);
          showAlert('error', t('passesErrLoadTokens'));
        }
      } finally {
        setLoading(false);
      }
    },
    [showAlert, t]
  );

  useEffect(() => {
    if (!enlargedToken && !ratingToken) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (enlargedToken) setEnlargedToken(null);
      if (ratingToken) setRatingToken(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enlargedToken, ratingToken]);

  useEffect(() => {
    if (!isPatient) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData(true);
    });
    return () => {
      active = false;
    };
  }, [isPatient, loadData]);

  // Queue positions every 5 seconds, while the tab is visible
  usePolling(loadData, 5000, isPatient);

  if (authLoading) return <PageLoader />;
  if (!isPatient) return <Navigate to="/dashboard" replace />;

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    if (!ratingToken || submittingRating) return;
    try {
      setSubmittingRating(true);
      await hospitalService.submitFeedback({
        doctor: ratingToken.doctor,
        token: ratingToken.id,
        rating: ratingVal,
        comment: ratingComment,
      });
      showAlert('success', t('passesThanksRating', { n: ratingVal, name: ratingToken.doctor_name }));
      setRatingToken(null);
      setRatingComment('');
      loadData();
    } catch (err) {
      showAlert('error', apiErrorMessage(err, t('passesErrSaveRating')));
    } finally {
      setSubmittingRating(false);
    }
  };

  const confirmCancel = async () => {
    const token = cancelTarget;
    setCancelTarget(null);
    if (!token) return;
    try {
      await opdService.cancelToken(token.id);
      showAlert('success', t('passesTokenCancelled', { code: token.token_code }));
      loadData();
    } catch (err) {
      console.error(err);
      showAlert('error', apiErrorMessage(err, t('passesErrCancelToken')));
    }
  };

  const activeTokens = tokens.filter((tk) => ACTIVE_STATUSES.includes(tk.status));
  const pastTokens = tokens.filter(
    (tk) => tk.status === 'completed' || tk.status === 'cancelled' || tk.status === 'skipped' || tk.status === 'admitted'
  );
  const filteredTokens = filter === 'active' ? activeTokens : filter === 'history' ? pastTokens : tokens;

  // Active passes first, then the most recent visits.
  const ordered = [...filteredTokens].sort((a, b) => {
    const aActive = ACTIVE_STATUSES.includes(a.status) ? 0 : 1;
    const bActive = ACTIVE_STATUSES.includes(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return String(b.appointment_date || '').localeCompare(String(a.appointment_date || ''));
  });

  const tabs = [
    ['all', t('passesTabAll'), tokens.length],
    ['active', t('passesTabActive'), activeTokens.length],
    ['history', t('passesTabPast'), pastTokens.length],
  ];

  return (
    <div className="page space-y-6 py-8">
      <div className={`page-header ${enlargedToken ? 'print-hidden' : ''}`}>
        <div>
          <h1 className="page-title">{t('passesTitle')}</h1>
          <p className="page-desc">{t('passesDesc')}</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/records')} className="btn btn-secondary">
            {t('passesBtnRecords')}
          </button>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
            {t('passesBtnBookToken')}
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Show tokens" className={`tabs ${enlargedToken ? 'print-hidden' : ''}`}>
        {tabs.map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={`tab ${filter === key ? 'tab-active' : ''}`}
          >
            {label}
            <span className="font-mono text-muted">{count}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <PageLoader label={t('passesLoading')} />
      ) : loadError && tokens.length === 0 ? (
        <div role="alert" className="alert alert-danger justify-between">
          <p>{t('passesErrLoadTokens')}</p>
          <button type="button" onClick={() => loadData(true)} className="btn btn-secondary btn-sm">
            Retry
          </button>
        </div>
      ) : ordered.length === 0 ? (
        <div className="card empty-state">
          <h2 className="text-base font-medium text-ink">{t('passesEmptyTitle')}</h2>
          <p className="mt-1 text-sub">{t('passesEmptyText')}</p>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary mt-4">
            {t('passesBtnBookToken')}
          </button>
        </div>
      ) : (
        <ul className={`grid grid-cols-1 gap-6 lg:grid-cols-2 ${enlargedToken ? 'print-hidden' : ''}`}>
          {ordered.map((token) => {
            const ahead = token.tokens_ahead !== undefined ? token.tokens_ahead : Math.max(0, (token.queue_position || 1) - 1);
            const priority = priorityLabel(token.priority);
            const canRate = (token.status === 'completed' || token.status === 'admitted') && !token.has_feedback;
            return (
              <li key={token.id} className="space-y-3">
                <TokenTicket
                  className="w-full max-w-[460px]"
                  tokenCode={token.token_code}
                  doctorName={token.doctor_name}
                  department={tDept(token.department_name)}
                  roomNumber={formatRoom(token.room_number) || null}
                  qrValue={tokenQrValue(token)}
                  notchColor="var(--color-page)"
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      <span className={`badge ${STATUS_BADGE[token.status] || 'badge-neutral'}`}>
                        {statusText(token.status)}
                      </span>
                      {priority && <span className={`badge ${priority[1]}`}>{priority[0]}</span>}
                    </span>
                  }
                  facts={ticketFacts(token, ahead)}
                />

                {token.status === 'called' && (
                  <p className="rounded-lg bg-cobalt-tint px-3.5 py-2.5 text-sub text-ink">
                    {t('portalGoToClinic', { room: formatRoom(token.room_number) || t('passesClinicFallback') })}
                  </p>
                )}

                {token.active_admission && (
                  <p className="rounded-lg bg-raised px-3.5 py-2.5 text-sub text-ink">
                    {t('portalAdmittedTo', { ward: token.active_admission.ward_name, bed: token.active_admission.bed_number })}
                  </p>
                )}

                {token.symptoms && (
                  <p className="text-sub text-muted">
                    <span className="text-ink">{t('portalFieldReason')}</span> {token.symptoms}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setEnlargedToken(token)} className="btn btn-secondary">
                    <Maximize2 size={16} strokeWidth={1.5} />
                    {t('passesBtnShowQR')}
                  </button>
                  {token.patient && (
                    <button
                      type="button"
                      onClick={() => {
                        setJourneyPatientId(token.patient);
                        setJourneyModalOpen(true);
                      }}
                      className="btn btn-secondary"
                    >
                      {t('passesBtnCareJourney')}
                    </button>
                  )}
                  {token.status === 'waiting' && (
                    <button type="button" onClick={() => setCancelTarget(token)} className="btn btn-danger-quiet">
                      {t('passesBtnCancelToken')}
                    </button>
                  )}
                  {canRate && (
                    <button
                      type="button"
                      onClick={() => {
                        setRatingToken(token);
                        setRatingVal(5);
                      }}
                      className="btn btn-secondary"
                    >
                      <Star size={16} strokeWidth={1.5} />
                      {t('passesBtnRateVisit')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Large QR pass */}
      {enlargedToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Your token pass">
          <div className="print-hidden absolute inset-0 bg-ink/50" onClick={() => setEnlargedToken(null)} />
          <div className="card relative w-full max-w-sm p-6 text-center">
            <button
              type="button"
              onClick={() => setEnlargedToken(null)}
              aria-label="Close"
              className="print-hidden absolute right-3 top-3 cursor-pointer rounded-md p-1.5 text-faint transition-colors hover:bg-raised hover:text-ink"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
            <p className="text-xs text-faint">{t('qpTicketHeader')}</p>
            <p className="token-code mt-1 text-5xl text-ink">{enlargedToken.token_code}</p>
            <span className={`badge mt-2 ${STATUS_BADGE[enlargedToken.status] || 'badge-neutral'}`}>
              {statusText(enlargedToken.status)}
            </span>

            <div className="mt-4 inline-block rounded-xl bg-white p-3 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
              <QRCodeSVG value={tokenQrValue(enlargedToken)} size={200} level="H" aria-hidden="true" />
            </div>
            <p className="mt-2 text-xs text-faint">{t('passesScanCheckIn')}</p>

            <dl className="mt-4 space-y-1.5 rounded-lg bg-raised p-3 text-left text-sub">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('passesFieldDoctor')}</dt>
                <dd className="text-ink">{enlargedToken.doctor_name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('passesFieldRoom')}</dt>
                <dd className="text-ink">{formatRoom(enlargedToken.room_number) || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('passesFieldDate')}</dt>
                <dd className="text-ink">{whenLabel(enlargedToken)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('passesFieldPriority')}</dt>
                <dd className="text-ink">{priorityLabel(enlargedToken.priority)?.[0] || t('portalPriorityNormal')}</dd>
              </div>
            </dl>

            <button type="button" onClick={() => window.print()} className="print-hidden btn btn-primary mt-4 w-full">
              <Printer size={16} strokeWidth={1.5} />
              {t('passesPrintPass')}
            </button>
          </div>
        </div>
      )}

      <PatientJourneyModal
        isOpen={journeyModalOpen}
        onClose={() => setJourneyModalOpen(false)}
        patientId={journeyPatientId}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={t('passesCancelTitle')}
        message={cancelTarget ? t('passesCancelMessage', { code: cancelTarget.token_code }) : ''}
        confirmLabel={t('passesCancelConfirm')}
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
      />

      {/* Rate the visit */}
      {ratingToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t('passesRateTitle')}>
          <div className="absolute inset-0 bg-ink/40" onClick={() => setRatingToken(null)} />
          <form onSubmit={handleSubmitRating} className="card relative w-full max-w-md space-y-4 p-5">
            <div>
              <h2 className="text-base font-medium text-ink">{t('passesRateTitle')}</h2>
              <p className="mt-0.5 text-sub text-muted">
                {ratingToken.doctor_name} · <span className="font-mono text-ink">{ratingToken.token_code}</span>
              </p>
            </div>

            <div>
              <p className="label">{t('passesFieldRating')}</p>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    aria-label={`${num} ${num === 1 ? 'star' : 'stars'}`}
                    aria-pressed={ratingVal === num}
                    onClick={() => setRatingVal(num)}
                    className={`flex h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                      ratingVal >= num
                        ? 'border-warning bg-warning-tint text-warning'
                        : 'border-hairline-strong text-faint hover:text-ink'
                    }`}
                  >
                    <Star size={16} strokeWidth={1.5} fill={ratingVal >= num ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="ratingComment" className="label">{t('passesFieldComment')}</label>
              <textarea
                id="ratingComment"
                rows={3}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder={t('passesPlaceholderComment')}
                className="input resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-hairline pt-4">
              <button type="button" onClick={() => setRatingToken(null)} className="btn btn-secondary">
                {t('passesBtnRatingCancel')}
              </button>
              <button type="submit" disabled={submittingRating} className="btn btn-primary">
                {submittingRating ? 'Saving…' : t('passesBtnRatingSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default MyTokens;
