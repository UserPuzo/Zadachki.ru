import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { projectsApi, tasksApi, usersApi } from '../api/endpoints';
import { Field, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const EMPTY = {
  title: '',
  description: '',
  project: '',
  assignee_id: '',
  priority: 'medium',
  due_date: '',
  points: 10,
};

export default function TaskForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();

  const [form, setForm] = useState({ ...EMPTY, project: searchParams.get('project') || '' });
  const [projects, setProjects] = useState([]);
  const [performers, setPerformers] = useState([]);
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const loadReferences = async () => {
      try {
        const [projectsData, usersData] = await Promise.all([
          projectsApi.list({ page_size: 100, ordering: 'title' }),
          usersApi.list({ role: 'performer', page_size: 100 }),
        ]);
        setProjects(projectsData.results);
        setPerformers(usersData.results);
      } catch (err) {
        setGeneralError(err.message);
      } finally {
        setLoading(false);
      }
    };
    loadReferences();
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    tasksApi.get(id)
      .then((task) => {
        setForm({
          title: task.title,
          description: task.description,
          project: String(task.project),
          assignee_id: task.assignee ? String(task.assignee.id) : '',
          priority: task.priority,
          due_date: task.due_date || '',
          points: task.points,
        });
      })
      .catch((err) => setGeneralError(err.message));
  }, [id, isEdit]);

  const availableProjects = useMemo(() => {
    if (user?.role === 'admin') return projects;
    return projects.filter((project) => project.owner.id === user?.id);
  }, [projects, user]);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const localErrors = {};
    if (!form.title.trim()) localErrors.title = 'Укажите название задачи';
    if (!form.project) localErrors.project = 'Выберите проект';
    const points = Number(form.points);
    if (!Number.isInteger(points) || points < 1 || points > 100) {
      localErrors.points = 'Баллы должны быть целым числом от 1 до 100';
    }
    if (!isEdit && form.due_date && form.due_date < new Date().toISOString().slice(0, 10)) {
      localErrors.due_date = 'Дедлайн новой задачи не может быть в прошлом';
    }
    if (Object.keys(localErrors).length) {
      setErrors(localErrors);
      return;
    }

    setBusy(true);
    setErrors({});
    setGeneralError('');
    const payload = {
      title: form.title.trim(),
      description: form.description,
      project: Number(form.project),
      assignee_id: form.assignee_id ? Number(form.assignee_id) : null,
      priority: form.priority,
      due_date: form.due_date || null,
      points,
    };

    try {
      const saved = isEdit ? await tasksApi.update(id, payload) : await tasksApi.create(payload);
      toast.success(isEdit ? 'Задача обновлена' : 'Задача создана');
      navigate(`/tasks/${saved.id}`);
    } catch (err) {
      if (err.fields) {
        setErrors(Object.fromEntries(Object.entries(err.fields).map(([key, list]) => [key, list[0]])));
      } else {
        setGeneralError(err.message);
      }
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loader />;

  return (
    <div className="page page-narrow">
      <div className="page-head">
        <div>
          <div className="breadcrumbs"><Link to="/tasks">Задачи</Link> / {isEdit ? 'Редактирование' : 'Новая задача'}</div>
          <h1>{isEdit ? 'Редактирование задачи' : 'Новая задача'}</h1>
        </div>
      </div>

      <form className="card form" onSubmit={submit}>
        <Field label="Название" error={errors.title}>
          <input className="input" value={form.title} onChange={set('title')} placeholder="Что нужно сделать?" />
        </Field>

        <Field label="Описание" error={errors.description}>
          <textarea className="textarea" rows={4} value={form.description} onChange={set('description')} placeholder="Детали, критерии готовности, ссылки" />
        </Field>

        <div className="form-grid">
          <Field label="Проект" error={errors.project}>
            <select className="select" value={form.project} onChange={set('project')}>
              <option value="">— выберите проект —</option>
              {availableProjects.map((project) => (
                <option key={project.id} value={project.id}>{project.title}</option>
              ))}
            </select>
          </Field>
          <Field label="Исполнитель" error={errors.assignee_id} hint="Можно назначить позже">
            <select className="select" value={form.assignee_id} onChange={set('assignee_id')}>
              <option value="">— не назначен —</option>
              {performers.map((performer) => (
                <option key={performer.id} value={performer.id}>{performer.display_name}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="form-grid">
          <Field label="Приоритет" error={errors.priority}>
            <select className="select" value={form.priority} onChange={set('priority')}>
              <option value="low">Низкий</option>
              <option value="medium">Средний</option>
              <option value="high">Высокий</option>
              <option value="critical">Критический</option>
            </select>
          </Field>
          <Field label="Дедлайн" error={errors.due_date}>
            <input className="input" type="date" value={form.due_date} onChange={set('due_date')} />
          </Field>
          <Field label="Баллы (XP)" error={errors.points} hint="1–100, начисляются исполнителю после приёмки">
            <input className="input" type="number" min="1" max="100" value={form.points} onChange={set('points')} />
          </Field>
        </div>

        {generalError && <div className="alert alert-error">{generalError}</div>}

        <div className="form-actions">
          <Link className="btn btn-ghost" to={isEdit ? `/tasks/${id}` : '/tasks'}>Отмена</Link>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Сохраняем…' : (isEdit ? 'Сохранить' : 'Создать задачу')}
          </button>
        </div>
      </form>
    </div>
  );
}
