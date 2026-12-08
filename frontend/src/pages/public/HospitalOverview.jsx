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
import { useLanguage } from '../../context/LanguageContext';
import { BrandLogo } from '../../components/common/Navbar';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import PageTitle from '../../components/common/PageTitle';
import QueuePreview from '../../components/common/QueuePreview';

const NAV_LINKS = [
  { key: 'ovNavQueues', path: '/patient/book-token', role: 'patient', isPublic: false, isStaffTool: false },
  { key: 'ovNavDoctors', path: '/doctors', role: null, isPublic: true, isStaffTool: false },
  { key: 'ovNavBloodStaff', path: '/bloodbank/stock', role: 'bloodbank_staff', isPublic: false, isStaffTool: true },
  { key: 'ovNavBedsStaff', path: '/beds', role: 'reception', isPublic: false, isStaffTool: true },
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
  const { t } = useLanguage();

  // Signed-in visitors go straight to the page (or public routes open directly);
  // unauthenticated visitors heading to protected destinations go to sign-in first.
  const targetFor = (path, role, isPublic = false) => {
    if (isPublic) return path;
    if (isAuthenticated && user) return path;
    const query = new URLSearchParams();
    query.set('next', path);
    if (role) query.set('role', role);
    return `/login?${query.toString()}`;
  };

  const navLinks = (
    <>
      <span className="flex h-8 shrink-0 items-center px-3 text-sm font-medium text-ink">{t('ovNavOverview')}</span>
      {NAV_LINKS.map((link) => (
        <Link
          key={link.path}
          to={targetFor(link.path, link.role, link.isPublic)}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          {t(link.key)}
        </Link>
      ))}
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-card">
      <PageTitle title={t('ovPageTitle')} />

      <header className="sticky top-0 z-40 border-b border-hairline bg-card/95 backdrop-blur">
        <div className="page">
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2 sm:py-0">
            <div className="flex min-w-0 flex-1 items-center gap-6">
              <Link to="/" className="shrink-0" aria-label={t('ovPageTitle')}>
                <BrandLogo />
              </Link>
              <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Site">
                {navLinks}
              </nav>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <LanguageSwitcher />
              {isAuthenticated && user ? (
                <Link to={getDashboardPath(user.role)} className="btn btn-primary btn-sm">{t('ovGoPortal')}</Link>
              ) : (
                <>
                  <Link to="/login" className="btn btn-quiet btn-sm">{t('signIn')}</Link>
                  <Link to="/register" className="btn btn-primary btn-sm">{t('ovRegister')}</Link>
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
              {t('ovHeroTitle')}
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg leading-7 text-muted">
              {t('ovHeroSubtitle')}
            </p>

            <div className="mt-7 flex flex-wrap gap-2">
              {isAuthenticated && user ? (
                <>
                  <Link to={getDashboardPath(user.role)} className="btn btn-primary btn-lg">{t('ovGoPortal')}</Link>
                  <Link to="/doctors" className="btn btn-secondary btn-lg">
                    {t('ovHeroBrowseDoctors')}
                  </Link>
                </>
              ) : (
                <>
                  <Link to={targetFor('/patient/book-token', 'patient')} className="btn btn-primary btn-lg">
                    {t('ovHeroMainCta')}
                  </Link>
                  <Link to="/doctors" className="btn btn-secondary btn-lg">
                    {t('ovHeroBrowseDoctors')}
                  </Link>
                </>
              )}
            </div>

            <p className="mt-3 max-w-[34rem] text-xs leading-[18px] text-muted">
              {t('ovFamilyNote')}
            </p>

            <ul className="mt-8 grid gap-x-8 gap-y-4 border-t border-hairline pt-6 sm:grid-cols-2">
              {FACTS.map(({ icon: Icon, key }) => (
                <li key={key} className="flex items-start gap-3 text-sm leading-5 text-ink">
                  <Icon size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-faint" aria-hidden="true" />
                  {t(key)}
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
          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{t('ovCoversTitle')}</h2>
          <p className="mt-1 text-sm text-muted">{t('ovCoversDesc')}</p>

          <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
            {VISIT_PARTS.map(({ icon: Icon, titleKey, textKey, path, role, staffOnly }) => (
              <Link key={titleKey} to={targetFor(path, role)} className="group flex flex-col rounded-lg">
                <div className="flex items-center justify-between gap-2">
                  <Icon size={18} strokeWidth={1.5} className="text-muted" aria-hidden="true" />
                  {staffOnly && (
                    <span className="badge badge-neutral">{t('ovStaffBadge')}</span>
                  )}
                </div>
                <h3 className="mt-3 text-sm font-semibold text-ink">{t(titleKey)}</h3>
                <p className="mt-1 flex-1 text-sm leading-5 text-muted">{t(textKey)}</p>
                <span className="mt-2 inline-block text-sm font-medium text-cobalt">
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
      <section className="border-t border-hairline bg-card">
        <div className="page py-12">
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{t('ovWorkspacesTitle')}</h2>
            <p className="text-sm text-muted">{t('ovWorkspacesDesc')}</p>
          </div>

          <div className="card mt-6 overflow-hidden">
            <div className="grid gap-px bg-hairline sm:grid-cols-2 lg:grid-cols-4">
              {WORKSPACES.map(({ icon: Icon, role, titleKey, textKey, linkKey, path, staffOnly }) => (
                <Link
                  key={role}
                  to={targetFor(path, role)}
                  className="group flex flex-col bg-card p-5 transition-colors hover:bg-raised"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon size={18} strokeWidth={1.5} className="text-muted" aria-hidden="true" />
                    <span className="badge badge-neutral">
                      {staffOnly ? t('ovStaffBadge') : t('ovPatientBadge')}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-ink">{t(titleKey)}</h3>
                  <p className="mt-1 flex-1 text-sm leading-5 text-muted">{t(textKey)}</p>
                  <span className="mt-4 inline-block text-sm font-medium text-cobalt">{t(linkKey)}</span>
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
