/**
 * src/context/ToastContext.jsx
 * ----------------------------
 * Global toast notifications for success, error, warning and info messages.
 */

import React, { createContext, useContext, useState, useCallback } from 'react';
import { CircleCheck, CircleAlert, TriangleAlert, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const STYLES = {
  success: { Icon: CircleCheck, iconClass: 'text-success' },
  error: { Icon: CircleAlert, iconClass: 'text-danger' },
  warning: { Icon: TriangleAlert, iconClass: 'text-warning' },
  info: { Icon: Info, iconClass: 'text-cobalt' },
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = 'success', duration = 4000) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 5);
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    if (duration > 0) {
      setTimeout(() => removeToast(id), duration);
    }
  }, [removeToast]);

  return (
    <ToastContext.Provider value={{ showToast, removeToast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 left-4 right-4 z-50 flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-sm"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => {
          const { Icon, iconClass } = STYLES[toast.type] || STYLES.info;
          return (
            <div key={toast.id} className="card pointer-events-auto flex items-start gap-3 p-4">
              <Icon size={16} strokeWidth={1.5} className={`mt-0.5 shrink-0 ${iconClass}`} />
              <p className="flex-1 text-sm leading-[18px] text-ink">{toast.message}</p>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss"
                className="cursor-pointer text-faint transition-colors hover:text-ink"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    return {
      showToast: (msg) => console.error('Toast:', msg),
      removeToast: () => {},
    };
  }
  return context;
};

export default ToastContext;
