/**
 * src/pages/bloodbank/DonorRegistrationPage.jsx
 * ---------------------------------------------
 * Voluntary Blood Donor Registration & Donor Directory.
 *
 * Requirements:
 *  - Form: Name, Blood Group, Phone, City, Last Donation Date
 *  - Directory of registered donors with live search by City and filter by Blood Group
 *  - Clinical eligibility check (90-day cooldown between whole blood donations)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import bloodBankService from '../../services/bloodBankService';
import { Link, Navigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';
import PageLoader from '../../components/common/PageLoader';
import { formatDate } from '../../utils/format';
import { BLOOD_GROUPS } from '../../utils/blood';

const DonorRegistrationPage = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const isAuthorizedBloodStaff = Boolean(
    isAuthenticated && user && ['admin', 'bloodbank_staff'].includes(user.role)
  );

  const [donors, setDonors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  // Filters
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [cityFilter, setCityFilter] = useState('');

  // Form State
  const [isFirstTimeDonor, setIsFirstTimeDonor] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const fetchSeqRef = useRef(0);
  const [formData, setFormData] = useState({
    name: '',
    blood_group: 'O+',
    phone: '',
    city: '',
    last_donation_date: '',
    age: 25,
    gender: 'M',
    notes: '',
  });

  // Fetch Donors
  const fetchDonors = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setFetchError(false);
      const params = {};
      if (selectedGroup !== 'all') params.blood_group = selectedGroup;
      if (cityFilter.trim()) params.city = cityFilter.trim();

      const data = await bloodBankService.getDonors(params);
      if (seq === fetchSeqRef.current) setDonors(data || []);
    } catch (err) {
      console.error('Failed to load donors', err);
      if (seq === fetchSeqRef.current) {
        setFetchError(true);
        showToast('Could not load the donor list. Try again.', 'error');
      }
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [selectedGroup, cityFilter, showToast]);

  // Wait for a pause in typing before searching by city
  useEffect(() => {
    if (!isAuthorizedBloodStaff) return undefined;
    const timer = setTimeout(fetchDonors, cityFilter ? 300 : 0);
    return () => clearTimeout(timer);
  }, [isAuthorizedBloodStaff, fetchDonors, cityFilter]);

  // Defensive Guard: Only Admin, Doctor, and Blood Bank Staff can manage/view donors
  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthorizedBloodStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  // Submit Donor Registration
  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim() || !formData.phone.trim() || !formData.city.trim()) {
      setFormError('Fill in the name, phone and city.');
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        name: formData.name,
        blood_group: formData.blood_group,
        phone: formData.phone,
        city: formData.city,
        last_donation_date: isFirstTimeDonor ? null : formData.last_donation_date || null,
        age: parseInt(formData.age, 10) || 25,
        gender: formData.gender,
        notes: formData.notes,
        is_eligible: true,
      };

      await bloodBankService.registerDonor(payload);
      showToast(`${formData.name.trim()} is registered as a ${formData.blood_group} donor.`, 'success');

      // Reset Form
      setFormData({
        name: '',
        blood_group: 'O+',
        phone: '',
        city: '',
        last_donation_date: '',
        age: 25,
        gender: 'M',
        notes: '',
      });
      setIsFirstTimeDonor(false);

      await fetchDonors();
    } catch (err) {
      console.error('Registration failed:', err);
      setFormError(apiErrorMessage(err, 'Could not register the donor. Check the details.'));
    } finally {
      setSubmitting(false);
    }
  };

  const canDonateCount = donors.filter((d) => d.can_donate_now).length;

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Donors</h1>
          <p className="page-desc">People who have agreed to give blood. A donor waits 90 days between donations.</p>
        </div>

        <div className="page-actions">
          <Link to="/bloodbank/stock" className="btn btn-secondary">
            Blood stock
          </Link>
          <Link to="/bloodbank/requests" className="btn btn-secondary">
            Requests
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* ── REGISTRATION FORM ── */}
        <form onSubmit={handleSubmit} className="card space-y-4 p-5">
          <h2 className="text-sm font-semibold text-ink">Add a donor</h2>

          <div>
            <label htmlFor="donor-name" className="label">
              Full name
            </label>
            <input
              id="donor-name"
              type="text"
              required
              autoComplete="off"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input"
            />
          </div>

          <div>
            <label htmlFor="donor-group" className="label">
              Blood group
            </label>
            <select
              id="donor-group"
              value={formData.blood_group}
              onChange={(e) => setFormData({ ...formData, blood_group: e.target.value })}
              className="input font-mono font-medium"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {bg}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="donor-phone" className="label">
                Phone
              </label>
              <input
                id="donor-phone"
                type="tel"
                required
                inputMode="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="input font-mono"
              />
            </div>
            <div>
              <label htmlFor="donor-city" className="label">
                City
              </label>
              <input
                id="donor-city"
                type="text"
                required
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="donor-age" className="label">
                Age
              </label>
              <input
                id="donor-age"
                type="number"
                min="18"
                max="65"
                value={formData.age}
                onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                className="input font-mono"
              />
              <p className="field-hint">18 to 65</p>
            </div>
            <div>
              <label htmlFor="donor-gender" className="label">
                Gender
              </label>
              <select
                id="donor-gender"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                className="input"
              >
                <option value="M">Male</option>
                <option value="F">Female</option>
                <option value="O">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="donor-last" className="label">
              Last donation
            </label>
            <input
              id="donor-last"
              type="date"
              max={toDateInput()}
              disabled={isFirstTimeDonor}
              value={formData.last_donation_date}
              onChange={(e) => setFormData({ ...formData, last_donation_date: e.target.value })}
              className="input"
            />
            <label htmlFor="donor-first" className="mt-2 flex cursor-pointer items-center gap-2 text-[13px] text-ink">
              <input
                id="donor-first"
                type="checkbox"
                checked={isFirstTimeDonor}
                onChange={(e) => setIsFirstTimeDonor(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-cobalt"
              />
              Has never donated before
            </label>
          </div>

          {formError && (
            <p role="alert" className="field-error">
              {formError}
            </p>
          )}

          <button type="submit" disabled={submitting} className="btn btn-primary w-full">
            {submitting ? 'Adding…' : 'Add donor'}
          </button>
        </form>

        {/* ── DONOR DIRECTORY ── */}
        <div className="card overflow-hidden">
          <div className="card-header gap-3">
            <h2 className="card-title">Donor list</h2>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="relative">
                <Search
                  size={16}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"
                />
                <input
                  type="search"
                  aria-label="Search by city"
                  placeholder="Search by city"
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="input w-44 pl-9 [&::-webkit-search-cancel-button]:appearance-none"
                />
              </div>
              <select
                aria-label="Blood group"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
                className="input w-auto font-mono font-medium"
              >
                <option value="all">All groups</option>
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <PageLoader label="Loading donors" />
          ) : fetchError ? (
            <div role="alert" className="alert alert-danger m-4 justify-between">
              <p>Could not load the donor list.</p>
              <button type="button" onClick={fetchDonors} className="btn btn-secondary btn-sm">
                Retry
              </button>
            </div>
          ) : donors.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">No donors match</h3>
              <p className="mt-1 text-[13px]">Try another city or blood group, or add a donor on the left.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Group</th>
                    <th scope="col" className="th">Name</th>
                    <th scope="col" className="th">City</th>
                    <th scope="col" className="th">Phone</th>
                    <th scope="col" className="th">Last donation</th>
                    <th scope="col" className="th text-right">Can donate now</th>
                  </tr>
                </thead>
                <tbody>
                  {donors.map((d) => (
                    <tr key={d.id} className="transition-colors hover:bg-raised/60">
                      <td className="td">
                        <span className="badge badge-neutral font-mono">{d.blood_group}</span>
                      </td>
                      <td className="td font-medium text-ink">{d.name}</td>
                      <td className="td">{d.city || 'Not recorded'}</td>
                      <td className="td">
                        <a href={`tel:${d.phone}`} className="font-mono text-ink hover:underline">
                          {d.phone}
                        </a>
                      </td>
                      <td className="td">{d.last_donation_date ? formatDate(d.last_donation_date) : <span className="text-muted">Never</span>}</td>
                      <td className="td text-right">
                        {d.can_donate_now ? (
                          <span className="badge badge-success">Yes</span>
                        ) : (
                          <span className="badge badge-neutral">Within the 90-day wait</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-5 py-3 text-[13px] text-muted">
            <span>A whole-blood donor can give again after 90 days.</span>
            <span>
              {donors.length} listed · {canDonateCount} can donate now
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DonorRegistrationPage;
