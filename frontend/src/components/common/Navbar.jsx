/**
 * src/components/common/Navbar.jsx
 * --------------------------------
 * Top navigation for signed-in pages: brand, the role's sections,
 * the language switcher and the signed-in user.
 */

import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  BedDouble, ChartColumn, ClipboardPen, Droplets, FileText, Inbox, LayoutDashboard,
  Menu, MonitorPlay, Receipt, ReceiptText, Route, Stethoscope, Ticket, TicketCheck,
  UserCog, Users, X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';

const ROLE_LABEL = {
  patient: 'Patient',
  doctor: 'Doctor',
  reception: 'Reception',
  admin: 'Administrator',
  bloodbank_staff: 'Blood bank',
};

const NAV = {
  patient: [
    { path: '/patient/dashboard', label: 'Portal', icon: LayoutDashboard },
    { path: '/patient/book-token', labelKey: 'navBookToken', icon: Ticket },
    { path: '/patient/doctors', labelKey: 'ovNavDoctors', icon: Stethoscope },
    { path: '/patient/tokens', labelKey: 'navMyPasses', icon: TicketCheck },
    { path: '/patient/journey', labelKey: 'portalCareJourney', icon: Route },
    { path: '/records', labelKey: 'medicalRecordsTitle', icon: FileText },
    { path: '/billing', labelKey: 'billingTitle', icon: Receipt },
  ],
  doctor: [
    { path: '/doctor/dashboard', label: 'OPD queue', icon: LayoutDashboard },
    { path: '/records/new', label: 'Write a record', icon: ClipboardPen },
    { path: '/records', label: 'Records', icon: FileText },
    { path: '/beds/inpatients', label: 'Inpatients', icon: BedDouble },
    { path: '/bloodbank/requests', label: 'Blood requests', icon: Droplets },
    { path: '/billing', label: 'Billing', icon: Receipt },
    { path: '/display', label: 'TV display', icon: MonitorPlay },
  ],
  reception: [
    { path: '/reception/dashboard', label: 'Reception', icon: LayoutDashboard },
    { path: '/beds', label: 'Ward beds', icon: BedDouble },
    { path: '/beds/inpatients', label: 'Inpatients', icon: BedDouble },
    { path: '/billing/new', label: 'New invoice', icon: ReceiptText },
    { path: '/billing', label: 'Invoices', icon: Receipt },
    { path: '/bloodbank/requests', label: 'Blood requests', icon: Droplets },
    { path: '/display', label: 'TV display', icon: MonitorPlay },
  ],
  bloodbank_staff: [
    { path: '/bloodbank/stock', labelKey: 'navBloodStock', icon: Droplets },
    { path: '/bloodbank/requests', labelKey: 'navBloodRequests', icon: Inbox },
    { path: '/bloodbank/donors', labelKey: 'navDonors', icon: Users },
  ],
  admin: [
    { path: '/admin/dashboard', labelKey: 'navAnalytics', icon: ChartColumn },
    { path: '/admin/manage', label: 'Staff and clinics', icon: UserCog },
    { path: '/beds', label: 'Ward beds', icon: BedDouble },
    { path: '/bloodbank', label: 'Blood bank', icon: Droplets },
    { path: '/billing', label: 'Billing', icon: Receipt },
    { path: '/display', label: 'TV display', icon: MonitorPlay },
  ],
};

/** Flat cobalt tile with the SmartCare cross, matching /favicon.svg. */
export const BrandMark = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
    <rect width="32" height="32" rx="8" fill="var(--color-accent)" />
    <path d="M16 9.5v13M9.5 16h13" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export const BrandLogo = () => {
  const { t } = useLanguage();
  return (
    <span className="flex select-none items-center gap-2 whitespace-nowrap">
      <BrandMark />
      <span className="text-base font-medium tracking-[-0.01em] text-ink">{t('brand')}</span>
    </span>
  );
};

const Navbar = () => {
  const { user, logout, getDashboardPath } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  if (!user) return null;

  const links = (NAV[user.role] || [{ path: getDashboardPath(user.role), label: 'Home', icon: LayoutDashboard }]).map(
    (link) => (link.labelKey ? { ...link, label: t(link.labelKey) } : link)
  );

  // An exact match wins, so "/beds" is not also marked active on "/beds/inpatients".
  const exact = links.find((l) => l.path === location.pathname);
  const isCurrent = (path) => (exact ? exact.path === path : location.pathname.startsWith(`${path}/`));

  const go = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/login');
  };

  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username;
  const roleLine = `${ROLE_LABEL[user.role] || user.role}${user.patient_id ? ` · ${user.patient_id}` : ''}`;

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-card">
      <div className="page flex h-14 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-6">
          <button
            type="button"
            onClick={() => go(getDashboardPath(user.role))}
            className="flex shrink-0 cursor-pointer items-center gap-2"
            aria-label="SmartCare home"
          >
            <BrandLogo />
          </button>

          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Sections">
            {links.map((link) => (
              <Link
                key={link.path}
                to={link.path}
                aria-current={isCurrent(link.path) ? 'page' : undefined}
                className={`flex h-8 items-center rounded-md px-3 text-sm transition-colors cursor-pointer ${
                  isCurrent(link.path)
                    ? 'bg-cobalt-tint font-medium text-cobalt'
                    : 'text-muted hover:bg-raised hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <LanguageSwitcher className="hidden sm:inline-flex" />

          <div className="hidden text-right leading-tight md:block">
            <p className="text-sm font-medium text-ink">{fullName}</p>
            <p className="text-xs text-faint">{roleLine}</p>
          </div>

          <button type="button" onClick={handleLogout} className="btn btn-quiet btn-sm hidden sm:inline-flex">
            {t('signOut')}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            className="btn btn-secondary btn-sm w-8 justify-center p-0 xl:hidden"
          >
            {menuOpen ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-hairline bg-card xl:hidden">
          <nav className="page flex flex-col gap-0.5 py-3" aria-label="Sections">
            {links.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  onClick={() => setMenuOpen(false)}
                  aria-current={isCurrent(link.path) ? 'page' : undefined}
                  className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm cursor-pointer ${
                    isCurrent(link.path) ? 'bg-cobalt-tint font-medium text-cobalt' : 'text-ink hover:bg-raised'
                  }`}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  {link.label}
                </Link>
              );
            })}

            <div className="mt-2 flex items-center border-t border-hairline pt-3 sm:hidden">
              <LanguageSwitcher />
            </div>

            <button type="button" onClick={handleLogout} className="btn btn-secondary mt-2 w-full">
              {t('signOut')}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
};

export default Navbar;
