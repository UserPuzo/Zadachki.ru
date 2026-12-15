import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const EMPTY = { username: '', password: '', confirm: '', first_name: '', last_name: '', role: 'performer' };

export default function Register() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const localErrors = {};
    if (!form.username.trim()) localErrors.username = 'Придумайте логин';
    if (form.password.length < 6) localErrors.password = 'Пароль должен содержать минимум 6 символов';
    if (form.password !== form.confirm) localErrors.confirm = 'Пароли не совпадают';
    if (Object.keys(localErrors).length) {
      setErrors(localErrors);
      return;
    }

    setBusy(true);
    setErrors({});
    setGeneralError('');
    try {
      await register({
        username: form.username.trim(),
        password: form.password,
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        role: form.role,
      });
      toast.success('Аккаунт создан — добро пожаловать!');
      navigate('/', { replace: true });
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

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <div className="auth-brand">
          <div className="auth-logo">⚡</div>
          <h1>Задачки</h1>
          <p>Создайте аккаунт менеджера или исполнителя и начните зарабатывать XP за выполненные задачи.</p>
          <ul className="auth-features">
            <li>🛠️ Менеджер создаёт проекты и назначает задачи</li>
            <li>🎯 Исполнитель берёт задачи в работу и сдаёт на проверку</li>
            <li>🏅 Достижения открываются автоматически</li>
            <li>📈 Личный прогресс виден на дашборде</li>
          </ul>
        </div>

        <form className="auth-card" onSubmit={submit}>
          <h2>Регистрация</h2>
          <Field label="Логин" error={errors.username}>
            <input className="input" value={form.username} autoComplete="username" onChange={set('username')} placeholder="ivan_petrov" />
          </Field>
          <div className="form-grid">
            <Field label="Имя" error={errors.first_name}>
              <input className="input" value={form.first_name} onChange={set('first_name')} placeholder="Иван" />
            </Field>
            <Field label="Фамилия" error={errors.last_name}>
              <input className="input" value={form.last_name} onChange={set('last_name')} placeholder="Петров" />
            </Field>
          </div>
          <Field label="Роль" error={errors.role} hint="Администратор назначается только администратором платформы">
            <select className="select" value={form.role} onChange={set('role')}>
              <option value="performer">Исполнитель</option>
              <option value="manager">Менеджер</option>
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Пароль" error={errors.password}>
              <input className="input" type="password" value={form.password} autoComplete="new-password" onChange={set('password')} />
            </Field>
            <Field label="Повторите пароль" error={errors.confirm}>
              <input className="input" type="password" value={form.confirm} autoComplete="new-password" onChange={set('confirm')} />
            </Field>
          </div>

          {generalError && <div className="alert alert-error">{generalError}</div>}

          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
          </button>
          <div className="auth-switch">
            Уже есть аккаунт? <Link to="/login">Войти</Link>
          </div>
        </form>
      </div>
    </div>
  );
}
