# «Задачки» — платформа управления задачами и проектами с геймификацией

Итоговый проект: SPA-платформа, где команда ведёт проекты и задачи, проходит согласованный
workflow статусов, получает XP и достижения. Полный стек запускается одной командой в Docker.

## Стек

| Слой | Технологии |
| --- | --- |
| Backend | Python 3.12, Django 5.0, Django REST Framework, SimpleJWT, django-filter |
| СУБД | PostgreSQL 16 |
| Frontend | React 18, Vite 5, React Router 6 |
| Инфраструктура | Docker Compose, Gunicorn, Nginx, WhiteNoise |

## Возможности

- Роли **администратор / менеджер / исполнитель**, JWT-авторизация, проверка прав по владельцу объекта.
- Workflow задачи: `new → in_progress → review → done` (+ `cancelled`) с серверной валидацией переходов:
  исполнитель отправляет работу на проверку, владелец проекта принимает или возвращает.
- Геймификация: XP за баллы принятых задач, уровень (`1 + XP // 100`), 10 достижений, рейтинг команды.
- Журнал изменений задачи (`TaskHistory`) и комментарии.
- Дашборд с диаграммами «создано/выполнено» по дням и распределением по статусам, фильтр диапазона дат.
- Фильтры, поиск, сортировка и пагинация на всех списках (проекты, задачи, пользователи).
- Экспорт задач в CSV и импорт CSV с построчной валидацией.
- Кастомная админ-панель: статистика платформы, смена ролей, экспорт/импорт.
- Django Admin для «сырого» администрирования моделей.
- Адаптивная вёрстка (проверено от 390×844).

## Структура

```
final-project/
├── docker-compose.yml        # db + backend + frontend
├── .env.example              # шаблон переменных окружения
├── backend/
│   ├── config/               # settings, urls, wsgi
│   ├── tracker/              # приложение: модели, API, сервисы, тесты, seed
│   └── entrypoint.sh         # migrate → collectstatic → seed → gunicorn
└── frontend/
    ├── src/api/              # клиент API и endpoints
    ├── src/components/       # UI-кит, layout, диаграммы
    ├── src/context/          # Auth, Toast
    ├── src/pages/            # 15 экранов
    └── nginx.conf            # SPA + прокси /api, /django-admin, /static
```

## Быстрый старт (Docker)

```bash
cd final-project
cp .env.example .env
docker compose up --build -d
```

- Приложение: http://localhost:3000
- API: http://localhost:8000/api/
- Django Admin: http://localhost:3000/django-admin/
- PostgreSQL: `localhost:5433`

При первом старте автоматически выполняются миграции, сбор статики и `seed` (идемпотентно, только если база пуста).

Остановить: `docker compose down`, удалить данные: `docker compose down -v`.

## Демо-учётки

Пароль у всех: `demo1234`

| Логин | Роль |
| --- | --- |
| `admin` | Администратор |
| `manager1`, `manager2` | Менеджеры |
| `performer1` … `performer6` | Исполнители |

## Переменные окружения

Скопируйте `.env.example` в `.env`. Секреты в репозиторий не коммитятся.

| Переменная | Назначение | По умолчанию |
| --- | --- | --- |
| `SECRET_KEY` | ключ Django | `change-me` |
| `DEBUG` | режим отладки | `1` |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` | доступ к PostgreSQL | `zadachki` |
| `DB_PORT_EXPOSED` | порт БД на хосте | `5433` |
| `SEED_ON_START` | заполнять БД при старте | `1` |
| `CORS_ORIGINS` | разрешённые origin'ы | `http://localhost:3000` |

## API (кратко)

| Метод | Маршрут | Назначение |
| --- | --- | --- |
| POST | `/api/auth/register/` | регистрация |
| POST | `/api/auth/login/` | JWT-пара |
| POST | `/api/auth/refresh/` | обновление access |
| GET/PATCH | `/api/auth/me/` | текущий пользователь |
| GET/POST | `/api/projects/` | список/создание проектов |
| GET/PATCH/DELETE | `/api/projects/{id}/` | проект |
| GET/POST | `/api/tasks/` | список/создание задач |
| POST | `/api/tasks/{id}/transition/` | смена статуса |
| GET | `/api/tasks/{id}/history/` | журнал задачи |
| GET/POST | `/api/tasks/{id}/comments/` | комментарии |
| GET | `/api/stats/overview/` | статистика дашборда |
| GET | `/api/leaderboard/` | рейтинг |
| GET | `/api/achievements/` | достижения пользователя |
| GET | `/api/admin/stats/` | статистика платформы (admin) |
| GET/PATCH | `/api/users/` | пользователи (admin) |
| GET | `/api/export/tasks/` | экспорт CSV |
| POST | `/api/import/tasks/` | импорт CSV |
| GET | `/api/health/` | health-check |

Фильтры задач: `search`, `status`, `priority`, `project`, `assignee`, `created_from`, `created_to`,
`due_from`, `due_to`, `overdue`, `mine`, `ordering`, `page`, `page_size`.
## Тесты


```bash
docker compose exec backend python manage.py test tracker -v 2
```

55 автотестов: модели, ограничения целостности, workflow и права, API, фильтры, экспорт/импорт.
## Безопасность
- Пароли — только в виде хешей, JWT с коротким access-токеном (2 ч) и refresh (7 дней).
- Права проверяются на сервере: роль + владелец проекта + участник задачи.
- В репозитории нет реальных секретов — только `.env.example`.
- CORS ограничен списком из окружения.