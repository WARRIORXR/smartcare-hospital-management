/**
 * src/pages/patient/DoctorList.jsx
 * ---------------------------------
 * Patient directory of hospital doctors: room, visit length, fee, rating,
 * OPD days and any upcoming leave.
 */

import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import hospitalService from '../../services/hospitalService';
import Navbar, { BrandLogo } from '../../components/common/Navbar';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import PageTitle from '../../components/common/PageTitle';
import PageLoader from '../../components/common/PageLoader';
import Avatar from '../../components/common/Avatar';
import { formatDate, formatMoney } from '../../utils/format';

const DoctorList = () => {
  const { user, isAuthenticated, loading: authLoading, getDashboardPath } = useAuth();
  const { t, tDept } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const isPublicRoute = location.pathname === '/doctors';
  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');

  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const fetchDirectory = () => {
    setLoading(true);
    setLoadError(false);
    return Promise.all([hospitalService.getDepartments(false), hospitalService.getDoctors()])
      .then(([depts, docs]) => {
        setDepartments(Array.isArray(depts) ? depts : depts?.results || []);
        setDoctors(Array.isArray(docs) ? docs : docs?.results || []);
      })
      .catch((err) => {
        console.error('Failed to load doctor directory', err);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      try {
        const [depts, docs] = await Promise.all([
          hospitalService.getDepartments(false),
          hospitalService.getDoctors(),
        ]);
        if (!active) return;
        setDepartments(Array.isArray(depts) ? depts : depts?.results || []);
        setDoctors(Array.isArray(docs) ? docs : docs?.results || []);
      } catch (err) {
        console.error('Failed to load doctor directory', err);
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (authLoading && !isPublicRoute) return <PageLoader />;

  // Filter doctors locally for an instant response to typing
  const filteredDoctors = doctors.filter((doc) => {
    const term = searchTerm.toLowerCase();
    const localizedDept = tDept(doc.department_name || '').toLowerCase();
    const matchesSearch =
      doc.doctor_name.toLowerCase().includes(term) ||
      (doc.specialization && doc.specialization.toLowerCase().includes(term)) ||
      (doc.department_name && doc.department_name.toLowerCase().includes(term)) ||
      (localizedDept && localizedDept.includes(term));
    const matchesDept = selectedDept ? doc.department === parseInt(selectedDept, 10) : true;
    const matchesAvailability = onlyAvailable ? doc.is_available : true;
    return matchesSearch && matchesDept && matchesAvailability;
  });

  const handleBookClick = (docId) => {
    const target = `/patient/book-slot/${docId}`;
    if (isPatient) {
      navigate(target);
    } else if (!isAuthenticated) {
      navigate(`/login?role=patient&next=${encodeURIComponent(target)}`);
    } else {
      navigate(getDashboardPath(user.role));
    }
  };

  const chipClass = (active) =>
    `flex h-8 shrink-0 items-center rounded-md px-3 text-sub font-medium transition-colors cursor-pointer ${
      active ? 'bg-cobalt-tint text-cobalt' : 'text-muted hover:bg-raised hover:text-ink'
    }`;

  const content = (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('docTitle')}</h1>
          <p className="page-desc">{isPatient ? t('docDescPatient') : t('docDescPublic')}</p>
        </div>
        <div className="page-actions">
          {isPatient ? (
            <>
              <button
                type="button"
                onClick={() => navigate('/patient/dashboard')}
                className="btn btn-secondary"
              >
                <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
                {t('docBackPortal')}
              </button>
              <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
                {t('docCompareQueues')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="btn btn-secondary"
            >
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              {t('docBackOverview')}
            </button>
          )}
        </div>
      </div>

      {!isPatient && !isAuthenticated && (
        <div className="flex flex-col gap-2 rounded-xl bg-raised px-4 py-3 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>{t('docFamilyBanner')}</p>
          <div className="flex shrink-0 items-center gap-2">
            <Link to="/login?role=patient" className="btn btn-secondary btn-sm">{t('signIn')}</Link>
            <Link to="/register" className="btn btn-primary btn-sm">{t('ovRegister')}</Link>
          </div>
        </div>
      )}

      {departments.length > 0 && (
        <div className="scroll-x flex items-center gap-1" role="group" aria-label={t('docFilterDeptAria')}>
          <button
            type="button"
            aria-pressed={selectedDept === ''}
            onClick={() => setSelectedDept('')}
            className={chipClass(selectedDept === '')}
          >
            {t('docAllDepts')}
          </button>
          {departments.map((dept) => {
            const id = dept.id.toString();
            const count = doctors.filter((d) => d.department === dept.id).length;
            return (
              <button
                key={dept.id}
                type="button"
                aria-pressed={selectedDept === id}
                onClick={() => setSelectedDept(id)}
                className={chipClass(selectedDept === id)}
              >
                {tDept(dept.name)}
                <span className="ml-1.5 text-xs text-faint">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
          <input
            type="search"
            aria-label={t('docSearchAria')}
            placeholder={t('docSearchPlaceholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input pl-9"
          />
        </div>

        <label htmlFor="availableToggle" className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-sub font-medium text-ink">
          <input
            type="checkbox"
            id="availableToggle"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="h-4 w-4 accent-cobalt"
          />
          {t('docAvailableOnly')}
        </label>
      </div>

      {loading ? (
        <PageLoader label={t('docLoading')} />
      ) : loadError ? (
        <div role="alert" className="alert alert-danger justify-between">
          <p>{t('docErrLoad') || 'Could not load doctor directory. Try again.'}</p>
          <button type="button" onClick={fetchDirectory} className="btn btn-secondary btn-sm">
            Retry
          </button>
        </div>
      ) : filteredDoctors.length === 0 ? (
        <div className="card empty-state">
          <h2 className="text-base font-medium text-ink">{t('docNoMatchTitle')}</h2>
          <p className="mt-1 text-sub">{t('docNoMatchDesc')}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoctors.map((doc) => {
            const hasRating = doc.average_rating !== null && doc.average_rating !== undefined;
            const leave = Array.isArray(doc.upcoming_leaves) ? doc.upcoming_leaves[0] : null;
            const waiting = doc.waiting_patients_count || 0;
            const isStaffLoggedIn = Boolean(isAuthenticated && user && user.role !== 'patient');
            return (
              <li key={doc.id} className="card flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={doc.doctor_name} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-medium leading-6 text-ink">{doc.doctor_name}</h2>
                    <p className="min-h-[40px] text-sub text-muted">{doc.specialization}</p>
                    <p className="mt-0.5 text-xs text-faint">
                      {[tDept(doc.department_name), doc.room_number].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {doc.is_available ? (
                    <span className="badge badge-success">
                      <span className="h-1.5 w-1.5 rounded-full bg-success" />
                      {t('docAvailable')}
                    </span>
                  ) : (
                    <span className="badge badge-neutral">{t('docNotAvailable')}</span>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-hairline py-3">
                  <div>
                    <dt className="text-xs text-faint">{t('docVisitLength')}</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">
                      {doc.avg_consult_minutes ? t('docVisitMins', { n: doc.avg_consult_minutes }) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">{t('docFee')}</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">{formatMoney(doc.consultation_fee)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">{t('docRating')}</dt>
                    <dd className={hasRating ? 'mt-0.5 text-lg font-medium text-ink' : 'mt-1.5 text-sub text-faint'}>
                      {hasRating ? `${Number(doc.average_rating).toFixed(1)} (${doc.feedback_count || 0})` : t('docNoRatings')}
                    </dd>
                  </div>
                </dl>

                <dl className="mt-3 flex-1 space-y-1.5 text-sub">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{t('docInQueueNow')}</dt>
                    <dd className="text-ink">{t('docWaitingCount', { n: waiting })}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{t('docOpdDays')}</dt>
                    <dd className="text-ink">{doc.available_days || t('docNotListed')}</dd>
                  </div>
                  {doc.qualification && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">{t('docQualification')}</dt>
                      <dd className="text-right text-ink">{doc.qualification}</dd>
                    </div>
                  )}
                  {leave && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">{t('docOnLeave')}</dt>
                      <dd className="text-danger">
                        {formatDate(leave.start_date)} {t('docTo')} {formatDate(leave.end_date)}
                      </dd>
                    </div>
                  )}
                </dl>

                <button
                  type="button"
                  onClick={() => handleBookClick(doc.id)}
                  disabled={isStaffLoggedIn}
                  className="btn btn-primary mt-4 w-full"
                >
                  {isStaffLoggedIn
                    ? t('docStaffBookingHint')
                    : isPatient
                      ? t('docBookSlot')
                      : t('docSignInToBook')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  if (!isPublicRoute) return content;

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <PageTitle title={t('docTitle')} />
      {isAuthenticated && user ? (
        <Navbar />
      ) : (
        <header className="sticky top-0 z-40 border-b border-hairline bg-card">
          <div className="page flex min-h-14 flex-wrap items-center justify-between gap-2 py-2 sm:py-0">
            <Link to="/" className="shrink-0" aria-label={t('ovPageTitle')}>
              <BrandLogo />
            </Link>
            <div className="flex shrink-0 items-center gap-2">
              <LanguageSwitcher />
              <Link
                to="/login"
                className="hidden h-8 items-center px-2.5 text-sm font-medium text-muted transition-colors hover:text-ink sm:inline-flex"
              >
                {t('signIn')}
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                {t('ovRegister')}
              </Link>
            </div>
          </div>
        </header>
      )}
      <main className="flex-1">{content}</main>
    </div>
  );
};

export default DoctorList;
