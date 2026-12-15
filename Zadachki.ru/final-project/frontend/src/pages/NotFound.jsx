import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="page">
      <div className="empty-state">
        <div className="empty-icon">🧭</div>
        <div className="empty-title">404 — страница не найдена</div>
        <div className="empty-text">Похоже, такой страницы не существует или она была удалена.</div>
        <Link className="btn btn-primary" to="/">На дашборд</Link>
      </div>
    </div>
  );
}
