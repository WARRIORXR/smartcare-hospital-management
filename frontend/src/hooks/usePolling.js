/**
 * src/hooks/usePolling.js
 * -----------------------
 * Calls `callback` every `intervalMs` while `enabled`. Polling stops when the
 * tab is hidden, so a page left open in the background stops asking the
 * server, and runs once more as soon as the tab is shown again.
 */

import { useEffect, useRef } from 'react';

export const usePolling = (callback, intervalMs, enabled = true) => {
  // The latest callback is read through a ref, so the timer itself is not
  // reset on every render.
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return undefined;

    let timer = null;
    const tick = () => latest.current();
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (timer === null) timer = setInterval(tick, intervalMs);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // The page may be out of date after time in the background
        tick();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, intervalMs]);
};

export default usePolling;
