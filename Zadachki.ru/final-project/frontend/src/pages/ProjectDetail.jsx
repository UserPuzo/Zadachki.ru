import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { projectsApi, tasksApi } from '../api/endpoints';
import { ConfirmModal, EmptyState, ErrorState, Loader, Pagination, PriorityBadge, StatusBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const PAGE_SIZE = 8;

export default function ProjectDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projectData, tasksData] = await Promise.all([
        projectsApi.get(id),
        tasksApi.list({ project: id, page, page_size: PAGE_SIZE, ordering: '-created_at' }),
      ]);
      setProject(projectData);
      setTasks(tasksData);
    } catch (err) {
      setError(err.status === 404 ? 'Проект не найден (404)' : err.message);
    } finally {
      setLoading(false);
    }
  }, [id, page]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async () => {
    setBusy(true);
    try {
      await projectsApi.remove(id);
      toast.success('Проект удалён');
      navigate('/projects');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loader />;
  if (error) return <ErrorState title="Ошибка" text={error} onRetry={load} />;
  if (!project) return null;

  const canEdit = user?.role === 'admin' || project.owner.id === user?.id;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="breadcrumbs"><Link to="/projects">Проекты</Link> / {project.title}</div>
          <h1>{project.title}</h1>
          <div className="inline-meta">
            <StatusBadge status={project.status} />
            <span className="muted">Владелец: {project.owner.display_name}</span>
          </div>
        </div>
        {canEdit && (
          <div className="head-actions">
            <Link className="btn btn-ghost" to={`/projects/${id}/edit`}>✏️ Редактировать</Link>
            <button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>🗑️ Удалить</button>
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>Описание</h2>
          <p className="text">{project.description || 'Описание не заполнено.'}</p>
          <div className="mini-stats">
            <div><span>Дата начала</span><b>{project.start_date}</b></div>
            <div><span>Дедлайн</span><b>{project.due_date || '—'}</b></div>
            <div><span>Задач всего</span><b>{project.tasks_total}</b></div>
            <div><span>Выполнено</span><b>{project.tasks_done}</b></div>
          </div>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${project.progress}%` }} />
          </div>
          <div className="muted">Готовность проекта: {project.progress}%</div>
        </div>

        <div className="card">
          <h2>Владелец и команда</h2>
          <div className="owner-block">
            <span className="avatar">{project.owner.display_name[0]}</span>
            <div>
              <div className="owner-name">{project.owner.display_name}</div>
              <div className="muted">{project.owner.role_display} · @{project.owner.username}</div>
            </div>
          </div>
          <div className="mini-stats">
            <div><span>Задач в работе</span><b>{tasks?.results.filter((task) => task.status === 'in_progress').length ?? 0}</b></div>
            <div><span>На проверке</span><b>{tasks?.results.filter((task) => task.status === 'review').length ?? 0}</b></div>
            <div><span>Просрочено</span><b className="danger-text">{tasks?.results.filter((task) => task.is_overdue).length ?? 0}</b></div>
          </div>
          {['manager', 'admin'].includes(user?.role) && canEdit && (
            <Link className="btn btn-primary btn-block" to={`/tasks/new?project=${id}`}>＋ Добавить задачу в проект</Link>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Задачи проекта</h2>
          <Link className="link" to={`/tasks?project=${id}`}>Открыть в общем списке →</Link>
        </div>

        {tasks && tasks.results.length === 0 ? (
          <EmptyState icon="✅" title="Задач нет" text="Создайте первую задачу в этом проекте." />
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Задача</th>
                    <th>Исполнитель</th>
                    <th>Приоритет</th>
                    <th>Статус</th>
                    <th>Дедлайн</th>
                    <th>Баллы</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks?.results.map((task) => (
                    <tr key={task.id}>
                      <td><Link to={`/tasks/${task.id}`} className="table-link">{task.title}</Link></td>
                      <td>{task.assignee?.display_name || '—'}</td>
                      <td><PriorityBadge priority={task.priority} /></td>
                      <td><StatusBadge status={task.status} /></td>
                      <td className={task.is_overdue ? 'danger-text' : ''}>{task.due_date || '—'}</td>
                      <td>{task.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={Math.ceil(tasks.count / PAGE_SIZE)} onChange={setPage} />
          </>
        )}
      </div>

      <ConfirmModal
        open={confirm}
        title="Удалить проект?"
        text={`Проект «${project.title}» и все его задачи будут удалены безвозвратно.`}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        busy={busy}
      />
    </div>
  );
}
