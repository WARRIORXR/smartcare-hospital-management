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
  const [journeyData, setJourneyData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);
  const [downloadingKey, setDownloadingKey] = useState(null);

  useEffect(() => {
    if (!isOpen || !patientId) return;

    if (initialData) {
      setJourneyData(initialData);
      setLoading(false);
      return;
    }

    const fetchJourney = async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await hospitalService.getPatientJourney(patientId);
        setJourneyData(data);
      } catch (err) {
        console.error('Failed to load patient journey', err);
        setError('Could not load the care journey. Try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchJourney();
  }, [isOpen, patientId, initialData]);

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

  const patient = journeyData?.patient;
  const summary = journeyData?.journey_summary;
  const about = [
    patient?.patient_code,
    patient?.blood_group ? `${patient.blood_group} blood group` : null,
    summary?.is_currently_admitted ? `In ${summary.current_ward}, bed ${summary.current_bed}` : null,
  ].filter(Boolean);

  return (
    <Modal open={isOpen} onClose={onClose} size="lg" title={patient?.name || 'Care journey'} subtitle={about.join(' · ') || null}>
      {loading && <PageLoader label="Loading the care journey" />}
      {!loading && error && (
        <p role="alert" className="alert alert-danger">
          {error}
        </p>
      )}
      {!loading && !error && (
        <CareTimeline
          journey={journeyData}
          downloadingKey={downloadingKey}
          onDownloadReport={handleDownloadLabReport}
          onDownloadInvoice={handleDownloadInvoice}
        />
      )}
    </Modal>
  );
};

export default PatientJourneyModal;
