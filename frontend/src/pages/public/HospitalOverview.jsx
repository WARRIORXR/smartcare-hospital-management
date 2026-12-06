/**
 * src/pages/public/HospitalOverview.jsx
 * --------------------------------------
 * Public welcome page (/): what the portal does for patients, the five parts
 * of a visit, and the sign-in entry for each workspace.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BedDouble, CalendarClock, ClipboardList, Clock3, Droplets, FileText, Receipt, Stethoscope, Ticket, UserRound,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../../components/common/Navbar';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import PageTitle from '../../components/common/PageTitle';
import QueuePreview from '../../components/common/QueuePreview';

const NAV_LINKS = [
  { label: 'Live OPD queues', path: '/patient/book-token', role: 'patient' },
  { label: 'Doctors', path: '/patient/doctors', role: 'patient' },
  { label: 'Blood stock', path: '/bloodbank/stock', role: 'bloodbank_staff' },
  { label: 'Ward beds', path: '/beds', role: 'reception' },
];

const FACTS = [
  { icon: Clock3, text: 'Live queue position, refreshed every 5 seconds' },
  { icon: Bell, text: 'An alert when you are three places from your turn' },
  { icon: CalendarClock, text: 'Advance slots up to 30 days ahead' },
  { icon: FileText, text: 'Prescriptions, lab reports and bills in one place' },
];

const VISIT_PARTS = [
  {
    icon: Ticket,
    title: 'OPD token',
    text: 'Pick a specialist, see the live queue, and take a same-day token or a slot up to 30 days ahead.',
    path: '/patient/book-token',
    role: 'patient',
  },
  {
    icon: FileText,
    title: 'Prescriptions and lab reports',
    text: 'Doctors write prescriptions and visit notes, and attach lab reports to your record.',
    path: '/records',
    role: 'patient',
  },
  {
    icon: BedDouble,
    title: 'Ward admission',
    text: 'A doctor admits a patient from the OPD queue and a bed is assigned automatically.',
    path: '/beds',
    role: 'reception',
  },
  {
    icon: Droplets,
    title: 'Blood bank',
    text: 'Stock for eight blood groups, a donor registry, and emergency requests.',
    path: '/bloodbank/stock',
    role: 'bloodbank_staff',
  },
  {
    icon: Receipt,
    title: 'Billing and receipts',
    text: 'Itemised invoices for consultation and ward stay, with a PDF receipt.',
    path: '/billing',
    role: 'patient',
  },
];

const WORKSPACES = [
  {
    icon: UserRound,
    role: 'patient',
    title: 'Patient portal',
    text: 'Book tokens and slots, follow the queue, and download your records and receipts.',
    link: 'Open patient portal',
    path: '/patient/dashboard',
  },
  {
    icon: Stethoscope,
    role: 'doctor',
    title: 'Doctor',
    text: 'Call the next patient, write prescriptions, and admit from the queue.',
    link: 'Open doctor workspace',
    path: '/doctor/dashboard',
  },
  {
    icon: ClipboardList,
    role: 'reception',
    title: 'Reception',
    text: 'Issue walk-in tokens, manage beds, and settle bills.',
    link: 'Open reception desk',
    path: '/reception/dashboard',
  },
  {
    icon: Droplets,
    role: 'bloodbank_staff',
    title: 'Blood bank',
    text: 'Track stock for eight blood groups, manage donors, and fulfil requests.',
    link: 'Open blood bank',
    path: '/bloodbank/stock',
  },
];

const HospitalOverview = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();

  // Signed-in visitors go straight to the page; others are sent to sign-in first,
  // with the role that can open it pre-selected on the demo form.
  const targetFor = (path, role) => {
    if (isAuthenticated && user) return path;
    const query = new URLSearchParams();
    query.set('next', path);
    if (role) query.set('role', role);
    return `/login?${query.toString()}`;
  };

  const navLinks = (
    <>
      <span className="flex h-8 shrink-0 items-center px-3 text-sm font-medium text-ink">Overview</span>
      {NAV_LINKS.map((link) => (
        <Link
          key={link.path}
          to={targetFor(link.path, link.role)}
          className="flex h-8 shrink-0 items-center rounded-md px-3 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          {link.label}
        </Link>
      ))}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-card">
      <PageTitle title="SmartCare Hospital" />

      <header className="sticky top-0 z-40 border-b border-hairline bg-card/95 backdrop-blur">
        <div className="page">
          <div className="flex h-14 items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-6">
              <Link to="/" className="shrink-0" aria-label="SmartCare Hospital home">
                <BrandLogo />
              </Link>
              <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Site">
                {navLinks}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <LanguageSwitcher className="hidden sm:inline-flex" />
              {isAuthenticated && user ? (
                <Link to={getDashboardPath(user.role)} className="btn btn-primary">Go to my portal</Link>
              ) : (
                <>
                  <Link to="/login" className="btn btn-quiet">Sign in</Link>
                  <Link to="/register" className="btn btn-primary">Register</Link>
                </>
              )}
            </div>
          </div>
          <nav className="-mx-4 flex items-center gap-0.5 scroll-x border-t border-hairline px-4 py-1 lg:hidden" aria-label="Site">
            {navLinks}
          </nav>
        </div>
      </header>

      {/* Hero: what the portal does, next to the product itself */}
      <section className="page pb-12 pt-10 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-16">
          <div>
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl">
              Take a token online and arrive when it's your turn.
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg leading-7 text-muted">
              SmartCare Hospital's patient portal shows your live queue position, alerts you when you're three places
              away, and keeps your prescriptions, lab reports and bills together. The same record follows you through
              the ward, the blood bank and the billing desk.
            </p>

            <div className="mt-7 flex flex-wrap gap-2">
              {isAuthenticated && user ? (
                <Link to={getDashboardPath(user.role)} className="btn btn-primary btn-lg">Go to my portal</Link>
              ) : (
                <>
                  <Link to={targetFor('/patient/book-token', 'patient')} className="btn btn-primary btn-lg">
                    Book an OPD token
                  </Link>
                  <Link to={targetFor('/patient/doctors', 'patient')} className="btn btn-secondary btn-lg">
                    Find a doctor
                  </Link>
                </>
              )}
            </div>

            <ul className="mt-9 grid gap-x-8 gap-y-4 border-t border-hairline pt-6 sm:grid-cols-2">
              {FACTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3 text-sm leading-5 text-ink">
                  <Icon size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-faint" />
                  {text}
                </li>
              ))}
            </ul>
          </div>

          <QueuePreview className="mx-auto w-full max-w-[560px]" />
        </div>
      </section>

      {/* The five parts of a visit */}
      <section className="border-t border-hairline bg-page">
        <div className="page py-12">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">What the portal covers</h2>
          <p className="mt-1 text-sm text-muted">Five parts of a hospital visit, all writing to the same patient record.</p>

          <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
            {VISIT_PARTS.map(({ icon: Icon, title, text, path, role }) => (
              <Link key={title} to={targetFor(path, role)} className="group block rounded-lg">
                <Icon size={18} strokeWidth={1.5} className="text-muted" />
                <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-sm leading-5 text-muted">{text}</p>
                <span className="mt-2 inline-block text-sm font-medium text-cobalt">Open</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Sign-in entry for each workspace */}
      <section className="border-t border-hairline bg-card">
        <div className="page py-12">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Sign in to your workspace</h2>
            <p className="text-sm text-muted">Patients register themselves. Staff accounts are issued by the hospital administrator.</p>
          </div>

          <div className="card mt-6 overflow-hidden">
            <div className="grid gap-px bg-hairline sm:grid-cols-2 lg:grid-cols-4">
              {WORKSPACES.map(({ icon: Icon, role, title, text, link, path }) => (
                <Link
                  key={role}
                  to={targetFor(path, role)}
                  className="group flex flex-col bg-card p-5 transition-colors hover:bg-raised"
                >
                  <Icon size={18} strokeWidth={1.5} className="text-muted" />
                  <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
                  <p className="mt-1 flex-1 text-sm leading-5 text-muted">{text}</p>
                  <span className="mt-4 inline-block text-sm font-medium text-cobalt">{link}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-hairline bg-card">
        <div className="page flex flex-col gap-3 py-6 text-xs text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>SmartCare Hospital. Demo with synthetic data; no real patient records.</p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="font-medium text-muted transition-colors hover:text-ink">Sign in</Link>
            <Link to="/register" className="font-medium text-muted transition-colors hover:text-ink">Register</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default HospitalOverview;
