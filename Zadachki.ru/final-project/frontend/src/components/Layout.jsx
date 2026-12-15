import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/', label: 'Дашборд', icon: '📊', end: true },
  { to: '/projects', label: 'Проекты', icon: '📁' },
  { to: '/tasks', label: 'Задачи', icon: '✅' },
  { to: '/my-tasks', label: 'Мои задачи', icon: '🎯' },
  { to: '/leaderboard', label: 'Рейтинг', icon: '🏆' },
  { to: '/achievements', label: 'Достижения', icon: '🎖️' },
];

const ROLE_LABELS = { admin: 'Администратор', manager: 'Менеджер', performer: 'Исполнитель' };

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems = [...NAV];
  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Админ-панель', icon: '🛡️' });
  }

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <span className="brand-logo">⚡</span>
          <div>
            <div className="brand-name">Задачки</div>
            <div className="brand-sub">задачи · проекты · XP</div>
          </div>
        </div>

        <nav className="nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink
            to="/profile"
            className={({ isActive }) => `user-card ${isActive ? 'active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            <span className="avatar">{user?.display_name?.[0] || '?'}</span>
            <span className="user-card-body">
              <span className="user-card-name">{user?.display_name}</span>
              <span className="user-card-role">{ROLE_LABELS[user?.role]}</span>
            </span>
          </NavLink>
          <button type="button" className="btn btn-ghost btn-sm logout-btn" onClick={handleLogout}>
            Выйти
          </button>
        </div>
      </aside>

      {menuOpen && <div className="sidebar-overlay" onClick={() => setMenuOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn burger" onClick={() => setMenuOpen((value) => !value)} aria-label="Меню">
            ☰
          </button>
          <div className="topbar-title">Платформа управления задачами</div>
          <div className="topbar-user">
            <span className="level-chip">Ур. {user?.stats?.level || 1}</span>
            <span className={`role-chip role-${user?.role}`}>{ROLE_LABELS[user?.role]}</span>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
