import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ToastContext = createContext(null);
let nextId = 0;
const ICONS = { success: '✅', error: '⛔', info: '💡' };

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const remove = useCallback((id) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback((type, message) => {
    const id = ++nextId;
    setToasts((list) => [...list, { id, type, message }]);
    setTimeout(() => remove(id), 4500);
  }, [remove]);

  const toast = useMemo(() => ({
    success: (message) => push('success', message),
    error: (message) => push('error', message),
    info: (message) => push('info', message),
  }), [push]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toasts">
        {toasts.map((item) => (
          <div key={item.id} className={`toast toast-${item.type}`} onClick={() => remove(item.id)} role="status">
            <span className="toast-icon">{ICONS[item.type]}</span>
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
