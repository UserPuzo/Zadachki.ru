import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const DEMO = [
  { username: 'admin', label: 'Администратор' },
  { username: 'manager1', label: 'Менеджер' },
  { username: 'performer1', label: 'Исполнитель' },
];

export default function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(form.username.trim(), form.password);
      toast.success('С возвращением!');
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.code === 'network_error' ? err.message : 'Неверный логин или пароль');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-brand">
          <div className="auth-logo">⚡</div>
          <h1>Задачки</h1>
          <p>Платформа для управления личными задачами и проектами с элементами геймификации.</p>
          <ul className="auth-features">
            <li>📁 Проекты и задачи с дедлайнами и приоритетами</li>
            <li>🔄 Прозрачный workflow: новая → в работе → проверка → готово</li>
            <li>🏆 XP, уровни и достижения за выполненные задачи</li>
            <li>📊 Диаграммы и отчёты с фильтром по датам</li>
          </ul>
        </div>

        <form className="auth-card" onSubmit={submit}>
          <h2>Вход в систему</h2>
          <Field label="Логин">
            <input
              className="input"
              value={form.username}
              autoComplete="username"
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              placeholder="manager1"
              required
            />
          </Field>
          <Field label="Пароль">
            <input
              className="input"
              type="password"
              value={form.password}
              autoComplete="current-password"
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="demo1234"
              required
            />
          </Field>

          {error && <div className="alert alert-error">{error}</div>}

          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Входим…' : 'Войти'}
          </button>

          <div className="demo-box">
            <div className="demo-title">Демо-доступы (пароль demo1234)</div>
            {DEMO.map((account) => (
              <button
                key={account.username}
                type="button"
                className="demo-account"
                onClick={() => setForm({ username: account.username, password: 'demo1234' })}
              >
                <span>{account.label}</span>
                <code>{account.username}</code>
              </button>
            ))}
          </div>

          <div className="auth-switch">
            Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
