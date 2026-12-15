import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { tasksApi } from '../api/endpoints';
import {
  EmptyState,
  ErrorState,
  Loader,
  Pagination,
  PriorityBadge,
  StatusBadge,
} from '../components/ui';
import { useToast } from '../context/ToastContext';

const PAGE_SIZE = 10;
const STATUS_OPTIONS = [
  { value: '', label: 'Все мои задачи' },
  { value: 'new', label: 'Новые' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'review', label: 'На проверке' },
  { value: 'done', label: 'Выполненные' },
];

const KIND_CLASS = {
  primary: 'btn-primary',
  success: 'btn-success',
  warning: 'btn-warning',
  danger: 'btn-danger',
};

export default function MyTasks() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const status = params.get('status') || '';
  const page = Number(params.get('page') || 1);

  const updateParams = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await tasksApi.list({
        mine: 1,
        status,
        page,
        page_size: PAGE_SIZE,
        ordering: '-created_at',
      });
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  const doTransition = async (task, transition) => {
    setBusyId(task.id);
    try {
      const result = await tasksApi.transition(task.id, transition.to);
      toast.success(`«${transition.label}» — задача «${task.title}»`);
      if (result.xp_awarded) toast.info(`Начислено +${result.xp_awarded} XP`);
      (result.new_achievements || []).forEach((achievement) => {
        toast.info(`Новое достижение: ${achievement.icon} ${achievement.title}`);
      });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Мои задачи</h1>
          <p className="muted">Очередь задач, назначенных на вас. Здесь же — быстрые действия по workflow.</p>
        </div>
      </div>

      <div className="filters">
        <select className="select select-sm" value={status} onChange={(event) => updateParams({ status: event.target.value })}>
          {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}
      {!loading && !error && data && data.results.length === 0 && (
        <EmptyState
          icon="🎯"
          title="У вас нет задач"
          text="Когда менеджер назначит задачу, она появится здесь."
        />
      )}

      {!loading && !error && data && data.results.length > 0 && (
        <>
          <div className="cards-grid">
            {data.results.map((task) => (
              <article key={task.id} className="task-card">
                <div className="task-card-top">
                  <StatusBadge status={task.status} />
                  <PriorityBadge priority={task.priority} />
                </div>
                <Link to={`/tasks/${task.id}`} className="task-card-title">{task.title}</Link>
                <div className="task-card-project">{task.project_title}</div>
                <div className="task-card-meta">
                  <span className={task.is_overdue ? 'danger-text' : ''}>
                    {task.due_date ? `до ${task.due_date}` : 'без дедлайна'}
                  </span>
                  <span className="points">{task.points} XP</span>
                </div>
                {task.available_transitions?.length > 0 && (
                  <div className="task-card-actions">
                    {task.available_transitions.map((transition) => (
                      <button
                        key={transition.to}
                        type="button"
                        className={`btn btn-sm ${KIND_CLASS[transition.kind] || 'btn-primary'}`}
                        disabled={busyId === task.id}
                        onClick={() => doTransition(task, transition)}
                      >
                        {busyId === task.id ? '…' : transition.label}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
          <Pagination
            page={page}
            totalPages={Math.ceil(data.count / PAGE_SIZE)}
            onChange={(nextPage) => updateParams({ page: nextPage })}
          />
        </>
      )}
    </div>
  );
}
