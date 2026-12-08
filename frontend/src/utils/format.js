/**
 * src/utils/format.js
 * -------------------
 * One format each for times, dates and money across the interface.
 */

const TIME = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' });
const DATE = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const WEEKDAY = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
const MONEY = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

const safe = (formatter, value) => {
  if (value === null || value === undefined || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return formatter.format(date);
};

/** 10:42 am */
export const formatTime = (value) => safe(TIME, value);

/** 06 Dec 2026 */
export const formatDate = (value) => safe(DATE, value);

/** 06 Dec, 10:42 am */
export const formatDateTime = (value) => safe(DATE_TIME, value);

/** Mon */
export const formatWeekday = (value) => safe(WEEKDAY, value);

/** 2026-12-06 in the local time zone, the form a date input gives and takes */
export const toDateInput = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Accepts "10:30", "10:30:00" or a full date/time and returns 10:30 am */
export const formatClock = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value);
  const short = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (short) return TIME.format(new Date(2000, 0, 1, Number(short[1]), Number(short[2])));
  return formatTime(text);
};

/** ₹1,200.00 */
export const formatMoney = (value) => MONEY.format(Number(value) || 0);

/** "in_progress" -> "In progress"; missing values stay "—" */
export const humanize = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value).replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
