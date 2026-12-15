#!/bin/sh
set -e

echo "==> Применяем миграции"
python manage.py migrate --noinput

echo "==> Собираем статику (Django Admin / DRF)"
python manage.py collectstatic --noinput > /dev/null

if [ "${SEED_ON_START:-0}" = "1" ]; then
  echo "==> Наполняем демо-данными (если база пустая)"
  python manage.py seed --if-empty
fi

echo "==> Запускаем gunicorn на :8000"
exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2 --timeout 60
