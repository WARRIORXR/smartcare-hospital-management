/**
 * src/services/bedService.js
 * --------------------------
 * Service calls for Wards, Beds, and live Bed Occupancy tracking (Module 2).
 */

import api from './api';

export const bedService = {
  // Live Dashboard Overview
  getOverview: async () => {
    const response = await api.get('/beds/overview/');
    return response.data;
  },

  // Ward creation
  createWard: async (wardData) => {
    const response = await api.post('/beds/wards/', wardData);
    return response.data;
  },

  // Bed management
  createBed: async (bedData) => {
    const response = await api.post('/beds/', bedData);
    return response.data;
  },

  updateBedStatus: async (id, status) => {
    const response = await api.patch(`/beds/${id}/status/`, { status });
    return response.data;
  },

  deleteBed: async (id) => {
    const response = await api.delete(`/beds/${id}/`);
    return response.data;
  },

  // Inpatient Admissions
  getActiveAdmissions: async (params = {}) => {
    const response = await api.get('/beds/admissions/active/', { params });
    return response.data;
  },

  autoAdmitPatient: async (admissionData) => {
    const response = await api.post('/beds/admissions/auto-admit/', admissionData);
    return response.data;
  },

  dischargePatient: async (admissionId, dischargeNotes = '') => {
    const response = await api.post(`/beds/admissions/${admissionId}/discharge/`, {
      discharge_notes: dischargeNotes,
    });
    return response.data;
  },
};

export default bedService;
