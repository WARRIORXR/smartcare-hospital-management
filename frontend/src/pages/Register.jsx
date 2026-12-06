/**
 * src/pages/Register.jsx
 * ----------------------
 * Patient self-registration. Only patients can register themselves; staff
 * accounts are created by an administrator. Password rules match the API's.
 */

import React, { useState } from 'react';
import { Link, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/common/Navbar';
import PageTitle from '../components/common/PageTitle';
import { apiErrorMessage } from '../services/api';
import { BLOOD_GROUPS } from '../utils/blood';

const Register = () => {
  const { user, isAuthenticated, register, getDashboardPath } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    first_name: '',
    last_name: '',
    phone: '',
    password: '',
    password_confirm: '',
    gender: 'M',
    blood_group: 'O+',
    date_of_birth: '',
    address: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated && user) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (formData.password !== formData.password_confirm) {
      setError('Passwords do not match.');
      return;
    }

    if (formData.password.length < 8) {
      setError('Password must be at least 8 characters with uppercase, lowercase, and a number/symbol.');
      return;
    }

    try {
      setLoading(true);
      const loggedUser = await register({
        ...formData,
        date_of_birth: formData.date_of_birth || null,
      });
      navigate(getDashboardPath(loggedUser.role), { replace: true });
    } catch (err) {
      console.error('Registration failed:', err);
      setError(apiErrorMessage(err, 'Registration failed. Check the details you entered and try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-page px-4 py-10 sm:px-6 lg:px-8">
      <PageTitle title="Register" />
      <div className="sm:mx-auto sm:w-full sm:max-w-xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo />
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink pt-1">Register as a patient</h1>
          <p className="text-sm text-muted max-w-md">
            Registration is for patients. Staff and doctor accounts are issued by the hospital administrator.
          </p>
        </div>

        <div className="card p-6 sm:p-8 space-y-5">
          {error && (
            <div role="alert" className="rounded-lg bg-danger-tint px-4 py-3 text-sm leading-[18px] text-danger">
              {error}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">First Name *</label>
                <input
                  type="text"
                  name="first_name"
                  required
                  value={formData.first_name}
                  onChange={handleChange}
                  placeholder="e.g. Rahul"
                  className="input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Last Name *</label>
                <input
                  type="text"
                  name="last_name"
                  required
                  value={formData.last_name}
                  onChange={handleChange}
                  placeholder="e.g. Verma"
                  className="input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Username *</label>
                <input
                  type="text"
                  name="username"
                  required
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="e.g. rahulv"
                  className="input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Email Address *</label>
                <input
                  type="email"
                  name="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="rahul@example.com"
                  className="input"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1.5">Phone number</label>
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="+91-9876543210"
                className="input"
              />
            </div>

            <div className="p-4 bg-raised rounded-xl space-y-3">
              <p className="text-sm font-semibold text-ink">
                Medical details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Gender</label>
                  <select
                    name="gender"
                    value={formData.gender}
                    onChange={handleChange}
                    className="input"
                  >
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                    <option value="O">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Blood Group</label>
                  <select
                    name="blood_group"
                    value={formData.blood_group}
                    onChange={handleChange}
                    className="input"
                  >
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Date of Birth</label>
                  <input
                    type="date"
                    name="date_of_birth"
                    value={formData.date_of_birth}
                    onChange={handleChange}
                    className="input"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Password *</label>
                <input
                  type="password"
                  name="password"
                  required
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="At least 8 characters"
                  className="input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Confirm password *</label>
                <input
                  type="password"
                  name="password_confirm"
                  required
                  value={formData.password_confirm}
                  onChange={handleChange}
                  placeholder="Repeat password"
                  className="input"
                />
              </div>
            </div>
            <p className="text-xs text-muted">
              At least 8 characters, with an uppercase letter, a lowercase letter, and a number or symbol.
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn btn-primary btn-lg"
            >
              {loading ? 'Creating your account…' : 'Create account'}
            </button>
          </form>

          <div className="pt-4 border-t border-hairline text-center text-sm text-muted">
            <span>Already registered? </span>
            <Link to="/login" className="font-medium text-cobalt hover:underline">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
