/**
 * src/pages/bloodbank/BloodRequestPage.jsx
 * ---------------------------------------
 * Blood requests. Any signed-in user can ask the blood bank for units and
 * follow the request; medical staff mark it fulfilled or rejected.
 * If the group is low in stock, the response lists donors who can give it.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Phone, Siren, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import bloodBankService from '../../services/bloodBankService';
import bedService from '../../services/bedService';
import hospitalService from '../../services/hospitalService';
import PatientJourneyModal from '../../components/common/PatientJourneyModal';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import PageLoader from '../../components/common/PageLoader';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import { humanize, toDateInput } from '../../utils/format';
import { BLOOD_GROUPS, PURPOSES, URGENCY } from '../../utils/blood';

const STATUS_BADGE = {
  pending: 'badge-warning',
  approved: 'badge-accent',
  fulfilled: 'badge-success',
  rejected: 'badge-danger',
  cancelled: 'badge-neutral',
};

const BloodRequestPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const isAuthUser = Boolean(isAuthenticated && user);
  const isMedicalStaff =
    user?.role === 'bloodbank_staff' ||
    user?.role === 'admin';
  const canViewBloodBank = isMedicalStaff;
  const canLoadInpatients = Boolean(
    user && (user.role === 'patient' || ['admin', 'reception'].includes(user.role))
  );
  const canPickPatientDirectory = Boolean(
    user && ['bloodbank_staff', 'reception', 'admin'].includes(user.role)
  );

  // Requests Data
  const [requests, setRequests] = useState([]);
  const [patientsDirectory, setPatientsDirectory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null);
  const [formError, setFormError] = useState(null);
  const actionRef = useRef(false);

  // Live Stock Cache
  const [liveStock, setLiveStock] = useState({});

  // Matching Donors from low-stock response
  const [matchingDonorsAlert, setMatchingDonorsAlert] = useState(null);

  // Cross-module state: Inpatients & Journey
  const [inpatients, setInpatients] = useState([]);
  const [selectedAdmissionId, setSelectedAdmissionId] = useState('');
  const [journeyModalOpen, setJourneyModalOpen] = useState(false);
  const [journeyPatientId, setJourneyPatientId] = useState(null);

  const blankForm = () => ({
    patient_id: null,
    patient_name: user?.role === 'patient' && user?.first_name ? `${user.first_name} ${user.last_name}` : '',
    hospital_ward: 'General Ward',
    blood_group: 'O+',
    units_required: 1,
    priority: 'normal', // 'normal' | 'urgent' | 'emergency'
    purpose: 'surgery',
    required_by_date: toDateInput(),
    notes: '',
  });

  // Form State
  const [formData, setFormData] = useState(blankForm);

  // Fetch Live Stock, Requests & Active Inpatients
  const loadData = useCallback(async () => {
    try {
      const [stockData, reqData, inpatientsData, patientsData] = await Promise.all([
        bloodBankService.getLiveStock(),
        bloodBankService.getRequests(),
        canLoadInpatients
          ? bedService.getActiveAdmissions().catch(() => ({ admissions: [] }))
          : Promise.resolve({ admissions: [] }),
        canPickPatientDirectory
          ? hospitalService.getPatients().catch(() => [])
          : Promise.resolve([]),
      ]);

      const stockMap = {};
      (stockData.stock || []).forEach((s) => {
        stockMap[s.blood_group] = s.units_available;
      });
      setLiveStock(stockMap);
      setRequests(reqData || []);
      setInpatients(inpatientsData?.admissions || (Array.isArray(inpatientsData) ? inpatientsData : []));
      setPatientsDirectory(Array.isArray(patientsData) ? patientsData : patientsData?.results || []);
    } catch (err) {
      console.error('Failed to load blood requests data', err);
      showToast('Could not load the blood requests. Try again.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canLoadInpatients, canPickPatientDirectory, showToast]);

  useEffect(() => {
    if (!isAuthUser) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData();
    });
    return () => {
      active = false;
    };
  }, [isAuthUser, loadData]);

  // Defensive Guard: Must be authenticated
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthUser) {
    return <Navigate to="/login" replace />;
  }

  // Handler for quick-selecting an active inpatient
  const handleSelectInpatient = (admissionId) => {
    setSelectedAdmissionId(admissionId);
    if (!admissionId) return;
    const adm = inpatients.find((a) => String(a.id) === String(admissionId));
    if (!adm) return;

    setFormData((prev) => ({
      ...prev,
      patient_id: adm.patient_id || adm.patient,
      patient_name: adm.patient_name || '',
      hospital_ward: `${adm.ward_name} (Bed ${adm.bed_number})`,
      blood_group: adm.patient_blood_group && BLOOD_GROUPS.includes(adm.patient_blood_group) ? adm.patient_blood_group : prev.blood_group,
    }));
  };

  // Live stock for the chosen group. Until it has loaded, no count is shown.
  const stockKnown = Object.keys(liveStock).length > 0;
  const currentGroupUnits = liveStock[formData.blood_group] ?? 0;
  const isSelectedGroupLow = stockKnown && (currentGroupUnits < 3 || currentGroupUnits < formData.units_required);

  // Handle Form Submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (actionRef.current) return;
    setFormError(null);
    setMatchingDonorsAlert(null);

    if (!formData.patient_name.trim()) {
      setFormError('Enter the patient name.');
      return;
    }

    actionRef.current = true;
    try {
      setSubmitting(true);
      const res = await bloodBankService.createRequest({
        patient_id: formData.patient_id || undefined,
        patient_name: formData.patient_name,
        hospital_ward: formData.hospital_ward,
        blood_group: formData.blood_group,
        units_required: parseInt(formData.units_required, 10),
        priority: formData.priority,
        purpose: formData.purpose,
        required_by_date: formData.required_by_date,
        notes: formData.notes,
      });

      showToast(res.message || 'Request sent.', 'success');

      // Check if response contains matching donors due to low stock
      if (res.stock_status?.is_stock_low && res.matching_donors?.length > 0) {
        setMatchingDonorsAlert({
          available_units: res.stock_status.units_available,
          units_required: res.stock_status.units_required,
          blood_group: res.stock_status.blood_group,
          donors: res.matching_donors,
        });
      }

      setFormData(blankForm());
      setSelectedAdmissionId('');
      await loadData();
    } catch (err) {
      console.error('Failed to create blood request:', err);
      setFormError(apiErrorMessage(err, 'Could not send the request.'));
    } finally {
      actionRef.current = false;
      setSubmitting(false);
    }
  };

  // Staff / Patient status update (Fulfill / Reject / Cancel)
  const handleUpdateStatus = async (requestId, newStatus, rejectionReason = '') => {
    if (actionRef.current) return;
    actionRef.current = true;
    setUpdatingId(requestId);
    try {
      const res = await bloodBankService.updateRequestStatus(requestId, newStatus, rejectionReason);
      showToast(res.message || `Request marked ${newStatus}.`, 'success');
      await loadData();
    } catch (err) {
      console.error('Failed to update request:', err);
      showToast(apiErrorMessage(err, 'Could not update the request.'), 'error');
    } finally {
      setUpdatingId(null);
      actionRef.current = false;
    }
  };

  const getPriorityBadge = (priority) => {
    if (priority === 'emergency') {
      return (
        <span className="badge badge-solid-danger">
          <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
          Emergency
        </span>
      );
    }
    if (priority === 'urgent') return <span className="badge badge-warning">Urgent</span>;
    return <span className="badge badge-neutral">Normal</span>;
  };

  const pending = requests.filter((r) => r.status === 'pending');
  const shortage = matchingDonorsAlert;
  const shortageUnits = shortage ? shortage.available_units : 0;

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Blood requests</h1>
          <p className="page-desc">Ask the blood bank for units, then follow each request until it is fulfilled.</p>
        </div>

        {canViewBloodBank && (
          <div className="page-actions">
            <Link to="/bloodbank/stock" className="btn btn-secondary">
              Blood stock
            </Link>
            <Link to="/bloodbank/donors" className="btn btn-secondary">
              Donors
            </Link>
          </div>
        )}
      </div>

      {/* Matching donors when the group requested is short */}
      {shortage && (
        <div role="alert" className="alert alert-danger flex-col gap-3">
          <div className="flex w-full items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <Siren size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
              <p>
                <span className="font-medium">
                  Only {shortageUnits} {shortageUnits === 1 ? 'unit' : 'units'} of {shortage.blood_group} in stock.
                </span>{' '}
                This request needs {shortage.units_required}. These donors can give {shortage.blood_group}:
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setMatchingDonorsAlert(null)}
              className="shrink-0 cursor-pointer rounded-md p-1 text-faint transition-colors hover:bg-card hover:text-ink"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <ul className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {shortage.donors.map((donor) => (
              <li key={donor.id} className="flex items-center justify-between gap-3 rounded-lg bg-card px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{donor.name}</p>
                  <p className="truncate text-[13px] text-muted">
                    {donor.city || 'City not recorded'} · <span className="font-mono">{donor.phone}</span>
                  </p>
                </div>
                <a href={`tel:${donor.phone}`} className="btn btn-secondary btn-sm shrink-0">
                  <Phone size={16} strokeWidth={1.5} />
                  Call
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Waiting for the blood bank</p>
          <p className="stat-value">{pending.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Emergency</p>
          <p className={`stat-value ${pending.some((r) => r.priority === 'emergency') ? 'text-danger' : ''}`}>
            {pending.filter((r) => r.priority === 'emergency').length}
          </p>
        </div>
        <div className="stat">
          <p className="stat-label">Units needed</p>
          <p className="stat-value">{pending.reduce((sum, r) => sum + (Number(r.units_required) || 0), 0)}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Short of stock</p>
          <p className={`stat-value ${pending.some((r) => r.is_stock_low) ? 'text-danger' : ''}`}>
            {pending.filter((r) => r.is_stock_low).length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* ── REQUEST FORM ── */}
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-ink">New request</h2>

          {/* Inpatient Quick-Fill Selector */}
          {inpatients.length > 0 && (
            <div className="raised-box space-y-1.5 p-3">
              <label htmlFor="req-inpatient" className="label mb-0">
                Admitted patient
              </label>
              <select
                id="req-inpatient"
                value={selectedAdmissionId}
                onChange={(e) => handleSelectInpatient(e.target.value)}
                className="input"
              >
                <option value="">Choose one to fill in the name and ward</option>
                {inpatients.map((adm) => (
                  <option key={adm.id} value={adm.id}>
                    {adm.patient_name} · {adm.ward_name}, bed {adm.bed_number}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canPickPatientDirectory && patientsDirectory.length > 0 && (
            <div>
              <label htmlFor="req-pat-link" className="label">
                Link registered patient <span className="font-normal text-faint">(optional)</span>
              </label>
              <select
                id="req-pat-link"
                value={formData.patient_id || ''}
                onChange={(e) => {
                  const pid = e.target.value;
                  const pat = patientsDirectory.find((p) => String(p.id) === String(pid));
                  if (!pat) {
                    setFormData((prev) => ({ ...prev, patient_id: null }));
                    return;
                  }
                  const full = `${pat.user?.first_name || ''} ${pat.user?.last_name || ''}`.trim() || pat.user?.full_name || '';
                  setFormData((prev) => ({
                    ...prev,
                    patient_id: pat.id,
                    patient_name: full || prev.patient_name,
                    blood_group: pat.blood_group && BLOOD_GROUPS.includes(pat.blood_group) ? pat.blood_group : prev.blood_group,
                  }));
                }}
                className="input"
              >
                <option value="">Not linked / enter name manually</option>
                {patientsDirectory.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.user?.first_name} {p.user?.last_name || ''} · {p.patient_id}
                    {p.blood_group ? ` (${p.blood_group})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="req-name" className="label">
              Patient name
            </label>
            <input
              id="req-name"
              type="text"
              required
              autoComplete="off"
              value={formData.patient_name}
              onChange={(e) => setFormData({ ...formData, patient_name: e.target.value })}
              className="input"
            />
          </div>

          {/* Blood Group with Live Stock Hint */}
          <div>
            <label htmlFor="req-group" className="label">
              Blood group
            </label>
            <select
              id="req-group"
              value={formData.blood_group}
              onChange={(e) => setFormData({ ...formData, blood_group: e.target.value })}
              className="input font-mono font-medium"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                  {stockKnown ? ` · ${liveStock[bg] ?? 0} in stock` : ''}
                </option>
              ))}
            </select>
            {stockKnown && (
              <p className={`field-hint ${isSelectedGroupLow ? 'text-danger' : ''}`}>
                {currentGroupUnits} in stock
                {isSelectedGroupLow
                  ? currentGroupUnits < formData.units_required
                    ? ', fewer than this request'
                    : ', below the reserve of 3'
                  : ''}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-units" className="label">
                Units needed
              </label>
              <input
                id="req-units"
                type="number"
                min="1"
                max="10"
                required
                value={formData.units_required}
                onChange={(e) => setFormData({ ...formData, units_required: e.target.value })}
                className="input font-mono font-medium"
              />
            </div>

            <div>
              <label htmlFor="req-urgency" className="label">
                Urgency
              </label>
              <select
                id="req-urgency"
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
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
              <label htmlFor="req-ward" className="label">
                Ward or room
              </label>
              <input
                id="req-ward"
                type="text"
                placeholder="Ward 4, bed 12"
                value={formData.hospital_ward}
                onChange={(e) => setFormData({ ...formData, hospital_ward: e.target.value })}
                className="input"
              />
            </div>

            <div>
              <label htmlFor="req-purpose" className="label">
                Purpose
              </label>
              <select
                id="req-purpose"
                value={formData.purpose}
                onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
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
            <label htmlFor="req-date" className="label">
              Needed by
            </label>
            <input
              id="req-date"
              type="date"
              value={formData.required_by_date}
              onChange={(e) => setFormData({ ...formData, required_by_date: e.target.value })}
              className="input"
            />
          </div>

          <div>
            <label htmlFor="req-notes" className="label">
              Notes for the blood bank
            </label>
            <textarea
              id="req-notes"
              rows={3}
              placeholder="What the blood is for, and any test results the blood bank should know."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="input resize-none"
            />
          </div>

          {formError && (
            <p role="alert" className="field-error">
              {formError}
            </p>
          )}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? 'Sending…' : 'Send request'}
          </button>
        </form>

        {/* ── REQUESTS LEDGER ── */}
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Requests</h2>
            <span className="text-xs text-faint">{requests.length} in total</span>
          </div>

          {loading ? (
            <PageLoader label="Loading requests" />
          ) : requests.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">No blood requests yet</h3>
              <p className="mt-1 text-[13px]">Requests sent from this page are listed here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Blood group</th>
                    <th scope="col" className="th">Patient</th>
                    <th scope="col" className="th">Urgency</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th text-right">In stock</th>
                    {(isMedicalStaff || user?.role === 'patient') && <th scope="col" className="th text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => (
                    <tr key={req.id} className="transition-colors hover:bg-raised/60">
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <span className="badge badge-neutral font-mono">{req.blood_group}</span>
                          <span className="font-medium text-ink">
                            {req.units_required} {req.units_required === 1 ? 'unit' : 'units'}
                          </span>
                        </div>
                      </td>

                      <td className="td">
                        <p className="font-medium text-ink">
                          {req.patient_name}
                          {req.patient_code && (
                            <span className="ml-1.5 font-mono text-xs font-normal text-faint">{req.patient_code}</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {req.hospital_ward || 'Ward not recorded'} · asked by {req.requested_by_name || 'staff'}
                        </p>
                        {req.patient_id && (
                          <button
                            type="button"
                            onClick={() => {
                              setJourneyPatientId(req.patient_id);
                              setJourneyModalOpen(true);
                            }}
                            className="mt-1 cursor-pointer text-[13px] font-medium text-cobalt hover:underline"
                          >
                            Care journey
                          </button>
                        )}
                      </td>

                      <td className="td">{getPriorityBadge(req.priority)}</td>

                      <td className="td">
                        <span className={`badge ${STATUS_BADGE[req.status] || 'badge-neutral'}`}>
                          {req.status_display || humanize(req.status)}
                        </span>
                        {req.status === 'rejected' && req.rejection_reason && (
                          <p className="mt-1 max-w-44 text-xs text-muted">{req.rejection_reason}</p>
                        )}
                      </td>

                      <td className="td text-right">
                        {req.available_units_now === null || req.available_units_now === undefined ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <span className={req.is_stock_low ? 'text-danger' : 'text-ink'}>
                            {req.available_units_now} units
                            {req.is_stock_low ? ', low' : ''}
                          </span>
                        )}
                      </td>

                      {(isMedicalStaff || user?.role === 'patient') && (
                        <td className="td text-right">
                          {isMedicalStaff && (req.status === 'pending' || req.status === 'approved') && (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleUpdateStatus(req.id, 'fulfilled')}
                                disabled={updatingId === req.id}
                                className="btn btn-secondary btn-sm"
                              >
                                {updatingId === req.id ? 'Saving…' : 'Fulfilled'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectReason('');
                                  setRejectTarget(req);
                                }}
                                disabled={updatingId === req.id}
                                className="btn btn-danger-quiet btn-sm"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                          {!isMedicalStaff && user?.role === 'patient' && req.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(req)}
                              disabled={updatingId === req.id}
                              className="btn btn-danger-quiet btn-sm"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-5 py-3 text-[13px] text-muted">
            <span>Emergency is for a transfusion right away, urgent within two hours, normal for a planned procedure.</span>
            {canViewBloodBank && (
              <Link to="/bloodbank/stock" className="font-medium text-cobalt hover:underline">
                Blood stock
              </Link>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject request #${rejectTarget?.id || ''}?`}
        subtitle={rejectTarget ? `${rejectTarget.units_required}u of ${rejectTarget.blood_group} for ${rejectTarget.patient_name}` : ''}
        footer={
          <>
            <button type="button" onClick={() => setRejectTarget(null)} className="btn btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const target = rejectTarget;
                const reason = rejectReason.trim();
                setRejectTarget(null);
                if (target) handleUpdateStatus(target.id, 'rejected', reason);
              }}
              className="btn btn-danger"
            >
              Reject request
            </button>
          </>
        }
      >
        <div>
          <label htmlFor="reject-reason" className="label">
            Reason <span className="font-normal text-faint">(optional)</span>
          </label>
          <textarea
            id="reject-reason"
            rows={3}
            placeholder="Stock mismatch, duplicate request, or alternate plan"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            className="input resize-none"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel blood request #${cancelTarget?.id || ''}?`}
        message={cancelTarget ? `Withdraw request for ${cancelTarget.units_required}u of ${cancelTarget.blood_group}.` : ''}
        confirmLabel="Cancel request"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          if (target) handleUpdateStatus(target.id, 'cancelled');
        }}
      />

      {/* ── Cross-Module Unified Patient Journey Modal ── */}
      <PatientJourneyModal
        isOpen={journeyModalOpen}
        onClose={() => setJourneyModalOpen(false)}
        patientId={journeyPatientId}
      />
    </div>
  );
};

export default BloodRequestPage;
