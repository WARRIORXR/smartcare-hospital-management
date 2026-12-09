/**
 * src/pages/records/MedicalRecordsPage.jsx
 * ----------------------------------------
 * Prescriptions, visit notes and lab reports, with their attachments.
 * Clinicians write records on /records/new; a link with ?new=1 opens it.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import clinicalService from '../../services/clinicalService';
import PageLoader from '../../components/common/PageLoader';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/format';

const TYPE_BADGE = {
  prescription: 'badge-accent',
  visit_note: 'badge-neutral',
  lab_report: 'badge-warning',
};

const MedicalRecordsPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isAuthorizedRecords = Boolean(
    isAuthenticated && user && ['patient', 'doctor', 'admin'].includes(user.role)
  );
  const isClinician = user?.role === 'doctor' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';

  const urlPatientId = searchParams.get('patient') || '';
  const urlOpenNew = searchParams.get('new') === '1';

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [filterType, setFilterType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Other pages link here with ?new=1 to start a record for a patient.
  useEffect(() => {
    if (!isClinician || !urlOpenNew) return;
    navigate(`/records/new${urlPatientId ? `?patient=${urlPatientId}` : ''}`, { replace: true });
  }, [isClinician, urlOpenNew, urlPatientId, navigate]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const recs = await clinicalService.getRecords(urlPatientId ? { patient: urlPatientId } : {});
      setRecords(recs || []);
    } catch (err) {
      console.error('Failed to load medical records', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [urlPatientId]);

  useEffect(() => {
    if (!isAuthorizedRecords) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedRecords, loadData]);

  if (authLoading) return <PageLoader />;
  if (!isAuthorizedRecords) {
    return <Navigate to="/dashboard" replace />;
  }

  const downloadReport = async (rec) => {
    if (downloadingId === rec.id) return;
    try {
      setDownloadingId(rec.id);
      await clinicalService.downloadLabReport(rec.id, rec.attachment_name || `report_${rec.id}.pdf`);
    } catch {
      showToast('Could not download the report.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const filtered = records.filter((r) => {
    if (filterType !== 'all' && r.record_type !== filterType) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (r.title || '').toLowerCase().includes(q) ||
      (r.diagnosis || '').toLowerCase().includes(q) ||
      (r.patient_name || '').toLowerCase().includes(q) ||
      (r.patient_code || '').toLowerCase().includes(q) ||
      (r.doctor_name || '').toLowerCase().includes(q)
    );
  });

  const countOf = (type) => records.filter((r) => r.record_type === type).length;
  const tabs = [
    { id: 'all', label: 'All', count: records.length },
    { id: 'prescription', label: 'Prescriptions', count: countOf('prescription') },
    { id: 'visit_note', label: 'Visit notes', count: countOf('visit_note') },
    { id: 'lab_report', label: 'Lab reports', count: countOf('lab_report') },
  ];

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Medical records</h1>
          <p className="page-desc">
            {isAdmin
              ? 'Visit notes, prescriptions and lab reports. Write a record, then invoice the visit.'
              : isClinician
                ? 'Visit notes, prescriptions and lab reports for your patients.'
                : 'Your prescriptions, visit notes and lab reports.'}
          </p>
        </div>

        {isClinician && (
          <div className="page-actions">
            {isAdmin && (
              <button type="button" onClick={() => navigate('/billing')} className="btn btn-secondary">
                Billing
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(urlPatientId ? `/records/new?patient=${urlPatientId}` : '/records/new')}
              className="btn btn-primary"
            >
              Write a record
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Records by type" className="tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filterType === tab.id}
              onClick={() => setFilterType(tab.id)}
              className={`tab ${filterType === tab.id ? 'tab-active' : ''}`}
            >
              {tab.label}
              <span className="font-mono text-muted">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
          <input
            type="search"
            aria-label="Search records"
            placeholder="Search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="input h-8 w-56 pl-9 text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
          />
        </div>
      </div>

      {loadError ? (
        <div className="alert alert-danger">
          <p>
            Could not load the records.{' '}
            <button type="button" onClick={loadData} className="cursor-pointer font-medium text-cobalt hover:underline">
              Try again
            </button>
          </p>
        </div>
      ) : loading ? (
        <PageLoader label="Loading medical records" />
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <h3 className="text-base font-medium text-ink">{records.length === 0 ? 'No records yet' : 'No records match'}</h3>
          <p className="mt-1 text-sub">
            {records.length === 0
              ? isClinician
                ? 'Records you write appear here.'
                : 'Records from your visits appear here.'
              : 'Try another type or search.'}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((rec) => {
            const items = Array.isArray(rec.prescription_items) ? rec.prescription_items : [];
            return (
              <li key={rec.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className={`badge mt-0.5 self-start ${TYPE_BADGE[rec.record_type] || 'badge-neutral'}`}>
                    {rec.record_type_display || rec.record_type}
                  </span>
                  <span className="text-[13px] text-muted">{rec.created_at ? formatDate(rec.created_at) : ''}</span>
                </div>

                <h2 className="mt-3 text-base font-medium text-ink">{rec.title}</h2>
                <p className="mt-0.5 text-sub text-muted">
                  {isClinician && (
                    <>
                      <span className="text-ink">{rec.patient_name}</span>
                      {rec.patient_code && <span className="font-mono"> · {rec.patient_code}</span>}
                      {' · '}
                    </>
                  )}
                  {rec.doctor_name}
                </p>

                {rec.diagnosis && (
                  <p className="mt-3 text-sm text-ink">
                    <span className="text-muted">Diagnosis</span> {rec.diagnosis}
                  </p>
                )}
                {rec.visit_notes && <p className="mt-2 text-sub text-muted">{rec.visit_notes}</p>}

                {items.length > 0 && (
                  <dl className="mt-3 space-y-1.5 border-t border-hairline pt-3">
                    {items.map((item, i) => (
                      <div key={i} className="flex items-baseline justify-between gap-4 text-sm">
                        <dt className="font-medium text-ink">{item.medicine}</dt>
                        <dd className="shrink-0 text-right text-sub text-muted">
                          {[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}

                {(rec.has_attachment || (isClinician && rec.patient)) && (
                  <div className="mt-auto pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                    <span className="min-w-0">
                      {rec.has_attachment && (
                        <button
                          type="button"
                          onClick={() => downloadReport(rec)}
                          disabled={downloadingId === rec.id}
                          className="btn btn-secondary btn-sm"
                        >
                          <Download size={16} strokeWidth={1.5} />
                          <span className="max-w-[180px] truncate">{downloadingId === rec.id ? 'Downloading…' : rec.attachment_name || 'Report'}</span>
                        </button>
                      )}
                    </span>
                    {isAdmin && rec.patient && (
                      <button
                        type="button"
                        onClick={() => navigate(`/billing/new?patient=${rec.patient}`)}
                        className="cursor-pointer text-[13px] font-medium text-cobalt hover:underline"
                      >
                        Invoice this visit
                      </button>
                    )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default MedicalRecordsPage;
