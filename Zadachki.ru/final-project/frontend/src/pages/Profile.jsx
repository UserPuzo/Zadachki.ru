import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { gamificationApi } from '../api/endpoints';
import { ErrorState, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const ROLE_LABELS = { admin: 'Администратор', manager: 'Менеджер', performer: 'Исполнитель' };

export default function Profile() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewData, achievementsData] = await Promise.all([
        gamificationApi.overview(),
        gamificationApi.achievements(),
      ]);
      setOverview(overviewData);
      setAchievements(achievementsData.filter((item) => item.earned));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Loader />;
  if (error) return <ErrorState text={error} onRetry={load} />;

  const stats = overview?.user;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Личный кабинет</h1>
          <p className="muted">Профиль, прогресс и награды.</p>
        </div>
      </div>

      <div className="grid-2">
        <div className="card profile-card">
          <span className="avatar avatar-lg">{user?.display_name?.[0] || '?'}</span>
          <div>
            <h2 className="profile-name">{user?.display_name}</h2>
            <div className="muted">@{user?.username} · {ROLE_LABELS[user?.role]}</div>
            <div className="muted">В платформе с {new Date(user?.date_joined).toLocaleDateString('ru-RU')}</div>
          </div>
        </div>

        <div className="card">
          <h2>Прогресс</h2>
          <div className="mini-stats">
            <div><span>Опыт</span><b>{stats?.xp ?? 0} XP</b></div>
            <div><span>Уровень</span><b>{stats?.level ?? 1}</b></div>
            <div><span>Выполнено задач</span><b>{stats?.tasks_done ?? 0}</b></div>
            <div><span>Место в рейтинге</span><b>#{stats?.rank ?? '—'}</b></div>
          </div>
          <div className="level-progress">
            <div className="level-progress-head">
              <span>До уровня {(stats?.level ?? 1) + 1}</span>
              <span>{stats?.level_progress ?? 0}%</span>
            </div>
            <div className="progress">
              <div className="progress-bar" style={{ width: `${stats?.level_progress ?? 0}%` }} />
            </div>
          </div>
          <Link className="btn btn-ghost btn-block" to="/leaderboard">Открыть рейтинг →</Link>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Мои достижения ({achievements.length})</h2>
          <Link className="link" to="/achievements">Все достижения →</Link>
        </div>
        {achievements.length === 0 ? (
          <p className="muted">Пока нет достижений — выполните первую задачу!</p>
        ) : (
          <div className="achievement-strip">
            {achievements.map((item) => (
              <div key={item.id} className="achievement-mini" title={item.description}>
                <span className="achievement-icon">{item.icon}</span>
                <span>{item.title}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
