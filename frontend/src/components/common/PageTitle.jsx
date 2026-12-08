/**
 * src/components/common/PageTitle.jsx
 * -----------------------------------
 * Keeps the browser tab title in step with the page being viewed.
 */

import React, { useEffect } from 'react';

const SITE = 'SmartCare Hospital';

const PAGE_TITLES = {
  '/doctors': 'Doctors',
  '/patient/dashboard': 'Patient portal',
  '/patient/book-token': 'Book a token',
  '/patient/book-slot': 'Book a slot',
  '/patient/doctors': 'Doctors',
  '/patient/tokens': 'My passes',
  '/patient/journey': 'Care journey',
  '/doctor/dashboard': 'OPD queue',
  '/records': 'Medical records',
  '/records/new': 'Write a record',
  '/reception/dashboard': 'Reception',
  '/display': 'Queue display',
  '/admin/dashboard': 'Operations and audit',
  '/admin/analytics': 'Analytics',
  '/admin/manage': 'Staff and clinics',
  '/admin/beds': 'Ward beds',
  '/admin/bloodbank': 'Blood stock',
  '/beds': 'Ward beds',
  '/beds/inpatients': 'Inpatients',
  '/bloodbank': 'Blood stock',
  '/bloodbank/stock': 'Blood stock',
  '/bloodbank/donors': 'Donors',
  '/bloodbank/requests': 'Blood requests',
  '/billing': 'Billing',
  '/billing/new': 'New invoice',
};

/** Longest matching path prefix, so "/patient/journey/12" resolves like "/patient/journey". */
export function titleForPath(pathname) {
  const matches = Object.keys(PAGE_TITLES).filter((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (matches.length === 0) return '';
  return PAGE_TITLES[matches.sort((a, b) => b.length - a.length)[0]];
}

export function usePageTitle(title) {
  useEffect(() => {
    document.title = !title || title === SITE ? SITE : `${title} · ${SITE}`;
  }, [title]);
}

/** Drop-in variant for pages that are not rendered inside the protected shell. */
const PageTitle = ({ title }) => {
  usePageTitle(title);
  return null;
};

export default PageTitle;
