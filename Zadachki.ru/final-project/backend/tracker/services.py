"""Бизнес-логика платформы: workflow задач, геймификация, агрегаты статистики."""
from datetime import date, timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from .exceptions import BusinessError
from .models import Achievement, Project, Task, TaskHistory, User, UserAchievement, UserStat

# Разрешённые переходы статусов: (из, в) -> правило
TRANSITIONS = {
    (Task.Status.NEW, Task.Status.IN_PROGRESS): {
        'label': 'Взять в работу',
        'roles': {'performer', 'admin'},
        'assignee_only': True,
        'kind': 'primary',
    },
    (Task.Status.IN_PROGRESS, Task.Status.REVIEW): {
        'label': 'Сдать на проверку',
        'roles': {'performer', 'admin'},
        'assignee_only': True,
        'kind': 'primary',
    },
    (Task.Status.REVIEW, Task.Status.DONE): {
        'label': 'Принять работу',
        'roles': {'manager', 'admin'},
        'project_owner_only': True,
        'kind': 'success',
    },
    (Task.Status.REVIEW, Task.Status.IN_PROGRESS): {
        'label': 'Вернуть на доработку',
        'roles': {'manager', 'admin'},
        'project_owner_only': True,
        'kind': 'warning',
    },
    (Task.Status.NEW, Task.Status.CANCELLED): {
        'label': 'Отменить',
        'roles': {'manager', 'admin'},
        'project_owner_only': True,
        'kind': 'danger',
    },
    (Task.Status.IN_PROGRESS, Task.Status.CANCELLED): {
        'label': 'Отменить',
        'roles': {'manager', 'admin'},
        'project_owner_only': True,
        'kind': 'danger',
    },
    (Task.Status.REVIEW, Task.Status.CANCELLED): {
        'label': 'Отменить',
        'roles': {'manager', 'admin'},
        'project_owner_only': True,
        'kind': 'danger',
    },
}


def get_transition_rule(task, user, to_status):
    """Проверяет переход и права. Бросает BusinessError с понятным кодом."""
    if to_status == task.status:
        raise BusinessError('Задача уже находится в этом статусе', 'duplicate_transition', 409)
    if to_status not in Task.Status.values:
        raise BusinessError(f'Неизвестный статус: {to_status}', 'invalid_status', 400)

    rule = TRANSITIONS.get((task.status, to_status))
    if not rule:
        raise BusinessError(
            f'Переход из «{task.get_status_display()}» в «{Task.Status(to_status).label}» невозможен',
            'invalid_transition',
            409,
        )
    if user.role not in rule['roles']:
        raise BusinessError('Недостаточно прав для этого перехода', 'forbidden_transition', 403)
    if user.role != User.Role.ADMIN:
        if rule.get('assignee_only') and task.assignee_id != user.id:
            raise BusinessError('Действие доступно только назначенному исполнителю', 'not_assignee', 403)
        if rule.get('project_owner_only') and task.project.owner_id != user.id:
            raise BusinessError('Действие доступно только владельцу проекта', 'not_project_owner', 403)
    return rule


def available_transitions_for(task, user):
    """Список доступных текущему пользователю переходов (для UI)."""
    result = []
    for (from_status, to_status), rule in TRANSITIONS.items():
        if from_status != task.status:
            continue
        if user.role not in rule['roles']:
            continue
        if user.role != User.Role.ADMIN:
            if rule.get('assignee_only') and task.assignee_id != user.id:
                continue
            if rule.get('project_owner_only') and task.project.owner_id != user.id:
                continue
        result.append({'to': to_status, 'label': rule['label'], 'kind': rule['kind']})
    return result


@transaction.atomic
def transition_task(task, user, to_status):
    """Основная бизнес-операция: смена статуса задачи с журналированием и XP."""
    locked = (
        Task.objects.select_for_update(of=('self',))
        .select_related('project', 'assignee', 'author')
        .get(pk=task.pk)
    )
    rule = get_transition_rule(locked, user, to_status)

    old_status = locked.status
    locked.status = to_status
    update_fields = ['status', 'updated_at']
    if to_status == Task.Status.DONE:
        locked.completed_at = timezone.now()
        update_fields.append('completed_at')
    locked.save(update_fields=update_fields)

    TaskHistory.objects.create(
        task=locked,
        user=user,
        action=TaskHistory.Action.STATUS,
        field='status',
        old_value=old_status,
        new_value=to_status,
        comment=rule['label'],
    )

    xp_awarded = 0
    new_achievements = []
    if to_status == Task.Status.DONE and locked.assignee_id:
        xp_awarded = locked.points
        new_achievements = award_completion(locked)

    return locked, xp_awarded, new_achievements


def award_completion(task):
    """Начисляет XP исполнителю и проверяет достижения."""
    stat, _ = UserStat.objects.get_or_create(user=task.assignee)
    stat.xp += task.points
    stat.tasks_done += 1
    stat.save()
    return check_achievements(task.assignee)


def check_achievements(user):
    """Открывает все достижения, пороги которых достигнуты."""
    stat, _ = UserStat.objects.get_or_create(user=user)
    values = {
        Achievement.Metric.TASKS_DONE: stat.tasks_done,
        Achievement.Metric.XP: stat.xp,
        Achievement.Metric.LEVEL: stat.level,
        Achievement.Metric.PROJECTS: user.projects.count(),
    }
    earned = []
    for achievement in Achievement.objects.all():
        if values.get(achievement.metric, 0) >= achievement.threshold:
            _, created = UserAchievement.objects.get_or_create(user=user, achievement=achievement)
            if created:
                earned.append(achievement)
    return earned


def log_task_created(task, user):
    TaskHistory.objects.create(
        task=task,
        user=user,
        action=TaskHistory.Action.CREATED,
        comment='Задача создана',
    )
    if task.assignee_id:
        TaskHistory.objects.create(
            task=task,
            user=user,
            action=TaskHistory.Action.ASSIGNED,
            field='assignee',
            new_value=task.assignee.display_name,
            comment=f'Назначен исполнитель: {task.assignee.display_name}',
        )


def log_task_updated(task, user, before, after):
    """Пишет журнал по изменённым полям (before/after — dict снимков)."""
    labels = {
        'title': 'Название',
        'description': 'Описание',
        'priority': 'Приоритет',
        'due_date': 'Дедлайн',
        'points': 'Баллы',
        'project': 'Проект',
        'assignee': 'Исполнитель',
    }
    for field, label in labels.items():
        old, new = before.get(field), after.get(field)
        if old == new:
            continue
        action = TaskHistory.Action.ASSIGNED if field == 'assignee' else TaskHistory.Action.UPDATED
        TaskHistory.objects.create(
            task=task,
            user=user,
            action=action,
            field=field,
            old_value=str(old or '—'),
            new_value=str(new or '—'),
            comment=f'Поле «{label}» изменено',
        )


def parse_date_range(request):
    """Диапазон дат из query-параметров (по умолчанию — последние 14 дней)."""
    today = date.today()

    def parse(name):
        value = request.query_params.get(name)
        if not value:
            return None
        try:
            return date.fromisoformat(value)
        except ValueError:
            raise BusinessError(
                f'Неверный формат даты «{name}»: ожидается YYYY-MM-DD', 'invalid_date', 400
            )

    dfrom = parse('date_from') or (today - timedelta(days=13))
    dto = parse('date_to') or today
    if dfrom > dto:
        dfrom, dto = dto, dfrom
    if (dto - dfrom).days > 120:
        dfrom = dto - timedelta(days=120)
    return dfrom, dto


def build_series(tasks_qs, dfrom, dto):
    """Дневной ряд «создано / выполнено» за диапазон дат (для диаграмм)."""
    created_map = {
        row['created_at__date']: row['count']
        for row in tasks_qs.filter(
            created_at__date__gte=dfrom, created_at__date__lte=dto
        ).values('created_at__date').annotate(count=Count('id'))
    }
    done_map = {
        row['completed_at__date']: row['count']
        for row in tasks_qs.filter(
            completed_at__date__gte=dfrom, completed_at__date__lte=dto
        ).values('completed_at__date').annotate(count=Count('id'))
    }
    series = []
    day = dfrom
    while day <= dto:
        series.append({
            'date': day.isoformat(),
            'created': created_map.get(day, 0),
            'done': done_map.get(day, 0),
        })
        day += timedelta(days=1)
    return series


def scoped_tasks(user):
    """Задачи, видимые пользователю в статистике."""
    qs = Task.objects.all()
    if user.role == User.Role.ADMIN:
        return qs
    if user.role == User.Role.MANAGER:
        return qs.filter(project__owner=user)
    return qs.filter(Q(assignee=user) | Q(author=user))


def scoped_projects(user):
    qs = Project.objects.all()
    if user.role == User.Role.ADMIN:
        return qs
    if user.role == User.Role.MANAGER:
        return qs.filter(owner=user)
    return qs.filter(Q(tasks__assignee=user) | Q(owner=user)).distinct()


def user_rank(stat):
    return UserStat.objects.filter(xp__gt=stat.xp).count() + 1
