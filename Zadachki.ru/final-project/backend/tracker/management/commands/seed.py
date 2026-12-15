"""Демонстрационные данные: 9 пользователей, 6 проектов, 54 задачи, 10 достижений.

Запуск:
    python manage.py seed              # наполнить, если пусто
    python manage.py seed --if-empty   # тихо пропустить, если данные уже есть
    python manage.py seed --force      # пересоздать демо-данные
"""
import random
from datetime import date, timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from tracker.models import (
    Achievement,
    Comment,
    Project,
    Task,
    TaskHistory,
    User,
    UserAchievement,
    UserStat,
)
from tracker.services import check_achievements

PASSWORD = 'demo1234'

USERS = [
    # username, имя, фамилия, роль, email
    ('admin', 'Админ', 'Платформы', 'admin', 'admin@zadachki.ru'),
    ('manager1', 'Алексей', 'Морозов', 'manager', 'morozov@zadachki.ru'),
    ('manager2', 'Мария', 'Соколова', 'manager', 'sokolova@zadachki.ru'),
    ('performer1', 'Иван', 'Петров', 'performer', 'petrov@zadachki.ru'),
    ('performer2', 'Екатерина', 'Смирнова', 'performer', 'smirnova@zadachki.ru'),
    ('performer3', 'Дмитрий', 'Козлов', 'performer', 'kozlov@zadachki.ru'),
    ('performer4', 'Анна', 'Волкова', 'performer', 'volkova@zadachki.ru'),
    ('performer5', 'Сергей', 'Новиков', 'performer', 'novikov@zadachki.ru'),
    ('performer6', 'Ольга', 'Лебедева', 'performer', 'lebedeva@zadachki.ru'),
]

PROJECTS = [
    # владелец, название, статус, описание, старт (дней назад), дедлайн (дней от сегодня)
    ('manager1', 'Редизайн корпоративного портала', 'active',
     'Обновление интерфейса, навигации и дизайн-системы внутреннего портала.', 60, 30),
    ('manager1', 'Мобильное приложение v2.0', 'planning',
     'Новая версия мобильного клиента с офлайн-режимом и push-уведомлениями.', 20, 60),
    ('manager1', 'Миграция в облако', 'completed',
     'Перенос инфраструктуры в облако, настройка резервного копирования.', 120, -30),
    ('manager2', 'Маркетинговая кампания «Весна»', 'active',
     'Запуск весенней рекламной кампании: креативы, лендинги, аналитика.', 45, 45),
    ('manager2', 'CRM-интеграция', 'on_hold',
     'Интеграция CRM с сайтом, телефонией и службой поддержки.', 80, 15),
    ('manager2', 'Обучение сотрудников', 'planning',
     'Программа внутреннего обучения: курсы, воркшопы, аттестация.', 10, 90),
]

TASK_TITLES = [
    'Подготовить прототип', 'Согласовать требования', 'Написать документацию',
    'Провести код-ревью', 'Настроить CI/CD', 'Исправить баг в авторизации',
    'Собрать обратную связь', 'Обновить дизайн-макеты', 'Провести тестирование',
    'Настроить аналитику', 'Подготовить релиз', 'Оптимизировать запросы к БД',
    'Написать автотесты', 'Провести демо для заказчика', 'Обновить контент',
    'Настроить мониторинг', 'Проверить доступность (a11y)', 'Составить отчёт',
    'Провести интервью с пользователями', 'Сверстать страницу', 'Настроить резервные копии',
    'Подготовить презентацию', 'Провести обучение команды', 'Составить смету',
]

COMMENT_TEXTS = [
    'Взял в работу, приступаю.', 'Нужны уточнения по требованиям.', 'Готово, можно смотреть.',
    'Вернул на доработку: не хватает тестов.', 'Обновил макеты в Figma.',
    'Согласовано с заказчиком.', 'Проверил на мобильном — всё ок.',
    'Добавил описание в документацию.', 'Созвон в 15:00, обсудим детали.',
    'Есть блокер со стороны API.', 'Перепроверил, баг воспроизводится.', 'Спасибо, принято!',
]

ACHIEVEMENTS = [
    ('first_task', 'Первая задача', 'Выполните первую задачу', '🎯', 'tasks_done', 1),
    ('five_tasks', 'Разогрев', 'Выполните 5 задач', '🔥', 'tasks_done', 5),
    ('ten_tasks', 'В потоке', 'Выполните 10 задач', '⚡', 'tasks_done', 10),
    ('twentyfive_tasks', 'Машина продуктивности', 'Выполните 25 задач', '🚀', 'tasks_done', 25),
    ('xp_100', 'Новичок+', 'Наберите 100 XP', '🌱', 'xp', 100),
    ('xp_300', 'Опытный', 'Наберите 300 XP', '🥉', 'xp', 300),
    ('xp_600', 'Профи', 'Наберите 600 XP', '🥈', 'xp', 600),
    ('xp_1000', 'Легенда', 'Наберите 1000 XP', '🥇', 'xp', 1000),
    ('level_5', 'Пятый уровень', 'Достигните 5 уровня', '⭐', 'level', 5),
    ('two_projects', 'Мультипроект', 'Создайте два проекта', '🗂️', 'projects', 2),
]

STATUS_CHAIN = {
    'new': [],
    'in_progress': [('new', 'in_progress')],
    'review': [('new', 'in_progress'), ('in_progress', 'review')],
    'done': [('new', 'in_progress'), ('in_progress', 'review'), ('review', 'done')],
    'cancelled': [('new', 'cancelled')],
}


class Command(BaseCommand):
    help = 'Наполняет базу демонстрационными данными (3 роли, 6 проектов, 54 задачи)'

    def add_arguments(self, parser):
        parser.add_argument('--if-empty', action='store_true', help='Пропустить, если данные уже есть')
        parser.add_argument('--force', action='store_true', help='Пересоздать демо-данные')

    @transaction.atomic
    def handle(self, *args, **options):
        if User.objects.filter(username='admin').exists():
            if options['force']:
                self.stdout.write(self.style.WARNING('Пересоздаю демо-данные (--force)...'))
                self._wipe()
            elif options['if_empty']:
                self.stdout.write(self.style.WARNING('Данные уже есть — пропускаю (seed --if-empty).'))
                return
            else:
                self.stdout.write(self.style.WARNING(
                    'Данные уже есть. Используйте --force, чтобы пересоздать.'
                ))
                return
        self._create_all()

    def _wipe(self):
        UserAchievement.objects.all().delete()
        UserStat.objects.all().delete()
        TaskHistory.objects.all().delete()
        Comment.objects.all().delete()
        Task.objects.all().delete()
        Project.objects.all().delete()
        Achievement.objects.all().delete()
        User.objects.all().delete()

    def _create_all(self):
        rnd = random.Random(42)
        now = timezone.now()

        # --- Пользователи ---
        users = {}
        for username, first, last, role, email in USERS:
            if username == 'admin':
                user = User.objects.create_superuser(
                    username=username, email=email, password=PASSWORD,
                    first_name=first, last_name=last, role=role,
                )
            else:
                user = User.objects.create_user(
                    username=username, email=email, password=PASSWORD,
                    first_name=first, last_name=last, role=role,
                )
            UserStat.objects.get_or_create(user=user)
            users[username] = user

        performers = [users[name] for name, *_rest in USERS if name.startswith('performer')]
        all_users = list(users.values())

        # --- Достижения ---
        achievements = {}
        for slug, title, description, icon, metric, threshold in ACHIEVEMENTS:
            achievements[slug] = Achievement.objects.create(
                slug=slug, title=title, description=description,
                icon=icon, metric=metric, threshold=threshold,
            )

        # --- Проекты ---
        projects = []
        for owner_name, title, status, description, start_days, due_days in PROJECTS:
            project = Project.objects.create(
                title=title,
                description=description,
                owner=users[owner_name],
                status=status,
                start_date=date.today() - timedelta(days=start_days),
                due_date=date.today() + timedelta(days=due_days),
            )
            projects.append(project)

        # --- Задачи ---
        tasks = []
        statuses = ['done', 'new', 'in_progress', 'review', 'cancelled']
        weights = [40, 20, 20, 10, 10]
        priorities = ['low', 'medium', 'high', 'critical']
        priority_weights = [25, 45, 25, 5]
        points_pool = [5, 10, 15, 20, 25, 30, 40, 50]

        for project in projects:
            for title in rnd.sample(TASK_TITLES, 9):
                status = rnd.choices(statuses, weights=weights)[0]
                priority = rnd.choices(priorities, weights=priority_weights)[0]
                assignee = rnd.choice(performers)
                points = rnd.choice(points_pool)
                days_ago = rnd.randint(1, 59)
                created_at = now - timedelta(
                    days=days_ago, hours=rnd.randint(0, 23), minutes=rnd.randint(0, 59)
                )
                due_date = created_at.date() + timedelta(days=rnd.randint(3, 21))
                if status not in ('done', 'cancelled') and rnd.random() < 0.18:
                    due_date = date.today() - timedelta(days=rnd.randint(1, 6))

                completed_at = None
                if status == 'done':
                    max_days = max(1, (now - created_at).days)
                    completed_at = created_at + timedelta(days=rnd.uniform(0.5, max_days))
                    if completed_at > now:
                        completed_at = now - timedelta(hours=1)

                task = Task.objects.create(
                    title=title,
                    description=f'Задача «{title}» в проекте «{project.title}». '
                                'Детали уточняйте в комментариях и журнале изменений.',
                    project=project,
                    author=project.owner,
                    assignee=assignee,
                    status=status,
                    priority=priority,
                    due_date=due_date,
                    points=points,
                    completed_at=completed_at,
                )
                Task.objects.filter(pk=task.pk).update(created_at=created_at)
                task.created_at = created_at
                tasks.append(task)
                self._create_history(task, created_at, completed_at, now)

        # --- Комментарии ---
        for task in tasks:
            if rnd.random() < 0.65:
                for _ in range(rnd.randint(1, 2)):
                    comment = Comment.objects.create(
                        task=task,
                        author=rnd.choice(all_users),
                        text=rnd.choice(COMMENT_TEXTS),
                    )
                    when = task.created_at + timedelta(
                        hours=rnd.randint(1, max(2, int((now - task.created_at).total_seconds() // 3600)))
                    )
                    if when > now:
                        when = now - timedelta(minutes=5)
                    Comment.objects.filter(pk=comment.pk).update(created_at=when)

        # --- Геймификация: XP по фактически выполненным задачам ---
        for user in all_users:
            stat, _ = UserStat.objects.get_or_create(user=user)
            if user.role == 'performer':
                done_qs = Task.objects.filter(assignee=user, status='done')
                stat.tasks_done = done_qs.count()
                stat.xp = sum(done_qs.values_list('points', flat=True))
                stat.save()
        for user in all_users:
            check_achievements(user)

        # --- Итог ---
        self.stdout.write(self.style.SUCCESS(
            f'Готово: пользователей — {User.objects.count()}, '
            f'проектов — {Project.objects.count()}, '
            f'задач — {Task.objects.count()}, '
            f'комментариев — {Comment.objects.count()}, '
            f'записей журнала — {TaskHistory.objects.count()}, '
            f'достижений — {Achievement.objects.count()}.'
        ))
        self.stdout.write(self.style.SUCCESS(
            'Вход: admin / manager1 / manager2 / performer1..6, пароль demo1234'
        ))

    def _create_history(self, task, created_at, completed_at, now):
        """Журнал: создание, назначение и цепочка смены статусов."""
        entries = [
            (TaskHistory.Action.CREATED, '', '', '', created_at, 'Задача создана', task.author),
        ]
        if task.assignee_id:
            entries.append((
                TaskHistory.Action.ASSIGNED, 'assignee', '', task.assignee.display_name,
                created_at + timedelta(minutes=5),
                'Назначен исполнитель',
                task.author or task.assignee,
            ))

        chain = STATUS_CHAIN[task.status]
        total = len(chain)
        for index, (old, new) in enumerate(chain):
            if new == 'done' and completed_at:
                when = completed_at
            else:
                end = completed_at or now
                span = (end - created_at) / (total + 1)
                when = created_at + span * (index + 1)
            actor = task.project.owner if new in ('done', 'cancelled') or old == 'review' else task.assignee
            entries.append((
                TaskHistory.Action.STATUS, 'status', old, new, when, 'Смена статуса',
                actor or task.author,
            ))

        for action, field, old, new, when, comment, actor in entries:
            entry = TaskHistory.objects.create(
                task=task,
                user=actor,
                action=action,
                field=field,
                old_value=old,
                new_value=new,
                comment=comment,
            )
            TaskHistory.objects.filter(pk=entry.pk).update(created_at=when)
