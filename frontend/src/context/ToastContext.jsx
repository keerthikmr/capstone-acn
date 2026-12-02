import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const ToastActionsContext = createContext(null);
const ToastListContext = createContext([]);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef({});

  const dismissToast = useCallback((id) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ title, message, type = 'info', duration = 4800, actionLabel, onAction }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, type, actionLabel, onAction }]);

      if (duration > 0) {
        timersRef.current[id] = setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  const actions = useMemo(
    () => ({
      showToast,
      dismissToast,
      success: (message, title = 'Success', extra = {}) =>
        showToast({ type: 'success', title, message, ...extra }),
      error: (message, title = 'Action Required', extra = {}) =>
        showToast({ type: 'error', title, message, duration: 6500, ...extra }),
      warning: (message, title = 'Notice', extra = {}) =>
        showToast({ type: 'warning', title, message, duration: 5500, ...extra }),
      info: (message, title = 'Update', extra = {}) =>
        showToast({ type: 'info', title, message, ...extra }),
    }),
    [showToast, dismissToast]
  );

  return (
    <ToastActionsContext.Provider value={actions}>
      <ToastListContext.Provider value={toasts}>{children}</ToastListContext.Provider>
    </ToastActionsContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastActionsContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}

export function useToastList() {
  return useContext(ToastListContext);
}
