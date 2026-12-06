/**
 * src/components/common/QueuePreview.jsx
 * --------------------------------------
 * A coded preview of the product: the clinic queue board with the patient's
 * printed token in front of it, using plausible demo data. Shared by the
 * public home page and the sign-in page.
 */

import React from 'react';
import TokenTicket from './TokenTicket';

const UP_NEXT = [
  { code: 'CAR-015', note: 'Next' },
  { code: 'CAR-016', note: '2nd' },
  { code: 'CAR-017', note: 'You · 3rd', mine: true },
];

const QueuePreview = ({ className = '' }) => (
  <div
    className={`relative h-[470px] overflow-hidden rounded-2xl bg-raised shadow-[inset_0_0_0_1px_var(--color-hairline)] sm:h-[500px] ${className}`}
    aria-label="Preview of an OPD queue board and a patient token"
    role="img"
  >
    {/* Clinic queue board */}
    <div className="absolute left-4 top-4 w-[260px] rounded-xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-hairline),0_1px_2px_rgba(22,25,31,0.05)] sm:left-6 sm:top-6 sm:w-[300px]">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">Cardiology · Room 101</p>
        <p className="flex items-center gap-1.5 text-xs text-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          Updated 10:42
        </p>
      </div>
      <p className="mt-3 text-xs text-faint">Now serving</p>
      <p className="token-code text-4xl text-cobalt">CAR-014</p>
      <ul className="mt-3 space-y-1 border-t border-hairline pt-3 text-sm">
        {UP_NEXT.map((row) => (
          <li
            key={row.code}
            className={`flex items-center justify-between rounded-md px-2 py-0.5 ${
              row.mine ? 'bg-cobalt-tint font-medium text-cobalt' : 'text-ink'
            }`}
          >
            <span className="font-mono">{row.code}</span>
            <span className={row.mine ? 'text-cobalt' : 'text-faint'}>{row.note}</span>
          </li>
        ))}
      </ul>
    </div>

    {/* The patient's own token, set slightly askew like a slip on the desk */}
    <div className="absolute bottom-4 right-3 rotate-[2deg] sm:bottom-6 sm:right-6">
      <TokenTicket
        className="w-[290px] sm:w-[340px]"
        tokenCode="CAR-017"
        doctorName="Dr. Rajesh Sharma"
        department="Cardiology"
        roomNumber="Room 101"
        qrValue="SMARTCARE|TOKEN:CAR-017|PATIENT:PAT-0001|ROOM:Room 101|DATE:2026-12-06"
        notchColor="var(--color-raised)"
        facts={[
          { label: 'Position', value: '3 of 9' },
          { label: 'Est. wait', value: '~45 min' },
          { label: 'Your turn', value: 'About 11:25' },
        ]}
      />
    </div>
  </div>
);

export default QueuePreview;
