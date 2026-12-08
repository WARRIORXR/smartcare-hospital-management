/**
 * src/components/common/QueuePreview.jsx
 * --------------------------------------
 * A coded preview of the product: the clinic queue board with the patient's
 * printed token in front of it, using plausible demo data. Shared by the
 * public home page and the sign-in page.
 */

import React from 'react';
import TokenTicket from './TokenTicket';
import { useLanguage } from '../../context/LanguageContext';

const QueuePreview = ({ className = '' }) => {
  const { t } = useLanguage();

  const UP_NEXT = [
    { code: 'CAR-015', note: t('qpNext') },
    { code: 'CAR-016', note: t('qpSecond') },
    { code: 'CAR-017', note: t('qpYouThird'), mine: true },
  ];

  return (
    <div
      className={`flex flex-col gap-4 overflow-hidden rounded-2xl bg-raised p-4 shadow-[inset_0_0_0_1px_var(--color-hairline)] sm:relative sm:block sm:h-[496px] sm:p-0 ${className}`}
      aria-label={t('qpAriaLabel')}
      role="img"
    >
      {/* Clinic queue board */}
      <div className="w-full rounded-xl bg-card p-4 shadow-[inset_0_0_0_1px_var(--color-hairline),0_1px_2px_rgba(31,27,22,0.05)] sm:absolute sm:left-6 sm:top-6 sm:w-[296px]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted">{t('qpBoardClinic')}</p>
          <p className="flex shrink-0 items-center gap-1.5 text-xs text-faint">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            {t('qpUpdated')}
          </p>
        </div>
        <p className="mt-3 text-xs text-faint">{t('qpNowServing')}</p>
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

      {/* The patient's own token, stacked cleanly on mobile and angled on desktop */}
      <div className="w-full sm:absolute sm:bottom-6 sm:right-6 sm:w-[340px] sm:rotate-[1.5deg]">
        <TokenTicket
          className="w-full"
          tokenCode="CAR-017"
          doctorName={t('qpDoctorDemo')}
          department={t('qpDeptDemo')}
          roomNumber={t('qpRoomDemo')}
          qrValue="SMARTCARE|TOKEN:CAR-017|PATIENT:PAT-0001|ROOM:Room 101|DATE:2026-12-06"
          notchColor="var(--color-raised)"
          facts={[
            { label: t('qpPosition'), value: t('qpPositionVal') },
            { label: t('qpEstWait'), value: t('qpEstWaitVal') },
            { label: t('qpYourTurn'), value: t('qpYourTurnVal') },
          ]}
        />
      </div>
    </div>
  );
};

export default QueuePreview;
