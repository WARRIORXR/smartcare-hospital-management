/**
 * src/pages/records/CreateRecordPage.jsx
 * --------------------------------------
 * Clinician page for writing a record (/records/new): a prescription, a visit
 * note or a lab report, with any number of medicines and an attached report
 * file. The record is saved to the patient's file.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Upload, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import clinicalService from '../../services/clinicalService';
import hospitalService from '../../services/hospitalService';
import PageLoader from '../../components/common/PageLoader';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';

const RECORD_TYPES = [
  { id: 'prescription', label: 'Prescription' },
  { id: 'visit_note', label: 'Visit note' },
  { id: 'lab_report', label: 'Lab report' },
];

const EMPTY_MED_ROW = () => ({
  medicine: '',
  dosage: '',
  frequency: '',
  duration: '',
});

const MED_GRID = 'grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1.6fr)_100px_minmax(0,1.2fr)_90px_32px]';

const CreateRecordPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef(null);

  const isClinician = Boolean(
    isAuthenticated && user && ['doctor', 'admin'].includes(user.role)
  );
  const urlPatientId = searchParams.get('patient') || '';

  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    patient: urlPatientId,
    record_type: 'prescription',
    title: '',
    diagnosis: '',
    visit_notes: '',
  });
  const [medications, setMedications] = useState([EMPTY_MED_ROW()]);
  const [attachment, setAttachment] = useState(null);

  useEffect(() => {
    if (!isClinician) return;
    let active = true;
    hospitalService.getPatients()
      .then((pats) => {
        if (!active) return;
        const list = Array.isArray(pats) ? pats : pats?.results || [];
        setPatients(list);
        if (urlPatientId) {
          if (!list.some((p) => String(p.id) === String(urlPatientId))) {
            setFormData((prev) => ({ ...prev, patient: '' }));
            setError('Selected patient is unavailable or not allocated to you. Choose from the list.');
          }
        } else if (list.length > 0) {
          setFormData((prev) => ({ ...prev, patient: prev.patient || String(list[0].id) }));
        }
      })
      .catch(() => {
        if (active) setError('Could not load the patient list.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isClinician, urlPatientId]);

  if (authLoading) return <PageLoader />;
  if (!isClinician) return <Navigate to="/records" replace />;

  const handleMedChange = (idx, field, value) => {
    setMedications((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const addMedRow = () => setMedications((prev) => [...prev, EMPTY_MED_ROW()]);

  const removeMedRow = (idx) => {
    setMedications((prev) => (prev.length === 1 ? [EMPTY_MED_ROW()] : prev.filter((_, i) => i !== idx)));
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (!formData.patient || !formData.title.trim()) {
      setError('Choose a patient and give the record a title.');
      return;
    }

    submittingRef.current = true;
    try {
      setSubmitting(true);
      const fd = new FormData();
      fd.append('patient', formData.patient);
      fd.append('record_type', formData.record_type);
      fd.append('title', formData.title.trim());
      fd.append('diagnosis', formData.diagnosis.trim());
      fd.append('visit_notes', formData.visit_notes.trim());

      const validMeds = medications
        .filter((m) => m.medicine.trim().length > 0)
        .map((m) => ({
          medicine: m.medicine.trim(),
          dosage: m.dosage.trim() || 'As directed',
          frequency: m.frequency.trim() || 'As directed',
          duration: m.duration.trim() || '',
        }));

      fd.append('prescription_items', JSON.stringify(validMeds));
      if (attachment) fd.append('attachment', attachment);

      await clinicalService.createRecord(fd, true);
      showToast('Record saved to the patient\'s file.', 'success');
      navigate('/records');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the record.'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const selectedPatient = patients.find((p) => String(p.id) === String(formData.patient));
  const signer = user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : user?.username;
  const medicineCount = medications.filter((m) => m.medicine.trim()).length;

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Write a record</h1>
          <p className="page-desc">Notes, medicines and lab reports, saved to the patient's record.</p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={() => navigate('/records')} className="btn btn-secondary">
            Back to records
          </button>
        </div>
      </div>

      {loading ? (
        <PageLoader label="Preparing the record" />
      ) : (
        <form onSubmit={handlePublish} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            <section className="card space-y-4 p-5">
              <h2 className="text-sm font-semibold text-ink">Visit</h2>

              <div>
                <label htmlFor="rec-patient" className="label">
                  Patient
                </label>
                <select
                  id="rec-patient"
                  required
                  value={formData.patient}
                  onChange={(e) => setFormData({ ...formData, patient: e.target.value })}
                  className="input"
                >
                  <option value="">Choose a patient</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.user?.first_name} {p.user?.last_name} · {p.patient_id}
                      {p.blood_group ? ` · ${p.blood_group}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="label">Type</p>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Record type">
                  {RECORD_TYPES.map((rt) => (
                    <button
                      key={rt.id}
                      type="button"
                      role="radio"
                      aria-checked={formData.record_type === rt.id}
                      onClick={() => setFormData({ ...formData, record_type: rt.id })}
                      className={`seg ${formData.record_type === rt.id ? 'seg-active' : ''}`}
                    >
                      {rt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label htmlFor="rec-title" className="label">
                    Title
                  </label>
                  <input
                    id="rec-title"
                    type="text"
                    required
                    placeholder="Follow-up consultation"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="input"
                  />
                </div>
                <div>
                  <label htmlFor="rec-diagnosis" className="label">
                    Diagnosis
                  </label>
                  <input
                    id="rec-diagnosis"
                    type="text"
                    value={formData.diagnosis}
                    onChange={(e) => setFormData({ ...formData, diagnosis: e.target.value })}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rec-notes" className="label">
                  Notes and instructions
                </label>
                <textarea
                  id="rec-notes"
                  rows={4}
                  placeholder="What was found, the advice given, and when to come back"
                  value={formData.visit_notes}
                  onChange={(e) => setFormData({ ...formData, visit_notes: e.target.value })}
                  className="input resize-none"
                />
              </div>
            </section>

            <section className="card space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-ink">
                  Medicines <span className="font-normal text-muted">{medicineCount || ''}</span>
                </h2>
                <button type="button" onClick={addMedRow} className="btn btn-secondary btn-sm">
                  <Plus size={16} strokeWidth={1.5} />
                  Add a medicine
                </button>
              </div>

              <div className="hidden sm:grid sm:items-center sm:gap-2 sm:grid-cols-[minmax(0,1.6fr)_100px_minmax(0,1.2fr)_90px_32px] text-xs font-medium text-muted">
                <span>Medicine</span>
                <span>Dose</span>
                <span>Frequency</span>
                <span>Duration</span>
                <span className="sr-only">Remove</span>
              </div>

              <div className="space-y-2">
                {medications.map((row, idx) => (
                  <div key={idx} className={MED_GRID}>
                    <input
                      type="text"
                      aria-label="Medicine"
                      placeholder="Name and strength"
                      value={row.medicine}
                      onChange={(e) => handleMedChange(idx, 'medicine', e.target.value)}
                      className="input"
                    />
                    <input
                      type="text"
                      aria-label="Dose"
                      placeholder="1 tablet"
                      value={row.dosage}
                      onChange={(e) => handleMedChange(idx, 'dosage', e.target.value)}
                      className="input px-2"
                    />
                    <input
                      type="text"
                      aria-label="Frequency"
                      placeholder="Twice a day"
                      value={row.frequency}
                      onChange={(e) => handleMedChange(idx, 'frequency', e.target.value)}
                      className="input px-2"
                    />
                    <input
                      type="text"
                      aria-label="Duration"
                      placeholder="5 days"
                      value={row.duration}
                      onChange={(e) => handleMedChange(idx, 'duration', e.target.value)}
                      className="input px-2"
                    />
                    <button
                      type="button"
                      aria-label="Remove medicine"
                      onClick={() => removeMedRow(idx)}
                      className="cursor-pointer rounded-md p-2 text-faint transition-colors hover:bg-raised hover:text-danger"
                    >
                      <X size={16} strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="card space-y-5 p-5 lg:sticky lg:top-24">
            <div>
              <h2 className="text-sm font-semibold text-ink">Lab report</h2>
              <label htmlFor="rec-file" className="btn btn-secondary mt-3 cursor-pointer">
                <Upload size={16} strokeWidth={1.5} />
                {attachment ? 'Choose another file' : 'Choose a file'}
                <input
                  ref={fileInputRef}
                  id="rec-file"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.txt"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    if (picked && picked.size > 5 * 1024 * 1024) {
                      setError('Attachment exceeds the 5 MB limit.');
                      e.target.value = '';
                      return;
                    }
                    setError('');
                    setAttachment(picked);
                  }}
                  className="sr-only"
                />
              </label>
              <p className="field-hint">PDF, PNG, JPG or TXT, up to 5 MB.</p>
              {attachment && (
                <div className="raised-box mt-3 flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <p className="min-w-0 truncate text-[13px] text-ink">
                    {attachment.name}
                    <span className="text-muted"> · {Math.round(attachment.size / 1024)} KB</span>
                  </p>
                  <button
                    type="button"
                    aria-label="Remove file"
                    onClick={() => {
                      setAttachment(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="shrink-0 cursor-pointer rounded-md p-1 text-faint transition-colors hover:bg-card hover:text-ink"
                  >
                    <X size={16} strokeWidth={1.5} />
                  </button>
                </div>
              )}
            </div>

            <dl className="space-y-2 border-t border-hairline pt-4 text-sm">
              <div className="flex items-start justify-between gap-4">
                <dt className="shrink-0 text-muted">Written by</dt>
                <dd className="text-right text-ink">
                  {signer}
                  <span className="block text-[13px] text-muted">{user?.role === 'doctor' ? 'Doctor' : 'Administrator'}</span>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4">
                <dt className="shrink-0 text-muted">For</dt>
                <dd className="min-w-0 text-right text-ink">
                  {selectedPatient
                    ? `${selectedPatient.user?.first_name || ''} ${selectedPatient.user?.last_name || ''}`.trim()
                    : 'No patient chosen'}
                  {selectedPatient && (
                    <span className="block font-mono text-[13px] text-muted">{selectedPatient.patient_id}</span>
                  )}
                </dd>
              </div>
            </dl>

            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting} className="btn btn-primary w-full">
              {submitting ? 'Saving…' : 'Save record'}
            </button>
          </aside>
        </form>
      )}
    </div>
  );
};

export default CreateRecordPage;
