/**
 * src/pages/public/HospitalOverview.jsx
 * --------------------------------------
 * Public welcome page (/): what the portal does for patients, the five parts
 * of a visit, and the sign-in entry for each workspace.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BedDouble, CalendarClock, ClipboardList, Clock3, Droplets, FileText, Menu, Receipt, Stethoscope, Ticket, UserRound, X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { BrandLogo } from '../../components/common/Navbar';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import PageTitle from '../../components/common/PageTitle';
import QueuePreview from '../../components/common/QueuePreview';

const NAV_LINKS = [
  { key: 'ovNavQueues', path: '/patient/book-token', role: 'patient', isPublic: false },
  { key: 'ovNavDoctors', path: '/doctors', role: null, isPublic: true },
  { key: 'ovNavBloodStaff', path: '/bloodbank/stock', role: 'bloodbank_staff', isPublic: false },
  { key: 'ovNavBedsStaff', path: '/beds', role: 'reception', isPublic: false },
];

const FACTS = [
  { icon: Clock3, key: 'ovFact1' },
  { icon: Bell, key: 'ovFact2' },
  { icon: CalendarClock, key: 'ovFact3' },
  { icon: FileText, key: 'ovFact4' },
];

const VISIT_PARTS = [
  {
    icon: Ticket,
    titleKey: 'ovPart1Title',
    textKey: 'ovPart1Text',
    path: '/patient/book-token',
    role: 'patient',
    staffOnly: false,
  },
  {
    icon: FileText,
    titleKey: 'ovPart2Title',
    textKey: 'ovPart2Text',
    path: '/records',
    role: 'patient',
    staffOnly: false,
  },
  {
    icon: BedDouble,
    titleKey: 'ovPart3Title',
    textKey: 'ovPart3Text',
    path: '/beds',
    role: 'reception',
    staffOnly: true,
  },
  {
    icon: Droplets,
    titleKey: 'ovPart4Title',
    textKey: 'ovPart4Text',
    path: '/bloodbank/stock',
    role: 'bloodbank_staff',
    staffOnly: true,
  },
  {
    icon: Receipt,
    titleKey: 'ovPart5Title',
    textKey: 'ovPart5Text',
    path: '/billing',
    role: 'patient',
    staffOnly: false,
  },
];

const WORKSPACES = [
  {
    icon: UserRound,
    role: 'patient',
    titleKey: 'ovWsPatientTitle',
    textKey: 'ovWsPatientText',
    linkKey: 'ovWsPatientCta',
    path: '/patient/dashboard',
    staffOnly: false,
  },
  {
    icon: Stethoscope,
    role: 'doctor',
    titleKey: 'ovWsDoctorTitle',
    textKey: 'ovWsDoctorText',
    linkKey: 'ovWsDoctorCta',
    path: '/doctor/dashboard',
    staffOnly: true,
  },
  {
    icon: ClipboardList,
    role: 'reception',
    titleKey: 'ovWsReceptionTitle',
    textKey: 'ovWsReceptionText',
    linkKey: 'ovWsReceptionCta',
    path: '/reception/dashboard',
    staffOnly: true,
  },
  {
    icon: Droplets,
    role: 'bloodbank_staff',
    titleKey: 'ovWsBloodTitle',
    textKey: 'ovWsBloodText',
    linkKey: 'ovWsBloodCta',
    path: '/bloodbank/stock',
    staffOnly: true,
  },
];

const HospitalOverview = () => {
  const { user, isAuthenticated, getDashboardPath } = useAuth();
  const { lang, t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);

  // Signed-in visitors go to destinations their role can access (or their own dashboard);
  // unauthenticated visitors heading to protected destinations go to sign-in first.
  const targetFor = (path, role, isPublic = false) => {
    if (isPublic) return path;
    if (isAuthenticated && user) {
      if (!role || user.role === role || user.role === 'admin' || (path === '/records' && ['doctor', 'patient'].includes(user.role)) || (path === '/billing' && ['reception', 'patient'].includes(user.role)) || (path === '/beds' && user.role === 'reception')) {
        return path;
      }
      return getDashboardPath(user.role);
    }
    const query = new URLSearchParams();
    query.set('next', path);
    if (role) query.set('role', role);
    return `/login?${query.toString()}`;
  };

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <PageTitle title={t('ovPageTitle')} />

      <header className="sticky top-0 z-40 border-b border-hairline bg-card">
        <div className="page">
          <div className="flex h-14 items-center justify-between gap-3">
            <div className="flex items-center gap-6">
              <Link to="/" className="shrink-0" aria-label={t('ovPageTitle')}>
                <BrandLogo />
              </Link>
              <nav className="hidden items-center gap-1 lg:flex" aria-label="Site">
                <span className="flex h-8 shrink-0 items-center px-3 text-sm font-medium text-ink">{t('ovNavOverview')}</span>
                {NAV_LINKS.map((link) => (
                  <Link
                    key={link.path}
                    to={targetFor(link.path, link.role, link.isPublic)}
                    className="flex h-8 shrink-0 items-center rounded-md px-3 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
                  >
                    {t(link.key)}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <LanguageSwitcher />
              {isAuthenticated && user ? (
                <Link to={getDashboardPath(user.role)} className="btn btn-primary btn-sm hidden sm:inline-flex">
                  {t('ovGoPortal')}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="hidden h-8 items-center px-2.5 text-sm font-medium text-muted transition-colors hover:text-ink sm:inline-flex"
                  >
                    {t('signIn')}
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-sm hidden sm:inline-flex">
                    {t('ovRegister')}
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={menuOpen}
                className="btn btn-secondary btn-sm w-8 p-0 lg:hidden"
              >
                {menuOpen ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
              </button>
            </div>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-hairline bg-card lg:hidden">
            <nav className="page flex flex-col gap-1 py-3" aria-label="Mobile site navigation">
              <span className="flex h-10 items-center rounded-lg bg-raised px-3 text-sm font-medium text-ink">
                {t('ovNavOverview')}
              </span>
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.path}
                  to={targetFor(link.path, link.role, link.isPublic)}
                  onClick={() => setMenuOpen(false)}
                  className="flex h-10 items-center rounded-lg px-3 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
                >
                  {t(link.key)}
                </Link>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-hairline pt-3 sm:hidden">
                {isAuthenticated && user ? (
                  <Link
                    to={getDashboardPath(user.role)}
                    onClick={() => setMenuOpen(false)}
                    className="btn btn-primary col-span-2"
                  >
                    {t('ovGoPortal')}
                  </Link>
                ) : (
                  <>
                    <Link to="/login" onClick={() => setMenuOpen(false)} className="btn btn-secondary">
                      {t('signIn')}
                    </Link>
                    <Link to="/register" onClick={() => setMenuOpen(false)} className="btn btn-primary">
                      {t('ovRegister')}
                    </Link>
                  </>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      {/* Hero: daylight reception scene on the right edge, calm paper wall behind typography on the left */}
      <section className="relative overflow-hidden border-b border-hairline bg-page">
        <img
          src="/assets/hero-reception.jpg"
          alt="Sunlit SmartCare clinic reception alcove"
          width={1600}
          height={900}
          loading="eager"
          fetchPriority="high"
          style={{
            maskImage: 'linear-gradient(90deg, transparent 36%, rgba(0, 0, 0, 0.55) 56%, #000 78%)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent 36%, rgba(0, 0, 0, 0.55) 56%, #000 78%)',
          }}
          className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-right lg:block"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden lg:block"
          style={{
            background:
              'linear-gradient(90deg, var(--color-page) 0%, var(--color-page) 38%, rgba(247, 244, 238, 0.28) 68%, transparent 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-24 lg:block"
          style={{ background: 'linear-gradient(to top, var(--color-page), transparent)' }}
        />

        <div className="page relative pb-12 pt-10 lg:pb-20 lg:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-16">
            <div>
              <h1
                className={`text-ink ${
                  lang === 'en'
                    ? 'font-display text-4xl font-normal leading-[1.06] tracking-[-0.025em] sm:text-5xl lg:text-6xl'
                    : 'font-sans text-3xl font-medium leading-[1.12] tracking-[-0.02em] sm:text-5xl'
                }`}
              >
                {t('ovHeroTitle')}
              </h1>
              <p className="mt-5 max-w-[36rem] text-lg leading-7 text-muted">
                {t('ovHeroSubtitle')}
              </p>

              <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                {isAuthenticated && user ? (
                  <>
                    <Link to={getDashboardPath(user.role)} className="btn btn-primary btn-lg w-full sm:w-auto">
                      {t('ovGoPortal')}
                    </Link>
                    <Link to="/doctors" className="btn btn-secondary btn-lg w-full sm:w-auto">
                      {t('ovHeroBrowseDoctors')}
                    </Link>
                  </>
                ) : (
                  <>
                    <Link
                      to={targetFor('/patient/book-token', 'patient')}
                      className="btn btn-primary btn-lg w-full sm:w-auto"
                    >
                      {t('ovHeroMainCta')}
                    </Link>
                    <Link to="/doctors" className="btn btn-secondary btn-lg w-full sm:w-auto">
                      {t('ovHeroBrowseDoctors')}
                    </Link>
                  </>
                )}
              </div>

              <p className="mt-3 max-w-[36rem] text-xs leading-5 text-faint">
                {t('ovFamilyNote')}
              </p>

              <ul className="mt-8 grid gap-x-8 gap-y-4 border-t border-hairline pt-6 sm:grid-cols-2">
                {FACTS.map(({ icon: Icon, key }) => (
                  <li key={key} className="flex items-start gap-2.5 text-sm text-ink">
                    <Icon size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
                    <span>{t(key)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <QueuePreview className="mx-auto w-full max-w-[560px]" />
          </div>
        </div>
      </section>

      {/* The five parts of a visit */}
      <section className="bg-card">
        <div className="page py-14 lg:py-16">
          <h2 className="text-2xl font-medium tracking-[-0.015em] text-ink">{t('ovCoversTitle')}</h2>
          <p className="mt-1 text-sm text-muted">{t('ovCoversDesc')}</p>

          <div className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
            {VISIT_PARTS.map(({ icon: Icon, titleKey, textKey, path, role, staffOnly }) => (
              <Link key={titleKey} to={targetFor(path, role)} className="group flex h-full flex-col rounded-lg">
                <div className="flex h-6 items-center justify-between gap-2">
                  <Icon size={18} strokeWidth={1.5} className="text-muted" aria-hidden="true" />
                  {staffOnly && <span className="badge badge-neutral">{t('ovStaffBadge')}</span>}
                </div>
                <h3 className="mt-3 text-sm font-medium text-ink">{t(titleKey)}</h3>
                <p className="mt-1 flex-1 text-sm text-muted">{t(textKey)}</p>
                <span className="mt-3 inline-block text-sm font-medium text-cobalt group-hover:underline">
                  {isAuthenticated && user
                    ? t('ovOpenCta')
                    : staffOnly
                      ? t('ovStaffSignIn')
                      : t('ovPatientSignIn')}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Sign-in entry for each workspace */}
      <section className="border-t border-hairline bg-page">
        <div className="page py-14 lg:py-16">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <h2 className="text-2xl font-medium tracking-[-0.015em] text-ink">{t('ovWorkspacesTitle')}</h2>
            <p className="text-sm text-muted">{t('ovWorkspacesDesc')}</p>
          </div>

          <div className="card mt-6 overflow-hidden">
            <div className="grid gap-px bg-hairline sm:grid-cols-2 lg:grid-cols-4">
              {WORKSPACES.map(({ icon: Icon, role, titleKey, textKey, linkKey, path, staffOnly }) => (
                <Link
                  key={role}
                  to={targetFor(path, role)}
                  className="group flex h-full flex-col bg-card p-5 transition-colors hover:bg-raised"
                >
                  <div className="flex h-6 items-center justify-between gap-2">
                    <Icon size={18} strokeWidth={1.5} className="text-muted" aria-hidden="true" />
                    {staffOnly && <span className="badge badge-neutral">{t('ovStaffBadge')}</span>}
                  </div>
                  <h3 className="mt-3 text-sm font-medium text-ink">{t(titleKey)}</h3>
                  <p className="mt-1 flex-1 text-sm text-muted">{t(textKey)}</p>
                  <span className="mt-4 inline-block text-sm font-medium text-cobalt group-hover:underline">
                    {t(linkKey)}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-auto border-t border-hairline bg-card">
        <div className="page flex flex-col gap-3 py-6 text-xs text-faint sm:flex-row sm:items-center sm:justify-between">
          <p>{t('ovFooterNote')}</p>
          <div className="flex items-center gap-4">
            <Link to="/doctors" className="font-medium text-muted transition-colors hover:text-ink">{t('ovNavDoctors')}</Link>
            <Link to="/login" className="font-medium text-muted transition-colors hover:text-ink">{t('signIn')}</Link>
            <Link to="/register" className="font-medium text-muted transition-colors hover:text-ink">{t('ovRegister')}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default HospitalOverview;
