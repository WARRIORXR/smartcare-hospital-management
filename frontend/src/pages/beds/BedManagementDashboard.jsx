/**
 * src/pages/beds/BedManagementDashboard.jsx
 * -----------------------------------------
 * Ward beds: which beds are free, occupied or being cleaned, in each ward.
 * Staff admit a patient to the first free bed of a ward type and discharge
 * them when they leave. Admins add wards and beds and change a bed's status.
 *
 * Bed status colours: free is green, occupied is red, cleaning is amber.
 * The page refreshes every 5 seconds while auto-refresh is on.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useNavigate, useLocation } from 'react-router-dom';
import { Check, RotateCw, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import bedService from '../../services/bedService';
import hospitalService from '../../services/hospitalService';
import opdService from '../../services/opdService';
import bloodBankService from '../../services/bloodBankService';
import PatientJourneyModal from '../../components/common/PatientJourneyModal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Modal from '../../components/common/Modal';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import { formatDateTime, humanize } from '../../utils/format';
import { BLOOD_GROUPS, PURPOSES, URGENCY } from '../../utils/blood';

const WARD_TYPE_LABELS = {
  general: 'General ward',
  icu: 'ICU',
  private: 'Private room',
  semi: 'Semi-private room',
  emergency: 'Emergency ward',
  pediatric: 'Paediatric ward',
  maternity: 'Maternity ward',
};

const STATUS = {
  available: { label: 'Free', bar: 'border-l-success', dot: 'bg-success' },
  occupied: { label: 'Occupied', bar: 'border-l-danger', dot: 'bg-danger' },
  cleaning: { label: 'Cleaning', bar: 'border-l-warning', dot: 'bg-warning' },
};
const statusOf = (status) =>
  STATUS[status] || { label: humanize(status), bar: 'border-l-hairline-strong', dot: 'bg-faint' };

const TYPE_FILTERS = [
  { id: 'all', label: 'All wards' },
  { id: 'general', label: 'General' },
  { id: 'icu', label: 'ICU' },
  { id: 'private', label: 'Private' },
  { id: 'emergency', label: 'Emergency' },
];

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'available', label: 'Free' },
  { id: 'occupied', label: 'Occupied' },
  { id: 'cleaning', label: 'Cleaning' },
];

// [field on the bed, short label, long label]
const EQUIPMENT = [
  ['has_oxygen', 'O2', 'oxygen supply'],
  ['has_ventilator', 'Vent', 'ventilator'],
  ['has_monitor', 'Monitor', 'patient monitor'],
];

const TEXT_LINK = 'cursor-pointer text-[13px] font-medium text-cobalt hover:underline';

const BedManagementDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const isAuthorizedBedStaff = Boolean(
    isAuthenticated && user && ['admin', 'doctor', 'reception'].includes(user.role)
  );
  const isAdmin = user?.role === 'admin' || user?.is_staff;
  const canAdmit = isAdmin || user?.role === 'doctor' || user?.role === 'reception';

  // Data states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const actionRef = useRef(false);

  const [summary, setSummary] = useState({
    total_beds: 0,
    available_beds: 0,
    occupied_beds: 0,
    cleaning_beds: 0,
    maintenance_beds: 0,
    occupancy_rate: 0,
  });
  const [wards, setWards] = useState([]);
  const [activeAdmissions, setActiveAdmissions] = useState([]);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const viewTab = location.pathname === '/beds/inpatients' ? 'admissions' : 'grid'; // 'grid' | 'admissions'

  // Filter states
  const [selectedType, setSelectedType] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showAddWardModal, setShowAddWardModal] = useState(false);
  const [showAddBedModal, setShowAddBedModal] = useState(false);
  const [selectedBedForAction, setSelectedBedForAction] = useState(null);
  const [bedDeleteTarget, setBedDeleteTarget] = useState(null);

  // Discharge: { admissionId, bedNumber, patientName, wardName } while the summary is being written
  const [dischargeTarget, setDischargeTarget] = useState(null);
  const [dischargeNotes, setDischargeNotes] = useState('');
  const [discharging, setDischarging] = useState(false);

  // Cross-Module Modals (Admit, Blood Request, Journey)
  const [showAdmitModal, setShowAdmitModal] = useState(false);
  const [opdWaitingTokens, setOpdWaitingTokens] = useState([]);
  const [registeredPatients, setRegisteredPatients] = useState([]);
  const [availableDoctors, setAvailableDoctors] = useState([]);
  const [admitForm, setAdmitForm] = useState({
    patient_source: 'opd', // 'opd' | 'registered'
    token_id: '',
    patient_id: '',
    ward_type: 'general',
    diagnosis: '',
    attending_doctor_id: '',
  });

  const [showBloodModal, setShowBloodModal] = useState(false);
  const [bloodForm, setBloodForm] = useState({
    patient_id: '',
    patient_name: '',
    blood_group: 'O+',
    hospital_ward: '',
    units_required: 1,
    priority: 'urgent',
    purpose: 'surgery',
    notes: '',
  });

  const [journeyModalOpen, setJourneyModalOpen] = useState(false);
  const [journeyPatientId, setJourneyPatientId] = useState(null);

  // Form states: New Ward
  const [wardForm, setWardForm] = useState({
    name: '',
    ward_type: 'general',
    floor_number: 1,
    total_beds: 10,
  });

  // Form states: New Bed
  const [bedForm, setBedForm] = useState({
    ward: '',
    bed_number: '',
    status: 'available',
    has_oxygen: false,
    has_ventilator: false,
    has_monitor: false,
    // Batch generation helper
    is_batch: false,
    batch_prefix: 'B-',
    batch_start: 101,
    batch_count: 5,
  });

  // Fetch live overview & active admissions
  const fetchOverview = useCallback(async () => {
    try {
      const [overviewData, admissionsData] = await Promise.all([
        bedService.getOverview(),
        bedService.getActiveAdmissions().catch(() => []),
      ]);
      setError(null);
      setSummary(overviewData.summary || {});
      setWards(overviewData.wards || []);
      setActiveAdmissions(admissionsData || []);
    } catch (err) {
      console.error('Failed to fetch bed overview:', err);
      setError('Could not load the ward beds. Check the connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedBedStaff) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchOverview();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedBedStaff, fetchOverview]);

  // Live sync every 5 seconds while auto-refresh is on and the tab is visible
  usePolling(fetchOverview, 5000, isAuthorizedBedStaff && autoRefresh);

  // Defensive Guard: Only Admin, Doctor, and Receptionist can manage beds
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthorizedBedStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  // Handle Quick Status Change
  const handleStatusChange = async (bedId, newStatus, bedNumber) => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      await bedService.updateBedStatus(bedId, newStatus);
      showToast(`Bed ${bedNumber} is now ${statusOf(newStatus).label.toLowerCase()}.`, 'success');
      // Refresh overview silently
      fetchOverview(true);
      setSelectedBedForAction(null);
    } catch (err) {
      console.error('Failed to update bed status:', err);
      showToast(apiErrorMessage(err, 'Could not change the bed status.'), 'error');
    } finally {
      actionRef.current = false;
    }
  };

  // Handle Delete Bed
  const handleDeleteBed = async (bedId, bedNumber) => {
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      await bedService.deleteBed(bedId);
      showToast(`Bed ${bedNumber} removed.`, 'success');
      fetchOverview(true);
      setSelectedBedForAction(null);
    } catch (err) {
      console.error('Failed to delete bed:', err);
      showToast(apiErrorMessage(err, 'Could not delete the bed.'), 'error');
    } finally {
      actionRef.current = false;
    }
  };

  // Handle Discharge Inpatient (Bed becomes Available again)
  const requestDischarge = (adm) => {
    setSelectedBedForAction(null);
    setDischargeNotes('');
    setDischargeTarget({
      admissionId: adm.id,
      bedNumber: adm.bed_number,
      patientName: adm.patient_name || 'the patient',
      wardName: adm.ward_name || '',
    });
  };

  const closeDischarge = () => {
    if (discharging) return;
    setDischargeTarget(null);
  };

  const confirmDischarge = async () => {
    if (!dischargeTarget || actionRef.current) return;
    if (!dischargeNotes.trim()) {
      showToast('Write a short discharge summary first.', 'error');
      return;
    }
    actionRef.current = true;
    try {
      setDischarging(true);
      await bedService.dischargePatient(dischargeTarget.admissionId, dischargeNotes.trim());
      showToast(`${dischargeTarget.patientName} is discharged.`, 'success');
      setDischargeTarget(null);
      fetchOverview(true);
    } catch (err) {
      console.error('Failed to discharge patient:', err);
      showToast(apiErrorMessage(err, 'Could not discharge the patient.'), 'error');
    } finally {
      setDischarging(false);
      actionRef.current = false;
    }
  };

  // ─── CROSS-MODULE 1: ADMIT PATIENT FROM OPD / REGISTERED ───
  const openAdmitModal = async () => {
    try {
      const [tokenData, patData, docData] = await Promise.all([
        opdService.getTokens({ status: 'waiting' }).catch(() => []),
        hospitalService.getPatients().catch(() => []),
        hospitalService.getDoctors({ available: true }).catch(() => []),
      ]);
      setOpdWaitingTokens(tokenData || []);
      setRegisteredPatients(patData || []);
      setAvailableDoctors(docData || []);

      const defaultToken = tokenData?.[0];
      const defaultPat = patData?.[0];

      setAdmitForm({
        patient_source: tokenData?.length > 0 ? 'opd' : 'registered',
        token_id: defaultToken?.id || '',
        patient_id: defaultToken?.patient || defaultPat?.id || '',
        ward_type: 'general',
        diagnosis: defaultToken?.symptoms || '',
        attending_doctor_id: defaultToken?.doctor || docData?.[0]?.id || '',
      });
      setShowAdmitModal(true);
    } catch (err) {
      console.error('Failed to open admit modal', err);
      showToast('Could not load the OPD queue. Try again.', 'error');
    }
  };

  const handleAutoAdmitSubmit = async (e) => {
    e.preventDefault();
    if (actionRef.current) return;
    actionRef.current = true;
    try {
      const payload = {
        patient_id: Number(admitForm.patient_id),
        token_id: admitForm.patient_source === 'opd' && admitForm.token_id ? Number(admitForm.token_id) : null,
        ward_type: admitForm.ward_type,
        diagnosis: admitForm.diagnosis,
        attending_doctor_id: admitForm.attending_doctor_id ? Number(admitForm.attending_doctor_id) : null,
      };

      const res = await bedService.autoAdmitPatient(payload);
      showToast(res.message || 'Patient admitted.', 'success');
      setShowAdmitModal(false);
      fetchOverview(true);
    } catch (err) {
      console.error('Admit failed', err);
      showToast(apiErrorMessage(err, 'Could not admit the patient.'), 'error');
    } finally {
      actionRef.current = false;
    }
  };

  // ─── CROSS-MODULE 2: BLOOD REQUEST FOR INPATIENT ───
  // The group stays empty when the patient's group is not on record, so it is
  // chosen rather than assumed.
  const openBloodModalForInpatient = (patientId, patientName, bloodGroup, wardLocation) => {
    setBloodForm({
      patient_id: patientId || '',
      patient_name: patientName || '',
      blood_group: BLOOD_GROUPS.includes(bloodGroup) ? bloodGroup : '',
      hospital_ward: wardLocation || '',
      units_required: 1,
      priority: 'urgent',
      purpose: 'surgery',
      notes: `Requested for inpatient in ${wardLocation}`,
    });
    setShowBloodModal(true);
  };

  const handleBloodSubmit = async (e) => {
    e.preventDefault();
    if (!bloodForm.blood_group) {
      showToast('Choose the blood group.', 'error');
      return;
    }
    try {
      await bloodBankService.createRequest(bloodForm);
      showToast(`Blood request for ${bloodForm.units_required} ${bloodForm.units_required === 1 ? 'unit' : 'units'} of ${bloodForm.blood_group} sent.`, 'success');
      setShowBloodModal(false);
    } catch (err) {
      console.error('Failed to submit blood request', err);
      showToast(apiErrorMessage(err, 'Could not send the blood request.'), 'error');
    }
  };

  // ─── CROSS-MODULE 3: VIEW COMPLETE PATIENT JOURNEY ───
  const openJourneyForPatient = (patientId) => {
    if (!patientId) {
      showToast('This record has no patient linked to it.', 'error');
      return;
    }
    setJourneyPatientId(patientId);
    setJourneyModalOpen(true);
  };

  // Handle Create Ward
  const handleCreateWard = async (e) => {
    e.preventDefault();
    try {
      await bedService.createWard({
        name: wardForm.name,
        ward_type: wardForm.ward_type,
        floor_number: Number(wardForm.floor_number),
        total_beds: Number(wardForm.total_beds),
        is_active: true,
      });
      showToast(`Ward "${wardForm.name.trim()}" added.`, 'success');
      setShowAddWardModal(false);
      setWardForm({ name: '', ward_type: 'general', floor_number: 1, total_beds: 10 });
      fetchOverview(true);
    } catch (err) {
      console.error('Failed to create ward:', err);
      showToast(apiErrorMessage(err, 'Could not add the ward.'), 'error');
    }
  };

  // Handle Create Bed(s)
  const handleCreateBed = async (e) => {
    e.preventDefault();
    if (!bedForm.ward) {
      showToast('Choose the ward first.', 'error');
      return;
    }

    try {
      if (bedForm.is_batch) {
        // Generate batch list
        const bedsList = [];
        const start = parseInt(bedForm.batch_start, 10) || 101;
        const count = parseInt(bedForm.batch_count, 10) || 5;
        const prefix = bedForm.batch_prefix || 'B-';

        for (let i = 0; i < count; i++) {
          bedsList.push({
            ward: bedForm.ward,
            bed_number: `${prefix}${start + i}`,
            status: bedForm.status,
            has_oxygen: bedForm.has_oxygen,
            has_ventilator: bedForm.has_ventilator,
            has_monitor: bedForm.has_monitor,
          });
        }
        await bedService.createBed(bedsList);
        showToast(`${count} beds added to the ward.`, 'success');
      } else {
        await bedService.createBed({
          ward: bedForm.ward,
          bed_number: bedForm.bed_number,
          status: bedForm.status,
          has_oxygen: bedForm.has_oxygen,
          has_ventilator: bedForm.has_ventilator,
          has_monitor: bedForm.has_monitor,
        });
        showToast(`Bed ${bedForm.bed_number} added.`, 'success');
      }

      setShowAddBedModal(false);
      setBedForm({
        ward: '',
        bed_number: '',
        status: 'available',
        has_oxygen: false,
        has_ventilator: false,
        has_monitor: false,
        is_batch: false,
        batch_prefix: 'B-',
        batch_start: 101,
        batch_count: 5,
      });
      fetchOverview(true);
    } catch (err) {
      console.error('Failed to create bed:', err);
      showToast(apiErrorMessage(err, 'Could not add the bed.'), 'error');
    }
  };

  // Filtered Wards & Beds
  const filteredWards = wards
    .filter((ward) => {
      if (selectedType !== 'all' && ward.ward_type !== selectedType) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const wardMatches = ward.name.toLowerCase().includes(q);
        const bedMatches = ward.beds?.some((b) => b.bed_number.toLowerCase().includes(q));
        return wardMatches || bedMatches;
      }
      return true;
    })
    .map((ward) => {
      let beds = ward.beds || [];
      if (selectedStatus !== 'all') {
        beds = beds.filter((b) => b.status === selectedStatus);
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        beds = beds.filter((b) => b.bed_number.toLowerCase().includes(q) || ward.name.toLowerCase().includes(q));
      }
      return { ...ward, filteredBeds: beds };
    });

  const bed = selectedBedForAction;
  const hasFilters = selectedType !== 'all' || selectedStatus !== 'all' || searchQuery.trim() !== '';

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Ward beds</h1>
          <p className="page-desc">
            Which beds are free and who is in each one. Admit a patient here, and discharge them when they leave.
          </p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={() => { setRefreshing(true); fetchOverview(); }} disabled={refreshing} className="btn btn-quiet">
            <RotateCw size={16} strokeWidth={1.5} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            aria-pressed={autoRefresh}
            className={`btn btn-quiet ${autoRefresh ? 'text-cobalt' : ''}`}
          >
            {autoRefresh ? 'Auto-refresh on' : 'Auto-refresh off'}
          </button>
          {canAdmit && (
            <button type="button" onClick={openAdmitModal} className="btn btn-primary">
              Admit a patient
            </button>
          )}
          {isAdmin && (
            <>
              <button type="button" onClick={() => setShowAddWardModal(true)} className="btn btn-secondary">
                Add ward
              </button>
              <button type="button" onClick={() => setShowAddBedModal(true)} className="btn btn-secondary">
                Add bed
              </button>
            </>
          )}
        </div>
      </div>

      {/* Summary Counters */}
      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Beds</p>
          <p className="stat-value">{summary.total_beds}</p>
          <p className="stat-hint">
            in {wards.length} {wards.length === 1 ? 'ward' : 'wards'}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Free</p>
          <p className="stat-value text-success">{summary.available_beds}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Occupied</p>
          <p className="stat-value">{summary.occupied_beds}</p>
          {summary.cleaning_beds > 0 && (
            <p className="stat-hint">
              {summary.cleaning_beds} {summary.cleaning_beds === 1 ? 'is' : 'are'} being cleaned
            </p>
          )}
        </div>
        <div className="stat">
          <p className="stat-label">Occupancy</p>
          <p className="stat-value">{summary.occupancy_rate}%</p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-raised">
            <div
              className="h-full rounded-full bg-cobalt"
              style={{ width: `${Math.min(summary.occupancy_rate, 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main View Selector Tabs */}
      <div role="tablist" aria-label="Ward views" className="tabs">
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === 'grid'}
          onClick={() => navigate('/beds')}
          className={`tab ${viewTab === 'grid' ? 'tab-active' : ''}`}
        >
          Beds
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === 'admissions'}
          onClick={() => navigate('/beds/inpatients')}
          className={`tab ${viewTab === 'admissions' ? 'tab-active' : ''}`}
        >
          Inpatients
          <span className="font-mono text-muted">{activeAdmissions.length}</span>
        </button>
      </div>

      {viewTab === 'admissions' ? (
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Inpatients</h2>
            <span className="text-xs text-faint">Discharging a patient releases the bed</span>
          </div>

          {loading ? (
            <PageLoader label="Loading inpatients" />
          ) : activeAdmissions.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">No one is admitted</h3>
              <p className="mt-1 text-[13px]">A patient appears here once they are admitted to a ward.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Bed</th>
                    <th scope="col" className="th">Patient</th>
                    <th scope="col" className="th">Ward</th>
                    <th scope="col" className="th">Doctor</th>
                    <th scope="col" className="th">Reason</th>
                    <th scope="col" className="th">Admitted</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeAdmissions.map((adm) => {
                    const patientId = adm.patient_id || adm.patient;
                    return (
                      <tr key={adm.id} className="transition-colors hover:bg-raised/60">
                        <td className="td">
                          <span className="token-code text-base text-ink">{adm.bed_number}</span>
                        </td>
                        <td className="td">
                          <p className="font-medium text-ink">{adm.patient_name}</p>
                          <p className="mt-0.5 text-xs text-muted">
                            {[adm.patient_code, adm.patient_blood_group].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        <td className="td">
                          <p className="text-ink">{adm.ward_name}</p>
                          <p className="mt-0.5 text-xs text-muted">{WARD_TYPE_LABELS[adm.ward_type] || adm.ward_type}</p>
                        </td>
                        <td className="td">{adm.attending_doctor_name || <span className="text-muted">Not assigned</span>}</td>
                        <td className="td max-w-[260px] truncate text-muted">{adm.diagnosis || 'Not recorded'}</td>
                        <td className="td whitespace-nowrap">{formatDateTime(adm.admission_date)}</td>
                        <td className="td text-right">
                          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                            {patientId && (
                              <button type="button" onClick={() => openJourneyForPatient(patientId)} className={TEXT_LINK}>
                                Care journey
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate(`/billing/new?patient=${patientId}`)}
                              className={TEXT_LINK}
                            >
                              Invoice
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openBloodModalForInpatient(
                                  patientId,
                                  adm.patient_name,
                                  adm.patient_blood_group,
                                  `${adm.ward_name}, bed ${adm.bed_number}`
                                )
                              }
                              className={TEXT_LINK}
                            >
                              Blood request
                            </button>
                            <button type="button" onClick={() => requestDischarge(adm)} className="btn btn-danger-quiet btn-sm">
                              Discharge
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
      ) : (
        /* ── Ward boards ── */
        <>
          {/* Filters */}
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">Ward</span>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Ward type">
                {TYPE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={selectedType === f.id}
                    onClick={() => setSelectedType(f.id)}
                    className={`seg h-8 px-2.5 ${selectedType === f.id ? 'seg-active' : ''}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">Bed</span>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Bed status">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={selectedStatus === f.id}
                    onClick={() => setSelectedStatus(f.id)}
                    className={`seg h-8 px-2.5 ${selectedStatus === f.id ? 'seg-active' : ''}`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search
                  size={16}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"
                />
                <input
                  type="search"
                  aria-label="Search wards and beds"
                  placeholder="Ward or bed"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="input h-8 w-44 pl-9 text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
                />
              </div>
            </div>
          </div>

          <p className="text-[13px] text-muted">
            {EQUIPMENT.map(([, short, long]) => (
              <span key={short} className="mr-4">
                <span className="font-mono text-ink">{short}</span> {long}
              </span>
            ))}
            {isAdmin && 'Select a bed to change its status.'}
          </p>

          {loading ? (
            <PageLoader label="Loading ward beds" />
          ) : error ? (
            <div className="alert alert-danger">
              <p>
                {error}{' '}
                <button type="button" onClick={() => { setLoading(true); setError(null); fetchOverview(); }} className="cursor-pointer font-medium text-cobalt hover:underline">
                  Try again
                </button>
              </p>
            </div>
          ) : wards.length === 0 ? (
            <div className="card empty-state">
              <h3 className="text-base font-semibold text-ink">No wards yet</h3>
              <p className="mt-1 text-[13px]">Add a ward, then its beds, to start tracking occupancy.</p>
              {isAdmin && (
                <button type="button" onClick={() => setShowAddWardModal(true)} className="btn btn-primary mt-4">
                  Add a ward
                </button>
              )}
            </div>
          ) : filteredWards.length === 0 ? (
            <div className="card empty-state">
              <h3 className="text-base font-semibold text-ink">No beds match</h3>
              <p className="mt-1 text-[13px]">
                No ward or bed matches these filters.{' '}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType('all');
                      setSelectedStatus('all');
                      setSearchQuery('');
                    }}
                    className="cursor-pointer font-medium text-cobalt hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {filteredWards.map((ward) => {
                const beds = ward.filteredBeds || [];
                const counts = [
                  `${ward.available_beds_count} free`,
                  `${ward.occupied_beds_count} occupied`,
                  ...(ward.cleaning_beds_count ? [`${ward.cleaning_beds_count} cleaning`] : []),
                ];
                return (
                  <section key={ward.id} className="card overflow-hidden">
                    <div className="card-header">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h2 className="text-sm font-semibold text-ink">{ward.name}</h2>
                        <span className="badge badge-neutral">{WARD_TYPE_LABELS[ward.ward_type] || ward.ward_type}</span>
                        <span className="text-xs text-faint">
                          Floor {ward.floor_number} · {ward.total_beds_count ?? ward.total_beds} beds
                        </span>
                      </div>
                      <span className="text-[13px] text-muted">{counts.join(' · ')}</span>
                    </div>

                    <div className="p-5">
                      {beds.length === 0 ? (
                        <div className="empty-state py-6">
                          <p className="text-[13px]">
                            {ward.beds?.length === 0
                              ? 'This ward has no beds yet.'
                              : 'No beds in this ward match the filters.'}
                          </p>
                        </div>
                      ) : (
                        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                          {beds.map((b) => {
                            const st = statusOf(b.status);
                            const Tile = isAdmin ? 'button' : 'div';
                            return (
                              <li key={b.id}>
                                <Tile
                                  {...(isAdmin
                                    ? {
                                        type: 'button',
                                        onClick: () => setSelectedBedForAction(b),
                                        'aria-label': `Bed ${b.bed_number}, ${st.label.toLowerCase()}. Change status`,
                                      }
                                    : {})}
                                  className={`flex w-full flex-col gap-2 rounded-lg border-l-4 bg-card p-3 text-left shadow-[inset_0_0_0_1px_var(--color-hairline)] ${st.bar} ${
                                    isAdmin ? 'cursor-pointer transition-colors hover:bg-raised' : ''
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="token-code text-base leading-6 text-ink">{b.bed_number}</span>
                                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                                  </div>
                                  <p
                                    className={`min-h-[18px] truncate text-[13px] leading-[18px] ${
                                      b.status === 'occupied' ? 'text-ink' : 'text-muted'
                                    }`}
                                  >
                                    {b.status === 'occupied' ? b.current_patient_name || 'Patient admitted' : st.label}
                                  </p>
                                  <div className="flex flex-wrap gap-1">
                                    {EQUIPMENT.filter(([key]) => b[key]).map(([, short, long]) => (
                                      <span key={short} title={long} className="rounded bg-raised px-1.5 font-mono text-xs leading-5 text-muted">
                                        {short}
                                      </span>
                                    ))}
                                  </div>
                                </Tile>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setBedForm((prev) => ({ ...prev, ward: ward.id }));
                            setShowAddBedModal(true);
                          }}
                          className="btn btn-quiet btn-sm mt-4"
                        >
                          Add a bed to {ward.name}
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Modal: Add Ward ── */}
      <Modal
        open={showAddWardModal}
        onClose={() => setShowAddWardModal(false)}
        title="Add a ward"
        footer={
          <>
            <button type="button" onClick={() => setShowAddWardModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="ward-form" className="btn btn-primary">
              Add ward
            </button>
          </>
        }
      >
        <form id="ward-form" onSubmit={handleCreateWard} className="space-y-4">
          <div>
            <label htmlFor="ward-name" className="label">
              Name
            </label>
            <input
              id="ward-name"
              type="text"
              required
              placeholder="General Ward A"
              value={wardForm.name}
              onChange={(e) => setWardForm({ ...wardForm, name: e.target.value })}
              className="input"
            />
          </div>

          <div>
            <label htmlFor="ward-type" className="label">
              Type
            </label>
            <select
              id="ward-type"
              value={wardForm.ward_type}
              onChange={(e) => setWardForm({ ...wardForm, ward_type: e.target.value })}
              className="input"
            >
              {Object.entries(WARD_TYPE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ward-floor" className="label">
                Floor
              </label>
              <input
                id="ward-floor"
                type="number"
                min="0"
                value={wardForm.floor_number}
                onChange={(e) => setWardForm({ ...wardForm, floor_number: e.target.value })}
                className="input font-mono"
              />
            </div>
            <div>
              <label htmlFor="ward-beds" className="label">
                Beds
              </label>
              <input
                id="ward-beds"
                type="number"
                min="1"
                value={wardForm.total_beds}
                onChange={(e) => setWardForm({ ...wardForm, total_beds: e.target.value })}
                className="input font-mono"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Add Bed ── */}
      <Modal
        open={showAddBedModal}
        onClose={() => setShowAddBedModal(false)}
        title={bedForm.is_batch ? 'Add several beds' : 'Add a bed'}
        footer={
          <>
            <button type="button" onClick={() => setShowAddBedModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="bed-form" className="btn btn-primary">
              {bedForm.is_batch ? 'Add beds' : 'Add bed'}
            </button>
          </>
        }
      >
        <form id="bed-form" onSubmit={handleCreateBed} className="space-y-4">
          <div>
            <label htmlFor="bed-ward" className="label">
              Ward
            </label>
            <select
              id="bed-ward"
              required
              value={bedForm.ward}
              onChange={(e) => setBedForm({ ...bedForm, ward: e.target.value })}
              className="input"
            >
              <option value="">Choose a ward</option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {WARD_TYPE_LABELS[w.ward_type] || w.ward_type} · floor {w.floor_number}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="label">Number of beds</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Number of beds">
              {[
                { id: false, label: 'One bed' },
                { id: true, label: 'Several, numbered in a row' },
              ].map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  aria-pressed={bedForm.is_batch === opt.id}
                  onClick={() => setBedForm({ ...bedForm, is_batch: opt.id })}
                  className={`seg ${bedForm.is_batch === opt.id ? 'seg-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {bedForm.is_batch ? (
            <div className="raised-box grid grid-cols-3 gap-2 p-3">
              <div>
                <label htmlFor="bed-prefix" className="label mb-1">
                  Prefix
                </label>
                <input
                  id="bed-prefix"
                  type="text"
                  placeholder="G-"
                  value={bedForm.batch_prefix}
                  onChange={(e) => setBedForm({ ...bedForm, batch_prefix: e.target.value })}
                  className="input px-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="bed-start" className="label mb-1">
                  Starts at
                </label>
                <input
                  id="bed-start"
                  type="number"
                  value={bedForm.batch_start}
                  onChange={(e) => setBedForm({ ...bedForm, batch_start: e.target.value })}
                  className="input px-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="bed-count" className="label mb-1">
                  Count
                </label>
                <input
                  id="bed-count"
                  type="number"
                  min="1"
                  max="30"
                  value={bedForm.batch_count}
                  onChange={(e) => setBedForm({ ...bedForm, batch_count: e.target.value })}
                  className="input px-2 font-mono"
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="bed-number" className="label">
                Bed number
              </label>
              <input
                id="bed-number"
                type="text"
                required={!bedForm.is_batch}
                placeholder="G-101"
                value={bedForm.bed_number}
                onChange={(e) => setBedForm({ ...bedForm, bed_number: e.target.value })}
                className="input font-mono"
              />
            </div>
          )}

          <div>
            <label htmlFor="bed-status" className="label">
              Status
            </label>
            <select
              id="bed-status"
              value={bedForm.status}
              onChange={(e) => setBedForm({ ...bedForm, status: e.target.value })}
              className="input"
            >
              {Object.entries(STATUS).map(([id, s]) => (
                <option key={id} value={id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="label">Equipment</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Equipment">
              {EQUIPMENT.map(([key, , long]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={bedForm[key]}
                  onClick={() => setBedForm({ ...bedForm, [key]: !bedForm[key] })}
                  className={`seg ${bedForm[key] ? 'seg-active' : ''}`}
                >
                  {long}
                </button>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* ── Modal: Bed status and actions ── */}
      <Modal
        open={Boolean(bed)}
        onClose={() => setSelectedBedForAction(null)}
        title={`Bed ${bed?.bed_number || ''}`}
        subtitle={bed?.ward_name || ''}
        footer={
          <>
            <button type="button" onClick={() => setBedDeleteTarget(bed)} className="btn btn-danger-quiet btn-sm mr-auto">
              Delete bed
            </button>
            <button type="button" onClick={() => setSelectedBedForAction(null)} className="btn btn-secondary">
              Close
            </button>
          </>
        }
      >
        {bed && (
          <div className="space-y-4">
            <div role="radiogroup" aria-label="Bed status" className="overflow-hidden rounded-lg ring-1 ring-hairline">
              {Object.entries(STATUS).map(([id, s]) => {
                const current = bed.status === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={current}
                    onClick={() => handleStatusChange(bed.id, id, bed.bed_number)}
                    className={`flex w-full cursor-pointer items-center justify-between border-b border-hairline px-3 py-2.5 text-left text-sm last:border-b-0 ${
                      current ? 'bg-cobalt-tint text-cobalt' : 'bg-card text-ink hover:bg-raised'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={`h-2.5 w-2.5 rounded-full ${s.dot}`} />
                      {s.label}
                    </span>
                    {current && <Check size={16} strokeWidth={1.5} />}
                  </button>
                );
              })}
            </div>

            <dl className="space-y-1.5 text-[13px]">
              {EQUIPMENT.map(([key, , long]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <dt className="text-muted">{long.charAt(0).toUpperCase() + long.slice(1)}</dt>
                  <dd className="text-ink">{bed[key] ? 'Yes' : 'No'}</dd>
                </div>
              ))}
            </dl>

            {bed.status === 'occupied' && (
              <div className="space-y-3 border-t border-hairline pt-4">
                <p className="text-[13px] text-ink">
                  <span className="text-muted">Patient</span> {bed.current_patient_name || 'Not recorded'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const b = bed;
                      setSelectedBedForAction(null);
                      openBloodModalForInpatient(
                        b.current_patient_id,
                        b.current_patient_name,
                        b.current_patient_blood_group,
                        `${b.ward_name}, bed ${b.bed_number}`
                      );
                    }}
                    className="btn btn-secondary btn-sm"
                  >
                    Blood request
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const b = bed;
                      setSelectedBedForAction(null);
                      if (b.current_patient_id) openJourneyForPatient(b.current_patient_id);
                      else showToast('This bed has no patient record linked to it.', 'error');
                    }}
                    className="btn btn-secondary btn-sm"
                  >
                    Care journey
                  </button>
                  {bed.current_admission_id && (
                    <button
                      type="button"
                      onClick={() =>
                        requestDischarge({
                          id: bed.current_admission_id,
                          bed_number: bed.bed_number,
                          patient_name: bed.current_patient_name,
                          ward_name: bed.ward_name,
                        })
                      }
                      className="btn btn-danger-quiet btn-sm"
                    >
                      Discharge
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Modal: Discharge ── */}
      <Modal
        open={Boolean(dischargeTarget)}
        onClose={closeDischarge}
        title={`Discharge ${dischargeTarget?.patientName || ''}`}
        subtitle={dischargeTarget ? [dischargeTarget.wardName, `bed ${dischargeTarget.bedNumber}`].filter(Boolean).join(', ') : ''}
        footer={
          <>
            <button type="button" onClick={closeDischarge} disabled={discharging} className="btn btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={confirmDischarge} disabled={discharging} className="btn btn-danger">
              {discharging ? 'Discharging…' : 'Discharge'}
            </button>
          </>
        }
      >
        <div>
          <label htmlFor="discharge-notes" className="label">
            Discharge summary
          </label>
          <textarea
            id="discharge-notes"
            rows={4}
            autoFocus
            value={dischargeNotes}
            onChange={(e) => setDischargeNotes(e.target.value)}
            placeholder="How the patient is at discharge, and the advice they go home with."
            className="input resize-none"
          />
        </div>
      </Modal>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Cross-Module Modal: Admit Patient to Ward */}
      {/* ───────────────────────────────────────────────────────────── */}
      <Modal
        open={showAdmitModal}
        onClose={() => setShowAdmitModal(false)}
        title="Admit to a ward"
        subtitle="The first free bed of the chosen ward type is assigned."
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setShowAdmitModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="admit-form" className="btn btn-primary">
              Admit
            </button>
          </>
        }
      >
        <form id="admit-form" onSubmit={handleAutoAdmitSubmit} className="space-y-4">
          <div>
            <p className="label">Choose the patient from</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Choose the patient from">
              {[
                { id: 'opd', label: `OPD queue (${opdWaitingTokens.length})` },
                { id: 'registered', label: `Registered patients (${registeredPatients.length})` },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={admitForm.patient_source === opt.id}
                  onClick={() => {
                    if (opt.id === 'opd') {
                      const t = opdWaitingTokens?.[0];
                      setAdmitForm({
                        ...admitForm,
                        patient_source: 'opd',
                        token_id: t?.id || '',
                        patient_id: t?.patient || '',
                        diagnosis: t?.symptoms || admitForm.diagnosis,
                      });
                    } else {
                      const p = registeredPatients?.[0];
                      setAdmitForm({
                        ...admitForm,
                        patient_source: 'registered',
                        token_id: '',
                        patient_id: p?.id || '',
                      });
                    }
                  }}
                  className={`seg ${admitForm.patient_source === opt.id ? 'seg-active' : ''}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {admitForm.patient_source === 'opd' ? (
            opdWaitingTokens.length === 0 ? (
              <p className="alert alert-warning">No one is waiting in the OPD queue today. Choose a registered patient instead.</p>
            ) : (
              <div>
                <label htmlFor="admit-token" className="label">
                  OPD token
                </label>
                <select
                  id="admit-token"
                  required
                  value={admitForm.token_id}
                  onChange={(e) => {
                    const selTok = opdWaitingTokens.find((t) => t.id === Number(e.target.value));
                    setAdmitForm({
                      ...admitForm,
                      token_id: e.target.value,
                      patient_id: selTok?.patient || '',
                      diagnosis: selTok?.symptoms || admitForm.diagnosis,
                    });
                  }}
                  className="input"
                >
                  {opdWaitingTokens.map((tok) => (
                    <option key={tok.id} value={tok.id}>
                      {tok.token_code} · {tok.patient_name || 'Patient'} · {humanize(tok.priority)}
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            <div>
              <label htmlFor="admit-patient" className="label">
                Patient
              </label>
              <select
                id="admit-patient"
                required
                value={admitForm.patient_id}
                onChange={(e) => setAdmitForm({ ...admitForm, patient_id: e.target.value })}
                className="input"
              >
                <option value="">Choose a patient</option>
                {registeredPatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.user?.first_name} {p.user?.last_name || ''} · {p.patient_id}
                    {p.blood_group ? ` · ${p.blood_group}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="admit-ward-type" className="label">
              Ward type
            </label>
            <select
              id="admit-ward-type"
              value={admitForm.ward_type}
              onChange={(e) => setAdmitForm({ ...admitForm, ward_type: e.target.value })}
              className="input"
            >
              <option value="general">General ward</option>
              <option value="icu">Intensive care (ICU)</option>
              <option value="private">Private room</option>
              <option value="emergency">Emergency ward</option>
            </select>
          </div>

          <div>
            <label htmlFor="admit-doctor" className="label">
              Attending doctor
            </label>
            <select
              id="admit-doctor"
              value={admitForm.attending_doctor_id}
              onChange={(e) => setAdmitForm({ ...admitForm, attending_doctor_id: e.target.value })}
              className="input"
            >
              <option value="">Assign later</option>
              {availableDoctors.map((doc) => {
                // Most doctor names on record already start with "Dr."
                const name = doc.doctor_name || doc.name || doc.user?.username || '';
                return (
                  <option key={doc.id} value={doc.id}>
                    {/^dr\.?\s/i.test(name) ? '' : 'Dr. '}
                    {name}
                    {doc.department_name ? ` · ${doc.department_name}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label htmlFor="admit-reason" className="label">
              Reason for admission
            </label>
            <textarea
              id="admit-reason"
              rows={3}
              value={admitForm.diagnosis}
              onChange={(e) => setAdmitForm({ ...admitForm, diagnosis: e.target.value })}
              placeholder="What the patient is being kept in for"
              className="input resize-none"
            />
          </div>
        </form>
      </Modal>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Cross-Module Modal: Quick Blood Request for Inpatient */}
      {/* ───────────────────────────────────────────────────────────── */}
      <Modal
        open={showBloodModal}
        onClose={() => setShowBloodModal(false)}
        title="Request blood"
        subtitle={bloodForm.patient_name ? `For ${bloodForm.patient_name}` : null}
        footer={
          <>
            <button type="button" onClick={() => setShowBloodModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="blood-form" className="btn btn-primary">
              Send request
            </button>
          </>
        }
      >
        <form id="blood-form" onSubmit={handleBloodSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="blood-group" className="label">
                Blood group
              </label>
              <select
                id="blood-group"
                required
                value={bloodForm.blood_group}
                onChange={(e) => setBloodForm({ ...bloodForm, blood_group: e.target.value })}
                className="input font-mono font-medium"
              >
                <option value="">Choose</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="blood-units" className="label">
                Units
              </label>
              <input
                id="blood-units"
                type="number"
                min="1"
                max="10"
                required
                value={bloodForm.units_required}
                onChange={(e) => setBloodForm({ ...bloodForm, units_required: Number(e.target.value) })}
                className="input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="blood-urgency" className="label">
                Urgency
              </label>
              <select
                id="blood-urgency"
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

            <div>
              <label htmlFor="blood-place" className="label">
                Ward or bed
              </label>
              <input
                id="blood-place"
                type="text"
                value={bloodForm.hospital_ward}
                onChange={(e) => setBloodForm({ ...bloodForm, hospital_ward: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="blood-purpose" className="label">
              Purpose
            </label>
            <select
              id="blood-purpose"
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
        </form>
      </Modal>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* Cross-Module Modal: Unified Patient Medical Journey */}
      {/* ───────────────────────────────────────────────────────────── */}
      <PatientJourneyModal
        isOpen={journeyModalOpen}
        onClose={() => setJourneyModalOpen(false)}
        patientId={journeyPatientId}
      />
      <ConfirmDialog
        open={Boolean(bedDeleteTarget)}
        title={`Delete bed ${bedDeleteTarget?.bed_number || ''}?`}
        message="Its status and equipment record are removed with it."
        confirmLabel="Delete bed"
        danger
        onCancel={() => setBedDeleteTarget(null)}
        onConfirm={() => {
          const target = bedDeleteTarget;
          setBedDeleteTarget(null);
          if (target) handleDeleteBed(target.id, target.bed_number);
        }}
      />
    </div>
  );
};

export default BedManagementDashboard;
