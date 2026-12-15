import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { commentsApi, tasksApi } from '../api/endpoints';
import {
  ConfirmModal,
  EmptyState,
  ErrorState,
  Loader,
  PriorityBadge,
  StatusBadge,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const KIND_CLASS = {
  primary: 'btn-primary',
  success: 'btn-success',
  warning: 'btn-warning',
  danger: 'btn-danger',
};

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function TaskDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [task, setTask] = useState(null);
  const [history, setHistory] = useState([]);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [taskData, historyData, commentsData] = await Promise.all([
        tasksApi.get(id),
        tasksApi.history(id, { page_size: 50 }),
        commentsApi.list({ task: id, page_size: 100 }),
      ]);
      setTask(taskData);
      setHistory(historyData.results || []);
      setComments(commentsData.results || []);
    } catch (err) {
      setError(err.status === 404 ? 'Задача не найдена (404)' : err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const doTransition = async (status, label) => {
    setBusy(true);
    try {
      const result = await tasksApi.transition(id, status);
      setTask(result.task);
      const historyData = await tasksApi.history(id, { page_size: 50 });
      setHistory(historyData.results || []);
      if (result.xp_awarded) {
        toast.success(`«${label}»: исполнителю начислено +${result.xp_awarded} XP`);
      } else {
        toast.success(`Статус изменён: ${label}`);
      }
      (result.new_achievements || []).forEach((achievement) => {
        toast.info(`Новое достижение: ${achievement.icon} ${achievement.title}`);
      });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addComment = async (event) => {
    event.preventDefault();
    if (!commentText.trim()) return;
    setCommentBusy(true);
    try {
      const comment = await commentsApi.create({ task: Number(id), text: commentText.trim() });
      setComments((list) => [...list, comment]);
      setCommentText('');
      toast.success('Комментарий добавлен');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCommentBusy(false);
    }
  };

  const removeComment = async (comment) => {
    try {
      await commentsApi.remove(comment.id);
      setComments((list) => list.filter((item) => item.id !== comment.id));
      toast.success('Комментарий удалён');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const removeTask = async () => {
    setDeleteBusy(true);
    try {
      await tasksApi.remove(id);
      toast.success('Задача удалена');
      navigate('/tasks');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading) return <Loader />;
  if (error) return <ErrorState title="Ошибка" text={error} onRetry={load} />;
  if (!task) return null;

  const canEdit = user?.role === 'admin' || task.project_owner_id === user?.id;
  const transitions = task.available_transitions || [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="breadcrumbs">
            <Link to="/tasks">Задачи</Link> / <Link to={`/projects/${task.project}`}>{task.project_title}</Link> / #{task.id}
          </div>
          <h1>{task.title}</h1>
          <div className="inline-meta">
            <StatusBadge status={task.status} />
            <PriorityBadge priority={task.priority} />
            {task.is_overdue && <span className="badge badge-priority-critical">⏰ Просрочена</span>}
          </div>
        </div>
        {canEdit && (
          <div className="head-actions">
            <Link className="btn btn-ghost" to={`/tasks/${id}/edit`}>✏️ Редактировать</Link>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>🗑️ Удалить</button>
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>Описание</h2>
          <p className="text">{task.description || 'Описание не заполнено.'}</p>

          <div className="transition-block">
            <h3>Действия по задаче</h3>
            {transitions.length === 0 ? (
              <p className="muted">
                Для вашей роли сейчас нет доступных действий.
                {['done', 'cancelled'].includes(task.status) && ' Задача завершена.'}
              </p>
            ) : (
              <div className="transition-buttons">
                {transitions.map((transition) => (
                  <button
                    key={transition.to}
                    type="button"
                    className={`btn ${KIND_CLASS[transition.kind] || 'btn-primary'}`}
                    disabled={busy}
                    onClick={() => doTransition(transition.to, transition.label)}
                  >
                    {transition.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <h2>Детали</h2>
          <div className="detail-list">
            <div><span>Проект</span><b><Link className="link" to={`/projects/${task.project}`}>{task.project_title}</Link></b></div>
            <div><span>Исполнитель</span><b>{task.assignee?.display_name || 'не назначен'}</b></div>
            <div><span>Автор</span><b>{task.author?.display_name || '—'}</b></div>
            <div><span>Приоритет</span><b><PriorityBadge priority={task.priority} /></b></div>
            <div><span>Дедлайн</span><b className={task.is_overdue ? 'danger-text' : ''}>{task.due_date || '—'}</b></div>
            <div><span>Баллы за выполнение</span><b>{task.points} XP</b></div>
            <div><span>Создана</span><b>{formatDate(task.created_at)}</b></div>
            <div><span>Выполнена</span><b>{formatDate(task.completed_at)}</b></div>
            <div><span>Комментариев</span><b>{task.comments_count}</b></div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <h2>Журнал изменений</h2>
          {history.length === 0 ? (
            <EmptyState icon="🕓" title="Журнал пуст" />
          ) : (
            <ul className="timeline">
              {history.map((entry) => (
                <li key={entry.id} className="timeline-item">
                  <div className="timeline-when">{formatDate(entry.created_at)} · {entry.user?.display_name || 'система'}</div>
                  <div className="timeline-text">
                    {entry.action === 'status' && (
                      <>Статус: <StatusBadge status={entry.old_value} /> → <StatusBadge status={entry.new_value} /></>
                    )}
                    {entry.action === 'created' && 'Задача создана'}
                    {entry.action === 'assigned' && `Назначение: ${entry.new_value}`}
                    {entry.action === 'updated' && `${entry.comment}: «${entry.old_value}» → «${entry.new_value}»`}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <h2>Комментарии ({comments.length})</h2>
          <div className="comments">
            {comments.length === 0 && <p className="muted">Пока никто не комментировал.</p>}
            {comments.map((comment) => (
              <div key={comment.id} className="comment">
                <div className="comment-head">
                  <span><b>{comment.author.display_name}</b> · {formatDate(comment.created_at)}</span>
                  {(user?.role === 'admin' || comment.author.id === user?.id) && (
                    <button type="button" className="icon-btn" onClick={() => removeComment(comment)} title="Удалить комментарий">✕</button>
                  )}
                </div>
                <div className="comment-text">{comment.text}</div>
              </div>
            ))}
          </div>
          <form className="comment-form" onSubmit={addComment}>
            <textarea
              className="textarea"
              rows={2}
              placeholder="Написать комментарий…"
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
            />
            <button className="btn btn-primary" disabled={commentBusy || !commentText.trim()}>
              {commentBusy ? 'Отправка…' : 'Отправить'}
            </button>
          </form>
        </div>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Удалить задачу?"
        text={`Задача «${task.title}» будет удалена вместе с журналом и комментариями.`}
        onClose={() => setConfirmDelete(false)}
        onConfirm={removeTask}
        busy={deleteBusy}
      />
    </div>
  );
}
