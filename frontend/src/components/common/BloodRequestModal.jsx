/**
 * src/components/common/BloodRequestModal.jsx
 * -------------------------------------------
 * Shared dialog for requesting blood from the OPD room or a ward bed.
 * Shows live stock per group when `liveStock` is passed, and can display
 * matching donors when `showShortageDonors` is enabled.
 */

import React, { useState } from 'react';
import { Phone, Siren } from 'lucide-react';
import Modal from './Modal';
import bloodBankService from '../../services/bloodBankService';
import { apiErrorMessage } from '../../services/api';
import { BLOOD_GROUPS, PURPOSES, URGENCY } from '../../utils/blood';
import { toDateInput } from '../../utils/format';

const BloodRequestDialogBody = ({ target, onClose, liveStock, showShortageDonors, idPrefix, onSuccess }) => {
  const [form, setForm] = useState(() => ({
    blood_group: BLOOD_GROUPS.includes(target.blood_group) ? target.blood_group : '',
    units_required: 1,
    priority: 'urgent',
    hospital_ward: target.hospital_ward || '',
    purpose: 'surgery',
    notes: target.notes || '',
  }));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [shortageResult, setShortageResult] = useState(null);

  const stockKnown = Boolean(liveStock && Object.keys(liveStock).length > 0);
  const chosenGroupUnits = stockKnown ? (liveStock[form.blood_group] ?? 0) : 0;
  const chosenGroupIsShort =
    stockKnown && (chosenGroupUnits < 3 || chosenGroupUnits < Number(form.units_required));
  const shortage = shortageResult?.stock_status?.is_stock_low ? shortageResult : null;
  const formId = `${idPrefix}-blood-form`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.blood_group) {
      setError('Choose the blood group.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      const payload = {
        patient_id: target.patient_id ?? null,
        patient_name: target.patient_name || '',
        hospital_ward: form.hospital_ward,
        blood_group: form.blood_group,
        units_required: parseInt(form.units_required, 10) || 1,
        priority: form.priority,
        purpose: form.purpose,
        notes: form.notes,
        required_by_date: toDateInput(),
      };
      const res = await bloodBankService.createRequest(payload);
      if (showShortageDonors && res.stock_status?.is_stock_low && res.matching_donors?.length > 0) {
        setShortageResult(res);
      } else {
        onClose();
      }
      await onSuccess?.(res, payload);
    } catch (err) {
      console.error('Failed to submit blood request:', err);
      setError(apiErrorMessage(err, 'Could not send the blood request.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={shortage ? 'Donors to call' : 'Request blood'}
      subtitle={
        target.patient_name
          ? `For ${target.patient_name}${form.blood_group ? ` · ${form.blood_group}` : ''}`
          : null
      }
      size="md"
      footer={
        shortage ? (
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Close
          </button>
        ) : (
          <>
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form={formId} disabled={submitting} className="btn btn-primary">
              {submitting ? 'Sending…' : 'Send request'}
            </button>
          </>
        )
      }
    >
      {shortage ? (
        <div className="space-y-4">
          <p role="alert" className="alert alert-danger">
            <Siren size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
            <span>
              Only {shortage.stock_status.units_available}{' '}
              {shortage.stock_status.units_available === 1 ? 'unit' : 'units'} of{' '}
              {shortage.stock_status.blood_group} in stock, so donors who can give{' '}
              {shortage.stock_status.blood_group} are listed below:
            </span>
          </p>

          <ul className="space-y-2">
            {shortage.matching_donors.map((donor) => (
              <li key={donor.id} className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{donor.name}</p>
                  <p className="truncate text-sub text-muted">
                    {donor.blood_group} · {donor.city || 'City not recorded'} ·{' '}
                    <span className="font-mono">{donor.phone}</span>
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
      ) : (
        <form id={formId} onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-blood-group`} className="label">
                Blood group
              </label>
              <select
                id={`${idPrefix}-blood-group`}
                required
                value={form.blood_group}
                onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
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
              {form.blood_group && stockKnown && (
                <p className={`field-hint ${chosenGroupIsShort ? 'text-danger' : ''}`}>
                  {chosenGroupUnits} in stock
                  {chosenGroupUnits < Number(form.units_required)
                    ? ', fewer than this request'
                    : chosenGroupUnits < 3
                      ? ', below the reserve of 3'
                      : ''}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={`${idPrefix}-blood-units`} className="label">
                Units
              </label>
              <input
                id={`${idPrefix}-blood-units`}
                type="number"
                min="1"
                max="10"
                required
                value={form.units_required}
                onChange={(e) => setForm({ ...form, units_required: e.target.value })}
                className="input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-blood-urgency`} className="label">
                Urgency
              </label>
              <select
                id={`${idPrefix}-blood-urgency`}
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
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
              <label htmlFor={`${idPrefix}-blood-place`} className="label">
                Ward or bed
              </label>
              <input
                id={`${idPrefix}-blood-place`}
                type="text"
                value={form.hospital_ward}
                onChange={(e) => setForm({ ...form, hospital_ward: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${idPrefix}-blood-purpose`} className="label">
              Purpose
            </label>
            <select
              id={`${idPrefix}-blood-purpose`}
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              className="input"
            >
              {PURPOSES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${idPrefix}-blood-notes`} className="label">
              Notes for the blood bank
            </label>
            <textarea
              id={`${idPrefix}-blood-notes`}
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input resize-none"
            />
          </div>

          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
};

const BloodRequestModal = ({ target, ...props }) => {
  if (!target) return null;
  const resetKey = `${target.patient_id ?? ''}|${target.patient_name ?? ''}|${target.hospital_ward ?? ''}`;
  return <BloodRequestDialogBody key={resetKey} target={target} {...props} />;
};

export default BloodRequestModal;
