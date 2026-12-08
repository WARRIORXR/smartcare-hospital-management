/**
 * src/components/common/TokenTicket.jsx
 * -------------------------------------
 * The printed OPD token pass, drawn as a real ticket. The token number is
 * the one detail that looks the same on the queue display, the pass and
 * the doctor's screen.
 */

import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useLanguage } from '../../context/LanguageContext';

const Fact = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-xs leading-4 text-faint">{label}</p>
    <p className="mt-0.5 truncate text-sm font-medium leading-[18px] text-ink">{value}</p>
  </div>
);

/**
 * @param {Array<{label: string, value: string}>} facts  up to three short figures on the stub
 */
const TokenTicket = ({
  tokenCode,
  doctorName,
  department,
  roomNumber,
  qrValue,
  facts = [],
  badge = null,
  notchColor = 'var(--color-page)',
  className = '',
}) => {
  const { t } = useLanguage();
  const notch = { backgroundColor: notchColor };
  return (
    <div
      className={`relative max-w-full rounded-xl bg-card text-left ${className}`}
      style={{ boxShadow: '0 1px 2px rgba(22, 25, 31, 0.08), 0 18px 40px -14px rgba(22, 25, 31, 0.3)' }}
    >
      <div className="p-5 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs leading-4 text-faint">{t('qpTicketHeader')}</p>
            <p className="token-code mt-1 text-[44px] leading-[52px] text-ink">{tokenCode}</p>
          </div>
          {qrValue ? (
            <div className="shrink-0 rounded-md p-1 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
              <QRCodeSVG value={qrValue} size={64} />
            </div>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-sm font-medium leading-5 text-ink">{doctorName}</p>
          {badge}
        </div>
        <p className="text-xs leading-[18px] text-muted">{[department, roomNumber].filter(Boolean).join(' · ')}</p>
      </div>

      {/* Tear line with cut-out notches on both sides */}
      <div className="relative mx-5 border-t border-dashed border-hairline-strong">
        <span className="absolute -left-[26px] -top-2 h-4 w-4 rounded-full" style={notch} />
        <span className="absolute -right-[26px] -top-2 h-4 w-4 rounded-full" style={notch} />
      </div>

      <div className="grid grid-cols-3 gap-3 p-4 pt-3">
        {facts.map((fact) => (
          <Fact key={fact.label} label={fact.label} value={fact.value} />
        ))}
      </div>
    </div>
  );
};

export default TokenTicket;
