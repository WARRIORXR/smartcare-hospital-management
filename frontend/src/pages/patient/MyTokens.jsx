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
import { useToast } from '../../context/ToastContext';
import opdService from '../../services/opdService';
import hospitalService from '../../services/hospitalService';
import { apiErrorMessage } from '../../services/api';
import PatientJourneyModal from '../../components/common/PatientJourneyModal';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import TokenTicket from '../../components/common/TokenTicket';
import { formatDate, formatClock, humanize } from '../../utils/format';

const ACTIVE_STATUSES = ['waiting', 'called', 'in_progress'];
const STATUS_BADGE = {
  waiting: 'badge-accent',
  called: 'badge-success',
  in_progress: 'badge-success',
  completed: 'badge-neutral',
  admitted: 'badge-neutral',
  skipped: 'badge-neutral',
  cancelled: 'badge-danger',
};
const PRIORITY_BADGE = { emergency: ['Emergency', 'badge-danger'], senior_citizen: ['Senior citizen', 'badge-warning'] };
// Assumes 15 minutes per patient when a doctor has not set an average.
const DEFAULT_CONSULT_MINUTES = 15;

const qrPayloadFor = (token) =>
  token.qr_data ||
  `SMARTCARE|TOKEN:${token.token_code}|PATIENT:${token.patient_code || 'PAT'}|ROOM:${token.room_number || 'OPD'}|DATE:${token.appointment_date || ''}`;

// Room numbers arrive as "Room 101" or "101"; show either as "Room 101".
const roomLabel = (token) => {
  if (!token.room_number) return null;
  const text = String(token.room_number);
  return /^room\s/i.test(text) ? text : `Room ${text}`;
};

const whenLabel = (token) =>
  [formatDate(token.appointment_date), token.time_slot ? formatClock(token.time_slot) : null].filter(Boolean).join(', ');

const ticketFacts = (token, ahead) => {
  const when = whenLabel(token);
  if (token.status === 'waiting') {
    const wait = ahead * (token.avg_consult_minutes || DEFAULT_CONSULT_MINUTES);
    return [
      { label: 'Position', value: ahead === 0 ? 'You are next' : `${ahead} ahead` },
      { label: 'Est. wait', value: `~${wait} min` },
      { label: 'Date', value: when },
    ];
  }
  if (token.status === 'called' || token.status === 'in_progress') {
    return [
      { label: 'Position', value: token.status === 'called' ? 'Being called' : 'With the doctor' },
      { label: 'Where', value: roomLabel(token) || 'Clinic' },
      { label: 'Date', value: when },
    ];
  }
  return [
    { label: 'Status', value: humanize(token.status) },
    { label: 'Date', value: when },
    { label: 'Queue no.', value: token.token_number ? `#${token.token_number}` : '—' },
  ];
};

const MyTokens = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');

  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'history'
  const [enlargedToken, setEnlargedToken] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [journeyModalOpen, setJourneyModalOpen] = useState(false);
  const [journeyPatientId, setJourneyPatientId] = useState(null);
  const [ratingToken, setRatingToken] = useState(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const showAlert = useCallback((type, message) => showToast(message, type), [showToast]);

  // Only the first load reports a failure; a failed background refresh stays quiet
  const loadData = useCallback(
    async (notify = false) => {
      try {
        const tokenData = await opdService.getMyTokens();
        setTokens(Array.isArray(tokenData) ? tokenData : tokenData?.results || []);
      } catch (err) {
        console.error('Failed to load patient tokens', err);
        if (notify) showAlert('error', 'Could not load your tokens. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [showAlert]
  );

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
    if (!ratingToken) return;
    try {
      await hospitalService.submitFeedback({
        doctor: ratingToken.doctor,
        token: ratingToken.id,
        rating: ratingVal,
        comment: ratingComment,
      });
      showAlert('success', `Thanks. Your ${ratingVal}-star rating for ${ratingToken.doctor_name} is saved.`);
      setRatingToken(null);
      setRatingComment('');
      loadData();
    } catch (err) {
      showAlert('error', apiErrorMessage(err, 'Could not save your rating.'));
    }
  };

  const confirmCancel = async () => {
    const token = cancelTarget;
    setCancelTarget(null);
    if (!token) return;
    try {
      await opdService.cancelToken(token.id);
      showAlert('success', `Token ${token.token_code} cancelled.`);
      loadData();
    } catch (err) {
      console.error(err);
      showAlert('error', apiErrorMessage(err, 'Could not cancel the token.'));
    }
  };

  const activeTokens = tokens.filter((t) => ACTIVE_STATUSES.includes(t.status));
  const pastTokens = tokens.filter((t) => t.status === 'completed' || t.status === 'cancelled' || t.status === 'skipped' || t.status === 'admitted');
  const filteredTokens = filter === 'active' ? activeTokens : filter === 'history' ? pastTokens : tokens;

  // Active passes first, then the most recent visits.
  const ordered = [...filteredTokens].sort((a, b) => {
    const aActive = ACTIVE_STATUSES.includes(a.status) ? 0 : 1;
    const bActive = ACTIVE_STATUSES.includes(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return String(b.appointment_date || '').localeCompare(String(a.appointment_date || ''));
  });

  const tabs = [
    ['all', 'All', tokens.length],
    ['active', 'Active', activeTokens.length],
    ['history', 'Past', pastTokens.length],
  ];

  return (
    <div className="page py-8 space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">My passes</h1>
          <p className="page-desc">Show your QR code at the clinic door when your number is called.</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/records')} className="btn btn-secondary">
            Records
          </button>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
            Book a token
          </button>
        </div>
      </div>

      <div role="tablist" aria-label="Show tokens" className="tabs">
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
        <PageLoader label="Loading your passes" />
      ) : ordered.length === 0 ? (
        <div className="card empty-state">
          <h2 className="text-base font-semibold text-ink">No tokens to show</h2>
          <p className="mt-1 text-[13px]">Book a same-day token or an advance slot to get a pass.</p>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary mt-4">
            Book a token
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {ordered.map((token) => {
            const ahead = token.tokens_ahead !== undefined ? token.tokens_ahead : Math.max(0, (token.queue_position || 1) - 1);
            const priority = PRIORITY_BADGE[token.priority];
            const canRate = (token.status === 'completed' || token.status === 'admitted') && !token.has_feedback;
            return (
              <li key={token.id} className="space-y-3">
                <TokenTicket
                  className="w-full max-w-[460px]"
                  tokenCode={token.token_code}
                  doctorName={token.doctor_name}
                  department={token.department_name}
                  roomNumber={roomLabel(token)}
                  qrValue={qrPayloadFor(token)}
                  notchColor="var(--color-page)"
                  badge={
                    <span className="flex flex-wrap gap-1.5">
                      <span className={`badge ${STATUS_BADGE[token.status] || 'badge-neutral'}`}>{humanize(token.status)}</span>
                      {priority && <span className={`badge ${priority[1]}`}>{priority[0]}</span>}
                    </span>
                  }
                  facts={ticketFacts(token, ahead)}
                />

                {token.status === 'called' && (
                  <p className="rounded-lg bg-cobalt-tint px-3.5 py-2.5 text-[13px] leading-[18px] text-ink">
                    Go to {roomLabel(token) || 'the clinic'}. The doctor has called your number.
                  </p>
                )}

                {token.active_admission && (
                  <p className="rounded-lg bg-raised px-3.5 py-2.5 text-[13px] leading-[18px] text-ink">
                    Admitted to {token.active_admission.ward_name}, bed {token.active_admission.bed_number}
                  </p>
                )}

                {token.symptoms && (
                  <p className="text-[13px] leading-[18px] text-muted">
                    <span className="text-ink">Reason:</span> {token.symptoms}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setEnlargedToken(token)} className="btn btn-secondary">
                    <Maximize2 size={16} strokeWidth={1.5} />
                    Show QR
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
                      Care journey
                    </button>
                  )}
                  {token.status === 'waiting' && (
                    <button type="button" onClick={() => setCancelTarget(token)} className="btn btn-danger-quiet">
                      Cancel token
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
                      Rate visit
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
          <div className="absolute inset-0 bg-ink/50" onClick={() => setEnlargedToken(null)} />
          <div className="card relative w-full max-w-sm p-6 text-center">
            <button
              type="button"
              onClick={() => setEnlargedToken(null)}
              aria-label="Close"
              className="print-hidden absolute right-3 top-3 cursor-pointer rounded-md p-1.5 text-faint transition-colors hover:bg-raised hover:text-ink"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
            <p className="text-xs text-faint">SmartCare Hospital · OPD token</p>
            <p className="token-code mt-1 text-5xl text-ink">{enlargedToken.token_code}</p>
            <span className={`badge mt-2 ${STATUS_BADGE[enlargedToken.status] || 'badge-neutral'}`}>{humanize(enlargedToken.status)}</span>

            <div className="mt-4 inline-block rounded-xl bg-card p-3 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
              <QRCodeSVG value={qrPayloadFor(enlargedToken)} size={200} level="H" />
            </div>
            <p className="mt-2 text-xs text-faint">Scan this at the clinic door to check in</p>

            <dl className="mt-4 space-y-1.5 rounded-lg bg-raised p-3 text-left text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Doctor</dt>
                <dd className="text-ink">{enlargedToken.doctor_name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Room</dt>
                <dd className="text-ink">{roomLabel(enlargedToken) || '—'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Date</dt>
                <dd className="text-ink">{whenLabel(enlargedToken)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Priority</dt>
                <dd className="text-ink">{PRIORITY_BADGE[enlargedToken.priority]?.[0] || 'Normal'}</dd>
              </div>
            </dl>

            <button type="button" onClick={() => window.print()} className="print-hidden btn btn-primary mt-4 w-full">
              <Printer size={16} strokeWidth={1.5} />
              Print pass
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
        title="Cancel this token?"
        message={cancelTarget ? `Token ${cancelTarget.token_code} will be cancelled. To be seen, you will need a new token.` : ''}
        confirmLabel="Cancel token"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
      />

      {/* Rate the visit */}
      {ratingToken && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Rate your visit">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setRatingToken(null)} />
          <form onSubmit={handleSubmitRating} className="card relative w-full max-w-md space-y-4 p-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Rate your visit</h2>
              <p className="mt-0.5 text-[13px] text-muted">
                {ratingToken.doctor_name} · <span className="font-mono text-ink">{ratingToken.token_code}</span>
              </p>
            </div>

            <div>
              <p className="label">Rating</p>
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
              <label htmlFor="ratingComment" className="label">Comment (optional)</label>
              <textarea
                id="ratingComment"
                rows={3}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder="How was the consultation?"
                className="input resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-hairline pt-4">
              <button type="button" onClick={() => setRatingToken(null)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Submit rating
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default MyTokens;
