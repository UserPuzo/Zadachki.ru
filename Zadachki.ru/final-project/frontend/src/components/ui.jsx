import { useEffect } from 'react';

export function Loader({ label = 'Загрузка…' }) {
  return (
    <div className="loader">
      <span className="spinner" />
      {label}
    </div>
  );
}

export function FullPageLoader({ label = 'Загрузка…' }) {
  return (
    <div className="fullpage-loader">
      <span className="spinner spinner-lg" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon = '📭', title = 'Пока пусто', text, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {text && <div className="empty-text">{text}</div>}
      {action}
    </div>
  );
}

export function ErrorState({ icon = '⚠️', title = 'Что-то пошло не так', text, onRetry }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      {text && <div className="empty-text">{text}</div>}
      {onRetry && (
        <button className="btn btn-primary" onClick={onRetry} type="button">Повторить</button>
      )}
    </div>
  );
}

const STATUS_LABELS = {
  new: 'Новая',
  in_progress: 'В работе',
  review: 'На проверке',
  done: 'Выполнена',
  cancelled: 'Отменена',
  planning: 'Планирование',
  active: 'В работе',
  on_hold: 'Приостановлен',
  completed: 'Завершён',
};

const PRIORITY_LABELS = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
  critical: 'Критический',
};

export function StatusBadge({ status }) {
  return <span className={`badge badge-status-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function PriorityBadge({ priority }) {
  return <span className={`badge badge-priority-${priority}`}>{PRIORITY_LABELS[priority] || priority}</span>;
}

export function Pagination({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;

  const pages = [];
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const end = Math.min(totalPages, start + 4);
  for (let index = start; index <= end; index += 1) pages.push(index);

  return (
    <div className="pagination">
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>‹</button>
      {start > 1 && (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(1)}>1</button>
          {start > 2 && <span className="dots">…</span>}
        </>
      )}
      {pages.map((number) => (
        <button
          key={number}
          type="button"
          className={`btn btn-sm ${number === page ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => onChange(number)}
        >
          {number}
        </button>
      ))}
      {end < totalPages && (
        <>
          <span className="dots">…</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(totalPages)}>{totalPages}</button>
        </>
      )}
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>›</button>
    </div>
  );
}

export function Modal({ open, title, children, onClose, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title = 'Подтвердите действие',
  text,
  confirmLabel = 'Удалить',
  onConfirm,
  onClose,
  busy = false,
}) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <p className="confirm-text">{text}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Отмена</button>
        <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
          {busy ? 'Удаляем…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Field({ label, error, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function StatCard({ icon, label, value, hint, accent }) {
  return (
    <div className={`stat-card ${accent ? `stat-${accent}` : ''}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-body">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}
