import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { gamificationApi } from '../api/endpoints';
import DateRangeFilter from '../components/DateRangeFilter';
import { BarChart, DonutChart } from '../components/charts';
import { EmptyState, ErrorState, Loader, StatCard, StatusBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const STATUS_COLORS = {
  new: '#38bdf8',
  in_progress: '#fbbf24',
  review: '#a78bfa',
  done: '#34d399',
  cancelled: '#f87171',
};

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function defaultRange() {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 13);
  return { from: isoDate(from), to: isoDate(to) };
}

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [range, setRange] = useState(defaultRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await gamificationApi.overview({ date_from: range.from, date_to: range.to });
      setData(result);
    } catch (err) {
      setError(err.message || 'Не удалось загрузить статистику');
      toast.error('Не удалось загрузить статистику');
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const series = (data?.series || []).map((item) => ({
    ...item,
    label: `${item.date.slice(8, 10)}.${item.date.slice(5, 7)}`,
  }));

  const statusData = (data?.status_distribution || []).map((item) => ({
    label: item.label,
    value: item.count,
    color: STATUS_COLORS[item.status] || '#7c5cff',
  }));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Привет, {user?.first_name || user?.display_name} 👋</h1>
          <p className="muted">
            {user?.role === 'performer' ? 'Ваш личный прогресс и задачи.' : 'Как идут дела у вашей команды.'}
          </p>
        </div>
        {['manager', 'admin'].includes(user?.role) && (
          <Link className="btn btn-primary" to="/tasks/new">＋ Новая задача</Link>
        )}
      </div>

      {loading && <Loader label="Считаем статистику…" />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}

      {data && !loading && (
        <>
          <div className="stats-grid">
            <StatCard icon="⭐" label="Опыт" value={`${data.user.xp} XP`} hint={`до ${data.user.next_level_xp} XP`} accent="violet" />
            <StatCard icon="🚀" label="Уровень" value={data.user.level} hint={`${data.user.level_progress}% до следующего`} accent="cyan" />
            <StatCard icon="✅" label="Выполнено задач" value={data.user.tasks_done} accent="green" />
            <StatCard icon="🏆" label="Место в рейтинге" value={`#${data.user.rank}`} accent="amber" />
          </div>

          <div className="card">
            <div className="card-head">
              <div>
                <h2>Динамика задач</h2>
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
              <div className="card-head"><h2>Статусы задач</h2></div>
              <DonutChart data={statusData} total={data.totals.tasks_total} />
            </div>

            <div className="card">
              <div className="card-head"><h2>Сводка</h2></div>
              <div className="mini-stats">
                <div><span>Всего задач</span><b>{data.totals.tasks_total}</b></div>
                <div><span>В работе</span><b>{data.totals.in_progress}</b></div>
                <div><span>На проверке</span><b>{data.totals.review}</b></div>
                <div><span>Просрочено</span><b className="danger-text">{data.totals.overdue}</b></div>
                <div><span>Проектов</span><b>{data.totals.projects}</b></div>
              </div>
              <div className="level-progress">
                <div className="level-progress-head">
                  <span>Прогресс уровня {data.user.level}</span>
                  <span>{data.user.level_progress}%</span>
                </div>
                <div className="progress">
                  <div className="progress-bar" style={{ width: `${data.user.level_progress}%` }} />
                </div>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-head">
                <h2>Последние задачи</h2>
                <Link to="/tasks" className="link">Все задачи →</Link>
              </div>
              {data.recent_tasks.length === 0 ? (
                <EmptyState title="Задач пока нет" />
              ) : (
                <ul className="recent-list">
                  {data.recent_tasks.map((task) => (
                    <li key={task.id}>
                      <Link to={`/tasks/${task.id}`} className="recent-item">
                        <span className="recent-title">{task.title}</span>
                        <span className="recent-meta">{task.project_title}</span>
                        <StatusBadge status={task.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Достижения</h2>
                <Link to="/achievements" className="link">Все →</Link>
              </div>
              {data.recent_achievements.length === 0 ? (
                <EmptyState
                  icon="🎖️"
                  title="Пока без достижений"
                  text="Выполняйте задачи — и награды не заставят себя ждать."
                />
              ) : (
                <div className="achievement-strip">
                  {data.recent_achievements.map((item) => (
                    <div key={item.id} className="achievement-mini" title={item.achievement.description}>
                      <span className="achievement-icon">{item.achievement.icon}</span>
                      <span>{item.achievement.title}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
