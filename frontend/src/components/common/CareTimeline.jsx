/**
 * src/components/common/CareTimeline.jsx
 * --------------------------------------
 * One patient's care as a single timeline, newest first: OPD visits, medical
 * records, ward admissions, blood requests and invoices. Shared by the care
 * journey page and the dialog staff open from other pages.
 */

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { formatDate, formatMoney, humanize } from '../../utils/format';

const TYPE_LABELS = {
  visit: 'OPD visit',
  record: 'Medical record',
  admission: 'Ward admission',
  blood: 'Blood request',
  invoice: 'Invoice',
};

const FILTERS = [
  { id: 'visit', label: 'Visits' },
  { id: 'record', label: 'Records' },
  { id: 'admission', label: 'Admissions' },
  { id: 'blood', label: 'Blood' },
  { id: 'invoice', label: 'Invoices' },
];

const list = (value) => (Array.isArray(value) ? value : []);

const timeOf = (value) => {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
};

// Room numbers arrive as "Room 101" or "101"; show either as "Room 101".
const roomText = (value) => {
  if (!value) return null;
  const text = String(value);
  return /^room\s/i.test(text) ? text : `Room ${text}`;
};

// The journey response arrives in five parts; merge them into one list of events.
const buildEvents = (journey) => {
  if (!journey) return [];
  const events = [];

  list(journey.module_1_opd).forEach((tk) => {
    const date = tk.appointment_date || tk.created_at || null;
    events.push({
      key: `visit-${tk.id}`,
      type: 'visit',
      at: timeOf(date),
      date,
      title: `Visit with ${tk.doctor_name || 'the doctor'}`,
      lines: [[tk.department_name, roomText(tk.room_number), tk.token_code].filter(Boolean).join(' · '), tk.symptoms].filter(
        Boolean
      ),
      badge: tk.status_display || (tk.status ? humanize(tk.status) : null),
    });
  });

  list(journey.module_4_records).forEach((rec) => {
    events.push({
      key: `record-${rec.id}`,
      type: 'record',
      at: timeOf(rec.created_at),
      date: rec.created_at || null,
      title: rec.title || 'Untitled record',
      lines: [rec.diagnosis ? `Diagnosis: ${rec.diagnosis}` : null, rec.doctor_name].filter(Boolean),
      badge: rec.record_type_display || (rec.record_type ? humanize(rec.record_type) : null),
      report: rec.has_attachment ? rec : null,
    });
  });

  const admission = (adm, active) => ({
    key: `admission-${adm.id ?? 'current'}`,
    type: 'admission',
    at: timeOf(adm.admission_date),
    date: adm.admission_date || null,
    title: `Admitted to ${adm.ward_name || 'a ward'}${adm.bed_number ? `, bed ${adm.bed_number}` : ''}`,
    lines: [
      adm.diagnosis ? `Diagnosis: ${adm.diagnosis}` : null,
      adm.attending_doctor_name ? `Under ${adm.attending_doctor_name}` : null,
    ].filter(Boolean),
    badge: active ? 'In the ward' : humanize(adm.status || 'discharged'),
    current: active,
  });

  const beds = journey.module_2_beds || {};
  const current = beds.active_admission;
  if (current) events.push(admission(current, true));
  list(beds.admissions_history).forEach((adm) => {
    if (current && adm.id !== undefined && String(adm.id) === String(current.id)) return;
    events.push(admission(adm, false));
  });

  list(journey.module_3_bloodbank).forEach((br) => {
    const date = br.created_at || br.required_by_date || null;
    const units = br.units_required === 1 ? 'unit' : 'units';
    events.push({
      key: `blood-${br.id}`,
      type: 'blood',
      at: timeOf(date),
      date,
      title: `${br.units_required ?? ''} ${units} of ${br.blood_group || ''}`.trim(),
      lines: [
        [br.priority ? humanize(br.priority) : null, br.purpose ? humanize(br.purpose) : null, br.hospital_ward]
          .filter(Boolean)
          .join(' · '),
      ].filter(Boolean),
      badge: br.status ? humanize(br.status) : null,
    });
  });

  list(journey.module_5_billing).forEach((inv) => {
    events.push({
      key: `invoice-${inv.id}`,
      type: 'invoice',
      at: timeOf(inv.created_at),
      date: inv.created_at || null,
      title: `${inv.invoice_number} · ${formatMoney(inv.total_amount)}`,
      lines: [],
      badge: inv.status ? humanize(inv.status) : null,
      receipt: inv,
    });
  });

  // Newest first; events without a date go last.
  return events.sort((a, b) => (b.at ?? -1) - (a.at ?? -1));
};

const badgeFor = (event) => {
  const text = String(event.badge || '').toLowerCase();
  if (event.current) return 'badge-danger';
  if (event.type === 'invoice') return text === 'paid' || text === 'fulfilled' ? 'badge-success' : text === 'unpaid' || text === 'pending' ? 'badge-warning' : 'badge-neutral';
  return 'badge-neutral';
};

const CareTimeline = ({ journey, downloadingKey = null, onDownloadReport, onDownloadInvoice }) => {
  const [filter, setFilter] = useState('all');
  const events = buildEvents(journey);
  const restricted = journey?.restricted_modules || {};
  const filters = FILTERS.filter((f) => !(f.id === 'record' && restricted.records) && !(f.id === 'invoice' && restricted.billing))
    .map((f) => ({ ...f, count: events.filter((e) => e.type === f.id).length }))
    .filter((f) => f.count > 0);
  const shown = filter === 'all' ? events : events.filter((e) => e.type === filter);

  if (events.length === 0) {
    return (
      <div className="empty-state">
        <h3 className="text-base font-medium text-ink">Nothing on record yet</h3>
        <p className="mt-1 text-sub">
          A visit, prescription, admission, blood request or invoice appears here as it happens.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1 border-b border-hairline px-5 py-3" role="group" aria-label="Show">
        <button
          type="button"
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
          className={`seg h-8 px-2.5 ${filter === 'all' ? 'seg-active' : ''}`}
        >
          All <span className="ml-1.5 font-mono text-muted">{events.length}</span>
        </button>
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`seg h-8 px-2.5 ${filter === f.id ? 'seg-active' : ''}`}
          >
            {f.label} <span className="ml-1.5 font-mono text-muted">{f.count}</span>
          </button>
        ))}
      </div>

      <ol className="px-5 py-5">
        {shown.map((ev, idx) => (
          <li key={ev.key} className="relative grid grid-cols-[80px_20px_minmax(0,1fr)] gap-x-3 pb-6 last:pb-0">
            <span className="pt-px text-right text-sub text-muted">
              {ev.date ? formatDate(ev.date) : 'Undated'}
            </span>

            <span aria-hidden="true" className="relative">
              {idx < shown.length - 1 && <span className="absolute inset-y-0 left-1/2 w-px bg-hairline" />}
              <span
                className={`absolute top-2 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full ring-4 ring-card ${
                  ev.current ? 'bg-danger' : 'bg-cobalt'
                }`}
              />
            </span>

            <div className="min-w-0">
              <p className="text-xs text-faint">{TYPE_LABELS[ev.type]}</p>
              <p className="mt-0.5 text-sm font-medium text-ink">{ev.title}</p>
              {ev.lines.map((line, i) => (
                <p key={i} className="mt-0.5 text-sub text-muted">
                  {line}
                </p>
              ))}

              {(ev.badge || ev.report || ev.receipt) && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {ev.badge && <span className={`badge ${badgeFor(ev)}`}>{ev.badge}</span>}
                  {ev.report && onDownloadReport && (
                    <button
                      type="button"
                      onClick={() => onDownloadReport(ev.report)}
                      disabled={downloadingKey === `rec-${ev.report.id}`}
                      className="btn btn-secondary btn-sm"
                    >
                      <Download size={16} strokeWidth={1.5} />
                      Report
                    </button>
                  )}
                  {ev.receipt && onDownloadInvoice && (
                    <button
                      type="button"
                      onClick={() => onDownloadInvoice(ev.receipt)}
                      disabled={downloadingKey === `inv-${ev.receipt.id}`}
                      className="btn btn-secondary btn-sm"
                    >
                      <Download size={16} strokeWidth={1.5} />
                      Receipt
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};

export default CareTimeline;
