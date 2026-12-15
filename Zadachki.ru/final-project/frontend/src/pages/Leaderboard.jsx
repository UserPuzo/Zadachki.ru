import { useCallback, useEffect, useState } from 'react';
import { gamificationApi } from '../api/endpoints';
import { EmptyState, ErrorState, Loader } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };

export default function Leaderboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await gamificationApi.leaderboard());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Рейтинг</h1>
          <p className="muted">Топ-20 участников платформы по опыту (XP).</p>
        </div>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}

      {data && !loading && (
        <>
          <div className="card my-rank-card">
            <div>
              <div className="muted">Ваше место</div>
              <div className="my-rank">#{data.me.rank}</div>
            </div>
            <div className="my-rank-stats">
              <span>⭐ {data.me.xp} XP</span>
              <span>🚀 Ур. {data.me.level}</span>
              <span>✅ {data.me.tasks_done} задач</span>
            </div>
          </div>

          {data.results.length === 0 ? (
            <EmptyState icon="🏆" title="Рейтинг пуст" />
          ) : (
            <div className="leaderboard">
              {data.results.map((item) => (
                <div key={item.id} className={`leader-row ${item.id === user?.id ? 'me' : ''}`}>
                  <div className="leader-rank">{MEDALS[item.rank] || `#${item.rank}`}</div>
                  <div>
                    <div className="leader-name">{item.name}</div>
                    <div className="muted">@{item.username} · {item.role_display}</div>
                  </div>
                  <span className="level-chip">Ур. {item.level}</span>
                  <span className="leader-xp">{item.xp} XP</span>
                  <span className="muted">{item.tasks_done} задач</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
