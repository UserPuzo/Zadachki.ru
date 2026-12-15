"""Предметные модели платформы «Задачки».

Модели: User, Project, Task, Comment, TaskHistory, Achievement,
UserAchievement, UserStat.
"""
from datetime import date

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q


class User(AbstractUser):
    """Пользователь платформы. Три роли: admin / manager / performer."""

    class Role(models.TextChoices):
        ADMIN = 'admin', 'Администратор'
        MANAGER = 'manager', 'Менеджер'
        PERFORMER = 'performer', 'Исполнитель'

    role = models.CharField('Роль', max_length=20, choices=Role.choices, default=Role.PERFORMER)

    class Meta:
        verbose_name = 'Пользователь'
        verbose_name_plural = 'Пользователи'

    @property
    def display_name(self):
        return self.get_full_name() or self.username

    def __str__(self):
        return f'{self.display_name} ({self.get_role_display()})'


class Project(models.Model):
    """Проект — контейнер задач. Уникальное имя в рамках владельца."""

    class Status(models.TextChoices):
        PLANNING = 'planning', 'Планирование'
        ACTIVE = 'active', 'В работе'
        ON_HOLD = 'on_hold', 'Приостановлен'
        COMPLETED = 'completed', 'Завершён'

    title = models.CharField('Название', max_length=120)
    description = models.TextField('Описание', blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='projects',
        verbose_name='Владелец',
    )
    status = models.CharField('Статус', max_length=20, choices=Status.choices, default=Status.PLANNING)
    start_date = models.DateField('Дата начала', default=date.today)
    due_date = models.DateField('Дедлайн', null=True, blank=True)
    created_at = models.DateTimeField('Создан', auto_now_add=True)
    updated_at = models.DateTimeField('Обновлён', auto_now=True)

    class Meta:
        verbose_name = 'Проект'
        verbose_name_plural = 'Проекты'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['owner', 'status']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['owner', 'title'], name='unique_project_owner_title'),
            models.CheckConstraint(
                check=Q(due_date__isnull=True) | Q(due_date__gte=F('start_date')),
                name='project_due_after_start',
            ),
        ]

    @property
    def tasks_total(self):
        return self.tasks.count()

    @property
    def tasks_done(self):
        return self.tasks.filter(status=Task.Status.DONE).count()

    @property
    def progress(self):
        total = self.tasks_total
        return round(self.tasks_done * 100 / total) if total else 0

    def __str__(self):
        return self.title


class Task(models.Model):
    """Задача проекта с жизненным циклом new → in_progress → review → done."""

    class Status(models.TextChoices):
        NEW = 'new', 'Новая'
        IN_PROGRESS = 'in_progress', 'В работе'
        REVIEW = 'review', 'На проверке'
        DONE = 'done', 'Выполнена'
        CANCELLED = 'cancelled', 'Отменена'

    class Priority(models.TextChoices):
        LOW = 'low', 'Низкий'
        MEDIUM = 'medium', 'Средний'
        HIGH = 'high', 'Высокий'
        CRITICAL = 'critical', 'Критический'

    title = models.CharField('Название', max_length=200)
    description = models.TextField('Описание', blank=True)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name='tasks', verbose_name='Проект')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='created_tasks',
        verbose_name='Автор',
    )
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_tasks',
        verbose_name='Исполнитель',
    )
    status = models.CharField('Статус', max_length=20, choices=Status.choices, default=Status.NEW)
    priority = models.CharField('Приоритет', max_length=20, choices=Priority.choices, default=Priority.MEDIUM)
    due_date = models.DateField('Дедлайн', null=True, blank=True)
    points = models.PositiveSmallIntegerField(
        'Баллы за выполнение',
        default=10,
        validators=[MinValueValidator(1), MaxValueValidator(100)],
    )
    completed_at = models.DateTimeField('Выполнена', null=True, blank=True)
    created_at = models.DateTimeField('Создана', auto_now_add=True)
    updated_at = models.DateTimeField('Обновлена', auto_now=True)

    class Meta:
        verbose_name = 'Задача'
        verbose_name_plural = 'Задачи'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status']),
            models.Index(fields=['priority']),
            models.Index(fields=['assignee', 'status']),
            models.Index(fields=['due_date']),
            models.Index(fields=['project', 'status']),
        ]

    @property
    def is_overdue(self):
        return bool(
            self.due_date
            and self.due_date < date.today()
            and self.status not in (self.Status.DONE, self.Status.CANCELLED)
        )

    def __str__(self):
        return self.title


class Comment(models.Model):
    """Комментарий к задаче (обсуждение внутри команды)."""

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='comments', verbose_name='Задача')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='comments',
        verbose_name='Автор',
    )
    text = models.TextField('Текст')
    created_at = models.DateTimeField('Создан', auto_now_add=True)

    class Meta:
        verbose_name = 'Комментарий'
        verbose_name_plural = 'Комментарии'
        ordering = ['created_at']

    def __str__(self):
        return f'{self.author}: {self.text[:40]}'


class TaskHistory(models.Model):
    """Журнал изменений задачи — обязательная модель истории ключевого процесса."""

    class Action(models.TextChoices):
        CREATED = 'created', 'Создана'
        STATUS = 'status', 'Смена статуса'
        ASSIGNED = 'assigned', 'Назначение'
        UPDATED = 'updated', 'Изменена'

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name='history', verbose_name='Задача')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='history_entries',
        verbose_name='Пользователь',
    )
    action = models.CharField('Действие', max_length=20, choices=Action.choices)
    field = models.CharField('Поле', max_length=50, blank=True)
    old_value = models.CharField('Было', max_length=255, blank=True)
    new_value = models.CharField('Стало', max_length=255, blank=True)
    comment = models.CharField('Комментарий', max_length=255, blank=True)
    created_at = models.DateTimeField('Когда', auto_now_add=True)

    class Meta:
        verbose_name = 'Запись журнала'
        verbose_name_plural = 'Журнал изменений'
        ordering = ['-created_at']
        indexes = [models.Index(fields=['task', '-created_at'])]

    def __str__(self):
        return f'{self.task} — {self.get_action_display()}'


class Achievement(models.Model):
    """Достижение геймификации: открывается при достижении порога метрики."""

    class Metric(models.TextChoices):
        TASKS_DONE = 'tasks_done', 'Выполнено задач'
        XP = 'xp', 'Опыт (XP)'
        LEVEL = 'level', 'Уровень'
        PROJECTS = 'projects', 'Создано проектов'

    slug = models.SlugField('Код', max_length=60, unique=True)
    title = models.CharField('Название', max_length=80)
    description = models.CharField('Описание', max_length=200, blank=True)
    icon = models.CharField('Иконка (эмодзи)', max_length=8, default='🏅')
    metric = models.CharField('Метрика', max_length=20, choices=Metric.choices)
    threshold = models.PositiveIntegerField('Порог', default=1)

    class Meta:
        verbose_name = 'Достижение'
        verbose_name_plural = 'Достижения'
        ordering = ['metric', 'threshold']
        constraints = [
            models.UniqueConstraint(fields=['metric', 'threshold'], name='unique_achievement_metric_threshold'),
        ]

    def __str__(self):
        return f'{self.icon} {self.title}'


class UserAchievement(models.Model):
    """Полученное пользователем достижение (уникально для пары)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='achievements',
        verbose_name='Пользователь',
    )
    achievement = models.ForeignKey(
        Achievement,
        on_delete=models.CASCADE,
        related_name='unlocks',
        verbose_name='Достижение',
    )
    earned_at = models.DateTimeField('Получено', auto_now_add=True)

    class Meta:
        verbose_name = 'Достижение пользователя'
        verbose_name_plural = 'Достижения пользователей'
        ordering = ['-earned_at']
        constraints = [
            models.UniqueConstraint(fields=['user', 'achievement'], name='unique_user_achievement'),
        ]

    def __str__(self):
        return f'{self.user} — {self.achievement}'


class UserStat(models.Model):
    """Геймификационный профиль: опыт, уровень, счётчик выполненных задач."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='stats',
        verbose_name='Пользователь',
    )
    xp = models.PositiveIntegerField('Опыт (XP)', default=0)
    level = models.PositiveSmallIntegerField('Уровень', default=1)
    tasks_done = models.PositiveIntegerField('Выполнено задач', default=0)

    class Meta:
        verbose_name = 'Статистика игрока'
        verbose_name_plural = 'Статистика игроков'
        ordering = ['-xp']

    @staticmethod
    def level_for_xp(xp):
        """Каждые 100 XP — новый уровень."""
        return 1 + xp // 100

    def save(self, *args, **kwargs):
        self.level = self.level_for_xp(self.xp)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.user} — {self.xp} XP (ур. {self.level})'
