/**
 * src/pages/bloodbank/BloodStockDashboard.jsx
 * -------------------------------------------
 * Blood bank stock: units on hand for each blood group, the logged batches
 * and their expiry dates. Staff can add, remove or set units. The page
 * refreshes every 5 seconds while auto-refresh is on.
 *
 * A group with fewer than 3 units is flagged as low.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { RotateCw, Siren } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import bloodBankService from '../../services/bloodBankService';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import Modal from '../../components/common/Modal';
import { formatDate, toDateInput } from '../../utils/format';

// Who can receive red cells of each group.
const CAN_GIVE_TO = {
  'O-': 'any patient',
  'O+': 'O+, A+, B+, AB+',
  'A-': 'A-, A+, AB-, AB+',
  'A+': 'A+, AB+',
  'B-': 'B-, B+, AB-, AB+',
  'B+': 'B+, AB+',
  'AB-': 'AB-, AB+',
  'AB+': 'AB+ only',
};

const GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
const LOW_AT = 3;

const ACTIONS = [
  { id: 'add', label: 'Add' },
  { id: 'deduct', label: 'Remove' },
  { id: 'set', label: 'Set total' },
];

const BloodStockDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const isAuthorizedBloodStaff = Boolean(
    isAuthenticated && user && ['admin', 'bloodbank_staff'].includes(user.role)
  );
  const canManage = user?.role === 'bloodbank_staff' || user?.role === 'admin' || user?.is_superuser;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [stockList, setStockList] = useState([]);
  const [summary, setSummary] = useState({
    total_units: 0,
    critical_count: 0,
    critical_groups: [],
    has_red_alert: false,
  });

  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activeViewTab, setActiveViewTab] = useState('cards'); // 'cards' | 'batches'
  const [batches, setBatches] = useState([]);

  // Modal State
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [updateForm, setUpdateForm] = useState({
    blood_group: 'O-',
    action: 'add',
    units: 5,
    expiry_date: '',
    donor_name: '',
    notes: '',
  });

  // Default expiry date (35 days from today)
  const getDefaultExpiryDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 35);
    return toDateInput(d);
  };

  // Fetch Live Stock
  const fetchStock = useCallback(async () => {
    try {
      const data = await bloodBankService.getLiveStock();
      setError(null);
      setStockList(data.stock || []);
      setSummary(data.summary || {});

      // Also fetch batches
      bloodBankService.getBatches().then((b) => setBatches(b || [])).catch((err) => {
        console.error('Failed to load blood batches:', err);
      });
    } catch (err) {
      console.error('Failed to load blood stock:', err);
      setError('Could not load the blood stock. Check the connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedBloodStaff) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchStock();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedBloodStaff, fetchStock]);

  // Live sync every 5 seconds while auto-refresh is on and the tab is visible
  usePolling(fetchStock, 5000, isAuthorizedBloodStaff && autoRefresh);

  // Defensive Guard: Only Admin, Doctor, and Blood Bank Staff can access inventory dashboard
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthorizedBloodStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  // Open Update Modal for a specific group
  const handleOpenUpdate = (bloodGroup = 'O-', initialAction = 'add') => {
    const existing = stockList.find((s) => s.blood_group === bloodGroup);
    setUpdateForm({
      blood_group: bloodGroup,
      action: initialAction,
      units: initialAction === 'set' ? (existing?.units_available ?? 10) : 2,
      expiry_date: getDefaultExpiryDate(),
      donor_name: '',
      notes: '',
    });
    setShowUpdateModal(true);
  };

  // Submit Stock Update
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (updateForm.action !== 'deduct' && !updateForm.expiry_date) {
      showToast('Choose the expiry date of the batch.', 'error');
      return;
    }

    try {
      setModalLoading(true);
      const res = await bloodBankService.updateStock({
        blood_group: updateForm.blood_group,
        units: parseInt(updateForm.units, 10),
        action: updateForm.action,
        expiry_date: updateForm.action === 'deduct' ? undefined : updateForm.expiry_date,
        donor_name: updateForm.donor_name,
        notes: updateForm.notes,
      });

      showToast(res.message || 'Stock updated.', 'success');
      setShowUpdateModal(false);
      await fetchStock();
    } catch (err) {
      console.error('Failed to update stock:', err);
      showToast(apiErrorMessage(err, 'Could not update the stock.'), 'error');
    } finally {
      setModalLoading(false);
    }
  };

  const criticalCount = summary.critical_count || 0;
  // The bag closest to its expiry date, across all groups.
  const nextExpiry = stockList.reduce(
    (best, item) =>
      item.days_until_expiry !== null &&
      item.days_until_expiry !== undefined &&
      (best === null || item.days_until_expiry < best.days)
        ? { days: item.days_until_expiry, date: item.expiry_date }
        : best,
    null
  );

  const modalTitle = ACTIONS.find((a) => a.id === updateForm.action)?.label || 'Update';

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Blood stock</h1>
          <p className="page-desc">Units on hand for each blood group, and when the oldest bag expires.</p>
        </div>

        <div className="page-actions">
          <Link to="/bloodbank/requests" className="btn btn-secondary">
            Requests
          </Link>
          <Link to="/bloodbank/donors" className="btn btn-secondary">
            Donors
          </Link>
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              fetchStock();
            }}
            disabled={refreshing}
            className="btn btn-quiet"
          >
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
          {canManage && (
            <button
              type="button"
              onClick={() => handleOpenUpdate('O+', 'add')}
              className="btn btn-primary"
            >
              Add units
            </button>
          )}
        </div>
      </div>

      {/* Low stock notice */}
      {summary.has_red_alert && criticalCount > 0 && (
        <div
          role="alert"
          className="alert alert-danger flex-col sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Siren size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
            <p>
              <span className="font-medium">
                {criticalCount} {criticalCount === 1 ? 'group is' : 'groups are'} below {LOW_AT} units:
              </span>{' '}
              {summary.critical_groups.join(', ')}. Call donors of these groups, or log the batches as they arrive.
            </p>
          </div>
          {canManage && (
            <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
              <Link to="/bloodbank/donors" className="btn btn-secondary btn-sm">
                Call donors
              </Link>
              <button
                type="button"
                onClick={() => handleOpenUpdate(summary.critical_groups[0], 'add')}
                className="btn btn-primary btn-sm"
              >
                Add units
              </button>
            </div>
          )}
        </div>
      )}

      {/* Summary Counters */}
      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Units in the bank</p>
          <p className="stat-value">{summary.total_units}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Groups below {LOW_AT} units</p>
          <p className={`stat-value ${criticalCount > 0 ? 'text-danger' : ''}`}>{criticalCount}</p>
          {criticalCount > 0 && <p className="stat-hint text-danger">Donors needed today</p>}
        </div>
        <div className="stat">
          <p className="stat-label">Batches logged</p>
          <p className="stat-value">{batches.length}</p>
        </div>
        <div className="stat">
          <p className="stat-label">Oldest bag expires</p>
          <p className={`mt-1 text-xl leading-7 font-medium ${nextExpiry && nextExpiry.days <= 7 ? 'text-danger' : 'text-ink'}`}>
            {nextExpiry ? formatDate(nextExpiry.date) : '—'}
          </p>
          <p className="stat-hint">
            {nextExpiry
              ? nextExpiry.days > 0
                ? `in ${nextExpiry.days} ${nextExpiry.days === 1 ? 'day' : 'days'}`
                : 'expired'
              : 'No expiry recorded'}
          </p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div role="tablist" aria-label="Stock views" className="tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeViewTab === 'cards'}
          onClick={() => setActiveViewTab('cards')}
          className={`tab ${activeViewTab === 'cards' ? 'tab-active' : ''}`}
        >
          By blood group
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeViewTab === 'batches'}
          onClick={() => setActiveViewTab('batches')}
          className={`tab ${activeViewTab === 'batches' ? 'tab-active' : ''}`}
        >
          Batches ({batches.length})
        </button>
      </div>

      {/* 8 ABO/Rh Stock Cards */}
      {loading ? (
        <PageLoader label="Loading blood stock" />
      ) : error ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink">{error}</p>
          <button type="button" onClick={() => { setLoading(true); setError(null); fetchStock(); }} className="btn btn-secondary mt-4">
            Try again
          </button>
        </div>
      ) : activeViewTab === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stockList.map((item) => {
            const isLow = item.units_available < LOW_AT;
            const daysLeft = item.days_until_expiry;
            const expiresSoon = daysLeft !== null && daysLeft <= 7;
            const fillPct = Math.min(100, Math.round((item.units_available / 10) * 100));

            return (
              <div
                key={item.blood_group}
                className="card flex flex-col p-5"
                style={isLow ? { boxShadow: 'inset 0 0 0 1px var(--color-danger-line)' } : undefined}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="token-code text-3xl text-ink">{item.blood_group}</p>
                  {isLow ? (
                    <span className="badge badge-danger">Below {LOW_AT} units</span>
                  ) : (
                    <span className="badge badge-neutral">In stock</span>
                  )}
                </div>

                <div className="mt-3 flex items-baseline gap-2">
                  <span className={`text-3xl font-medium ${isLow ? 'text-danger' : 'text-ink'}`}>
                    {item.units_available}
                  </span>
                  <span className="text-sm text-muted">
                    {item.units_available === 1 ? 'unit' : 'units'}
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-raised">
                  <div
                    className={`h-full rounded-full ${isLow ? 'bg-danger' : 'bg-cobalt'}`}
                    style={{ width: `${fillPct}%` }}
                  />
                </div>

                <p className="mt-4 text-sub text-ink">
                  Can be given to <span className="font-medium">{CAN_GIVE_TO[item.blood_group] || 'matching patients'}</span>.
                </p>
                {isLow && (
                  <p className="mt-1 text-sub text-danger">
                    Call donors of this group.
                  </p>
                )}

                <div className="mt-auto border-t border-hairline pt-3">
                  <div className="flex items-center justify-between gap-2 text-sub">
                    <span className="text-muted">Oldest bag</span>
                    <span className={expiresSoon ? 'text-danger' : 'text-ink'}>
                      {item.expiry_date ? (
                        <>
                          {formatDate(item.expiry_date)}
                          {daysLeft !== null && daysLeft !== undefined && (
                            <span className="text-muted"> · {daysLeft > 0 ? `${daysLeft}d` : 'expired'}</span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted">Not recorded</span>
                      )}
                    </span>
                  </div>

                  {canManage && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenUpdate(item.blood_group, 'add')}
                        className="btn btn-secondary btn-sm"
                      >
                        Add units
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenUpdate(item.blood_group, 'set')}
                        className="btn btn-quiet btn-sm"
                      >
                        Set total
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Batch Ledger Table */
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="card-title">Batches</h2>
            {canManage && (
              <button
                type="button"
                onClick={() => handleOpenUpdate('O+', 'add')}
                className="btn btn-secondary btn-sm"
              >
                Log a batch
              </button>
            )}
          </div>

          {batches.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">No batches logged yet</h3>
              <p className="mt-1 text-[13px]">Each delivery of blood bags is logged with its batch number and expiry date.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Batch</th>
                    <th scope="col" className="th">Blood group</th>
                    <th scope="col" className="th text-right">Units</th>
                    <th scope="col" className="th">Expires</th>
                    <th scope="col" className="th">Donor or camp</th>
                    <th scope="col" className="th">Logged by</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const expired = b.days_until_expiry !== null && b.days_until_expiry <= 0;
                    return (
                      <tr key={b.id} className="transition-colors hover:bg-raised/60">
                        <td className="td font-mono font-medium text-ink">{b.batch_number || `BATCH-${b.id}`}</td>
                        <td className="td">
                          <span className="badge badge-neutral font-mono">{b.blood_group}</span>
                        </td>
                        <td className="td text-right font-mono font-medium text-ink">{b.units}</td>
                        <td className="td">
                          {b.expiry_date ? (
                            <>
                              <span className={expired ? 'text-danger' : 'text-ink'}>{formatDate(b.expiry_date)}</span>
                              <span className="text-muted">
                                {b.days_until_expiry === null
                                  ? ''
                                  : b.days_until_expiry > 0
                                    ? ` · ${b.days_until_expiry} days left`
                                    : ' · expired'}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted">Not recorded</span>
                          )}
                        </td>
                        <td className="td">{b.donor_name || 'Not recorded'}</td>
                        <td className="td">{b.recorded_by_name || 'Not recorded'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Add / Update Blood Units */}
      <Modal
        open={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        title={`${modalTitle} · ${updateForm.blood_group}`}
        subtitle="Each change is saved with the batch's expiry date."
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div>
            <label htmlFor="stock-group" className="label">Blood group</label>
            <select
              id="stock-group"
              value={updateForm.blood_group}
              onChange={(e) => setUpdateForm({ ...updateForm, blood_group: e.target.value })}
              className="input font-mono font-medium"
            >
              {GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </select>
          </div>

          <div>
            <p className="label">Change</p>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Change">
              {ACTIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={updateForm.action === a.id}
                  onClick={() =>
                    setUpdateForm({ ...updateForm, action: a.id, units: a.id === 'set' ? 10 : 2 })
                  }
                  className={`seg ${updateForm.action === a.id ? 'seg-active' : ''}`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="stock-units" className="label">Units</label>
            <input
              id="stock-units"
              type="number"
              min={updateForm.action === 'set' ? 0 : 1}
              required
              value={updateForm.units}
              onChange={(e) => setUpdateForm({ ...updateForm, units: e.target.value })}
              className="input font-mono font-medium"
            />
            <p className="field-hint">One unit is about 450 ml of whole blood.</p>
          </div>

          {updateForm.action !== 'deduct' && (
            <div>
              <label htmlFor="stock-expiry" className="label">Expiry date</label>
              <input
                id="stock-expiry"
                type="date"
                required
                value={updateForm.expiry_date}
                onChange={(e) => setUpdateForm({ ...updateForm, expiry_date: e.target.value })}
                className="input"
              />
              <p className="field-hint">Whole blood keeps for 35 days at 2°C to 6°C.</p>
            </div>
          )}

          <div>
            <label htmlFor="stock-source" className="label">
              Donor or camp <span className="font-normal text-faint">(optional)</span>
            </label>
            <input
              id="stock-source"
              type="text"
              placeholder="Donor 104, or the name of the camp"
              value={updateForm.donor_name}
              onChange={(e) => setUpdateForm({ ...updateForm, donor_name: e.target.value })}
              className="input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowUpdateModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={modalLoading} className="btn btn-primary">
              {modalLoading ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default BloodStockDashboard;
