/**
 * src/pages/doctor/DoctorDashboard.jsx
 * ------------------------------------
 * The doctor's OPD queue: the patient in the room and the patients waiting,
 * refreshed every 5 seconds while the tab is visible. From here a doctor
 * completes or skips a token, sets duty and leave, admits a patient to a
 * ward, requests blood, and opens a patient's care journey.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import opdService from '../../services/opdService';
import bedService from '../../services/bedService';
import bloodBankService from '../../services/bloodBankService';
import hospitalService from '../../services/hospitalService';
import Modal from '../../components/common/Modal';
import PatientJourneyModal from '../../components/common/PatientJourneyModal';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import { BLOOD_GROUPS, PURPOSES, URGENCY } from '../../utils/blood';
import { CircleAlert, CircleCheck, Phone, RefreshCw, Siren, X } from 'lucide-react';
import { formatDate, formatDateTime, toDateInput } from '../../utils/format';
import { apiErrorMessage } from '../../services/api';

// The same four ward types the ward beds page offers
const WARD_TYPES = [
  { id: 'general', label: 'General ward' },
  { id: 'icu', label: 'Intensive care (ICU)' },
  { id: 'private', label: 'Private room' },
  { id: 'emergency', label: 'Emergency ward' },
];

const DoctorDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  // Queue Data
  const [queueData, setQueueData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [togglingDuty, setTogglingDuty] = useState(false);
  const actionRef = useRef(false);
  const [alert, setAlert] = useState({ type: '', message: '' });
  // Shown inside the open dialog, where a page-level alert would sit behind it
  const [dialogError, setDialogError] = useState('');
  const [activeTab, setActiveTab] = useState('waiting'); // 'waiting' | 'completed' | 'skipped' | 'admitted'

  // Availability & Leaves State
  const [leaves, setLeaves] = useState([]);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    start_date: toDateInput(),
    end_date: toDateInput(),
    reason: '',
  });

  // Admitted Inpatients Data & Bed Overview
  const [admittedList, setAdmittedList] = useState([]);
  const [bedOverview, setBedOverview] = useState(null);
  const [liveStock, setLiveStock] = useState({});

  // 1. Admit Modal State
  const [showAdmitModal, setShowAdmitModal] = useState(false);
  const [patientToAdmit, setPatientToAdmit] = useState(null);
  const [admitForm, setAdmitForm] = useState({
    ward_type: 'general',
    diagnosis: '',
  });

  // 2. Discharge Modal State
  const [showDischargeModal, setShowDischargeModal] = useState(false);
  const [admissionToDischarge, setAdmissionToDischarge] = useState(null);
  const [dischargeNotes, setDischargeNotes] = useState('');

  // 3. Blood Request Modal State (Connected to Patient ID)
  const [showBloodModal, setShowBloodModal] = useState(false);
  const [patientForBlood, setPatientForBlood] = useState(null);
  const [bloodModalLoading, setBloodModalLoading] = useState(false);
  const [bloodModalResult, setBloodModalResult] = useState(null);
  const [bloodForm, setBloodForm] = useState({
    blood_group: 'O+',
    units_required: 1,
    priority: 'normal', // 'normal' | 'urgent' | 'emergency'
    hospital_ward: 'General Ward',
    purpose: 'surgery',
    notes: '',
  });

  // 4. Unified Patient Journey Modal State (Modules 1-5)
  const [journeyPatientId, setJourneyPatientId] = useState(null);

  const showAlert = (type, message) => {
    setAlert({ type, message });
    setTimeout(() => setAlert({ type: '', message: '' }), 5000);
  };

  // Load Queue, Active Admissions, Live Blood Stock, and Leaves
  const loadQueue = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await opdService.getDoctorQueue();
      setQueueData(data);
    } catch (err) {
      console.error('Failed to load doctor queue', err);
      if (!silent) showAlert('error', 'Could not load today’s OPD queue.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadHospitalData = useCallback(async () => {
    try {
      const [admissionsData, overviewData, stockData, leavesData] = await Promise.all([
        bedService.getActiveAdmissions({ my_patients: true }),
        bedService.getOverview().catch(() => null),
        bloodBankService.getLiveStock().catch(() => null),
        hospitalService.getLeaves().catch(() => []),
      ]);

      setAdmittedList(admissionsData || []);
      setBedOverview(overviewData);
      setLeaves(Array.isArray(leavesData) ? leavesData : leavesData?.results || []);

      if (stockData?.stock) {
        const stockMap = {};
        stockData.stock.forEach((s) => {
          stockMap[s.blood_group] = s.units_available;
        });
        setLiveStock(stockMap);
      }
    } catch (err) {
      console.error('Failed to load hospital bed/blood data', err);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user || user.role !== 'doctor') return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      loadQueue();
      loadHospitalData();
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, user, loadQueue, loadHospitalData]);

  // Live queue and hospital state every 5 seconds, while the tab is visible
  const isDoctor = Boolean(isAuthenticated && user && user.role === 'doctor');
  usePolling(
    () => {
      loadQueue(true);
      loadHospitalData();
    },
    5000,
    isDoctor
  );

  // Defensive Guard: Only Doctors can access Doctor Queue Dashboard
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthenticated || !user || user.role !== 'doctor') {
    return <Navigate to="/dashboard" replace />;
  }

  // Duty Status & Leave Handlers
  const handleToggleAvailability = async () => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      setTogglingDuty(true);
      const nextStatus = !(queueData?.doctor?.is_available ?? true);
      const res = await hospitalService.toggleDoctorAvailability({ is_available: nextStatus });
      showAlert('success', res.message || `Duty status updated to ${nextStatus ? 'On Duty' : 'Off Duty'}.`);
      await loadQueue(true);
    } catch (err) {
      showAlert('error', apiErrorMessage(err, 'Could not change the duty status.'));
    } finally {
      setTogglingDuty(false);
      actionRef.current = false;
    }
  };

  const handleCreateLeave = async (e) => {
    e.preventDefault();
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      setActionLoading(true);
      setDialogError('');
      await hospitalService.createLeave(leaveForm);
      showAlert('success', `Leave scheduled (${leaveForm.start_date} to ${leaveForm.end_date}).`);
      setLeaveForm({
        start_date: toDateInput(),
        end_date: toDateInput(),
        reason: '',
      });
      await loadHospitalData();
      setShowLeaveModal(false);
    } catch (err) {
      setDialogError(apiErrorMessage(err, 'Could not record the leave.'));
    } finally {
      setActionLoading(false);
      actionRef.current = false;
    }
  };

  const handleDeleteLeave = async (leaveId) => {
    try {
      await hospitalService.deleteLeave(leaveId);
      showAlert('success', 'Leave cancelled.');
      await loadHospitalData();
    } catch (err) {
      showAlert('error', apiErrorMessage(err, 'Could not cancel the leave.'));
    }
  };

  // ─── ACTION HANDLERS ───

  // Call Next Patient
  const handleCallNext = async (tokenId = null) => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      setActionLoading(true);
      const res = await opdService.callNextPatient(tokenId);
      showAlert('success', res.message || 'Next patient called into room.');
      await loadQueue(true);
    } catch (err) {
      console.error(err);
      showAlert('error', apiErrorMessage(err, 'Could not call the next patient.'));
    } finally {
      setActionLoading(false);
      actionRef.current = false;
    }
  };

  // Mark Consultation Complete
  const handleComplete = async (tokenId = null) => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      setActionLoading(true);
      const res = await opdService.completeConsultation(tokenId);
      showAlert('success', res.message || 'Consultation completed.');
      await loadQueue(true);
    } catch (err) {
      console.error(err);
      showAlert('error', apiErrorMessage(err, 'Could not complete the consultation.'));
    } finally {
      setActionLoading(false);
      actionRef.current = false;
    }
  };

  // Skip Patient
  const handleSkip = async (tokenId = null) => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      setActionLoading(true);
      const res = await opdService.skipPatient(tokenId);
      showAlert('success', res.message || 'Patient skipped.');
      await loadQueue(true);
    } catch (err) {
      console.error(err);
      showAlert('error', apiErrorMessage(err, 'Could not skip the patient.'));
    } finally {
      setActionLoading(false);
      actionRef.current = false;
    }
  };

  // ─── 1. ADMIT PATIENT (BED MODULE) ───
  const handleOpenAdmitModal = (token) => {
    setDialogError('');
    setPatientToAdmit(token);
    setAdmitForm({
      ward_type: 'general',
      diagnosis: token?.symptoms || '',
    });
    setShowAdmitModal(true);
  };

  const handleConfirmAutoAdmit = async (e) => {
    e.preventDefault();
    if (!admitForm.diagnosis.trim()) {
      setDialogError('Enter the reason for admission.');
      return;
    }
    if (bedOverview?.ward_types?.[admitForm.ward_type]?.available === 0) {
      setDialogError('No bed of that type is free. Choose another ward type.');
      return;
    }

    try {
      setActionLoading(true);
      const payload = {
        token_id: patientToAdmit.id,
        patient_id: patientToAdmit.patient || patientToAdmit.patient_id,
        ward_type: admitForm.ward_type,
        diagnosis: admitForm.diagnosis,
      };

      const res = await bedService.autoAdmitPatient(payload);
      showAlert('success', res.message || 'Patient admitted.');

      setShowAdmitModal(false);
      setPatientToAdmit(null);
      await loadQueue(true);
      await loadHospitalData();
    } catch (err) {
      console.error('Failed to auto-admit patient:', err);
      setDialogError(apiErrorMessage(err, 'Could not admit the patient.'));
    } finally {
      setActionLoading(false);
    }
  };

  // ─── 2. DISCHARGE PATIENT (BED MODULE) ───
  const handleOpenDischargeModal = (admission) => {
    setDialogError('');
    setAdmissionToDischarge(admission);
    setDischargeNotes('');
    setShowDischargeModal(true);
  };

  const handleConfirmDischarge = async (e) => {
    e.preventDefault();
    try {
      setActionLoading(true);
      const res = await bedService.dischargePatient(admissionToDischarge.id, dischargeNotes);

      showAlert('success', res.message || 'Patient discharged. The bed is free again.');

      setShowDischargeModal(false);
      setAdmissionToDischarge(null);
      await loadHospitalData();
      await loadQueue(true);
    } catch (err) {
      console.error('Failed to discharge patient:', err);
      setDialogError(apiErrorMessage(err, 'Could not discharge the patient.'));
    } finally {
      setActionLoading(false);
    }
  };

  // ─── 3. REQUEST BLOOD (BLOOD BANK MODULE LINKED BY PATIENT ID) ───
  const handleOpenBloodModal = (patientOrToken) => {
    setDialogError('');
    setPatientForBlood(patientOrToken);
    setBloodModalResult(null);

    // The group stays empty when it is not on record, so it is chosen rather than assumed
    const recordedGroup = patientOrToken?.patient_blood_group || patientOrToken?.blood_group;
    const group = BLOOD_GROUPS.includes(recordedGroup) ? recordedGroup : '';

    // Auto-fill ward location if patient is already admitted
    const activeAdm = admittedList.find(
      (a) =>
        a.patient === patientOrToken.patient ||
        a.patient === patientOrToken.id ||
        a.patient_code === patientOrToken.patient_code
    );

    const defaultWard = activeAdm
      ? `${activeAdm.ward_name} (Bed ${activeAdm.bed_number})`
      : queueData?.doctor?.room_number
      ? `OPD ${queueData.doctor.room_number}`
      : 'General Ward';

    setBloodForm({
      blood_group: group,
      units_required: 1,
      priority: 'urgent',
      hospital_ward: defaultWard,
      purpose: 'surgery',
      notes: patientOrToken?.symptoms ? `Patient symptoms: ${patientOrToken.symptoms}` : '',
    });

    setShowBloodModal(true);
  };

  const handleConfirmBloodRequest = async (e) => {
    e.preventDefault();
    if (!bloodForm.blood_group) {
      setDialogError('Choose the blood group.');
      return;
    }
    try {
      setBloodModalLoading(true);
      setDialogError('');

      const patientId =
        patientForBlood.patient ||
        patientForBlood.patient_id ||
        (typeof patientForBlood.id === 'number' && !patientForBlood.token_code
          ? patientForBlood.id
          : null);

      const payload = {
        patient_id: patientId,
        patient_name: patientForBlood.patient_name || patientForBlood.name,
        hospital_ward: bloodForm.hospital_ward,
        blood_group: bloodForm.blood_group,
        units_required: parseInt(bloodForm.units_required, 10),
        priority: bloodForm.priority,
        purpose: bloodForm.purpose,
        notes: bloodForm.notes,
        required_by_date: toDateInput(),
      };

      const res = await bloodBankService.createRequest(payload);

      // When the group is short, the dialog stays open on the donors who can give it
      if (res.stock_status?.is_stock_low && res.matching_donors?.length > 0) {
        setBloodModalResult(res);
      } else {
        setShowBloodModal(false);
      }

      showAlert('success', res.message || 'Blood request sent.');
      await loadHospitalData();
    } catch (err) {
      console.error('Failed to submit blood request:', err);
      setDialogError(apiErrorMessage(err, 'Could not send the request.'));
    } finally {
      setBloodModalLoading(false);
    }
  };

  // ─── 4. UNIFIED PATIENT JOURNEY TIMELINE (LINKED VIA PATIENT ID) ───
  const handleOpenJourneyModal = (patientId) => {
    if (!patientId) {
      showAlert('error', 'Patient ID not available for this record.');
      return;
    }
    setJourneyPatientId(patientId);
  };

  const getPriorityBadge = (priority) => {
    const map = { emergency: ['Emergency', 'badge-danger'], senior_citizen: ['Senior citizen', 'badge-warning'] };
    const entry = map[priority];
    return entry ? (
      <span className={`badge ${entry[1]}`}>{entry[0]}</span>
    ) : (
      <span className="badge badge-neutral">Normal</span>
    );
  };

  // The patient who was called last and is still with the doctor
  const currentPatient = queueData?.current_called_token;
  const waitingList = queueData?.waiting_list || [];
  const completedList = queueData?.completed_list || [];
  const skippedList = queueData?.skipped_list || [];
  const stats = queueData?.stats || {};

  const doctor = queueData?.doctor;
  // null until the clinic has loaded, so the header never guesses a status
  const onDuty = doctor ? Boolean(doctor.is_available) : null;
  const clinicLine = [
    doctor?.department_name,
    doctor?.room_number,
    doctor?.avg_consult_minutes ? `About ${doctor.avg_consult_minutes} minutes per patient` : null,
  ].filter(Boolean).join(' · ');
  const freeBeds = bedOverview?.summary?.available_beds;
  const GENDER_LABEL = { M: 'Male', F: 'Female', O: 'Other', prefer_not_to_say: 'Prefer not to say' };

  // Blood request form. Until the stock has loaded, no count is shown.
  const stockKnown = Object.keys(liveStock).length > 0;
  const chosenGroupUnits = liveStock[bloodForm.blood_group] ?? 0;
  const chosenGroupIsShort = chosenGroupUnits < 3 || chosenGroupUnits < Number(bloodForm.units_required);
  const bloodShortage = bloodModalResult?.stock_status?.is_stock_low ? bloodModalResult : null;

  return (
    <div className="page space-y-6 py-8">
      {alert.message && (
        <div
          role={alert.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-[13px] leading-[18px] text-ink ${
            alert.type === 'success' ? 'bg-success-tint' : 'bg-danger-tint'
          }`}
        >
          <span className="flex items-center gap-2">
            {alert.type === 'success' ? (
              <CircleCheck size={16} strokeWidth={1.5} className="shrink-0 text-success" />
            ) : (
              <CircleAlert size={16} strokeWidth={1.5} className="shrink-0 text-danger" />
            )}
            {alert.message}
          </span>
          <button
            type="button"
            onClick={() => setAlert({ type: '', message: '' })}
            aria-label="Dismiss"
            className="cursor-pointer rounded-md p-1 text-faint transition-colors hover:text-ink"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <div className="page-header">
        <div>
          <h1 className="page-title">OPD queue</h1>
          <div className="page-desc mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {onDuty !== null && (
              <span className={`badge ${onDuty ? 'badge-success' : 'badge-neutral'}`}>{onDuty ? 'On duty' : 'Off duty'}</span>
            )}
            <span>{clinicLine || 'Your clinic for today'}</span>
          </div>
        </div>
        <div className="page-actions">
          <button
            type="button"
            onClick={() => {
              loadQueue();
              loadHospitalData();
            }}
            disabled={actionLoading}
            className="btn btn-quiet"
          >
            <RefreshCw size={16} strokeWidth={1.5} />
            Refresh
          </button>
          <button type="button" onClick={() => setShowLeaveModal(true)} className="btn btn-secondary">
            Leave ({leaves.length})
          </button>
          <button type="button" onClick={handleToggleAvailability} disabled={togglingDuty} className="btn btn-secondary">
            {togglingDuty ? 'Updating…' : onDuty ? 'Go off duty' : 'Go on duty'}
          </button>
          <button type="button" onClick={() => navigate('/records/new')} className="btn btn-primary">
            Write a record
          </button>
        </div>
      </div>

      {/* ─── PATIENT IN THE ROOM ─── */}
      <section>
        <h2 className="text-sm font-semibold text-ink">Now in this room</h2>

        {currentPatient ? (
          <div className="card mt-3 p-5">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="token-code text-[32px] leading-10 text-cobalt">{currentPatient.token_code}</span>
                  {getPriorityBadge(currentPatient.priority)}
                </div>
                <h3 className="mt-1 text-xl font-semibold text-ink">{currentPatient.patient_name}</h3>

                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] leading-[18px]">
                  <div className="flex gap-1.5">
                    <dt className="text-muted">ID</dt>
                    <dd className="font-mono text-ink">{currentPatient.patient_code || '—'}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt className="text-muted">Blood group</dt>
                    <dd className="font-medium text-ink">{currentPatient.patient_blood_group || 'Not recorded'}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt className="text-muted">Gender</dt>
                    <dd className="text-ink">{GENDER_LABEL[currentPatient.patient_gender] || 'Not recorded'}</dd>
                  </div>
                  <div className="flex gap-1.5">
                    <dt className="text-muted">Mobile</dt>
                    <dd className="font-mono text-ink">{currentPatient.patient_phone || '—'}</dd>
                  </div>
                </dl>

                {currentPatient.symptoms && (
                  <p className="mt-3 rounded-lg bg-raised px-3.5 py-2.5 text-[13px] leading-[18px] text-ink">
                    <span className="text-muted">Chief complaint:</span> {currentPatient.symptoms}
                  </p>
                )}
              </div>

              <div className="flex w-full shrink-0 flex-col gap-2 lg:w-64">
                <button type="button" onClick={() => handleComplete()} disabled={actionLoading} className="btn btn-primary">
                  Complete consultation
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCallNext()}
                    disabled={actionLoading || waitingList.length === 0}
                    className="btn btn-secondary"
                  >
                    Call next ({waitingList.length})
                  </button>
                  <button type="button" onClick={() => handleSkip()} disabled={actionLoading} className="btn btn-secondary">
                    Skip (absent)
                  </button>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-hairline pt-3 text-[13px]">
                  <button
                    type="button"
                    onClick={() => handleOpenAdmitModal(currentPatient)}
                    disabled={actionLoading}
                    className="cursor-pointer text-cobalt hover:underline"
                  >
                    Admit to ward
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenBloodModal(currentPatient)}
                    disabled={actionLoading}
                    className="cursor-pointer text-cobalt hover:underline"
                  >
                    Request blood
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/patient/journey/${currentPatient.patient}`)}
                    disabled={actionLoading || !currentPatient.patient}
                    className="cursor-pointer text-cobalt hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Care journey
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/records/new?patient=${currentPatient.patient}`)}
                    className="cursor-pointer text-cobalt hover:underline"
                  >
                    Write record
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/billing/new?patient=${currentPatient.patient}&token=${currentPatient.id}`)}
                    className="cursor-pointer text-cobalt hover:underline"
                  >
                    Invoice
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="card empty-state mt-3">
            <h3 className="text-base font-semibold text-ink">No patient in the room</h3>
            <p className="mt-1 text-[13px]">Call the next waiting patient when you are ready.</p>
            <button
              type="button"
              onClick={() => handleCallNext()}
              disabled={actionLoading || waitingList.length === 0}
              className="btn btn-primary mt-4"
            >
              Call next ({waitingList.length} waiting)
            </button>
          </div>
        )}
      </section>

      {/* ─── TODAY AT A GLANCE ─── */}
      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Waiting</p>
          <p className="stat-value">{stats.waiting_count ?? 0}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Consulted today</p>
          <p className="stat-value">{stats.completed_count ?? 0}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Your inpatients</p>
          <p className="stat-value">{admittedList.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Beds free in hospital</p>
          <p className="stat-value">{freeBeds ?? '—'}</p>
        </div>
      </div>

      {/* ─── NAVIGATION TABS ─── */}
      <div role="tablist" aria-label="Queue lists" className="tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'waiting'}
          onClick={() => setActiveTab('waiting')}
          className={`tab ${activeTab === 'waiting' ? 'tab-active' : ''}`}
        >
          Waiting <span className="font-mono text-muted">{waitingList.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'admitted'}
          onClick={() => setActiveTab('admitted')}
          className={`tab ${activeTab === 'admitted' ? 'tab-active' : ''}`}
        >
          Inpatients <span className="font-mono text-muted">{admittedList.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'completed'}
          onClick={() => setActiveTab('completed')}
          className={`tab ${activeTab === 'completed' ? 'tab-active' : ''}`}
        >
          Completed <span className="font-mono text-muted">{completedList.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'skipped'}
          onClick={() => setActiveTab('skipped')}
          className={`tab ${activeTab === 'skipped' ? 'tab-active' : ''}`}
        >
          Skipped <span className="font-mono text-muted">{skippedList.length}</span>
        </button>
      </div>

      {/* ─── TAB 1: WAITING LIST (IN PRIORITY ORDER) ─── */}
      {loading ? (
        <div className="flex justify-center items-center py-20">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-hairline-strong border-t-cobalt" />
        </div>
      ) : activeTab === 'waiting' ? (
        <div>
          {waitingList.length === 0 ? (
            <div className="card p-12 text-center">
              <h3 className="text-lg font-semibold text-ink">No one is waiting</h3>
              <p className="text-xs text-muted mt-1">
                The waiting list is empty.
              </p>
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="min-w-full divide-y divide-hairline text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">No.</th>
                    <th scope="col" className="th">Token</th>
                    <th scope="col" className="th">Patient</th>
                    <th scope="col" className="th">Priority</th>
                    <th scope="col" className="th">Complaint</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {waitingList.map((token, index) => (
                    <tr
                      key={token.id}
                      className={`transition-colors hover:bg-raised/60 ${
                        token.priority === 'emergency' ? 'bg-danger-tint' : ''
                      }`}
                    >
                      <td className="px-5 py-4 font-mono font-semibold text-muted">
                        #{index + 1}
                      </td>
                      <td className="td">
                        <span className="font-mono font-medium text-cobalt text-sm">
                          {token.token_code}
                        </span>
                      </td>
                      <td className="td">
                        <div className="font-semibold text-ink">{token.patient_name}</div>
                        <div className="text-xs text-muted font-mono">
                          {token.patient_code || '—'} ·{' '}
                          <span className="font-medium text-ink">{token.patient_blood_group || 'Not recorded'}</span>
                        </div>
                      </td>
                      <td className="td">{getPriorityBadge(token.priority)}</td>
                      <td className="px-4 py-4 text-xs text-muted max-w-xs truncate">
                        {token.symptoms || '—'}
                      </td>
                      <td className="px-5 py-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleCallNext(token.id)}
                          disabled={actionLoading}
                          className="btn btn-primary btn-sm"
                        >
                          Call now
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenAdmitModal(token)}
                          disabled={actionLoading}
                          className="btn btn-secondary btn-sm"
                        >
                          Admit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenBloodModal(token)}
                          disabled={actionLoading}
                          className="btn btn-danger-quiet btn-sm"
                        >
                          Blood
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenJourneyModal(token.patient)}
                          disabled={actionLoading}
                          className="btn btn-secondary btn-sm"
                        >
                          Journey
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'admitted' ? (
        <div>
          {admittedList.length === 0 ? (
            <div className="card p-12 text-center">
              <h3 className="text-lg font-semibold text-ink">No admitted patients</h3>
              <p className="text-xs text-muted mt-1">
                None of your patients are in a ward bed right now.
              </p>
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="min-w-full divide-y divide-hairline text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Bed</th>
                    <th scope="col" className="th">Patient</th>
                    <th scope="col" className="th">Ward</th>
                    <th scope="col" className="th">Diagnosis</th>
                    <th scope="col" className="th">Admitted</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {admittedList.map((admission) => (
                    <tr key={admission.id} className="transition-colors hover:bg-raised/60">
                      <td className="td">
                        <span className="badge badge-danger font-mono">
                          Bed {admission.bed_number}
                        </span>
                      </td>

                      <td className="td">
                        <div className="font-semibold text-ink">{admission.patient_name}</div>
                        <div className="text-xs text-muted font-mono">
                          {admission.patient_code} · <span className="font-medium text-ink">{admission.patient_blood_group || 'Not recorded'}</span>
                        </div>
                      </td>

                      <td className="td">
                        <div className="font-semibold text-ink">{admission.ward_name}</div>
                        <span className="text-xs text-muted">
                          {admission.ward_type}
                        </span>
                      </td>

                      <td className="px-4 py-4 text-xs text-muted max-w-xs truncate">
                        {admission.diagnosis || '—'}
                      </td>

                      <td className="px-4 py-4 font-mono text-xs text-muted">
                        {formatDateTime(admission.admission_date)}
                      </td>

                      <td className="px-5 py-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenBloodModal(admission)}
                          className="btn btn-danger-quiet btn-sm"
                        >
                          Blood
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenJourneyModal(admission.patient)}
                          className="btn btn-secondary btn-sm"
                        >
                          Journey
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/billing?patient=${admission.patient}&new=1`)}
                          className="btn btn-secondary btn-sm"
                        >
                          Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDischargeModal(admission)}
                          className="btn btn-secondary btn-sm"
                        >
                          Discharge
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'completed' ? (
        <div className="card overflow-x-auto">
          <table className="min-w-full divide-y divide-hairline text-left text-xs">
            <thead>
              <tr>
                <th scope="col" className="th">Token</th>
                <th scope="col" className="th">Patient</th>
                <th scope="col" className="th">Priority</th>
                <th scope="col" className="th">Status</th>
                <th scope="col" className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {completedList.map((token) => (
                <tr key={token.id} className="transition-colors hover:bg-raised/60">
                  <td className="px-5 py-4 font-mono font-medium text-ink">
                    {token.token_code}
                  </td>
                  <td className="td">
                    {token.patient_name}
                  </td>
                  <td className="td">{getPriorityBadge(token.priority)}</td>
                  <td className="td">
                    <span className="badge badge-success">
                      Completed
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => navigate(`/records?patient=${token.patient}&new=1`)}
                      className="btn btn-secondary btn-sm"
                    >
                      Rx / Lab
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/billing?patient=${token.patient}&token=${token.id}&new=1`)}
                      className="btn btn-secondary btn-sm"
                    >
                      Bill
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenJourneyModal(token.patient)}
                      className="btn btn-secondary btn-sm"
                    >
                      Timeline
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="min-w-full divide-y divide-hairline text-left text-xs">
            <thead>
              <tr>
                <th scope="col" className="th">Token</th>
                <th scope="col" className="th">Patient</th>
                <th scope="col" className="th text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {skippedList.map((token) => (
                <tr key={token.id} className="transition-colors hover:bg-raised/60">
                  <td className="px-5 py-4 font-mono font-medium text-ink">
                    {token.token_code}
                  </td>
                  <td className="td">
                    {token.patient_name}
                  </td>
                  <td className="td text-right">
                    <button
                      type="button"
                      onClick={() => handleCallNext(token.id)}
                      className="btn btn-primary btn-sm"
                    >
                      Call now
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── DIALOG: ADMIT THE PATIENT IN THE ROOM ─── */}
      {showAdmitModal && patientToAdmit && (
        <Modal
          open
          onClose={() => setShowAdmitModal(false)}
          title="Admit to a ward"
          subtitle={`For ${patientToAdmit.patient_name}`}
          size="md"
          footer={
            <>
              <button type="button" onClick={() => setShowAdmitModal(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" form="doctor-admit-form" disabled={actionLoading} className="btn btn-primary">
                {actionLoading ? 'Admitting…' : 'Admit'}
              </button>
            </>
          }
        >
          <form id="doctor-admit-form" onSubmit={handleConfirmAutoAdmit} className="space-y-4">
            <div>
              <label htmlFor="doctor-admit-ward" className="label">
                Ward type
              </label>
              <select
                id="doctor-admit-ward"
                value={admitForm.ward_type}
                onChange={(e) => setAdmitForm({ ...admitForm, ward_type: e.target.value })}
                className="input"
              >
                {WARD_TYPES.map(({ id, label }) => {
                  const free = bedOverview?.ward_types?.[id]?.available;
                  return (
                    <option key={id} value={id} disabled={free === 0}>
                      {label}
                      {free === undefined ? '' : free === 0 ? ' · none free' : ` · ${free} free ${free === 1 ? 'bed' : 'beds'}`}
                    </option>
                  );
                })}
              </select>
              <p className="field-hint">The free bed on the lowest floor is assigned.</p>
            </div>

            <div>
              <label htmlFor="doctor-admit-reason" className="label">
                Reason for admission
              </label>
              <textarea
                id="doctor-admit-reason"
                rows={3}
                required
                placeholder="What the patient is being kept in for"
                value={admitForm.diagnosis}
                onChange={(e) => setAdmitForm({ ...admitForm, diagnosis: e.target.value })}
                className="input resize-none"
              />
            </div>

            {dialogError && (
              <p role="alert" className="field-error">
                {dialogError}
              </p>
            )}
          </form>
        </Modal>
      )}

      {/* ─── DIALOG: DISCHARGE AN INPATIENT ─── */}
      {showDischargeModal && admissionToDischarge && (
        <Modal
          open
          onClose={() => setShowDischargeModal(false)}
          title="Discharge patient"
          subtitle={`For ${admissionToDischarge.patient_name}`}
          footer={
            <>
              <button type="button" onClick={() => setShowDischargeModal(false)} className="btn btn-secondary">
                Cancel
              </button>
              <button type="submit" form="doctor-discharge-form" disabled={actionLoading} className="btn btn-danger">
                {actionLoading ? 'Discharging…' : 'Discharge'}
              </button>
            </>
          }
        >
          <form id="doctor-discharge-form" onSubmit={handleConfirmDischarge} className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <div>
                <dt className="text-muted">Bed</dt>
                <dd className="font-mono font-medium text-ink">
                  {admissionToDischarge.bed_number} · {admissionToDischarge.ward_name}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Admitted</dt>
                <dd className="text-ink">{formatDateTime(admissionToDischarge.admission_date)}</dd>
              </div>
            </dl>

            <div>
              <label htmlFor="doctor-discharge-notes" className="label">
                Discharge summary
              </label>
              <textarea
                id="doctor-discharge-notes"
                rows={4}
                required
                autoFocus
                value={dischargeNotes}
                onChange={(e) => setDischargeNotes(e.target.value)}
                placeholder="How the patient is at discharge, and the advice they go home with."
                className="input resize-none"
              />
            </div>

            {dialogError && (
              <p role="alert" className="field-error">
                {dialogError}
              </p>
            )}
          </form>
        </Modal>
      )}

      {/* ─── DIALOG: REQUEST BLOOD FOR THE PATIENT IN THE ROOM ─── */}
      {/* After a request for a group that is short, it lists the donors who can give it. */}
      {showBloodModal && patientForBlood && (
        <Modal
          open
          onClose={() => setShowBloodModal(false)}
          title={bloodShortage ? 'Donors to call' : 'Request blood'}
          subtitle={`For ${patientForBlood.patient_name || patientForBlood.name}${
            bloodForm.blood_group ? ` · ${bloodForm.blood_group}` : ''
          }`}
          size="md"
          footer={
            bloodShortage ? (
              <button type="button" onClick={() => setShowBloodModal(false)} className="btn btn-secondary">
                Close
              </button>
            ) : (
              <>
                <button type="button" onClick={() => setShowBloodModal(false)} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" form="doctor-blood-form" disabled={bloodModalLoading} className="btn btn-primary">
                  {bloodModalLoading ? 'Sending…' : 'Send request'}
                </button>
              </>
            )
          }
        >
          {bloodShortage ? (
            <div className="space-y-4">
              <p role="alert" className="alert alert-danger">
                <Siren size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
                <span>
                  Only {bloodShortage.stock_status.units_available}{' '}
                  {bloodShortage.stock_status.units_available === 1 ? 'unit' : 'units'} of{' '}
                  {bloodShortage.stock_status.blood_group} in stock, so donors who can give{' '}
                  {bloodShortage.stock_status.blood_group} are listed below:
                </span>
              </p>

              <ul className="space-y-2">
                {bloodShortage.matching_donors.map((donor) => (
                  <li
                    key={donor.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{donor.name}</p>
                      <p className="truncate text-[13px] text-muted">
                        {donor.blood_group} · {donor.city || 'City not recorded'} ·{' '}
                        <span className="font-mono">{donor.phone}</span>
                      </p>
                    </div>
                    <a href={`tel:${donor.phone}`} className="btn btn-secondary btn-sm shrink-0">
                      <Phone size={14} strokeWidth={1.5} />
                      Call
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <form id="doctor-blood-form" onSubmit={handleConfirmBloodRequest} className="space-y-4">
              <div>
                <label htmlFor="doctor-blood-group" className="label">
                  Blood group
                </label>
                <select
                  id="doctor-blood-group"
                  required
                  value={bloodForm.blood_group}
                  onChange={(e) => setBloodForm({ ...bloodForm, blood_group: e.target.value })}
                  className="input font-mono font-medium"
                >
                  <option value="">Choose</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                      {stockKnown ? ` · ${liveStock[bg] ?? 0} in stock` : ''}
                    </option>
                  ))}
                </select>
                {bloodForm.blood_group && stockKnown && (
                  <p className={`field-hint ${chosenGroupIsShort ? 'text-danger' : ''}`}>
                    {chosenGroupUnits} in stock
                    {chosenGroupUnits < Number(bloodForm.units_required)
                      ? ', fewer than this request'
                      : chosenGroupUnits < 3
                        ? ', below the reserve of 3'
                        : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="doctor-blood-units" className="label">
                    Units
                  </label>
                  <input
                    id="doctor-blood-units"
                    type="number"
                    min="1"
                    max="10"
                    required
                    value={bloodForm.units_required}
                    onChange={(e) => setBloodForm({ ...bloodForm, units_required: e.target.value })}
                    className="input font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="doctor-blood-urgency" className="label">
                    Urgency
                  </label>
                  <select
                    id="doctor-blood-urgency"
                    value={bloodForm.priority}
                    onChange={(e) => setBloodForm({ ...bloodForm, priority: e.target.value })}
                    className="input"
                  >
                    {URGENCY.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="doctor-blood-place" className="label">
                    Ward or room
                  </label>
                  <input
                    id="doctor-blood-place"
                    type="text"
                    value={bloodForm.hospital_ward}
                    onChange={(e) => setBloodForm({ ...bloodForm, hospital_ward: e.target.value })}
                    className="input"
                  />
                </div>

                <div>
                  <label htmlFor="doctor-blood-purpose" className="label">
                    Purpose
                  </label>
                  <select
                    id="doctor-blood-purpose"
                    value={bloodForm.purpose}
                    onChange={(e) => setBloodForm({ ...bloodForm, purpose: e.target.value })}
                    className="input"
                  >
                    {PURPOSES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="doctor-blood-notes" className="label">
                  Notes for the blood bank
                </label>
                <textarea
                  id="doctor-blood-notes"
                  rows={2}
                  value={bloodForm.notes}
                  onChange={(e) => setBloodForm({ ...bloodForm, notes: e.target.value })}
                  className="input resize-none"
                />
              </div>

              {dialogError && (
                <p role="alert" className="field-error">
                  {dialogError}
                </p>
              )}
            </form>
          )}
        </Modal>
      )}

      {/* ─── MODAL 4: UNIFIED PATIENT JOURNEY TIMELINE ─── */}
      <PatientJourneyModal
        isOpen={Boolean(journeyPatientId)}
        onClose={() => setJourneyPatientId(null)}
        patientId={journeyPatientId}
      />

      {/* ─── DIALOG: DUTY LEAVE ─── */}
      <Modal
        open={showLeaveModal}
        onClose={() => setShowLeaveModal(false)}
        title="Duty leave"
        subtitle="Patients cannot book advance tokens for you on these dates."
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setShowLeaveModal(false)} className="btn btn-secondary">
              Close
            </button>
            <button type="submit" form="doctor-leave-form" disabled={actionLoading} className="btn btn-primary">
              {actionLoading ? 'Saving…' : 'Add leave'}
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <form id="doctor-leave-form" onSubmit={handleCreateLeave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="doctor-leave-start" className="label">
                  From
                </label>
                <input
                  id="doctor-leave-start"
                  type="date"
                  required
                  min={toDateInput()}
                  value={leaveForm.start_date}
                  onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="doctor-leave-end" className="label">
                  To
                </label>
                <input
                  id="doctor-leave-end"
                  type="date"
                  required
                  min={leaveForm.start_date}
                  value={leaveForm.end_date}
                  onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                  className="input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="doctor-leave-reason" className="label">
                Reason
              </label>
              <input
                id="doctor-leave-reason"
                type="text"
                required
                placeholder="Conference, training, planned absence"
                value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                className="input"
              />
            </div>

            {dialogError && (
              <p role="alert" className="field-error">
                {dialogError}
              </p>
            )}
          </form>

          <section>
            <h3 className="text-sm font-semibold text-ink">Scheduled leave ({leaves.length})</h3>
            {leaves.length === 0 ? (
              <p className="field-hint">No leave is scheduled.</p>
            ) : (
              <ul className="mt-3 max-h-52 space-y-2 overflow-y-auto">
                {leaves.map((lv) => (
                  <li
                    key={lv.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-hairline px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {formatDate(lv.start_date)}
                        {lv.end_date && lv.end_date !== lv.start_date ? ` to ${formatDate(lv.end_date)}` : ''}
                      </p>
                      <p className="truncate text-[13px] text-muted">{lv.reason || 'Leave'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteLeave(lv.id)}
                      className="btn btn-danger-quiet btn-sm shrink-0"
                    >
                      Cancel leave
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </Modal>

    </div>
  );
};

export default DoctorDashboard;
