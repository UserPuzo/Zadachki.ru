import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { projectsApi } from '../api/endpoints';
import { Field, Loader } from '../components/ui';
import { useToast } from '../context/ToastContext';

const EMPTY = {
  title: '',
  description: '',
  status: 'planning',
  start_date: new Date().toISOString().slice(0, 10),
  due_date: '',
};

export default function ProjectForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    projectsApi.get(id)
      .then((project) => {
        setForm({
          title: project.title,
          description: project.description,
          status: project.status,
          start_date: project.start_date,
          due_date: project.due_date || '',
        });
      })
      .catch((err) => setGeneralError(err.message))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const localErrors = {};
    if (!form.title.trim()) localErrors.title = 'Укажите название проекта';
    if (form.due_date && form.start_date && form.due_date < form.start_date) {
      localErrors.due_date = 'Дедлайн не может быть раньше даты начала';
    }
    if (Object.keys(localErrors).length) {
      setErrors(localErrors);
      return;
    }

    setBusy(true);
    setErrors({});
    setGeneralError('');
    const payload = { ...form, due_date: form.due_date || null };
    try {
      const saved = isEdit ? await projectsApi.update(id, payload) : await projectsApi.create(payload);
      toast.success(isEdit ? 'Проект обновлён' : 'Проект создан');
      navigate(`/projects/${saved.id}`);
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
          <div className="breadcrumbs"><Link to="/projects">Проекты</Link> / {isEdit ? 'Редактирование' : 'Новый проект'}</div>
          <h1>{isEdit ? 'Редактирование проекта' : 'Новый проект'}</h1>
        </div>
      </div>

      <form className="card form" onSubmit={submit}>
        <Field label="Название" error={errors.title}>
          <input className="input" value={form.title} onChange={set('title')} placeholder="Например, Редизайн портала" />
        </Field>

        <Field label="Описание" error={errors.description}>
          <textarea className="textarea" rows={4} value={form.description} onChange={set('description')} placeholder="Кратко о целях проекта" />
        </Field>

        <div className="form-grid">
          <Field label="Статус" error={errors.status}>
            <select className="select" value={form.status} onChange={set('status')}>
              <option value="planning">Планирование</option>
              <option value="active">В работе</option>
              <option value="on_hold">Приостановлен</option>
              <option value="completed">Завершён</option>
            </select>
          </Field>
          <Field label="Дата начала" error={errors.start_date}>
            <input className="input" type="date" value={form.start_date} onChange={set('start_date')} />
          </Field>
          <Field label="Дедлайн" error={errors.due_date} hint="Можно оставить пустым">
            <input className="input" type="date" value={form.due_date} onChange={set('due_date')} />
          </Field>
        </div>

        {generalError && <div className="alert alert-error">{generalError}</div>}

        <div className="form-actions">
          <Link className="btn btn-ghost" to={isEdit ? `/projects/${id}` : '/projects'}>Отмена</Link>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Сохраняем…' : (isEdit ? 'Сохранить' : 'Создать проект')}
          </button>
        </div>
      </form>
    </div>
  );
}
