import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ErrorState, FullPageLoader } from './ui';

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader label="Загружаем профиль…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

const ROLE_NAMES = { admin: 'администратор', manager: 'менеджер', performer: 'исполнитель' };

export function RoleRoute({ roles, children }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) {
    return (
      <ErrorState
        icon="🚫"
        title="403 — доступ запрещён"
        text={`Раздел доступен только ролям: ${roles.map((role) => ROLE_NAMES[role] || role).join(', ')}. Ваша роль — ${ROLE_NAMES[user.role] || user.role}.`}
      />
    );
  }
  return children;
}
