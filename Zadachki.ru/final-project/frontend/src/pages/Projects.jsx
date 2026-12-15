import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { projectsApi } from '../api/endpoints';
import { ConfirmModal, EmptyState, ErrorState, Loader, Pagination, StatusBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const PAGE_SIZE = 9;
const STATUS_OPTIONS = [
  { value: '', label: 'Все статусы' },
  { value: 'planning', label: 'Планирование' },
  { value: 'active', label: 'В работе' },
  { value: 'on_hold', label: 'Приостановлен' },
  { value: 'completed', label: 'Завершён' },
];

export default function Projects() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState(params.get('search') || '');
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const status = params.get('status') || '';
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
      const result = await projectsApi.list({
        page,
        page_size: PAGE_SIZE,
        status,
        search: params.get('search') || '',
        ordering: '-created_at',
      });
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, status, params]);

  useEffect(() => {
    load();
  }, [load]);

  const canCreate = ['manager', 'admin'].includes(user?.role);

  const handleDelete = async () => {
    setBusy(true);
    try {
      await projectsApi.remove(toDelete.id);
      toast.success('Проект удалён');
      setToDelete(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Проекты</h1>
          <p className="muted">Всего проектов: {data?.count ?? '…'}</p>
        </div>
        {canCreate && <Link className="btn btn-primary" to="/projects/new">＋ Новый проект</Link>}
      </div>

      <div className="filters">
        <input
          className="input search-input"
          placeholder="Поиск по названию и описанию…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select className="select" value={status} onChange={(event) => updateParams({ status: event.target.value })}>
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}
      {!loading && !error && data && data.results.length === 0 && (
        <EmptyState icon="📁" title="Проектов не найдено" text="Измените фильтры или создайте первый проект." />
      )}

      {!loading && !error && data && data.results.length > 0 && (
        <>
          <div className="cards-grid">
            {data.results.map((project) => {
              const canEdit = user?.role === 'admin' || project.owner.id === user?.id;
              return (
                <article key={project.id} className="project-card">
                  <div className="project-card-top">
                    <StatusBadge status={project.status} />
                    {canEdit && (
                      <div className="project-actions">
                        <Link className="icon-btn" to={`/projects/${project.id}/edit`} title="Редактировать">✏️</Link>
                        <button type="button" className="icon-btn" onClick={() => setToDelete(project)} title="Удалить">🗑️</button>
                      </div>
                    )}
                  </div>
                  <Link to={`/projects/${project.id}`} className="project-title">{project.title}</Link>
                  <p className="project-desc">{project.description || 'Без описания'}</p>
                  <div className="progress">
                    <div className="progress-bar" style={{ width: `${project.progress}%` }} />
                  </div>
                  <div className="project-meta">
                    <span>{project.tasks_done}/{project.tasks_total} задач</span>
                    <span>{project.progress}%</span>
                  </div>
                  <div className="project-footer">
                    <span className="owner-chip">
                      <span className="avatar avatar-sm">{project.owner.display_name[0]}</span>
                      {project.owner.display_name}
                    </span>
                    <span className="muted">{project.due_date ? `до ${project.due_date}` : 'без дедлайна'}</span>
                  </div>
                </article>
              );
            })}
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
        title="Удалить проект?"
        text={`Проект «${toDelete?.title}» и все его задачи будут удалены безвозвратно.`}
        onClose={() => setToDelete(null)}
        onConfirm={handleDelete}
        busy={busy}
      />
    </div>
  );
}
