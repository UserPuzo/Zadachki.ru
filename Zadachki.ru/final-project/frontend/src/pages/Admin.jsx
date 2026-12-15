import { useCallback, useEffect, useRef, useState } from 'react';
import { dataApi, gamificationApi, usersApi } from '../api/endpoints';
import DateRangeFilter from '../components/DateRangeFilter';
import { BarChart, DonutChart } from '../components/charts';
import { ErrorState, Loader, Pagination, StatCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const STATUS_COLORS = {
  new: '#38bdf8',
  in_progress: '#fbbf24',
  review: '#a78bfa',
  done: '#34d399',
  cancelled: '#f87171',
};

const ROLE_OPTIONS = [
  { value: 'performer', label: 'Исполнитель' },
  { value: 'manager', label: 'Менеджер' },
  { value: 'admin', label: 'Администратор' },
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 13);
  return { from: isoDate(from), to: isoDate(to) };
}

function AdminOverview() {
  const toast = useToast();
  const [range, setRange] = useState(defaultRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await gamificationApi.adminStats({ date_from: range.from, date_to: range.to }));
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Loader label="Считаем статистику платформы…" />;
  if (error) return <ErrorState text={error} onRetry={load} />;
  if (!data) return null;

  const series = data.series.map((item) => ({
    ...item,
    label: `${item.date.slice(8, 10)}.${item.date.slice(5, 7)}`,
  }));
  const statusData = data.status_distribution.map((item) => ({
    label: item.label,
    value: item.count,
    color: STATUS_COLORS[item.status] || '#7c5cff',
  }));

  return (
    <>
      <div className="stats-grid">
        <StatCard icon="👥" label="Пользователи" value={data.users.total}
          hint={`${data.users.admins} адм · ${data.users.managers} мен · ${data.users.performers} исп`} accent="violet" />
        <StatCard icon="📁" label="Проекты" value={data.projects.total} hint={`${data.projects.active} активных`} accent="cyan" />
        <StatCard icon="✅" label="Задачи" value={data.tasks.total} hint={`${data.tasks.done} выполнено`} accent="green" />
        <StatCard icon="⏰" label="Просрочено" value={data.tasks.overdue} hint={`Успешность: ${data.tasks.completion_rate}%`} accent="amber" />
        <StatCard icon="⭐" label="Всего XP" value={data.xp_total} hint="Начислено команде" accent="violet" />
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h2>Активность платформы</h2>
            <p className="muted">Создано и выполнено по дням</p>
          </div>
          <DateRangeFilter from={range.from} to={range.to} onChange={setRange} />
        </div>
        <BarChart
          data={series}
          series={[
            { key: 'created', label: 'Создано', color: '#7c5cff' },
            { key: 'done', label: 'Выполнено', color: '#34d399' },
          ]}
        />
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>Статусы задач</h2>
          <DonutChart data={statusData} total={data.tasks.total} />
        </div>
        <div className="card">
          <h2>Топ исполнителей</h2>
          <div className="leaderboard">
            {data.top_performers.map((performer, index) => (
              <div key={performer.username} className="leader-row leader-row-compact">
                <div className="leader-rank">{index + 1}</div>
                <div>
                  <div className="leader-name">{performer.name}</div>
                  <div className="muted">@{performer.username} · Ур. {performer.level}</div>
                </div>
                <span className="leader-xp">{performer.xp} XP</span>
                <span className="muted">{performer.tasks_done} задач</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function AdminUsers() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await usersApi.list({ search, role, page, page_size: 10, ordering: 'username' }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, role, page]);

  useEffect(() => {
    const timer = setTimeout(load, 350);
    return () => clearTimeout(timer);
  }, [load]);

  const changeRole = async (user, nextRole) => {
    setBusyId(user.id);
    try {
      const updated = await usersApi.update(user.id, { role: nextRole });
      setData((prev) => ({
        ...prev,
        results: prev.results.map((item) => (item.id === user.id ? updated : item)),
      }));
      toast.success(`Роль @${user.username} изменена на «${updated.role_display}»`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="filters">
        <input
          className="input search-input"
          placeholder="Поиск по логину, имени, email…"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }}
        />
        <select className="select select-sm" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
          <option value="">Все роли</option>
          {ROLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}

      {!loading && !error && data && (
        <>
          <div className="card card-tight">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Пользователь</th>
                    <th>Email</th>
                    <th>Роль</th>
                    <th>XP</th>
                    <th>Задач</th>
                    <th>Регистрация</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="user-cell">
                          <span className="avatar avatar-sm">{user.display_name[0]}</span>
                          <div>
                            <div className="table-link">{user.display_name}</div>
                            <div className="muted">@{user.username}</div>
                          </div>
                        </div>
                      </td>
                      <td className="muted-cell">{user.email || '—'}</td>
                      <td>
                        <select
                          className="select select-sm"
                          value={user.role}
                          disabled={busyId === user.id || user.id === me?.id}
                          onChange={(event) => changeRole(user, event.target.value)}
                          title={user.id === me?.id ? 'Нельзя изменить собственную роль' : 'Сменить роль'}
                        >
                          {ROLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                      </td>
                      <td>{user.stats?.xp ?? 0}</td>
                      <td>{user.stats?.tasks_done ?? 0}</td>
                      <td className="muted-cell">{new Date(user.date_joined).toLocaleDateString('ru-RU')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} totalPages={Math.ceil(data.count / 10)} onChange={setPage} />
        </>
      )}
    </>
  );
}

function AdminData() {
  const toast = useToast();
  const fileRef = useRef(null);
  const [status, setStatus] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const exportTasks = async () => {
    setExporting(true);
    try {
      const blob = await dataApi.exportTasks({ status });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `tasks_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Экспорт CSV готов');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting(false);
    }
  };

  const importTasks = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error('Выберите CSV-файл');
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const result = await dataApi.importTasks(formData);
      setImportResult(result);
      toast.success(`Импорт завершён: создано ${result.created} задач`);
      if (fileRef.current) fileRef.current.value = '';
    } catch (err) {
      toast.error(err.message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="grid-2">
      <div className="card">
        <h2>📤 Экспорт задач в CSV</h2>
        <p className="muted">
          Выгрузка с учётом фильтра по статусу. Файл открывается в Excel (разделитель «;», кодировка UTF-8).
        </p>
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Статус</span>
            <select className="select" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Все статусы</option>
              <option value="new">Новая</option>
              <option value="in_progress">В работе</option>
              <option value="review">На проверке</option>
              <option value="done">Выполнена</option>
              <option value="cancelled">Отменена</option>
            </select>
          </label>
        </div>
        <button type="button" className="btn btn-primary" onClick={exportTasks} disabled={exporting}>
          {exporting ? 'Готовим файл…' : '⬇️ Скачать CSV'}
        </button>
      </div>

      <div className="card">
        <h2>📥 Импорт задач из CSV</h2>
        <p className="muted">
          Обязательные колонки: <code>title</code> и <code>project_id</code>.
          Дополнительно: <code>assignee_username</code>, <code>priority</code>, <code>due_date</code> (YYYY-MM-DD),
          <code>points</code>, <code>description</code>.
        </p>
        <div className="code-sample">
          title;project_id;assignee_username;priority;due_date;points
          <br />
          Проверить вёрстку;1;performer1;high;2026-12-31;20
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="input file-input" />
        <button type="button" className="btn btn-primary" onClick={importTasks} disabled={importing}>
          {importing ? 'Импортируем…' : '⬆️ Загрузить CSV'}
        </button>

        {importResult && (
          <div className={`alert ${importResult.errors.length ? 'alert-warning' : 'alert-success'}`}>
            <div>Создано задач: <b>{importResult.created}</b></div>
            {importResult.errors.length > 0 && (
              <ul className="import-errors">
                {importResult.errors.map((item) => (
                  <li key={`${item.row}-${item.error}`}>Строка {item.row}: {item.error}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const TABS = [
  { id: 'overview', label: '📊 Обзор' },
  { id: 'users', label: '👥 Пользователи' },
  { id: 'data', label: '📦 Экспорт / импорт' },
];

export default function Admin() {
  const [tab, setTab] = useState('overview');

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Админ-панель</h1>
          <p className="muted">Статистика платформы, управление ролями, экспорт и импорт данных.</p>
        </div>
      </div>

      <div className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <AdminOverview />}
      {tab === 'users' && <AdminUsers />}
      {tab === 'data' && <AdminData />}
    </div>
  );
}
