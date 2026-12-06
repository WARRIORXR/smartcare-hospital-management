/**
 * src/components/common/Avatar.jsx
 * --------------------------------
 * Initials in a neutral circle, used for doctors and patients.
 */

import React from 'react';

const Avatar = ({ name = '', size = 40, className = '' }) => {
  const initials =
    name
      .replace(/^Dr\.?\s+/i, '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-raised text-sm font-medium text-ink ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
};

export default Avatar;
