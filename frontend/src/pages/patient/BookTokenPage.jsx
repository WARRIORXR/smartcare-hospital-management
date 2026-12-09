/**
 * src/pages/patient/BookTokenPage.jsx
 * -----------------------------------
 * Patients compare today's queues and open the booking form for a doctor.
 * Shows a department filter, a search box and one card per doctor with the
 * live number of waiting patients.
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import hospitalService from '../../services/hospitalService';
import PageLoader from '../../components/common/PageLoader';
import Avatar from '../../components/common/Avatar';
import { formatMoney } from '../../utils/format';

// Assumes 15 minutes per patient when a doctor has not set an average.
const DEFAULT_CONSULT_MINUTES = 15;

const BookTokenPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { t, tDept } = useLanguage();
  const navigate = useNavigate();

  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');

  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadDoctors = () => {
    setLoading(true);
    setLoadError(false);
    return Promise.all([
      hospitalService.getDepartments(false),
      hospitalService.getDoctors({ available: true }),
    ])
      .then(([depts, docs]) => {
        setDepartments(depts);
        setDoctors(docs);
      })
      .catch((err) => {
        console.error('Failed to load departments or doctors', err);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!isPatient) return undefined;
    let active = true;
    Promise.resolve().then(async () => {
      try {
        const [depts, docs] = await Promise.all([
          hospitalService.getDepartments(false),
          hospitalService.getDoctors({ available: true }),
        ]);
        if (!active) return;
        setDepartments(depts);
        setDoctors(docs);
      } catch (err) {
        console.error('Failed to load departments or doctors', err);
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isPatient]);

  if (authLoading) return <PageLoader />;
  if (!isPatient) return <Navigate to="/dashboard" replace />;

  const queueBadge = (count) => {
    if (count === 0) return { cls: 'badge-success', text: t('btNoWait') };
    if (count <= 3) return { cls: 'badge-accent', text: t('btWaiting', { n: count }) };
    return { cls: 'badge-warning', text: t('btBusyWaiting', { n: count }) };
  };

  const filteredDoctors = doctors.filter((doc) => {
    const matchesDept = selectedDeptId ? doc.department === parseInt(selectedDeptId, 10) : true;
    const term = searchTerm.toLowerCase();
    const localizedDept = tDept(doc.department_name || '').toLowerCase();
    const matchesSearch =
      doc.doctor_name.toLowerCase().includes(term) ||
      (doc.specialization && doc.specialization.toLowerCase().includes(term)) ||
      (doc.department_name && doc.department_name.toLowerCase().includes(term)) ||
      (localizedDept && localizedDept.includes(term));
    return matchesDept && matchesSearch;
  });

  const chipClass = (active) =>
    `flex h-8 shrink-0 items-center rounded-md px-3 text-sub font-medium transition-colors cursor-pointer ${
      active ? 'bg-cobalt-tint text-cobalt' : 'text-muted hover:bg-raised hover:text-ink'
    }`;

  return (
    <div className="page py-8 space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('btTitle')}</h1>
          <p className="page-desc">{t('btDesc')}</p>
        </div>
        <div className="page-actions">
          <button type="button" onClick={() => navigate('/patient/doctors')} className="btn btn-secondary">
            {t('portalQuickDoctorsTitle')}
          </button>
          <button type="button" onClick={() => navigate('/patient/tokens')} className="btn btn-primary">
            {t('navMyPasses')}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="scroll-x flex items-center gap-1" role="group" aria-label={t('docFilterDeptAria')}>
          <button
            type="button"
            aria-pressed={selectedDeptId === ''}
            onClick={() => setSelectedDeptId('')}
            className={chipClass(selectedDeptId === '')}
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
                onClick={() => setSelectedDeptId(id)}
                aria-pressed={selectedDeptId === id}
                className={chipClass(selectedDeptId === id)}
              >
                {tDept(dept.name)}
                <span className="ml-1.5 text-xs text-faint">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative lg:w-72">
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
      </div>

      {loading ? (
        <PageLoader label={t('docLoading')} />
      ) : loadError ? (
        <div role="alert" className="alert alert-danger justify-between">
          <p>{t('docErrLoad') || 'Could not load doctors. Try again.'}</p>
          <button type="button" onClick={loadDoctors} className="btn btn-secondary btn-sm">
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
            const waiting = doc.waiting_patients_count || 0;
            const estWait = waiting * (doc.avg_consult_minutes || DEFAULT_CONSULT_MINUTES);
            const badge = queueBadge(waiting);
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
                  <span className={`badge ${badge.cls}`}>{badge.text}</span>
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-hairline py-3">
                  <div>
                    <dt className="text-xs text-faint">{t('btWaitingLabel')}</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">{waiting}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">{t('btEstWait')}</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">{t('docVisitMins', { n: estWait })}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">{t('docFee')}</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">{formatMoney(doc.consultation_fee)}</dd>
                  </div>
                </dl>

                <p className="mt-3 text-xs text-faint">
                  {doc.avg_consult_minutes ? t('btMinsPerPatient', { n: doc.avg_consult_minutes }) : t('btWalkInSlots')}
                  {doc.qualification ? ` · ${doc.qualification}` : ''}
                </p>

                <button
                  type="button"
                  onClick={() => navigate(`/patient/book-slot/${doc.id}`)}
                  className="btn btn-primary mt-4 w-full"
                >
                  {t('btBook')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default BookTokenPage;
