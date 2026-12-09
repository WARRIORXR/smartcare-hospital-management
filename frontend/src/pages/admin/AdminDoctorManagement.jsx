/**
 * src/pages/admin/AdminDoctorManagement.jsx
 * -----------------------------------------
 * Administrator directory of doctors, departments (the outpatient clinics)
 * and staff accounts, with each clinic's fee and visit length.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Modal from '../../components/common/Modal';
import { useAuth } from '../../context/AuthContext';
import hospitalService from '../../services/hospitalService';
import PageLoader from '../../components/common/PageLoader';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../services/api';

const ROLE_LABELS = {
  reception: 'Reception',
  bloodbank_staff: 'Blood bank',
  admin: 'Administrator',
  doctor: 'Doctor',
};

const roleLabel = (role) => ROLE_LABELS[role] || role;

const FIELD = 'space-y-4';
const CHECK = 'flex cursor-pointer items-center gap-2 text-sm text-ink';

const AdminDoctorManagement = () => {
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('doctors'); // 'doctors' | 'departments' | 'staff'
  const [searchQuery, setSearchQuery] = useState('');

  // Data states
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // { kind: 'department' | 'doctor', item } while a delete is awaiting confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Modal states
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [deptSaving, setDeptSaving] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deptForm, setDeptForm] = useState({ name: '', description: '', is_active: true });

  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffForm, setStaffForm] = useState({
    username: '',
    password: '',
    email: '',
    first_name: '',
    last_name: '',
    phone: '',
    role: 'reception',
  });

  const [showDoctorModal, setShowDoctorModal] = useState(false);
  const [doctorSaving, setDoctorSaving] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [doctorForm, setDoctorForm] = useState({
    username: '',
    password: '',
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    department: '',
    specialization: '',
    qualification: '',
    experience_years: 0,
    consultation_fee: 500,
    room_number: '',
    avg_consult_minutes: 15,
    available_days: 'Mon,Tue,Wed,Thu,Fri',
    is_available: true,
  });

  const isAuthorizedAdmin = Boolean(isAuthenticated && user && (user.role === 'admin' || user.is_staff));

  const loadData = useCallback(async () => {
    try {
      const [deptData, docData, staffData] = await Promise.all([
        hospitalService.getDepartments(true),
        hospitalService.getDoctors(),
        hospitalService.getStaffList().catch(() => []),
      ]);
      setLoadError(false);
      setDepartments(Array.isArray(deptData) ? deptData : deptData?.results || []);
      setDoctors(Array.isArray(docData) ? docData : docData?.results || []);
      setStaffList(Array.isArray(staffData) ? staffData : staffData?.results || []);
    } catch (err) {
      console.error('Failed to load directory data', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorizedAdmin) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadData();
    });
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin, loadData]);

  if (authLoading) {
    return <PageLoader />;
  }
  if (!isAuthorizedAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  // ─── DEPARTMENT HANDLERS ───
  const openAddDept = () => {
    setEditingDept(null);
    setDeptForm({ name: '', description: '', is_active: true });
    setShowDeptModal(true);
  };

  const openEditDept = (dept) => {
    setEditingDept(dept);
    setDeptForm({
      name: dept.name,
      description: dept.description || '',
      is_active: dept.is_active,
    });
    setShowDeptModal(true);
  };

  const handleSaveDept = async (e) => {
    e.preventDefault();
    if (deptSaving) return;
    try {
      setDeptSaving(true);
      if (editingDept) {
        await hospitalService.updateDepartment(editingDept.id, deptForm);
        showToast(`${deptForm.name.trim()} updated.`, 'success');
      } else {
        await hospitalService.createDepartment(deptForm);
        showToast(`${deptForm.name.trim()} added.`, 'success');
      }
      setShowDeptModal(false);
      loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not save the department. Check that the name is not already in use.'), 'error');
    } finally {
      setDeptSaving(false);
    }
  };

  const handleDeleteDept = async (dept) => {
    try {
      await hospitalService.deleteDepartment(dept.id);
      showToast(`${dept.name} removed.`, 'success');
      loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not delete the department.'), 'error');
    }
  };

  // ─── DOCTOR HANDLERS ───
  const openAddDoctor = () => {
    setEditingDoctor(null);
    setDoctorForm({
      username: '',
      password: '',
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      department: departments.length > 0 ? departments[0].id : '',
      specialization: '',
      qualification: '',
      experience_years: 0,
      consultation_fee: 500,
      room_number: '',
      avg_consult_minutes: 15,
      available_days: 'Mon,Tue,Wed,Thu,Fri',
      is_available: true,
    });
    setShowDoctorModal(true);
  };

  const openEditDoctor = (doc) => {
    setEditingDoctor(doc);
    setDoctorForm({
      username: doc.username,
      password: '',
      first_name: doc.first_name || '',
      last_name: doc.last_name || '',
      email: doc.email || '',
      phone: doc.phone || '',
      department: doc.department || '',
      specialization: doc.specialization || '',
      qualification: doc.qualification || '',
      experience_years: doc.experience_years ?? 0,
      consultation_fee: doc.consultation_fee ?? 500,
      room_number: doc.room_number || '',
      avg_consult_minutes: doc.avg_consult_minutes ?? 15,
      available_days: doc.available_days || 'Mon,Tue,Wed,Thu,Fri',
      is_available: doc.is_available,
    });
    setShowDoctorModal(true);
  };

  const handleSaveDoctor = async (e) => {
    e.preventDefault();
    if (doctorSaving) return;
    try {
      setDoctorSaving(true);
      const parsedExp = parseInt(doctorForm.experience_years, 10);
      const parsedFee = parseFloat(doctorForm.consultation_fee);
      const parsedMinutes = parseInt(doctorForm.avg_consult_minutes, 10);
      const payload = {
        ...doctorForm,
        experience_years: Number.isNaN(parsedExp) || parsedExp < 0 ? 0 : parsedExp,
        consultation_fee: Number.isNaN(parsedFee) || parsedFee < 0 ? 0 : parsedFee,
        avg_consult_minutes: Number.isNaN(parsedMinutes) || parsedMinutes < 1 ? 15 : parsedMinutes,
      };
      if (editingDoctor) {
        if (!payload.password) delete payload.password;
        await hospitalService.updateDoctor(editingDoctor.id, payload);
        showToast(`Dr. ${doctorForm.first_name.trim()} ${doctorForm.last_name.trim()} updated.`, 'success');
      } else {
        await hospitalService.createDoctor(payload);
        showToast(`Dr. ${doctorForm.first_name.trim()} ${doctorForm.last_name.trim()} added.`, 'success');
      }
      setShowDoctorModal(false);
      loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not save the doctor. Check the username and password.'), 'error');
    } finally {
      setDoctorSaving(false);
    }
  };

  const handleDeleteDoctor = async (doc) => {
    try {
      await hospitalService.deleteDoctor(doc.id);
      showToast(`${doc.doctor_name} removed.`, 'success');
      loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not delete the doctor.'), 'error');
    }
  };

  // ─── STAFF HANDLERS ───
  const openAddStaff = () => {
    setStaffForm({
      username: '',
      password: '',
      email: '',
      first_name: '',
      last_name: '',
      phone: '',
      role: 'reception',
    });
    setShowStaffModal(true);
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      setStaffSaving(true);
      await hospitalService.createStaffAccount(staffForm);
      showToast(`Account for ${staffForm.first_name.trim()} ${staffForm.last_name.trim()} created.`, 'success');
      setShowStaffModal(false);
      setActiveTab('staff');
      await loadData();
    } catch (err) {
      showToast(apiErrorMessage(err, 'Could not create the account. Check the username, email and password.'), 'error');
    } finally {
      setStaffSaving(false);
    }
  };

  // Derived counts and search filtering
  const availableDoctorsCount = doctors.filter((d) => d.is_available).length;
  const activeDeptsCount = departments.filter((d) => d.is_active).length;
  const onLeaveCount = doctors.filter((d) => Array.isArray(d.upcoming_leaves) && d.upcoming_leaves.length > 0).length;
  const staffAccounts = staffList.filter((u) => u.role !== 'patient');

  const q = searchQuery.trim().toLowerCase();
  const filteredDoctors = !q
    ? doctors
    : doctors.filter(
        (d) =>
          (d.doctor_name || '').toLowerCase().includes(q) ||
          (d.username || '').toLowerCase().includes(q) ||
          (d.department_name || '').toLowerCase().includes(q) ||
          (d.room_number || '').toLowerCase().includes(q) ||
          (d.specialization || '').toLowerCase().includes(q)
      );

  const filteredDepartments = !q
    ? departments
    : departments.filter(
        (d) =>
          (d.name || '').toLowerCase().includes(q) ||
          (d.description || '').toLowerCase().includes(q)
      );

  const filteredStaff = !q
    ? staffAccounts
    : staffAccounts.filter(
        (u) =>
          (u.username || '').toLowerCase().includes(q) ||
          (u.full_name || '').toLowerCase().includes(q) ||
          (u.role || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q)
      );

  const tabs = [
    { id: 'doctors', label: 'Doctors', count: doctors.length },
    { id: 'departments', label: 'Departments', count: departments.length },
    { id: 'staff', label: 'Staff accounts', count: staffAccounts.length },
  ];

  const searchText = {
    doctors: 'Search a doctor, room or department',
    departments: 'Search a department',
    staff: 'Search an account',
  }[activeTab];

  return (
    <div className="page space-y-6 py-8">
      <div className="page-header">
        <div>
          <h1 className="page-title">Staff and clinics</h1>
          <p className="page-desc">Doctors, departments and staff accounts, with each clinic's fee and visit length.</p>
        </div>

        <div className="page-actions">
          <button type="button" onClick={openAddDept} className="btn btn-secondary">
            Add department
          </button>
          {activeTab === 'staff' ? (
            <button type="button" onClick={openAddStaff} className="btn btn-primary">
              Add staff account
            </button>
          ) : (
            <button type="button" onClick={openAddDoctor} className="btn btn-primary">
              Add doctor
            </button>
          )}
        </div>
      </div>

      <div className="stat-row">
        <div className="stat">
          <p className="stat-label">Doctors</p>
          <p className="stat-value">{doctors.length}</p>
          <p className="stat-hint">{availableDoctorsCount} on duty</p>
        </div>
        <div className="stat">
          <p className="stat-label">On leave</p>
          <p className={`stat-value ${onLeaveCount > 0 ? 'text-warning' : ''}`}>{onLeaveCount}</p>
          <p className="stat-hint">with a leave recorded</p>
        </div>
        <div className="stat">
          <p className="stat-label">Departments</p>
          <p className="stat-value">{departments.length}</p>
          <p className="stat-hint">{activeDeptsCount} open for booking</p>
        </div>
        <div className="stat">
          <p className="stat-label">Staff accounts</p>
          <p className="stat-value">{staffAccounts.length}</p>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="card-header gap-4">
          <div role="tablist" aria-label="Directory" className="tabs flex-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`tab ${activeTab === tab.id ? 'tab-active' : ''}`}
              >
                {tab.label}
                <span className="font-mono text-muted">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="relative">
            <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input
              type="search"
              aria-label={searchText}
              placeholder="Search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input h-8 w-44 pl-9 text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
            />
          </div>
        </div>

        {loadError ? (
          <div className="empty-state">
            <p className="text-[13px]">
              Could not load the directory.{' '}
              <button type="button" onClick={loadData} className="cursor-pointer font-medium text-cobalt hover:underline">
                Try again
              </button>
            </p>
          </div>
        ) : loading ? (
          <PageLoader label="Loading the directory" />
        ) : activeTab === 'doctors' ? (
          filteredDoctors.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">{q ? 'No doctor matches' : 'No doctors yet'}</h3>
              <p className="mt-1 text-[13px]">{q ? 'Try another name, room or department.' : 'Add the first doctor to the directory.'}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Doctor</th>
                    <th scope="col" className="th">Department</th>
                    <th scope="col" className="th">Qualification</th>
                    <th scope="col" className="th text-right">Fee</th>
                    <th scope="col" className="th text-right">Visit</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDoctors.map((doc) => {
                    const hasLeave = Array.isArray(doc.upcoming_leaves) && doc.upcoming_leaves.length > 0;
                    return (
                      <tr key={doc.id} className="transition-colors hover:bg-raised/60">
                        <td className="td whitespace-nowrap">
                          <p className="text-sm font-medium text-ink">{doc.doctor_name}</p>
                          <p className="mt-0.5 text-xs text-muted">
                            {doc.room_number || 'No room assigned'}
                            {doc.specialization ? ` · ${doc.specialization}` : ''}
                          </p>
                        </td>
                        <td className="td text-ink">{doc.department_name || <span className="text-muted">Not assigned</span>}</td>
                        <td className="td">
                          <p className="text-ink">{doc.qualification || <span className="text-muted">Not recorded</span>}</p>
                          {doc.experience_years ? <p className="mt-0.5 text-xs text-muted">{doc.experience_years} years of practice</p> : null}
                        </td>
                        <td className="td text-right font-mono text-ink">₹{doc.consultation_fee ?? '—'}</td>
                        <td className="td text-right font-mono text-ink">{doc.avg_consult_minutes ?? '—'} min</td>
                        <td className="td whitespace-nowrap">
                          {hasLeave ? (
                            <span className="badge badge-warning">On leave</span>
                          ) : doc.is_available ? (
                            <span className="badge badge-success">On duty</span>
                          ) : (
                            <span className="badge badge-neutral">Off duty</span>
                          )}
                        </td>
                        <td className="td text-right">
                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => openEditDoctor(doc)} className="btn btn-secondary btn-sm">
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'doctor', item: doc })}
                              className="btn btn-danger-quiet btn-sm"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'departments' ? (
          filteredDepartments.length === 0 ? (
            <div className="empty-state">
              <h3 className="text-base font-semibold text-ink">{q ? 'No department matches' : 'No departments yet'}</h3>
              <p className="mt-1 text-[13px]">{q ? 'Try another name.' : 'Add the first department to the directory.'}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th scope="col" className="th">Department</th>
                    <th scope="col" className="th text-right">Doctors</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDepartments.map((dept) => (
                    <tr key={dept.id} className="transition-colors hover:bg-raised/60">
                      <td className="td">
                        <p className="text-sm font-medium text-ink">{dept.name}</p>
                        {dept.description && <p className="mt-0.5 max-w-xl text-xs text-muted">{dept.description}</p>}
                      </td>
                      <td className="td text-right font-mono text-ink">{dept.doctor_count ?? 0}</td>
                      <td className="td">
                        {dept.is_active ? (
                          <span className="badge badge-success">Open for booking</span>
                        ) : (
                          <span className="badge badge-neutral">Closed</span>
                        )}
                      </td>
                      <td className="td text-right">
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => openEditDept(dept)} className="btn btn-secondary btn-sm">
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ kind: 'department', item: dept })}
                            className="btn btn-danger-quiet btn-sm"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredStaff.length === 0 ? (
          <div className="empty-state">
            <h3 className="text-base font-semibold text-ink">{q ? 'No account matches' : 'No staff accounts yet'}</h3>
            <p className="mt-1 text-[13px]">{q ? 'Try another name or role.' : 'Add the first staff account.'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  <th scope="col" className="th">Username</th>
                  <th scope="col" className="th">Name</th>
                  <th scope="col" className="th">Role</th>
                  <th scope="col" className="th">Contact</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((member) => (
                  <tr key={member.id} className="transition-colors hover:bg-raised/60">
                    <td className="td font-mono text-ink">@{member.username}</td>
                    <td className="td text-ink">
                      {member.first_name || member.last_name
                        ? `${member.first_name} ${member.last_name}`.trim()
                        : <span className="text-muted">Not recorded</span>}
                    </td>
                    <td className="td">
                      <span className={`badge ${member.role === 'admin' ? 'badge-solid-ink' : 'badge-neutral'}`}>
                        {roleLabel(member.role)}
                      </span>
                    </td>
                    <td className="td text-ink">
                      {member.email || <span className="text-muted">No email</span>}
                      {member.phone && <span className="text-muted"> · {member.phone}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── MODAL: ADD / EDIT DEPARTMENT ─── */}
      <Modal
        open={showDeptModal}
        onClose={() => setShowDeptModal(false)}
        title={editingDept ? `Edit ${editingDept.name}` : 'Add a department'}
        footer={
          <>
            <button type="button" onClick={() => setShowDeptModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="dept-form" disabled={deptSaving} className="btn btn-primary">
              {deptSaving ? 'Saving…' : editingDept ? 'Save' : 'Add department'}
            </button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSaveDept} className={FIELD}>
          <div>
            <label htmlFor="dept-name" className="label">
              Name
            </label>
            <input
              id="dept-name"
              type="text"
              required
              placeholder="Cardiology"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="input"
            />
          </div>

          <div>
            <label htmlFor="dept-description" className="label">
              Description
            </label>
            <textarea
              id="dept-description"
              rows={3}
              placeholder="What the department treats, and where its clinic is"
              value={deptForm.description}
              onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })}
              className="input resize-none"
            />
          </div>

          <label htmlFor="dept-active" className={CHECK}>
            <input
              id="dept-active"
              type="checkbox"
              checked={deptForm.is_active}
              onChange={(e) => setDeptForm({ ...deptForm, is_active: e.target.checked })}
              className="h-4 w-4 cursor-pointer accent-cobalt"
            />
            Open for OPD booking
          </label>
        </form>
      </Modal>

      {/* ─── MODAL: ADD / EDIT DOCTOR ─── */}
      <Modal
        open={showDoctorModal}
        onClose={() => setShowDoctorModal(false)}
        title={editingDoctor ? `Edit ${editingDoctor.doctor_name}` : 'Add a doctor'}
        subtitle={editingDoctor ? 'Leave the password empty to keep the current one.' : 'The doctor signs in with the username and password below.'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setShowDoctorModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="doctor-form" disabled={doctorSaving} className="btn btn-primary">
              {doctorSaving ? 'Saving…' : editingDoctor ? 'Save' : 'Add doctor'}
            </button>
          </>
        }
      >
        <form id="doctor-form" onSubmit={handleSaveDoctor} className={FIELD}>
          {!editingDoctor && (
            <div className="raised-box grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="doc-username" className="label">
                  Username
                </label>
                <input
                  id="doc-username"
                  type="text"
                  required
                  autoComplete="off"
                  placeholder="dr.mehta"
                  value={doctorForm.username}
                  onChange={(e) => setDoctorForm({ ...doctorForm, username: e.target.value })}
                  className="input font-mono"
                />
              </div>
              <div>
                <label htmlFor="doc-password" className="label">
                  Password
                </label>
                <input
                  id="doc-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="8 or more characters"
                  value={doctorForm.password}
                  onChange={(e) => setDoctorForm({ ...doctorForm, password: e.target.value })}
                  className="input"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="doc-first" className="label">
                First name
              </label>
              <input
                id="doc-first"
                type="text"
                required
                value={doctorForm.first_name}
                onChange={(e) => setDoctorForm({ ...doctorForm, first_name: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="doc-last" className="label">
                Last name
              </label>
              <input
                id="doc-last"
                type="text"
                required
                value={doctorForm.last_name}
                onChange={(e) => setDoctorForm({ ...doctorForm, last_name: e.target.value })}
                className="input"
              />
            </div>

            <div>
              <label htmlFor="doc-email" className="label">
                Email
              </label>
              <input
                id="doc-email"
                type="email"
                value={doctorForm.email}
                onChange={(e) => setDoctorForm({ ...doctorForm, email: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="doc-phone" className="label">
                Phone
              </label>
              <input
                id="doc-phone"
                type="tel"
                value={doctorForm.phone}
                onChange={(e) => setDoctorForm({ ...doctorForm, phone: e.target.value })}
                className="input font-mono"
              />
            </div>

            <div>
              <label htmlFor="doc-department" className="label">
                Department
              </label>
              <select
                id="doc-department"
                required
                value={doctorForm.department}
                onChange={(e) => setDoctorForm({ ...doctorForm, department: e.target.value })}
                className="input"
              >
                <option value="">Choose a department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-specialization" className="label">
                Specialization
              </label>
              <input
                id="doc-specialization"
                type="text"
                value={doctorForm.specialization}
                onChange={(e) => setDoctorForm({ ...doctorForm, specialization: e.target.value })}
                className="input"
              />
            </div>

            <div>
              <label htmlFor="doc-qualification" className="label">
                Qualification
              </label>
              <input
                id="doc-qualification"
                type="text"
                value={doctorForm.qualification}
                onChange={(e) => setDoctorForm({ ...doctorForm, qualification: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="doc-experience" className="label">
                Years of practice
              </label>
              <input
                id="doc-experience"
                type="number"
                min="0"
                value={doctorForm.experience_years}
                onChange={(e) => setDoctorForm({ ...doctorForm, experience_years: e.target.value })}
                className="input font-mono"
              />
            </div>

            <div>
              <label htmlFor="doc-room" className="label">
                Room
              </label>
              <input
                id="doc-room"
                type="text"
                required
                placeholder="101"
                value={doctorForm.room_number}
                onChange={(e) => setDoctorForm({ ...doctorForm, room_number: e.target.value })}
                className="input font-mono"
              />
            </div>
            <div>
              <label htmlFor="doc-minutes" className="label">
                Visit length
              </label>
              <input
                id="doc-minutes"
                type="number"
                min="1"
                required
                value={doctorForm.avg_consult_minutes}
                onChange={(e) => setDoctorForm({ ...doctorForm, avg_consult_minutes: e.target.value })}
                className="input font-mono"
              />
              <p className="field-hint">Minutes per patient</p>
            </div>
            <div>
              <label htmlFor="doc-fee" className="label">
                Consultation fee
              </label>
              <input
                id="doc-fee"
                type="number"
                min="0"
                value={doctorForm.consultation_fee}
                onChange={(e) => setDoctorForm({ ...doctorForm, consultation_fee: e.target.value })}
                className="input font-mono"
              />
              <p className="field-hint">In rupees</p>
            </div>
            <div>
              <label htmlFor="doc-days" className="label">
                OPD days
              </label>
              <input
                id="doc-days"
                type="text"
                placeholder="Mon-Sat"
                value={doctorForm.available_days}
                onChange={(e) => setDoctorForm({ ...doctorForm, available_days: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <label htmlFor="doc-available" className={CHECK}>
            <input
              id="doc-available"
              type="checkbox"
              checked={doctorForm.is_available}
              onChange={(e) => setDoctorForm({ ...doctorForm, is_available: e.target.checked })}
              className="h-4 w-4 cursor-pointer accent-cobalt"
            />
            On duty, available for consultation
          </label>
        </form>
      </Modal>

      {/* ─── MODAL: ADD A STAFF ACCOUNT ─── */}
      <Modal
        open={showStaffModal}
        onClose={() => setShowStaffModal(false)}
        title="Add a staff account"
        subtitle="Only an administrator can create staff accounts. Patients register themselves."
        footer={
          <>
            <button type="button" onClick={() => setShowStaffModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="staff-form" disabled={staffSaving} className="btn btn-primary">
              {staffSaving ? 'Creating…' : 'Create account'}
            </button>
          </>
        }
      >
        <form id="staff-form" onSubmit={handleCreateStaff} className={FIELD}>
          <div>
            <label htmlFor="staff-role" className="label">
              Role
            </label>
            <select
              id="staff-role"
              value={staffForm.role}
              onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
              className="input"
            >
              <option value="reception">Reception</option>
              <option value="bloodbank_staff">Blood bank</option>
              <option value="admin">Administrator</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-first" className="label">
                First name
              </label>
              <input
                id="staff-first"
                type="text"
                required
                value={staffForm.first_name}
                onChange={(e) => setStaffForm({ ...staffForm, first_name: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="staff-last" className="label">
                Last name
              </label>
              <input
                id="staff-last"
                type="text"
                required
                value={staffForm.last_name}
                onChange={(e) => setStaffForm({ ...staffForm, last_name: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="staff-username" className="label">
              Username
            </label>
            <input
              id="staff-username"
              type="text"
              required
              autoComplete="off"
              value={staffForm.username}
              onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
              className="input font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-email" className="label">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                value={staffForm.email}
                onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="staff-phone" className="label">
                Phone
              </label>
              <input
                id="staff-phone"
                type="tel"
                value={staffForm.phone}
                onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                className="input font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="staff-password" className="label">
              Password
            </label>
            <input
              id="staff-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="8 or more characters"
              value={staffForm.password}
              onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              className="input"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'doctor'
            ? `Delete ${deleteTarget.item.doctor_name}?`
            : `Delete ${deleteTarget?.item?.name || 'this department'}?`
        }
        message={
          deleteTarget?.kind === 'doctor'
            ? 'This also removes their login.'
            : 'Doctors assigned to this department will remain unassigned.'
        }
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target?.kind === 'doctor') handleDeleteDoctor(target.item);
          else if (target) handleDeleteDept(target.item);
        }}
      />
    </div>
  );
};

export default AdminDoctorManagement;
