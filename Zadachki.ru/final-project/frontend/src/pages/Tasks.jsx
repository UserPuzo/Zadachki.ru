import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { projectsApi, tasksApi } from '../api/endpoints';
import {
  ConfirmModal,
  EmptyState,
  ErrorState,
  Loader,
  Pagination,
  PriorityBadge,
  StatusBadge,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const PAGE_SIZE = 10;

const STATUS_OPTIONS = [
  { value: '', label: 'Все статусы' },
  { value: 'new', label: 'Новая' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'review', label: 'На проверке' },
  { value: 'done', label: 'Выполнена' },
  { value: 'cancelled', label: 'Отменена' },
];

const PRIORITY_OPTIONS = [
  { value: '', label: 'Все приоритеты' },
  { value: 'low', label: 'Низкий' },
  { value: 'medium', label: 'Средний' },
  { value: 'high', label: 'Высокий' },
  { value: 'critical', label: 'Критический' },
];

const ORDERING_OPTIONS = [
  { value: '-created_at', label: 'Сначала новые' },
  { value: 'due_date', label: 'По дедлайну' },
  { value: '-points', label: 'По баллам' },
  { value: '-priority', label: 'По приоритету' },
];

export default function Tasks() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState(params.get('search') || '');
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const status = params.get('status') || '';
  const priority = params.get('priority') || '';
  const project = params.get('project') || '';
  const ordering = params.get('ordering') || '-created_at';
  const dueFrom = params.get('due_from') || '';
  const dueTo = params.get('due_to') || '';
  const page = Number(params.get('page') || 1);

  const updateParams = useCallback((patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    projectsApi.list({ page_size: 100, ordering: 'title' })
      .then((result) => setProjects(result.results))
      .catch(() => setProjects([]));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== (params.get('search') || '')) {
        updateParams({ search });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [search, params, updateParams]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await tasksApi.list({
        page,
        page_size: PAGE_SIZE,
        status,
        priority,
        project,
        ordering,
        due_from: dueFrom,
        due_to: dueTo,
        search: params.get('search') || '',
      });
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, status, priority, project, ordering, dueFrom, dueTo, params]);

  useEffect(() => {
    load();
  }, [load]);

  const resetFilters = () => {
    setSearch('');
    setParams(new URLSearchParams(), { replace: true });
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await tasksApi.remove(toDelete.id);
      toast.success('Задача удалена');
      setToDelete(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const canCreate = ['manager', 'admin'].includes(user?.role);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Задачи</h1>
          <p className="muted">Найдено: {data?.count ?? '…'}</p>
        </div>
        {canCreate && <Link className="btn btn-primary" to="/tasks/new">＋ Новая задача</Link>}
      </div>

      <div className="filters filters-multi">
        <input
          className="input search-input"
          placeholder="Поиск по названию, описанию, проекту…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select className="select select-sm" value={status} onChange={(event) => updateParams({ status: event.target.value })}>
          {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select className="select select-sm" value={priority} onChange={(event) => updateParams({ priority: event.target.value })}>
          {PRIORITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <select className="select select-sm" value={project} onChange={(event) => updateParams({ project: event.target.value })}>
          <option value="">Все проекты</option>
          {projects.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <select className="select select-sm" value={ordering} onChange={(event) => updateParams({ ordering: event.target.value })}>
          {ORDERING_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <div className="date-range-inputs">
          <input type="date" className="input input-date" value={dueFrom} onChange={(event) => updateParams({ due_from: event.target.value })} aria-label="Дедлайн с" />
          <span className="date-range-dash">—</span>
          <input type="date" className="input input-date" value={dueTo} onChange={(event) => updateParams({ due_to: event.target.value })} aria-label="Дедлайн по" />
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>Сбросить</button>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}
      {!loading && !error && data && data.results.length === 0 && (
        <EmptyState icon="🔍" title="Задачи не найдены" text="Попробуйте изменить фильтры или сбросить их." />
      )}

      {!loading && !error && data && data.results.length > 0 && (
        <>
          <div className="card card-tight">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Задача</th>
                    <th>Проект</th>
                    <th>Исполнитель</th>
                    <th>Приоритет</th>
                    <th>Статус</th>
                    <th>Дедлайн</th>
                    <th>Баллы</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((task) => {
                    const canEdit = user?.role === 'admin' || task.project_owner_id === user?.id;
                    return (
                      <tr key={task.id}>
                        <td>
                          <Link to={`/tasks/${task.id}`} className="table-link">{task.title}</Link>
                          {task.is_overdue && <span className="overdue-mark" title="Просрочена">⏰</span>}
                        </td>
                        <td className="muted-cell">{task.project_title}</td>
                        <td>{task.assignee?.display_name || '—'}</td>
                        <td><PriorityBadge priority={task.priority} /></td>
                        <td><StatusBadge status={task.status} /></td>
                        <td className={task.is_overdue ? 'danger-text' : ''}>{task.due_date || '—'}</td>
                        <td><span className="points">{task.points}</span></td>
                        <td>
                          {canEdit && (
                            <div className="row-actions">
                              <Link className="icon-btn" to={`/tasks/${task.id}/edit`} title="Редактировать">✏️</Link>
                              <button type="button" className="icon-btn" onClick={() => setToDelete(task)} title="Удалить">🗑️</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination
            page={page}
            totalPages={Math.ceil(data.count / PAGE_SIZE)}
            onChange={(nextPage) => updateParams({ page: nextPage })}
          />
        </>
      )}

      <ConfirmModal
        open={Boolean(toDelete)}
        title="Удалить задачу?"
        text={`Задача «${toDelete?.title}» будет удалена вместе с журналом и комментариями.`}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        busy={busy}
      />
    </div>
  );
}
