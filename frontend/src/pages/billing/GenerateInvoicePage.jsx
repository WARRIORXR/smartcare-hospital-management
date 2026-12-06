/**
 * src/pages/billing/GenerateInvoicePage.jsx
 * -----------------------------------------
 * Staff page for creating an itemized invoice (/billing/new). The consultation
 * fee of the selected OPD token and any ward charges are added on the server;
 * staff add the remaining items here and see an estimate before saving.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import clinicalService from '../../services/clinicalService';
import hospitalService from '../../services/hospitalService';
import opdService from '../../services/opdService';
import PageLoader from '../../components/common/PageLoader';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import { formatMoney } from '../../utils/format';

const EMPTY_ITEM = () => ({ description: '', category: 'lab_test', quantity: 1, unit_price: '' });

const CATEGORY_OPTIONS = [
  { value: 'lab_test', label: 'Lab test' },
  { value: 'medication', label: 'Pharmacy' },
  { value: 'opd_fee', label: 'OPD procedure' },
  { value: 'ward_charge', label: 'Ward charge' },
  { value: 'blood_bank', label: 'Blood bank' },
  { value: 'other', label: 'Other' },
];

const ITEM_GRID = 'grid grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1.6fr)_150px_64px_116px_32px]';

const GenerateInvoicePage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const submittingRef = useRef(false);

  const isBillingStaff = Boolean(
    isAuthenticated && user && (['reception', 'doctor', 'admin'].includes(user.role) || user.is_staff)
  );

  const urlPatientId = searchParams.get('patient') || '';
  const urlTokenId = searchParams.get('token') || '';

  const [patients, setPatients] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    patient_id: urlPatientId,
    token_id: urlTokenId,
    discount_amount: '0',
    notes: '',
  });
  const [extraItems, setExtraItems] = useState([EMPTY_ITEM()]);

  useEffect(() => {
    if (!isBillingStaff) return;
    let active = true;
    Promise.all([
      hospitalService.getPatients().catch(() => []),
      opdService.getTokens().catch(() => []),
      hospitalService.getDoctors().catch(() => []),
    ])
      .then(([pats, toks, docs]) => {
        if (!active) return;
        const pList = Array.isArray(pats) ? pats : pats?.results || [];
        const tList = Array.isArray(toks) ? toks : toks?.results || [];
        const dList = Array.isArray(docs) ? docs : docs?.results || [];
        setPatients(pList);
        setTokens(tList);
        setDoctors(dList);
        if (!urlPatientId && !urlTokenId && pList.length > 0) {
          setFormData((prev) => ({ ...prev, patient_id: prev.patient_id || String(pList[0].id) }));
        }
      })
      .catch(() => {
        if (active) setError('Could not load patients or OPD tokens.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isBillingStaff, urlPatientId, urlTokenId]);

  if (authLoading) return <PageLoader />;
  if (!isBillingStaff) return <Navigate to="/billing" replace />;

  const handleItemChange = (idx, field, value) => {
    setExtraItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
  };

  const addItemRow = () => setExtraItems((prev) => [...prev, EMPTY_ITEM()]);
  const removeItemRow = (idx) => {
    setExtraItems((prev) => (prev.length === 1 ? [EMPTY_ITEM()] : prev.filter((_, i) => i !== idx)));
  };

  const selectedPatient = patients.find((p) => String(p.id) === String(formData.patient_id));
  const selectedToken = tokens.find((t) => String(t.id) === String(formData.token_id));
  const linkedDoctor = selectedToken ? doctors.find((d) => String(d.id) === String(selectedToken.doctor)) : null;

  // The consultation fee is known only when the token's doctor is in the list.
  const doctorFee = Number(linkedDoctor?.consultation_fee);
  const consultationFee =
    selectedToken && linkedDoctor && Number.isFinite(doctorFee) && doctorFee > 0 ? doctorFee : null;

  const validItems = extraItems.filter((it) => it.description.trim() && Number(it.unit_price) > 0);
  const extraSubtotal = validItems.reduce((sum, it) => sum + Number(it.quantity || 1) * Number(it.unit_price || 0), 0);
  const discountVal = Math.max(0, Number(formData.discount_amount || 0));
  const estimatedTotal = Math.max(0, (consultationFee || 0) + extraSubtotal - discountVal);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (!formData.patient_id && !formData.token_id) {
      setError('Choose a patient or an OPD token.');
      return;
    }

    submittingRef.current = true;
    try {
      setSubmitting(true);
      await clinicalService.generateInvoice({
        patient_id: formData.patient_id ? parseInt(formData.patient_id, 10) : null,
        token_id: formData.token_id ? parseInt(formData.token_id, 10) : null,
        discount_amount: discountVal,
        notes: formData.notes.trim(),
        extra_items: validItems.map((it) => ({
          description: it.description.trim(),
          category: it.category || 'other',
          quantity: parseInt(it.quantity || 1, 10),
          unit_price: parseFloat(it.unit_price),
        })),
      });
      showToast('Invoice created.', 'success');
      navigate('/billing');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not create the invoice.'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const patientLabel = selectedPatient
    ? `${selectedPatient.user?.first_name || ''} ${selectedPatient.user?.last_name || ''}`.trim()
    : '';

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">New invoice</h1>
          <p className="page-desc">
            The consultation fee of the OPD token and any ward charges are added automatically. Add the other items below.
          </p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={() => navigate('/billing')} className="btn btn-secondary">
            Back to invoices
          </button>
        </div>
      </div>

      {loading ? (
        <PageLoader label="Preparing the invoice" />
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            {/* Patient, token, discount and note */}
            <div className="card space-y-4 p-5">
              <h2 className="text-sm font-semibold text-ink">Patient and token</h2>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label htmlFor="inv-patient" className="label">
                    Patient
                  </label>
                  <select
                    id="inv-patient"
                    required={!formData.token_id}
                    value={formData.patient_id}
                    onChange={(e) => setFormData({ ...formData, patient_id: e.target.value })}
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
                  <label htmlFor="inv-token" className="label">
                    OPD token
                  </label>
                  <select
                    id="inv-token"
                    value={formData.token_id}
                    onChange={(e) => {
                      const chosenToken = tokens.find((t) => String(t.id) === e.target.value);
                      setFormData({
                        ...formData,
                        token_id: e.target.value,
                        patient_id: chosenToken?.patient ? String(chosenToken.patient) : formData.patient_id,
                      });
                    }}
                    className="input"
                  >
                    <option value="">No token</option>
                    {tokens.map((tok) => (
                      <option key={tok.id} value={tok.id}>
                        {tok.token_code} · {tok.patient_name} · {tok.doctor_name}
                      </option>
                    ))}
                  </select>
                  <p className="field-hint">Selecting a token adds its consultation fee.</p>
                </div>

                <div>
                  <label htmlFor="inv-discount" className="label">
                    Discount
                  </label>
                  <input
                    id="inv-discount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.discount_amount}
                    onChange={(e) => setFormData({ ...formData, discount_amount: e.target.value })}
                    className="input font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="inv-notes" className="label">
                    Note on the invoice <span className="font-normal text-faint">(optional)</span>
                  </label>
                  <input
                    id="inv-notes"
                    type="text"
                    placeholder="What the charges cover"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="input"
                  />
                </div>
              </div>
            </div>

            {/* Line items */}
            <div className="card space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-ink">Items</h2>
                <button type="button" onClick={addItemRow} className="btn btn-secondary btn-sm">
                  <Plus size={16} strokeWidth={1.5} />
                  Add an item
                </button>
              </div>

              <div className={`${ITEM_GRID} text-xs font-medium text-muted`}>
                <span>Item</span>
                <span>Category</span>
                <span>Qty</span>
                <span>Unit price</span>
                <span className="sr-only">Remove</span>
              </div>

              <div className="space-y-3">
                {extraItems.map((item, idx) => (
                  <div key={idx} className={ITEM_GRID}>
                    <input
                      type="text"
                      aria-label="Item"
                      placeholder="12-lead ECG"
                      value={item.description}
                      onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                      className="input"
                    />
                    <select
                      aria-label="Category"
                      value={item.category}
                      onChange={(e) => handleItemChange(idx, 'category', e.target.value)}
                      className="input"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      aria-label="Quantity"
                      min="1"
                      value={item.quantity}
                      onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                      className="input px-2 text-center font-mono"
                    />
                    <input
                      type="number"
                      aria-label="Unit price"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={item.unit_price}
                      onChange={(e) => handleItemChange(idx, 'unit_price', e.target.value)}
                      className="input px-2 font-mono"
                    />
                    <button
                      type="button"
                      aria-label="Remove item"
                      onClick={() => removeItemRow(idx)}
                      className="cursor-pointer rounded-md p-2 text-faint transition-colors hover:bg-raised hover:text-danger"
                    >
                      <X size={16} strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Estimate */}
          <aside className="card space-y-4 p-5 lg:sticky lg:top-24">
            <div>
              <h2 className="text-sm font-semibold text-ink">Estimate</h2>
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted">
                The final total is set when the invoice is created.
              </p>
            </div>

            <div className="raised-box p-3.5">
              <p className="text-sm font-medium text-ink">{patientLabel || 'No patient selected'}</p>
              <p className="mt-0.5 text-[13px] text-muted">
                {selectedPatient ? selectedPatient.patient_id : ''}
                {selectedToken ? ` · token ${selectedToken.token_code} · ${selectedToken.doctor_name}` : ''}
              </p>
            </div>

            <ul className="space-y-2 text-[13px]">
              {selectedToken && (
                <li className="flex items-baseline justify-between gap-4">
                  <span className="text-ink">Consultation</span>
                  <span className="shrink-0 text-ink">
                    {consultationFee !== null ? formatMoney(consultationFee) : 'From the token'}
                  </span>
                </li>
              )}
              {validItems.map((it, idx) => (
                <li key={idx} className="flex items-baseline justify-between gap-4">
                  <span className="text-ink">
                    {it.description.trim()}
                    {Number(it.quantity) > 1 && <span className="text-muted"> × {it.quantity}</span>}
                  </span>
                  <span className="shrink-0 text-ink">
                    {formatMoney(Number(it.quantity || 1) * Number(it.unit_price || 0))}
                  </span>
                </li>
              ))}
              {!selectedToken && validItems.length === 0 && (
                <li className="text-muted">Nothing to charge yet. Add an item or choose a token.</li>
              )}
            </ul>

            {discountVal > 0 && (
              <div className="flex items-baseline justify-between gap-4 text-[13px]">
                <span className="text-muted">Discount</span>
                <span className="text-muted">− {formatMoney(discountVal)}</span>
              </div>
            )}

            <div className="flex items-baseline justify-between gap-4 border-t border-hairline pt-3">
              <span className="text-sm font-medium text-ink">Estimated total</span>
              <span className="text-2xl leading-8 font-semibold text-ink">{formatMoney(estimatedTotal)}</span>
            </div>

            <p className="field-hint">Ward charges for an admitted patient are added when the invoice is created.</p>

            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting} className="btn btn-primary w-full">
              {submitting ? 'Creating…' : 'Create invoice'}
            </button>
          </aside>
        </form>
      )}
    </div>
  );
};

export default GenerateInvoicePage;
