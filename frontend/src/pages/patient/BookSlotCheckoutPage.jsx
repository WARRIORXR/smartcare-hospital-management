/**
 * src/pages/patient/BookSlotCheckoutPage.jsx
 * ------------------------------------------
 * Book an OPD visit: choose a doctor, a priority, a day within the next 30
 * and a time slot, or join the walk-in queue for a day. Days a doctor is on
 * leave and slots that are full cannot be chosen. The booked pass is then
 * shown as a printed token.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import hospitalService from '../../services/hospitalService';
import opdService from '../../services/opdService';
import { apiErrorMessage } from '../../services/api';
import PageLoader from '../../components/common/PageLoader';
import TokenTicket from '../../components/common/TokenTicket';
import { formatClock, formatDate, formatMoney, formatRoom, formatWeekday, humanize, tokenQrValue } from '../../utils/format';

const PRIORITY_OPTIONS = [
  { id: 'normal', label: 'Normal', desc: 'Join the queue in turn' },
  { id: 'senior_citizen', label: 'Senior citizen', desc: 'Age 60 and above' },
  { id: 'emergency', label: 'Emergency', desc: 'Seen first' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Local calendar date as YYYY-MM-DD
const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const getNextSevenDays = () => {
  const days = [];
  const base = new Date();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    days.push({
      iso: isoDate(d),
      dow: formatWeekday(d),
      dayNum: String(d.getDate()).padStart(2, '0'),
      tag: i === 0 ? 'Today' : MONTHS[d.getMonth()],
    });
  }
  return days;
};

const OPTION =
  'cursor-pointer rounded-lg p-3 text-left transition-colors shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]';

const BookSlotCheckoutPage = () => {
  const { doctorId } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const submittingRef = useRef(false);

  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');
  const [{ todayStr, maxDateStr, sevenDays }] = useState(() => {
    const now = new Date();
    const maxObj = new Date(now);
    maxObj.setDate(maxObj.getDate() + 30);
    return { todayStr: isoDate(now), maxDateStr: isoDate(maxObj), sevenDays: getNextSevenDays() };
  });

  const [doctors, setDoctors] = useState([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState(doctorId || '');
  const [priority, setPriority] = useState('normal');
  const [appointmentDate, setAppointmentDate] = useState(todayStr);
  const [timeSlot, setTimeSlot] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [slotsData, setSlotsData] = useState({ is_available: true, is_on_leave: false, leave_reason: null, slots: [] });
  const [slotRefreshKey, setSlotRefreshKey] = useState(0);

  const [pageLoading, setPageLoading] = useState(true);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedToken, setConfirmedToken] = useState(null);

  useEffect(() => {
    if (!isPatient) return;
    let active = true;
    hospitalService.getDoctors()
      .then((list) => {
        if (!active) return;
        const docs = Array.isArray(list) ? list : list?.results || [];
        setDoctors(docs);
        if (doctorId) {
          const match = docs.find((d) => String(d.id) === String(doctorId));
          if (match) {
            setSelectedDoctorId(String(match.id));
          } else {
            setSelectedDoctorId('');
            setError('Requested doctor was not found. Choose one from the list.');
          }
        } else if (docs.length > 0) {
          const firstAvail = docs.find((d) => d.is_available) || docs[0];
          setSelectedDoctorId((prev) => prev || String(firstAvail.id));
        }
      })
      .catch(() => {
        if (active) setError('Could not load the doctors. Try again.');
      })
      .finally(() => {
        if (active) setPageLoading(false);
      });
    return () => { active = false; };
  }, [isPatient, doctorId]);

  useEffect(() => {
    if (!isPatient || !selectedDoctorId || !appointmentDate) return;
    if (doctors.length > 0 && !doctors.some((d) => String(d.id) === String(selectedDoctorId))) return;
    let active = true;
    const loadSlots = async () => {
      try {
        setSlotsLoading(true);
        const res = await opdService.getDoctorSlots(selectedDoctorId, appointmentDate);
        if (active) setSlotsData(res || { is_available: true, is_on_leave: false, leave_reason: null, slots: [] });
      } catch {
        if (active) {
          setSlotsData({ is_available: true, is_on_leave: false, leave_reason: null, slots: [] });
          setError('Could not load consultation slots for that date. Please try again.');
        }
      } finally {
        if (active) setSlotsLoading(false);
      }
    };
    loadSlots();
    return () => { active = false; };
  }, [isPatient, selectedDoctorId, appointmentDate, slotRefreshKey, doctors]);

  if (authLoading) return <PageLoader />;
  if (!isPatient) return <Navigate to="/dashboard" replace />;

  const selectedDoctor = doctors.find((d) => String(d.id) === String(selectedDoctorId));
  const offDutyToday = Boolean(appointmentDate === todayStr && selectedDoctor && !selectedDoctor.is_available);
  const doctorIsOnLeaveOn = (iso) =>
    (selectedDoctor?.upcoming_leaves || []).some((lv) => iso >= lv.start_date && iso <= lv.end_date);
  const priorityLabel = PRIORITY_OPTIONS.find((p) => p.id === priority)?.label || humanize(priority);

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError('');

    if (!selectedDoctorId) {
      setError('Choose a doctor first.');
      return;
    }

    submittingRef.current = true;
    try {
      setSubmitting(true);
      const token = await opdService.generateToken({
        doctor: parseInt(selectedDoctorId, 10),
        priority,
        symptoms: symptoms.trim(),
        appointment_date: appointmentDate,
        time_slot: timeSlot,
      });
      setConfirmedToken(token);
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not book the slot. Check the details and try again.'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (confirmedToken) {
    const when = [
      formatDate(confirmedToken.appointment_date),
      confirmedToken.time_slot ? formatClock(confirmedToken.time_slot) : 'Any time',
    ].join(', ');

    return (
      <div className="page py-8">
        <div className="mx-auto max-w-[520px] space-y-6">
          <div>
            <h1 className="text-2xl font-medium tracking-[-0.015em] text-ink">
              {confirmedToken.is_advance_booking ? 'Slot booked' : 'Token issued'}
            </h1>
            <p className="mt-1 text-sm text-muted">
              Show this pass at the desk. Its queue position updates as patients are called.
            </p>
          </div>

          <TokenTicket
            tokenCode={confirmedToken.token_code}
            doctorName={confirmedToken.doctor_name}
            department={confirmedToken.department_name || selectedDoctor?.department_name}
            roomNumber={formatRoom(confirmedToken.room_number) || null}
            qrValue={tokenQrValue(confirmedToken)}
            facts={[
              { label: 'When', value: when },
              { label: 'Position', value: confirmedToken.queue_position ? `#${confirmedToken.queue_position}` : 'Set at the desk' },
              {
                label: 'Est. wait',
                value: confirmedToken.estimated_wait_minutes !== null && confirmedToken.estimated_wait_minutes !== undefined
                  ? `~${confirmedToken.estimated_wait_minutes} min`
                  : '—',
              },
            ]}
          />

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => navigate('/patient/tokens')} className="btn btn-primary">
              My passes
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmedToken(null);
                setSymptoms('');
                setTimeSlot('');
                setSlotRefreshKey((k) => k + 1);
              }}
              className="btn btn-secondary"
            >
              Book another
            </button>
          </div>
        </div>
      </div>
    );
  }

  const summary = [
    ['Patient', user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : user?.username],
    ['Doctor', selectedDoctor?.doctor_name || 'Not chosen yet'],
    ['Room', formatRoom(selectedDoctor?.room_number) || 'Not assigned'],
    ['When', `${formatDate(appointmentDate)}${timeSlot ? `, ${formatClock(timeSlot)}` : appointmentDate === todayStr ? ', any time today' : ''}`],
    ['Priority', priorityLabel],
  ];

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Book a slot</h1>
          <p className="page-desc">Choose a doctor, a day within the next 30 days, and a time.</p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-secondary">
            Today's queues
          </button>
          <button type="button" onClick={() => navigate('/patient/doctors')} className="btn btn-secondary">
            Doctors
          </button>
        </div>
      </div>

      {pageLoading ? (
        <PageLoader label="Finding the available slots" />
      ) : (
        <form onSubmit={handleConfirmBooking} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            {/* Doctor and priority */}
            <section className="card space-y-5 p-5">
              <h2 className="text-sm font-semibold text-ink">Doctor</h2>

              <div>
                <label htmlFor="slot-doctor" className="label">
                  Doctor
                </label>
                <select
                  id="slot-doctor"
                  value={selectedDoctorId}
                  onChange={(e) => {
                    setSelectedDoctorId(e.target.value);
                    setTimeSlot('');
                    setError('');
                  }}
                  className="input"
                >
                  <option value="">Choose a doctor</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.doctor_name}
                      {!d.is_available ? ' (Off duty today)' : ''}
                      {d.department_name ? ` · ${d.department_name}` : ''}
                      {d.waiting_patients_count ? ` · ${d.waiting_patients_count} waiting` : ''}
                    </option>
                  ))}
                </select>
                {selectedDoctor && (
                  <p className="field-hint">
                    {[formatRoom(selectedDoctor.room_number), `${selectedDoctor.avg_consult_minutes || 15} min per visit`, `₹${selectedDoctor.consultation_fee}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>

              <div>
                <p className="label">Priority</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Priority">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const active = priority === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setPriority(opt.id)}
                        className={`${OPTION} ${
                          active
                            ? 'bg-cobalt-tint shadow-[inset_0_0_0_1px_var(--color-accent)]'
                            : 'bg-card hover:bg-raised'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
                          {opt.label}
                          {active && <Check size={16} strokeWidth={1.5} className="text-cobalt" />}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-[18px] text-muted">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Day */}
            <section className="card space-y-4 p-5">
              <h2 className="text-sm font-semibold text-ink">Day</h2>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
                {sevenDays.map((d) => {
                  const selected = appointmentDate === d.iso;
                  const onLeave = doctorIsOnLeaveOn(d.iso);
                  return (
                    <button
                      key={d.iso}
                      type="button"
                      aria-pressed={selected}
                      disabled={onLeave}
                      onClick={() => {
                        setAppointmentDate(d.iso);
                        setTimeSlot('');
                      }}
                      className={`cursor-pointer rounded-lg py-2.5 text-center transition-colors shadow-[inset_0_0_0_1px_var(--color-hairline-strong)] disabled:opacity-45 ${
                        selected
                          ? 'bg-cobalt text-white shadow-none'
                          : onLeave
                            ? 'cursor-not-allowed bg-raised text-faint line-through'
                            : 'bg-card hover:bg-raised'
                      }`}
                    >
                      <span className="block text-[13px] leading-4">{d.dow}</span>
                      <span className="mt-0.5 block text-lg leading-6 font-medium">{d.dayNum}</span>
                      <span className={`block text-xs leading-4 ${selected ? 'text-white' : 'text-muted'}`}>
                        {onLeave ? 'Leave' : d.tag}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="slot-date" className="text-[13px] text-muted">
                  Or pick another day, up to 30 days ahead
                </label>
                <input
                  id="slot-date"
                  type="date"
                  min={todayStr}
                  max={maxDateStr}
                  value={appointmentDate}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setAppointmentDate(e.target.value);
                    setTimeSlot('');
                  }}
                  className="input w-auto font-mono"
                />
              </div>

              {offDutyToday && (
                <p role="alert" className="alert alert-warning">
                  {selectedDoctor?.doctor_name} is off duty today. Choose a future date above for advance booking.
                </p>
              )}

              {slotsData.is_on_leave && (
                <p role="alert" className="alert alert-danger">
                  {selectedDoctor?.doctor_name || 'This doctor'} is on leave on {formatDate(appointmentDate)}
                  {slotsData.leave_reason ? ` (${slotsData.leave_reason})` : ''}. Choose another day.
                </p>
              )}
            </section>

            {/* Time and notes */}
            <section className="card space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-ink">Time</h2>
                <span className="text-xs text-faint">{formatDate(appointmentDate)}</span>
              </div>

              {slotsLoading ? (
                <p className="text-[13px] text-muted">Loading the slots…</p>
              ) : (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Time">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={timeSlot === ''}
                    disabled={slotsData.is_on_leave || offDutyToday}
                    onClick={() => setTimeSlot('')}
                    className={`seg ${timeSlot === '' ? 'seg-active' : ''}`}
                  >
                    Any time, walk-in queue
                  </button>
                  {(slotsData.slots || []).map((slot) => {
                    const chosen = timeSlot === slot.time_slot;
                    const full = !slot.available;
                    return (
                      <button
                        key={slot.time_slot}
                        type="button"
                        role="radio"
                        aria-checked={chosen}
                        disabled={full || slotsData.is_on_leave || offDutyToday}
                        onClick={() => setTimeSlot(slot.time_slot)}
                        title={`${slot.booked_count} of ${slot.capacity} booked`}
                        className={`seg ${chosen ? 'seg-active' : ''} ${full ? 'cursor-not-allowed opacity-45' : ''}`}
                      >
                        <span className="font-mono">
                          {String(slot.time_slot).includes('-') ? slot.time_slot : formatClock(slot.time_slot)}
                        </span>
                        <span className="ml-1.5 text-muted">
                          {full ? 'Full' : `${slot.booked_count}/${slot.capacity}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label htmlFor="slot-notes" className="label">
                  Reason for the visit <span className="font-normal text-faint">(optional)</span>
                </label>
                <textarea
                  id="slot-notes"
                  rows={3}
                  placeholder="Symptoms, or the reason for a follow-up"
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  className="input resize-none"
                />
              </div>
            </section>
          </div>

          {/* Summary */}
          <aside className="card space-y-4 p-5 lg:sticky lg:top-24">
            <h2 className="text-sm font-medium text-ink">Your visit</h2>

            <dl className="space-y-2.5 text-sm">
              {summary.map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted">{label}</dt>
                  <dd className="min-w-0 text-right text-ink">{value}</dd>
                </div>
              ))}
              <div className="flex items-start justify-between gap-4 border-t border-hairline pt-3">
                <dt className="shrink-0 font-medium text-ink">Consultation fee</dt>
                <dd className="token-code text-xl text-ink">
                  {selectedDoctor?.consultation_fee !== undefined ? formatMoney(selectedDoctor.consultation_fee) : '—'}
                </dd>
              </div>
            </dl>

            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedDoctorId || slotsData.is_on_leave || offDutyToday}
              className="btn btn-primary w-full"
            >
              {submitting ? 'Booking…' : timeSlot || appointmentDate > todayStr ? 'Book this slot' : 'Get a token'}
            </button>
          </aside>
        </form>
      )}
    </div>
  );
};

export default BookSlotCheckoutPage;
