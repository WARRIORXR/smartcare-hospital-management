/**
 * src/pages/admin/AdminDashboard.jsx
 * ----------------------------------
 * Hospital analytics for the administrator (/admin and /admin/analytics):
 * today's tokens, the week's OPD attendance, tokens by status and clinic,
 * beds by ward, blood stock, and the audit log of record access.
 * Exports the figures as CSV or PDF. Refreshes every 15 seconds.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { RotateCw, Siren } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import hospitalService from '../../services/hospitalService';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip } from 'chart.js';
import { Line } from 'react-chartjs-2';
import PageLoader from '../../components/common/PageLoader';
import { usePolling } from '../../hooks/usePolling';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, formatTime } from '../../utils/format';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip);
ChartJS.defaults.font.family = "'Instrument Sans', 'Noto Sans', 'system-ui', sans-serif";

const MUTED = '#5A5147';
const HAIRLINE = '#E5DFD3';
const COBALT = '#1453D6';

const ROW = 'grid grid-cols-[minmax(80px,140px)_minmax(0,1fr)_auto] items-center gap-3 text-sub';

// One labelled bar in a list of figures.
const BarRow = ({ label, value, max, color = 'bg-cobalt' }) => {
  const pct = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <li className={ROW}>
      <span className="truncate text-ink" title={label}>
        {label}
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-raised">
        <span className={`block h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="min-w-8 text-right font-mono text-ink">{value}</span>
    </li>
  );
};

// Occupied and free beds of one ward in a single bar.
const WardRow = ({ label, occupied, available }) => {
  const total = Number(occupied) + Number(available);
  return (
    <li className={ROW}>
      <span className="truncate text-ink" title={label}>
        {label}
      </span>
      <span className="flex h-2 overflow-hidden rounded-full bg-raised">
        {total > 0 && (
          <>
            <span className="h-full bg-danger" style={{ width: `${(Number(occupied) / total) * 100}%` }} />
            <span className="h-full bg-success" style={{ width: `${(Number(available) / total) * 100}%` }} />
          </>
        )}
      </span>
      <span className="min-w-14 whitespace-nowrap text-right font-mono text-ink">
        {occupied} of {total}
      </span>
    </li>
  );
};

const Panel = ({ title, desc, aside = null, children }) => (
  <section className="card p-5">
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-medium text-ink">{title}</h2>
        {desc && <p className="mt-0.5 text-sub text-muted">{desc}</p>}
      </div>
      {aside}
    </div>
    {children}
  </section>
);

const STATUS_COLORS = ['bg-cobalt', 'bg-ink/75', 'bg-muted/70', 'bg-faint/65', 'bg-hairline-strong'];

const AUDIT_BADGE = (action) => {
  const act = String(action || '').toUpperCase();
  if (act.includes('DENIED') || act.includes('FAIL')) return 'badge-danger';
  if (act === 'CREATE') return 'badge-success';
  if (act === 'DOWNLOAD' || act === 'EXPORT') return 'badge-warning';
  if (act === 'VIEW') return 'badge-accent';
  return 'badge-neutral';
};

const AdminDashboard = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const isAnalyticsRoute = location.pathname.includes('/analytics');

  const [analytics, setAnalytics] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState('all'); // 'all' | 'phi' | 'denied'
  const [exportingFormat, setExportingFormat] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState(() => new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);

  const isAuthorizedAdmin = Boolean(isAuthenticated && user && (user.role === 'admin' || user.is_staff));

  const fetchAnalytics = useCallback(async () => {
    try {
      const [data, logsData] = await Promise.all([
        hospitalService.getAdminAnalytics(),
        hospitalService.getAuditLogs().catch(() => []),
      ]);
      setError(null);
      setAnalytics(data);
      setAuditLogs(Array.isArray(logsData) ? logsData : logsData?.results || []);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('Failed to load admin analytics', err);
      setError('Could not load the hospital figures. Check the connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedAdmin) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) fetchAnalytics();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin, fetchAnalytics]);

  // Figures every 15 seconds while auto-refresh is on and the tab is visible
  usePolling(fetchAnalytics, 15000, isAuthorizedAdmin && autoRefresh);

  // Defensive Guard: Only Admin can access
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthorizedAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const exportReport = async (format) => {
    setExportingFormat(format);
    try {
      if (format === 'csv') await hospitalService.downloadAnalyticsCsv();
      else await hospitalService.downloadAnalyticsPdf();
    } catch (err) {
      console.error(`Failed to export ${format.toUpperCase()} report.`, err);
      showToast(`Could not export the ${format.toUpperCase()} report.`, 'error');
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredAuditLogs = auditLogs.filter((log) => {
    const act = (log.action || '').toUpperCase();
    if (auditFilter === 'phi' && !['VIEW', 'CREATE', 'UPDATE', 'DOWNLOAD', 'EXPORT'].includes(act)) {
      return false;
    }
    if (auditFilter === 'denied' && !act.includes('DENIED') && !act.includes('FAIL')) {
      return false;
    }
    if (!auditSearch.trim()) return true;
    const q = auditSearch.toLowerCase();
    return (
      (log.actor_username || '').toLowerCase().includes(q) ||
      (log.action || '').toLowerCase().includes(q) ||
      (log.resource_type || '').toLowerCase().includes(q) ||
      (log.patient_code || '').toLowerCase().includes(q) ||
      (log.details || '').toLowerCase().includes(q)
    );
  });

  const kpis = analytics?.summary_kpis;
  const charts = analytics?.charts;
  const lowStockAlerts = analytics?.alerts?.low_blood_stock || [];

  const trend = charts?.daily_token_trend || {};
  const trendHasData = (trend.data || []).some((v) => Number(v) > 0);
  const trendData = {
    labels: trend.labels || [],
    datasets: [
      {
        data: trend.data || [],
        borderColor: COBALT,
        borderWidth: 2,
        pointRadius: 2.5,
        pointBackgroundColor: COBALT,
        pointBorderColor: '#FDFBF7',
        pointBorderWidth: 1.5,
        tension: 0.25,
      },
    ],
  };
  const trendOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (context) => `${context.raw} tokens` } },
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: { precision: 0, color: MUTED, font: { size: 12 } },
        grid: { color: HAIRLINE },
        border: { display: false },
      },
      x: {
        ticks: { color: MUTED, font: { size: 12 } },
        grid: { display: false },
        border: { display: false },
      },
    },
  };

  const byStatus = charts?.token_status_distribution || {};
  const byClinic = charts?.department_tokens || {};
  const wardOccupancy = charts?.ward_occupancy || {};
  const bloodStock = charts?.blood_stock_levels || {};
  const maxOf = (values) => Math.max(0, ...(values || []).map(Number));
  const busiest = Math.max(0, ...(trend.data || []).map(Number));

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <p className="mb-1 text-sub text-muted">Updated {formatTime(lastRefreshed)}</p>
          <h1 className="page-title">{isAnalyticsRoute ? 'Analytics' : 'Operations and audit'}</h1>
          <p className="page-desc">Queues, beds, blood stock and audit activity across the hospital.</p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={() => exportReport('csv')} disabled={exportingFormat === 'csv'} className="btn btn-secondary">
            {exportingFormat === 'csv' ? 'Exporting…' : 'Export CSV'}
          </button>
          <button type="button" onClick={() => exportReport('pdf')} disabled={exportingFormat === 'pdf'} className="btn btn-secondary">
            {exportingFormat === 'pdf' ? 'Exporting…' : 'Export PDF'}
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            aria-pressed={autoRefresh}
            className={`btn btn-quiet ${autoRefresh ? 'text-cobalt' : ''}`}
          >
            {autoRefresh ? 'Auto-refresh on' : 'Auto-refresh off'}
          </button>
          <button type="button" onClick={() => fetchAnalytics()} className="btn btn-quiet">
            <RotateCw size={16} strokeWidth={1.5} />
            Refresh
          </button>
          <button type="button" onClick={() => navigate('/admin/manage')} className="btn btn-primary">
            Staff and clinics
          </button>
        </div>
      </div>

      {lowStockAlerts.length > 0 && (
        <div
          role="alert"
          className="alert alert-danger flex-col sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Siren size={16} strokeWidth={1.5} className="mt-px shrink-0 text-danger" />
            <p>
              <span className="font-medium">
                {lowStockAlerts.length} {lowStockAlerts.length === 1 ? 'blood group is' : 'blood groups are'} below 3 units:
              </span>{' '}
              {lowStockAlerts.map((a) => `${a.blood_group} (${a.units_available})`).join(', ')}. Call donors of these groups, or add
              stock.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
            <button type="button" onClick={() => navigate('/bloodbank/donors')} className="btn btn-secondary btn-sm">
              Call donors
            </button>
            <button type="button" onClick={() => navigate('/bloodbank/stock')} className="btn btn-primary btn-sm">
              Blood stock
            </button>
          </div>
        </div>
      )}

      {loading && !analytics && <PageLoader label="Preparing the hospital figures" />}

      {error && !analytics && (
        <div className="alert alert-danger">
          <p>
            {error}{' '}
            <button type="button" onClick={fetchAnalytics} className="cursor-pointer font-medium text-cobalt hover:underline">
              Try again
            </button>
          </p>
        </div>
      )}

      {analytics && (
        <>
          <div className="stat-row">
            <div className="stat">
              <p className="stat-label">Tokens today</p>
              <p className="stat-value">{kpis?.total_tokens_today ?? 0}</p>
              <p className="stat-hint">
                {kpis?.waiting_tokens ?? 0} waiting · {kpis?.called_tokens ?? 0} called · {kpis?.completed_tokens ?? 0} completed
              </p>
            </div>
            <div className="stat">
              <p className="stat-label">Average wait</p>
              <p className="stat-value">{kpis?.average_waiting_time_display ?? '—'}</p>
              <p className="stat-hint">per patient today</p>
            </div>
            <div className="stat">
              <p className="stat-label">Busiest clinic</p>
              <p className="stat-value truncate text-2xl sm:text-3xl" title={kpis?.busiest_department?.name}>
                {kpis?.busiest_department?.name || '—'}
              </p>
              <p className="stat-hint">{kpis?.busiest_department?.tokens_count ?? 0} tokens</p>
            </div>
            <div className="stat">
              <p className="stat-label">Beds occupied</p>
              <p className="stat-value">
                {kpis?.occupied_beds ?? 0}
                <span className="ml-1.5 text-base font-normal text-muted">of {kpis?.total_beds ?? 0}</span>
              </p>
              <p className="stat-hint">
                {kpis?.bed_occupancy_percentage ?? 0}% · {kpis?.available_beds ?? 0} free
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Panel
              title="OPD attendance, last 7 days"
              desc="Tokens issued each day across all clinics"
              aside={busiest > 0 && <span className="text-sub text-muted">Busiest day: {busiest} tokens</span>}
            >
              <div className="h-56 w-full">
                {trendHasData ? (
                  <Line data={trendData} options={trendOptions} />
                ) : (
                  <p className="pt-20 text-center text-sub text-muted">No tokens were issued in the last 7 days</p>
                )}
              </div>
            </Panel>

            <Panel title="Tokens today by status" desc="Where today's patients are in the queue">
              {(byStatus.labels || []).length === 0 ? (
                <p className="pt-20 text-center text-sub text-muted">No tokens were issued today</p>
              ) : (
                <ul className="space-y-3">
                  {(byStatus.labels || []).map((label, idx) => (
                    <BarRow
                      key={label}
                      label={label}
                      value={Number(byStatus.data?.[idx]) || 0}
                      max={maxOf(byStatus.data)}
                      color={STATUS_COLORS[idx % STATUS_COLORS.length]}
                    />
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Panel title="Tokens by clinic" desc="Today's tokens for each department">
              {(byClinic.labels || []).length === 0 ? (
                <p className="pt-16 text-center text-sub text-muted">No tokens were issued today</p>
              ) : (
                <ul className="space-y-3">
                  {(byClinic.labels || []).map((label, idx) => (
                    <BarRow key={label} label={label} value={Number(byClinic.data?.[idx]) || 0} max={maxOf(byClinic.data)} />
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Beds by ward" desc="Occupied vs available beds in each ward">
              {(wardOccupancy.labels || []).length === 0 ? (
                <p className="pt-16 text-center text-sub text-muted">No wards have beds yet</p>
              ) : (
                <ul className="space-y-3">
                  {(wardOccupancy.labels || []).map((label, idx) => (
                    <WardRow
                      key={label}
                      label={label}
                      occupied={Number(wardOccupancy.occupied?.[idx]) || 0}
                      available={Number(wardOccupancy.available?.[idx]) || 0}
                    />
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Blood stock" desc="Units on hand · groups under 3 marked red">
              <ul className="space-y-3">
                {(bloodStock.labels || []).map((label, idx) => {
                  const units = Number(bloodStock.data?.[idx]) || 0;
                  return (
                    <BarRow key={label} label={label} value={units} max={Math.max(10, maxOf(bloodStock.data))} color={units < 3 ? 'bg-danger' : 'bg-cobalt'} />
                  );
                })}
              </ul>
            </Panel>
          </div>

          {/* Audit log */}
          <div className="card overflow-hidden">
            <div className="card-header gap-4">
              <div className="min-w-0">
                <h2 className="card-title">Audit log</h2>
                <p className="mt-0.5 text-sub text-muted">Who viewed, changed or was refused a patient record</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1" role="group" aria-label="Audit events">
                  {[
                    { id: 'all', label: 'All events' },
                    { id: 'phi', label: 'Record access' },
                    { id: 'denied', label: 'Refused' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={auditFilter === f.id}
                      onClick={() => setAuditFilter(f.id)}
                      className={`seg h-8 px-2.5 ${auditFilter === f.id ? 'seg-active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  aria-label="Search the audit log"
                  placeholder="Search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="input h-8 w-48 text-sub [&::-webkit-search-cancel-button]:appearance-none"
                />
              </div>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <div className="empty-state">
                <p className="text-sub">No audit events match</p>
              </div>
            ) : (
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-left text-sub">
                  <thead>
                    <tr>
                      <th scope="col" className="th">Time</th>
                      <th scope="col" className="th">User</th>
                      <th scope="col" className="th">Action</th>
                      <th scope="col" className="th">Record</th>
                      <th scope="col" className="th">Patient</th>
                      <th scope="col" className="th">IP address</th>
                      <th scope="col" className="th">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAuditLogs.slice(0, 40).map((log) => (
                      <tr key={log.id} className="transition-colors hover:bg-raised/60">
                        <td className="td whitespace-nowrap text-muted">{formatDateTime(log.created_at)}</td>
                        <td className="td whitespace-nowrap">
                          <span className="font-medium text-ink">{log.actor_username || 'system'}</span>
                          {log.actor_role && <span className="ml-1.5 text-muted">· {log.actor_role}</span>}
                        </td>
                        <td className="td whitespace-nowrap">
                          <span className={`badge ${AUDIT_BADGE(log.action)}`}>{log.action}</span>
                        </td>
                        <td className="td whitespace-nowrap font-mono text-ink">
                          {log.resource_type}
                          {log.resource_id ? ` #${log.resource_id}` : ''}
                        </td>
                        <td className="td whitespace-nowrap font-mono text-ink">{log.patient_code || '—'}</td>
                        <td className="td whitespace-nowrap font-mono text-muted">{log.ip_address || '—'}</td>
                        <td className="td max-w-xs truncate text-muted" title={log.details}>
                          {log.details || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredAuditLogs.length > 40 && (
                  <p className="border-t border-hairline px-5 py-2.5 text-xs text-muted">
                    Showing the latest 40 of {filteredAuditLogs.length} matching events.
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminDashboard;
