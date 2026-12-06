/**
 * src/components/common/PageLoader.jsx
 * ------------------------------------
 * Full-area loading state used while a page's first request is in flight.
 */

import React from 'react';

const PageLoader = ({ label = 'Loading' }) => (
  <div className="flex min-h-[240px] flex-1 items-center justify-center py-16" role="status" aria-live="polite">
    <div className="flex items-center gap-3 text-sm text-faint">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-hairline-strong border-t-cobalt" />
      {label}
    </div>
  </div>
);

export default PageLoader;
