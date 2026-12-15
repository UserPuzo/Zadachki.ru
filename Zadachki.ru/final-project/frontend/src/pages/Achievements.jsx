import { useCallback, useEffect, useState } from 'react';
import { gamificationApi } from '../api/endpoints';
import { EmptyState, ErrorState, Loader } from '../components/ui';

const METRIC_LABELS = {
  tasks_done: 'Выполнено задач',
  xp: 'Опыт (XP)',
  level: 'Уровень',
  projects: 'Создано проектов',
};

export default function Achievements() {
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await gamificationApi.achievements());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const earnedCount = (items || []).filter((item) => item.earned).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Достижения</h1>
          <p className="muted">
            {items ? `Открыто ${earnedCount} из ${items.length}` : 'Загрузка…'}
          </p>
        </div>
      </div>

      {loading && <Loader />}
      {error && !loading && <ErrorState text={error} onRetry={load} />}
      {!loading && !error && items && items.length === 0 && (
        <EmptyState icon="🎖️" title="Достижений пока нет" />
      )}

      {!loading && !error && items && items.length > 0 && (
        <div className="achievements-grid">
          {items.map((item) => (
            <article key={item.id} className={`achievement-card ${item.earned ? 'earned' : 'locked'}`}>
              <div className="achievement-icon">{item.icon}</div>
              <h3>{item.title}</h3>
              <p>{item.description || 'Достижение платформы'}</p>
              <div className="muted">
                {METRIC_LABELS[item.metric] || item.metric}: {item.threshold}
              </div>
              <div className="achievement-status">
                {item.earned
                  ? `✅ Получено ${item.earned_at ? new Date(item.earned_at).toLocaleDateString('ru-RU') : ''}`
                  : '🔒 Ещё не получено'}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
