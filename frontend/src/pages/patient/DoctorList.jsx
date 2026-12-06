/**
 * src/pages/patient/DoctorList.jsx
 * ---------------------------------
 * Patient directory of hospital doctors: room, visit length, fee, rating,
 * OPD days and any upcoming leave.
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import hospitalService from '../../services/hospitalService';
import PageLoader from '../../components/common/PageLoader';
import Avatar from '../../components/common/Avatar';
import { formatDate, formatMoney } from '../../utils/format';

const DoctorList = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const isPatient = Boolean(isAuthenticated && user && user.role === 'patient');

  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  useEffect(() => {
    if (!isPatient) return undefined;
    const fetchData = async () => {
      try {
        setLoading(true);
        const [depts, docs] = await Promise.all([
          hospitalService.getDepartments(false),
          hospitalService.getDoctors(),
        ]);
        setDepartments(depts);
        setDoctors(docs);
      } catch (err) {
        console.error('Failed to load doctor directory', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
    return undefined;
  }, [isPatient]);

  if (authLoading) return <PageLoader />;
  if (!isPatient) return <Navigate to="/dashboard" replace />;

  // Filter doctors locally for an instant response to typing
  const filteredDoctors = doctors.filter((doc) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      doc.doctor_name.toLowerCase().includes(term) ||
      (doc.specialization && doc.specialization.toLowerCase().includes(term)) ||
      (doc.department_name && doc.department_name.toLowerCase().includes(term));
    const matchesDept = selectedDept ? doc.department === parseInt(selectedDept, 10) : true;
    const matchesAvailability = onlyAvailable ? doc.is_available : true;
    return matchesSearch && matchesDept && matchesAvailability;
  });

  return (
    <div className="page py-8 space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Doctors</h1>
          <p className="page-desc">Rooms, fees, ratings and leave for every specialist.</p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            onClick={() => navigate('/patient/dashboard')}
            className="btn btn-secondary"
          >
            <ArrowLeft size={16} strokeWidth={1.5} />
            Portal
          </button>
          <button type="button" onClick={() => navigate('/patient/book-token')} className="btn btn-primary">
            Compare queues
          </button>
        </div>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            type="search"
            aria-label="Search doctors"
            placeholder="Search doctors"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input pl-9"
          />
        </div>

        <select
          aria-label="Filter by department"
          value={selectedDept}
          onChange={(e) => setSelectedDept(e.target.value)}
          className="input sm:w-60"
        >
          <option value="">All departments</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>

        <label htmlFor="availableToggle" className="flex h-10 shrink-0 cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            id="availableToggle"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
            className="h-4 w-4 accent-cobalt"
          />
          Available only
        </label>
      </div>

      {loading ? (
        <PageLoader label="Loading doctors" />
      ) : filteredDoctors.length === 0 ? (
        <div className="card empty-state">
          <h2 className="text-base font-semibold text-ink">No doctors match</h2>
          <p className="mt-1 text-[13px]">Try another name or department.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredDoctors.map((doc) => {
            const hasRating = doc.average_rating !== null && doc.average_rating !== undefined;
            const leave = Array.isArray(doc.upcoming_leaves) ? doc.upcoming_leaves[0] : null;
            return (
              <li key={doc.id} className="card flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <Avatar name={doc.doctor_name} />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold leading-6 text-ink">{doc.doctor_name}</h2>
                    <p className="min-h-[36px] text-[13px] leading-[18px] text-muted">{doc.specialization}</p>
                    <p className="mt-0.5 text-xs text-faint">
                      {[doc.department_name, doc.room_number].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {doc.is_available ? (
                    <span className="badge badge-success">
                      <span className="h-1.5 w-1.5 rounded-full bg-success" />
                      Available
                    </span>
                  ) : (
                    <span className="badge badge-neutral">Not available</span>
                  )}
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-hairline py-3">
                  <div>
                    <dt className="text-xs text-faint">Visit length</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">
                      {doc.avg_consult_minutes ? `${doc.avg_consult_minutes} min` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">Fee</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">{formatMoney(doc.consultation_fee)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-faint">Rating</dt>
                    <dd className="mt-0.5 text-lg font-medium text-ink">
                      {hasRating ? `${Number(doc.average_rating).toFixed(1)} (${doc.feedback_count || 0})` : 'No ratings'}
                    </dd>
                  </div>
                </dl>

                <dl className="mt-3 flex-1 space-y-1.5 text-[13px]">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">OPD days</dt>
                    <dd className="text-ink">{doc.available_days || 'Not listed'}</dd>
                  </div>
                  {doc.qualification && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">Qualification</dt>
                      <dd className="text-right text-ink">{doc.qualification}</dd>
                    </div>
                  )}
                  {leave && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted">On leave</dt>
                      <dd className="text-danger">
                        {formatDate(leave.start_date)} to {formatDate(leave.end_date)}
                      </dd>
                    </div>
                  )}
                </dl>

                <button
                  type="button"
                  onClick={() => navigate(`/patient/book-slot/${doc.id}`)}
                  disabled={!doc.is_available}
                  className="btn btn-primary mt-4 w-full"
                >
                  Book a slot
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default DoctorList;
