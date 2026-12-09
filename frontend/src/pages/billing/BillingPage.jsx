/**
 * src/pages/billing/BillingPage.jsx
 * ---------------------------------
 * Invoices for OPD consultations, ward stays and extra items, each with a PDF
 * receipt. Staff create invoices on /billing/new; a link with ?new=1 opens it.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Download, TriangleAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import clinicalService from '../../services/clinicalService';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import PageLoader from '../../components/common/PageLoader';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { formatDateTime, formatMoney, humanize } from '../../utils/format';

const METHODS = [
  { id: 'upi', label: 'UPI' },
  { id: 'card', label: 'Card' },
  { id: 'cash', label: 'Cash' },
  { id: 'insurance', label: 'Insurance' },
];

const methodLabel = (id) => METHODS.find((m) => m.id === id)?.label || humanize(id);

const BillingPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isAuthorizedBilling = Boolean(
    isAuthenticated && user && ['patient', 'reception', 'admin'].includes(user.role)
  );
  const isStaff = ['reception', 'admin'].includes(user?.role);

  const urlPatientId = searchParams.get('patient') || '';
  const urlTokenId = searchParams.get('token') || '';
  const urlOpenNew = searchParams.get('new') === '1';

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [payTarget, setPayTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unpaid' | 'paid'
  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [expandedId, setExpandedId] = useState(null);
  const actionRef = useRef(false);

  // Other pages link here with ?new=1 to start an invoice for a patient or token.
  useEffect(() => {
    if (!isStaff || !urlOpenNew) return;
    const qs = new URLSearchParams();
    if (urlPatientId) qs.set('patient', urlPatientId);
    if (urlTokenId) qs.set('token', urlTokenId);
    const query = qs.toString();
    navigate(`/billing/new${query ? `?${query}` : ''}`, { replace: true });
  }, [isStaff, urlOpenNew, urlPatientId, urlTokenId, navigate]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const invs = await clinicalService.getInvoices();
      setInvoices(invs || []);
    } catch (err) {
      console.error('Billing load failed', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedBilling) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedBilling, loadData]);

  if (authLoading) return <PageLoader />;
  if (!isAuthorizedBilling) {
    return <Navigate to="/dashboard" replace />;
  }

  const handlePay = async (inv) => {
    if (!inv || actionRef.current) return;
    actionRef.current = true;
    setPayingId(inv.id);
    try {
      await clinicalService.payInvoice(inv.id, paymentMethod);
      showToast(
        isStaff
          ? `${inv.invoice_number} marked as paid by ${methodLabel(paymentMethod)}.`
          : `Payment received for ${inv.invoice_number}. The receipt is ready to download.`,
        'success'
      );
      await loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not record the payment.'), 'error');
    } finally {
      setPayingId(null);
      actionRef.current = false;
    }
  };

  const handleCancelInvoice = async (inv) => {
    if (!inv || actionRef.current) return;
    actionRef.current = true;
    setPayingId(inv.id);
    try {
      await clinicalService.cancelInvoice(inv.id);
      showToast(`${inv.invoice_number} cancelled.`, 'success');
      await loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not cancel the invoice.'), 'error');
    } finally {
      setPayingId(null);
      actionRef.current = false;
    }
  };

  const handleDownload = async (inv) => {
    if (downloadingId === inv.id) return;
    try {
      setDownloadingId(inv.id);
      await clinicalService.downloadInvoicePdf(inv.id, inv.invoice_number);
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not download the receipt.'), 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const paidInvoices = invoices.filter((i) => i.status === 'paid');
  const unpaidInvoices = invoices.filter((i) => i.status === 'unpaid');
  const unpaidTotal = unpaidInvoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
  const filteredInvoices = statusFilter === 'paid' ? paidInvoices : statusFilter === 'unpaid' ? unpaidInvoices : invoices;

  const tabs = [
    { id: 'all', label: 'All', count: invoices.length },
    { id: 'unpaid', label: 'Unpaid', count: unpaidInvoices.length },
    { id: 'paid', label: 'Paid', count: paidInvoices.length },
  ];

  const emptyText = {
    all: ['No invoices yet', 'Invoices appear here once one is created for a visit.'],
    unpaid: ['Nothing to collect', 'Every invoice is paid.'],
    paid: ['No paid invoices yet', 'Paid invoices are listed here.'],
  }[statusFilter];

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Billing</h1>
          <p className="page-desc">Invoices for consultations and ward stays, each with a PDF receipt.</p>
        </div>
        {isStaff && (
          <div className="page-actions">
            <button type="button" onClick={() => navigate('/billing/new')} className="btn btn-primary">
              New invoice
            </button>
          </div>
        )}
      </div>

      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Invoices</p>
          <p className="stat-value">{invoices.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Paid</p>
          <p className="stat-value">{paidInvoices.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Unpaid</p>
          <p className={`stat-value ${unpaidInvoices.length > 0 ? 'text-warning' : ''}`}>{unpaidInvoices.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Outstanding</p>
          <p className="stat-value">{formatMoney(unpaidTotal)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div role="tablist" aria-label="Invoices by status" className="tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`tab ${statusFilter === tab.id ? 'tab-active' : ''}`}
            >
              {tab.label}
              <span className="font-mono text-muted">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 pb-2">
          <span className="text-sub text-muted">{isStaff ? 'Mark as paid with' : 'Pay with'}</span>
          <div className="flex gap-1" role="group" aria-label="Payment method">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={paymentMethod === m.id}
                onClick={() => setPaymentMethod(m.id)}
                className={`seg h-8 px-2.5 ${paymentMethod === m.id ? 'seg-active' : ''}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loadError ? (
          <div className="alert alert-danger m-4">
            <TriangleAlert size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
            <p>
              Could not load the invoices.{' '}
              <button type="button" onClick={loadData} className="cursor-pointer font-medium text-cobalt hover:underline">
                Try again
              </button>
            </p>
          </div>
        ) : loading ? (
          <PageLoader label="Loading invoices" />
        ) : filteredInvoices.length === 0 ? (
          <div className="empty-state">
            <h3 className="text-base font-medium text-ink">{emptyText[0]}</h3>
            <p className="mt-1 text-sub">{emptyText[1]}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sub">
              <thead>
                <tr>
                  <th scope="col" className="th">Invoice</th>
                  <th scope="col" className="th">Patient</th>
                  <th scope="col" className="th text-right">Items</th>
                  <th scope="col" className="th text-right">Amount</th>
                  <th scope="col" className="th">Status</th>
                  <th scope="col" className="th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => {
                  const items = inv.items || [];
                  const paid = inv.status === 'paid';
                  const unpaid = inv.status === 'unpaid';
                  const open = expandedId === inv.id;
                  return (
                    <React.Fragment key={inv.id}>
                      <tr className={`transition-colors hover:bg-raised/60 ${open ? 'bg-raised/60' : ''}`}>
                        <td className="td">
                          <button
                            type="button"
                            onClick={() => setExpandedId(open ? null : inv.id)}
                            aria-expanded={open}
                            className="flex cursor-pointer items-center gap-1.5 font-mono font-medium text-ink"
                          >
                            <ChevronRight
                              size={16}
                              strokeWidth={1.5}
                              className={`text-muted transition-transform ${open ? 'rotate-90' : ''}`}
                            />
                            {inv.invoice_number}
                          </button>
                          <p className="mt-0.5 pl-6 text-xs text-muted">{formatDateTime(inv.created_at)}</p>
                        </td>

                        <td className="td">
                          <p className="font-medium text-ink">{inv.patient_name}</p>
                          <p className="mt-0.5 font-mono text-xs text-muted">
                            {inv.patient_code}
                            {inv.token_code ? ` · token ${inv.token_code}` : ''}
                          </p>
                        </td>

                        <td className="td text-right text-muted">{items.length}</td>

                        <td className="td text-right font-medium text-ink">{formatMoney(inv.total_amount)}</td>

                        <td className="td">
                          <span className={`badge ${paid ? 'badge-success' : unpaid ? 'badge-warning' : 'badge-neutral'}`}>{humanize(inv.status)}</span>
                          {paid && inv.payment_method && (
                            <p className="mt-0.5 text-xs text-muted">by {methodLabel(inv.payment_method)}</p>
                          )}
                        </td>

                        <td className="td text-right">
                          <div className="flex justify-end gap-2">
                            {unpaid && (
                              <button
                                type="button"
                                onClick={() => setPayTarget(inv)}
                                disabled={payingId === inv.id}
                                className="btn btn-primary btn-sm"
                              >
                                {payingId === inv.id ? 'Saving…' : isStaff ? 'Mark as paid' : 'Pay now'}
                              </button>
                            )}
                            {isStaff && unpaid && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(inv)}
                                disabled={payingId === inv.id}
                                className="btn btn-danger-quiet btn-sm"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownload(inv)}
                              disabled={downloadingId === inv.id}
                              className="btn btn-secondary btn-sm"
                            >
                              <Download size={16} strokeWidth={1.5} />
                              {downloadingId === inv.id ? 'Downloading…' : 'Receipt'}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {open && (
                        <tr className="bg-raised/60">
                          <td className="px-5 pb-4 pt-1" colSpan={6}>
                            {items.length === 0 ? (
                              <p className="py-1 text-sub text-muted">This invoice has no line items.</p>
                            ) : (
                              items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-baseline justify-between gap-4 border-b border-hairline py-2 text-sub last:border-b-0"
                                >
                                  <span className="text-ink">
                                    {item.description}
                                    <span className="text-muted">
                                      {' '}
                                      · {item.category_display || humanize(item.category)} × {item.quantity}
                                    </span>
                                  </span>
                                  <span className="shrink-0 text-ink">{formatMoney(item.line_total)}</span>
                                </div>
                              ))
                            )}
                            {inv.notes && <p className="mt-2 text-sub text-muted">Note: {inv.notes}</p>}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(payTarget)}
        title={isStaff ? `Mark ${payTarget?.invoice_number || ''} as paid?` : `Pay ${payTarget?.invoice_number || ''}?`}
        message={
          payTarget
            ? `${formatMoney(payTarget.total_amount)} via ${methodLabel(paymentMethod)}.`
            : ''
        }
        confirmLabel={isStaff ? 'Confirm payment' : 'Pay now'}
        onCancel={() => setPayTarget(null)}
        onConfirm={() => {
          const target = payTarget;
          setPayTarget(null);
          handlePay(target);
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={`Cancel ${cancelTarget?.invoice_number || ''}?`}
        message="Cancelled invoices cannot be paid later."
        confirmLabel="Cancel invoice"
        danger
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          const target = cancelTarget;
          setCancelTarget(null);
          handleCancelInvoice(target);
        }}
      />
    </div>
  );
};

export default BillingPage;
