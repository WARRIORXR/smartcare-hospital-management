/**
 * src/pages/reception/ReceptionDashboard.jsx
 * ------------------------------------------
 * Editorial Clinical Front-Desk Reception Portal:
 *  - Walk-In OPD Token Issuance on behalf of registered patients (with priority pills)
 *  - Live 5s-polling hospital OPD token board
 *  - Direct shortcuts to Ward Admissions (/beds) and Billing & PDF Receipts (/billing)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import hospitalService from '../../services/hospitalService';
import opdService from '../../services/opdService';
import PageLoader from '../../components/common/PageLoader';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { usePolling } from '../../hooks/usePolling';
import { humanize } from '../../utils/format';
import { apiErrorMessage } from '../../services/api';

const PRIORITY_OPTIONS = [
  { id: 'normal', label: 'Normal' },
  { id: 'senior_citizen', label: 'Senior' },
  { id: 'emergency', label: 'Emergency' },
];

const ReceptionDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const isAuthorizedReception = Boolean(
    isAuthenticated && user && ['reception', 'admin'].includes(user.role)
  );

  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const submittingRef = useRef(false);

  const [formData, setFormData] = useState({
    patient: '',
    doctor: '',
    priority: 'normal',
    symptoms: '',
  });

  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [pats, docs, toks] = await Promise.all([
        hospitalService.getPatients(),
        hospitalService.getDoctors({ available: true }),
        opdService.getTokens(),
      ]);
      setPatients(pats || []);
      setDoctors(docs || []);
      setTokens(toks || []);
      setLoadError(false);
    } catch (err) {
      console.error('Reception load error', err);
      if (!silent) setLoadError(true);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedReception) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData(false);
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedReception, loadData]);

  // Today's queue every 5 seconds, while the tab is visible
  usePolling(() => loadData(true), 5000, isAuthorizedReception);

  if (authLoading) return <PageLoader />;
  if (!isAuthorizedReception) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleIssueToken = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setMsg({ type: '', text: '' });
    try {
      setSubmitting(true);
      const created = await opdService.generateToken({
        patient: parseInt(formData.patient),
        doctor: parseInt(formData.doctor),
        priority: formData.priority,
        symptoms: formData.symptoms,
      });
      setMsg({ type: 'success', text: `Walk-in token ${created.token_code} issued.` });
      setFormData({ patient: '', doctor: '', priority: 'normal', symptoms: '' });
      await loadData(true);
    } catch (err) {
      setMsg({ type: 'error', text: apiErrorMessage(err, 'Could not issue the token.') });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCancelToken = async () => {
    const target = cancelTarget;
    setCancelTarget(null);
    if (!target) return;
    try {
      await opdService.cancelToken(target.id);
      setMsg({ type: 'success', text: `Token ${target.token_code} cancelled.` });
      await loadData(true);
    } catch (err) {
      setMsg({ type: 'error', text: apiErrorMessage(err, 'Could not cancel the token.') });
    }
  };

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Reception</h1>
          <p className="page-desc">Issue walk-in tokens, then follow today's queue.</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/beds')} className="btn btn-secondary">
            Ward beds
          </button>
          <button type="button" onClick={() => navigate('/billing')} className="btn btn-secondary">
            Invoices
          </button>
        </div>
      </div>

      {msg.text && (
        <div
          role={msg.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg px-3.5 py-2.5 text-[13px] leading-[18px] text-ink ${
            msg.type === 'success' ? 'bg-success-tint' : 'bg-danger-tint'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Issue a walk-in token */}
        <form onSubmit={handleIssueToken} className="card space-y-4 p-5">
          <h2 className="text-sm font-medium text-ink">Issue a walk-in token</h2>

          <div>
            <label htmlFor="walkin-patient" className="label">Patient</label>
            <select
              id="walkin-patient"
              required
              value={formData.patient}
              onChange={(e) => setFormData({ ...formData, patient: e.target.value })}
              className="input"
            >
              <option value="">Choose a patient</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.user?.first_name} {p.user?.last_name} ({p.patient_id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="walkin-doctor" className="label">Doctor on duty</label>
            <select
              id="walkin-doctor"
              required
              value={formData.doctor}
              onChange={(e) => setFormData({ ...formData, doctor: e.target.value })}
              className="input"
            >
              <option value="">Choose a doctor</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.doctor_name} · {d.room_number}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="label">Priority</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Priority">
              {PRIORITY_OPTIONS.map((opt) => {
                const selected = formData.priority === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFormData({ ...formData, priority: opt.id })}
                    className={`h-9 rounded-lg border text-sub font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'border-cobalt bg-cobalt-tint text-cobalt'
                        : 'border-hairline-strong bg-card text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="walkin-reason" className="label">Reason for visit</label>
            <textarea
              id="walkin-reason"
              rows={3}
              value={formData.symptoms}
              onChange={(e) => setFormData({ ...formData, symptoms: e.target.value })}
              placeholder="Short note from the desk"
              className="input resize-none"
            />
          </div>

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? 'Issuing…' : 'Issue token'}
          </button>
        </form>

        {/* Today's queue */}
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Today's queue</h2>
            <span className="text-xs text-faint">{tokens.length} tokens · refreshes every 5 seconds</span>
          </div>

          {loadError ? (
            <div role="alert" className="alert alert-danger m-4 justify-between">
              <p>Could not load today&apos;s tokens.</p>
              <button type="button" onClick={() => loadData(false)} className="btn btn-secondary btn-sm">
                Retry
              </button>
            </div>
          ) : loading ? (
            <PageLoader label="Loading today's tokens" />
          ) : tokens.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-medium text-ink">No tokens issued yet today</h3>
              <p className="mt-1 text-sub">Tokens issued at the desk appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sub">
                <thead>
                  <tr>
                    <th scope="col" className="th">Token</th>
                    <th scope="col" className="th">Patient</th>
                    <th scope="col" className="th">Doctor</th>
                    <th scope="col" className="th">Priority</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((tok) => {
                    const priorityBadge =
                      tok.priority === 'emergency' ? 'badge-danger' : tok.priority === 'senior_citizen' ? 'badge-warning' : 'badge-neutral';
                    const statusBadge =
                      tok.status === 'called' || tok.status === 'in_progress' ? 'badge-accent' : 'badge-neutral';
                    return (
                      <tr key={tok.id} className="transition-colors hover:bg-raised/60">
                        <td className="td font-mono font-medium text-cobalt">{tok.token_code}</td>
                        <td className="td">{tok.patient_name}</td>
                        <td className="td">{tok.doctor_name}</td>
                        <td className="td">
                          <span className={`badge ${priorityBadge}`}>{humanize(tok.priority)}</span>
                        </td>
                        <td className="td">
                          <span className={`badge ${statusBadge}`}>{humanize(tok.status)}</span>
                        </td>
                        <td className="td text-right">
                          <div className="flex justify-end gap-3">
                            {tok.status === 'waiting' && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(tok)}
                                className="cursor-pointer text-sub font-medium text-danger hover:underline"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate(`/billing?patient=${tok.patient}&token=${tok.id}&new=1`)}
                              className="cursor-pointer text-sub font-medium text-cobalt hover:underline"
                            >
                              Invoice
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel walk-in token?"
        message={cancelTarget ? `Cancel ${cancelTarget.token_code} for ${cancelTarget.patient_name}?` : ''}
        confirmLabel="Cancel token"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleCancelToken}
      />
    </div>
  );
};

export default ReceptionDashboard;
