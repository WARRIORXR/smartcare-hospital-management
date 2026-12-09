/**
 * src/components/common/PatientJourneyModal.jsx
 * ---------------------------------------------
 * Dialog with a patient's care journey: visits, records, admissions, blood
 * requests and invoices on one timeline (see CareTimeline). Staff open it
 * from the beds, blood bank and records pages.
 */

import React, { useEffect, useState } from 'react';
import hospitalService from '../../services/hospitalService';
import clinicalService from '../../services/clinicalService';
import Modal from './Modal';
import PageLoader from './PageLoader';
import CareTimeline from './CareTimeline';
import { useToast } from '../../context/ToastContext';

const PatientJourneyModal = ({ isOpen, onClose, patientId, initialData = null }) => {
  const { showToast } = useToast();
  const [journeyState, setJourneyState] = useState({ patientId: null, data: null, error: null });
  const [downloadingKey, setDownloadingKey] = useState(null);

  useEffect(() => {
    if (!isOpen || !patientId || initialData) return undefined;

    let active = true;
    hospitalService
      .getPatientJourney(patientId)
      .then((data) => {
        if (active) setJourneyState({ patientId, data, error: null });
      })
      .catch((err) => {
        console.error('Failed to load patient journey', err);
        if (active) setJourneyState({ patientId, data: null, error: 'Could not load the care journey. Try again.' });
      });

    return () => {
      active = false;
    };
  }, [isOpen, patientId, initialData]);

  const matchingState = isOpen && patientId && String(journeyState.patientId) === String(patientId) ? journeyState : null;
  const effectiveJourneyData = initialData ?? matchingState?.data ?? null;
  const error = matchingState?.error ?? null;
  const effectiveLoading = Boolean(isOpen && patientId && !initialData && !matchingState);

  const handleDownloadLabReport = async (record) => {
    try {
      setDownloadingKey(`rec-${record.id}`);
      await clinicalService.downloadLabReport(record.id, record.attachment_name || `record_${record.id}_attachment.pdf`);
    } catch {
      showToast('Could not download the report.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadInvoice = async (inv) => {
    try {
      setDownloadingKey(`inv-${inv.id}`);
      await clinicalService.downloadInvoicePdf(inv.id, inv.invoice_number);
    } catch {
      showToast('Could not download the receipt.', 'error');
    } finally {
      setDownloadingKey(null);
    }
  };

  const patient = effectiveJourneyData?.patient;
  const summary = effectiveJourneyData?.journey_summary;
  const about = [
    patient?.patient_code,
    patient?.blood_group ? `${patient.blood_group} blood group` : null,
    summary?.is_currently_admitted ? `In ${summary.current_ward}, bed ${summary.current_bed}` : null,
  ].filter(Boolean);

  return (
    <Modal open={isOpen} onClose={onClose} size="lg" title={patient?.name || 'Care journey'} subtitle={about.join(' · ') || null}>
      {effectiveLoading && <PageLoader label="Loading the care journey" />}
      {!effectiveLoading && error && (
        <p role="alert" className="alert alert-danger">
          {error}
        </p>
      )}
      {!effectiveLoading && !error && (
        <CareTimeline
          journey={effectiveJourneyData}
          downloadingKey={downloadingKey}
          onDownloadReport={handleDownloadLabReport}
          onDownloadInvoice={handleDownloadInvoice}
        />
      )}
    </Modal>
  );
};

export default PatientJourneyModal;
