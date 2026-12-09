/**
 * src/pages/patient/PatientJourneyPage.jsx
 * ----------------------------------------
 * A patient's care journey on one timeline: OPD visits, medical records,
 * ward admissions, blood requests and invoices, newest first. Patients see
 * their own; staff pick a patient.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import authService from '../../services/authService';
import hospitalService from '../../services/hospitalService';
import clinicalService from '../../services/clinicalService';
import PageLoader from '../../components/common/PageLoader';
import Avatar from '../../components/common/Avatar';
import CareTimeline from '../../components/common/CareTimeline';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';

const GENDERS = { M: 'Male', F: 'Female', O: 'Other', prefer_not_to_say: 'Prefer not to say' };

const PatientJourneyPage = () => {
  const { patientId: urlPatientId } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user, isAuthenticated, loading: authLoading } = useAuth();

  const isAuthorized = Boolean(
    isAuthenticated && user && ['patient', 'doctor', 'reception', 'bloodbank_staff', 'admin'].includes(user.role)
  );
  const isStaff = Boolean(user && user.role !== 'patient');

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(isStaff ? urlPatientId || '' : '');
  const [journey, setJourney] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingKey, setDownloadingKey] = useState(null);

  // Resolve target patient ID safely
  useEffect(() => {
    if (!isAuthorized) return;
    let active = true;

    const init = async () => {
      if (isStaff) {
        try {
          const pats = await hospitalService.getPatients();
          if (!active) return;
          const list = Array.isArray(pats) ? pats : pats?.results || [];
          setPatients(list);
          if (urlPatientId) {
            setSelectedPatientId(String(urlPatientId));
          } else if (list.length > 0) {
            setSelectedPatientId((prev) => prev || String(list[0].id));
          } else {
            setLoading(false);
          }
        } catch {
          if (active) {
            setError('Could not load the patient list.');
            setLoading(false);
          }
        }
      } else {
        try {
          const profData = await authService.getProfile();
          if (!active) return;
          const pid = profData?.profile?.id || user?.patient_profile_id || 'me';
          setSelectedPatientId(String(pid));
        } catch {
          if (active) setSelectedPatientId(String(user?.patient_profile_id || 'me'));
        }
      }
    };

    init();
    return () => { active = false; };
  }, [isAuthorized, isStaff, urlPatientId, user]);

  const fetchJourney = useCallback(async (pid) => {
    if (!pid) return;
    try {
      setLoading(true);
      setError('');
      const data = await hospitalService.getPatientJourney(pid);
      setJourney(data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the care journey. Try again.'));
      setJourney(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized || !selectedPatientId) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchJourney(selectedPatientId);
    });
    return () => {
      active = false;
    };
  }, [isAuthorized, selectedPatientId, fetchJourney]);

  if (authLoading) return <PageLoader />;
  if (!isAuthorized) return <Navigate to="/login" replace />;

  const handleDownloadLabReport = async (rec) => {
    try {
      setDownloadingKey(`rec-${rec.id}`);
      await clinicalService.downloadLabReport(rec.id, rec.attachment_name || `record_${rec.id}.pdf`);
    } catch {
      showToast('Could not download the report.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadInvoice = async (inv) => {
    try {
      setDownloadingKey(`inv-${inv.id}`);
      await clinicalService.downloadInvoicePdf(inv.id, inv.invoice_number);
    } catch {
      showToast('Could not download the receipt.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const pat = journey?.patient;
  const sum = journey?.journey_summary;
  const restricted = journey?.restricted_modules || {};
  const counts = [
    ['OPD visits', sum?.total_opd_visits ?? journey?.module_1_opd?.length ?? 0],
    ...(!restricted.records
      ? [['Medical records', sum?.total_medical_records ?? journey?.module_4_records?.length ?? 0]]
      : []),
    ['Blood requests', sum?.total_blood_requests ?? journey?.module_3_bloodbank?.length ?? 0],
    ...(!restricted.billing
      ? [['Invoices', sum?.total_invoices ?? journey?.module_5_billing?.length ?? 0]]
      : []),
  ];
  const about = [
    pat?.patient_code || `PAT-${pat?.id}`,
    GENDERS[pat?.gender] || null,
    pat?.blood_group ? `${pat.blood_group} blood group` : null,
  ].filter(Boolean);
  const nextAction =
    user?.role === 'doctor'
      ? { label: 'OPD queue', go: () => navigate('/doctor/dashboard') }
      : user?.role === 'patient'
        ? { label: 'Book a visit', go: () => navigate('/patient/book-slot') }
        : null;

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Care journey</h1>
          <p className="page-desc">Every visit, prescription, admission, blood request and invoice on one timeline.</p>
        </div>

        <div className="page-actions">
          {isStaff && patients.length > 0 && (
            <select
              aria-label="Patient"
              value={selectedPatientId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedPatientId(val);
                if (!val) {
                  setJourney(null);
                  setError('');
                  setLoading(false);
                }
                navigate(val ? `/patient/journey/${val}` : '/patient/journey', { replace: true });
              }}
              className="input w-64"
            >
              <option value="">Choose a patient</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.user?.first_name} {p.user?.last_name} · {p.patient_id}
                </option>
              ))}
            </select>
          )}
          {nextAction && (
            <button type="button" onClick={nextAction.go} className="btn btn-primary">
              {nextAction.label}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <PageLoader label="Loading the care journey" />
      ) : error || !journey ? (
        <div className="alert alert-danger">
          <p>{error || 'Could not load the care journey.'}</p>
        </div>
      ) : (
        <>
          <div className="card flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={pat?.name || ''} size={44} />
              <div className="min-w-0">
                <h2 className="truncate text-base font-medium text-ink">{pat?.name || 'Patient'}</h2>
                <p className="mt-0.5 text-sub text-muted">{about.join(' · ')}</p>
              </div>
            </div>

            {sum?.is_currently_admitted ? (
              <span className="badge badge-danger self-start lg:self-auto">
                In hospital · {sum.current_ward}, bed {sum.current_bed}
              </span>
            ) : (
              <span className="badge badge-neutral self-start lg:self-auto">Not admitted</span>
            )}
          </div>

          <div className="stat-row">
            {counts.map(([label, value]) => (
              <div key={label} className="stat">
                <p className="stat-label">{label}</p>
                <p className="stat-value">{value}</p>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <CareTimeline
              journey={journey}
              downloadingKey={downloadingKey}
              onDownloadReport={handleDownloadLabReport}
              onDownloadInvoice={handleDownloadInvoice}
            />
          </div>
        </>
      )}
    </div>
  );
};

export default PatientJourneyPage;
