"""REST API платформы «Задачки»."""
import csv
import io
from datetime import date

from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .exceptions import BusinessError
from .filters import ProjectFilter, TaskFilter
from .models import (
    Achievement,
    Comment,
    Project,
    Task,
    User,
    UserAchievement,
    UserStat,
)
from .permissions import IsAdminRole, IsManagerOrAdmin, IsProjectOwnerOrAdmin, IsTaskEditorOrAdmin
from .serializers import (
    AchievementSerializer,
    CommentSerializer,
    LoginSerializer,
    MeSerializer,
    ProjectSerializer,
    RegisterSerializer,
    TaskHistorySerializer,
    TaskSerializer,
    UserAchievementSerializer,
    UserAdminSerializer,
)
from .services import (
    build_series,
    log_task_created,
    log_task_updated,
    parse_date_range,
    scoped_projects,
    scoped_tasks,
    transition_task,
    user_rank,
)


class HealthView(APIView):
    """Публичная проверка доступности API (health-check)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({'status': 'ok', 'service': 'zadachki-api'})


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(MeSerializer(user).data, status=status.HTTP_201_CREATED)


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = LoginSerializer


class MeView(APIView):
    def get(self, request):
        user = User.objects.select_related('stats').get(pk=request.user.pk)
        return Response(MeSerializer(user).data)


def _task_snapshot(task):
    return {
        'title': task.title,
        'description': task.description,
        'priority': task.get_priority_display(),
        'due_date': task.due_date,
        'points': task.points,
        'project': task.project.title,
        'assignee': task.assignee.display_name if task.assignee else None,
    }


class ProjectViewSet(viewsets.ModelViewSet):
    """CRUD проектов. Создавать может менеджер/админ, менять — владелец."""

    serializer_class = ProjectSerializer
    filterset_class = ProjectFilter
    search_fields = ['title', 'description', 'owner__username']
    ordering_fields = ['created_at', 'title', 'start_date', 'due_date', 'status']
    ordering = ['-created_at']

    def get_queryset(self):
        return Project.objects.select_related('owner').annotate(
            tasks_total_annotated=Count('tasks', distinct=True),
            tasks_done_annotated=Count('tasks', filter=Q(tasks__status=Task.Status.DONE), distinct=True),
        )

    def get_permissions(self):
        if self.action == 'create':
            return [IsManagerOrAdmin()]
        if self.action in ('update', 'partial_update', 'destroy'):
            return [IsAuthenticated(), IsProjectOwnerOrAdmin()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    def destroy(self, request, *args, **kwargs):
        project = self.get_object()
        title = project.title
        project.delete()
        return Response({'detail': f'Проект «{title}» и его задачи удалены'})


class TaskViewSet(viewsets.ModelViewSet):
    """CRUD задач + основная бизнес-операция transition и журнал history."""

    serializer_class = TaskSerializer
    filterset_class = TaskFilter
    search_fields = ['title', 'description', 'project__title', 'assignee__username']
    ordering_fields = ['created_at', 'due_date', 'points', 'priority', 'status', 'title']
    ordering = ['-created_at']

    def get_queryset(self):
        return Task.objects.select_related(
            'project', 'project__owner', 'author', 'assignee'
        ).annotate(comments_count_annotated=Count('comments', distinct=True))

    def get_permissions(self):
        if self.action == 'create':
            return [IsManagerOrAdmin()]
        if self.action in ('update', 'partial_update', 'destroy'):
            return [IsAuthenticated(), IsTaskEditorOrAdmin()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        task = serializer.save(author=self.request.user)
        log_task_created(task, self.request.user)

    def perform_update(self, serializer):
        before = _task_snapshot(serializer.instance)
        task = serializer.save()
        log_task_updated(task, self.request.user, before, _task_snapshot(task))

    @action(detail=True, methods=['post'], url_path='transition')
    def transition(self, request, pk=None):
        """Основная бизнес-операция: смена статуса задачи по ролям."""
        task = self.get_object()
        to_status = (request.data or {}).get('status')
        if not to_status:
            raise BusinessError('Укажите целевой статус (status)', 'status_required', 400)
        task, xp_awarded, new_achievements = transition_task(task, request.user, to_status)
        return Response({
            'task': TaskSerializer(task, context=self.get_serializer_context()).data,
            'xp_awarded': xp_awarded,
            'new_achievements': AchievementSerializer(
                new_achievements,
                many=True,
                context={'earned_ids': {a.id for a in new_achievements}},
            ).data,
        })

    @action(detail=True, methods=['get'], url_path='history')
    def history(self, request, pk=None):
        task = self.get_object()
        qs = task.history.select_related('user').all()
        page = self.paginate_queryset(qs)
        if page is not None:
            return self.get_paginated_response(TaskHistorySerializer(page, many=True).data)
        return Response(TaskHistorySerializer(qs, many=True).data)


class CommentViewSet(viewsets.ModelViewSet):
    """Комментарии к задачам. Удалять может автор или администратор."""

    serializer_class = CommentSerializer
    filterset_fields = ['task']
    ordering = ['created_at']

    def get_queryset(self):
        return Comment.objects.select_related('author', 'task')

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

    def destroy(self, request, *args, **kwargs):
        comment = self.get_object()
        if request.user.role != 'admin' and comment.author_id != request.user.id:
            raise PermissionDenied('Удалять можно только свои комментарии')
        return super().destroy(request, *args, **kwargs)


class AchievementViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AchievementSerializer
    queryset = Achievement.objects.all()
    pagination_class = None

    def get_serializer_context(self):
        context = super().get_serializer_context()
        unlocks = UserAchievement.objects.filter(user=self.request.user)
        context['earned_ids'] = {item.achievement_id for item in unlocks}
        context['earned_dates'] = {item.achievement_id: item.earned_at for item in unlocks}
        return context


class LeaderboardView(APIView):
    def get(self, request):
        stats = list(
            UserStat.objects.select_related('user').order_by('-xp', '-tasks_done')[:20]
        )
        results = [
            {
                'rank': index + 1,
                'id': stat.user_id,
                'username': stat.user.username,
                'name': stat.user.display_name,
                'role': stat.user.role,
                'role_display': stat.user.get_role_display(),
                'xp': stat.xp,
                'level': stat.level,
                'tasks_done': stat.tasks_done,
            }
            for index, stat in enumerate(stats)
        ]
        me, _ = UserStat.objects.get_or_create(user=request.user)
        return Response({
            'results': results,
            'me': {
                'rank': user_rank(me),
                'xp': me.xp,
                'level': me.level,
                'tasks_done': me.tasks_done,
            },
        })


class StatsOverviewView(APIView):
    """Личная статистика + дневной ряд для диаграмм с фильтром диапазона дат."""

    def get(self, request):
        user = request.user
        dfrom, dto = parse_date_range(request)
        stat, _ = UserStat.objects.get_or_create(user=user)
        tasks = scoped_tasks(user)
        projects = scoped_projects(user)

        recent = tasks.select_related(
            'project', 'project__owner', 'author', 'assignee'
        ).order_by('-created_at')[:5]
        recent_achievements = UserAchievement.objects.filter(user=user).select_related(
            'achievement'
        ).order_by('-earned_at')[:4]

        return Response({
            'user': {
                'xp': stat.xp,
                'level': stat.level,
                'tasks_done': stat.tasks_done,
                'rank': user_rank(stat),
                'next_level_xp': stat.level * 100,
                'level_progress': stat.xp % 100,
            },
            'range': {'date_from': dfrom.isoformat(), 'date_to': dto.isoformat()},
            'totals': {
                'tasks_total': tasks.count(),
                'tasks_done': tasks.filter(status=Task.Status.DONE).count(),
                'in_progress': tasks.filter(status=Task.Status.IN_PROGRESS).count(),
                'review': tasks.filter(status=Task.Status.REVIEW).count(),
                'overdue': tasks.filter(due_date__lt=date.today()).exclude(
                    status__in=[Task.Status.DONE, Task.Status.CANCELLED]
                ).count(),
                'projects': projects.count(),
            },
            'series': build_series(tasks, dfrom, dto),
            'status_distribution': [
                {'status': value, 'label': label, 'count': tasks.filter(status=value).count()}
                for value, label in Task.Status.choices
            ],
            'recent_tasks': TaskSerializer(recent, many=True, context={'request': request}).data,
            'recent_achievements': UserAchievementSerializer(recent_achievements, many=True).data,
        })


class AdminStatsView(APIView):
    """Агрегированная статистика платформы (только администратор)."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        dfrom, dto = parse_date_range(request)
        tasks = Task.objects.all()
        users = User.objects.all()
        total = tasks.count()
        done = tasks.filter(status=Task.Status.DONE).count()
        top = UserStat.objects.select_related('user').order_by('-xp')[:5]

        return Response({
            'range': {'date_from': dfrom.isoformat(), 'date_to': dto.isoformat()},
            'users': {
                'total': users.count(),
                'admins': users.filter(role=User.Role.ADMIN).count(),
                'managers': users.filter(role=User.Role.MANAGER).count(),
                'performers': users.filter(role=User.Role.PERFORMER).count(),
            },
            'projects': {
                'total': Project.objects.count(),
                'active': Project.objects.filter(status=Project.Status.ACTIVE).count(),
            },
            'tasks': {
                'total': total,
                'done': done,
                'overdue': tasks.filter(due_date__lt=date.today()).exclude(
                    status__in=[Task.Status.DONE, Task.Status.CANCELLED]
                ).count(),
                'completion_rate': round(done * 100 / total) if total else 0,
            },
            'xp_total': UserStat.objects.aggregate(total=Sum('xp'))['total'] or 0,
            'series': build_series(tasks, dfrom, dto),
            'status_distribution': [
                {'status': value, 'label': label, 'count': tasks.filter(status=value).count()}
                for value, label in Task.Status.choices
            ],
            'top_performers': [
                {
                    'name': stat.user.display_name,
                    'username': stat.user.username,
                    'xp': stat.xp,
                    'level': stat.level,
                    'tasks_done': stat.tasks_done,
                }
                for stat in top
            ],
        })


class TaskExportView(APIView):
    """Экспорт задач в CSV с учётом тех же фильтров, что и список."""

    permission_classes = [IsManagerOrAdmin]

    def get(self, request):
        queryset = Task.objects.select_related('project', 'assignee', 'author').order_by('-created_at')
        filtered = TaskFilter(request.query_params, queryset=queryset).qs

        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = f'attachment; filename="tasks_{date.today().isoformat()}.csv"'
        response.write('\ufeff')  # BOM для корректного открытия в Excel

        writer = csv.writer(response, delimiter=';')
        writer.writerow([
            'id', 'title', 'description', 'project_id', 'project', 'assignee_username',
            'status', 'priority', 'due_date', 'points', 'created_at', 'completed_at',
        ])
        for task in filtered[:5000]:
            writer.writerow([
                task.id,
                task.title,
                task.description,
                task.project_id,
                task.project.title,
                task.assignee.username if task.assignee else '',
                task.status,
                task.priority,
                task.due_date.isoformat() if task.due_date else '',
                task.points,
                task.created_at.strftime('%Y-%m-%d %H:%M'),
                task.completed_at.strftime('%Y-%m-%d %H:%M') if task.completed_at else '',
            ])
        return response


class TaskImportView(APIView):
    """Импорт задач из CSV (колонки: title;project_id;assignee_username;priority;due_date;points)."""

    permission_classes = [IsManagerOrAdmin]

    def post(self, request):
        upload = request.FILES.get('file')
        if not upload:
            raise BusinessError('Файл не передан (поле file)', 'file_required', 400)
        try:
            text = upload.read().decode('utf-8-sig')
        except UnicodeDecodeError:
            raise BusinessError('Ожидается CSV-файл в кодировке UTF-8', 'invalid_encoding', 400)

        first_line = text.split('\n', 1)[0]
        delimiter = ';' if ';' in first_line else ','
        reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
        required = {'title', 'project_id'}
        if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
            raise BusinessError(
                'CSV должен содержать колонки title и project_id (разделитель ; или ,)',
                'invalid_columns',
                400,
            )

        created, errors = 0, []
        for row_number, row in enumerate(reader, start=2):
            try:
                project = Project.objects.get(pk=(row.get('project_id') or '').strip())
                if request.user.role != 'admin' and project.owner_id != request.user.id:
                    raise ValueError('проект принадлежит другому менеджеру')

                title = (row.get('title') or '').strip()
                if not title:
                    raise ValueError('пустое название')

                points = int(row.get('points') or 10)
                if not 1 <= points <= 100:
                    raise ValueError('баллы вне диапазона 1–100')

                priority = (row.get('priority') or 'medium').strip()
                if priority not in Task.Priority.values:
                    raise ValueError(f'неизвестный приоритет: {priority}')

                due = (row.get('due_date') or '').strip()
                due_date = date.fromisoformat(due) if due else None

                assignee = None
                username = (row.get('assignee_username') or '').strip()
                if username:
                    assignee = User.objects.filter(
                        username=username, role=User.Role.PERFORMER
                    ).first()
                    if not assignee:
                        raise ValueError(f'исполнитель {username} не найден')

                task = Task.objects.create(
                    title=title,
                    description=(row.get('description') or '').strip(),
                    project=project,
                    author=request.user,
                    assignee=assignee,
                    priority=priority,
                    due_date=due_date,
                    points=points,
                )
                log_task_created(task, request.user)
                created += 1
            except Project.DoesNotExist:
                errors.append({'row': row_number, 'error': 'проект с таким project_id не найден'})
            except (ValueError, TypeError) as exc:
                errors.append({'row': row_number, 'error': str(exc)})

        return Response({'created': created, 'errors': errors})


class UserAdminViewSet(viewsets.ModelViewSet):
    """Пользователи: чтение доступно менеджерам (для назначения), изменение — админу."""

    serializer_class = UserAdminSerializer
    queryset = User.objects.select_related('stats').order_by('username')
    http_method_names = ['get', 'patch', 'head', 'options']
    filterset_fields = ['role']
    search_fields = ['username', 'first_name', 'last_name', 'email']

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsManagerOrAdmin()]
        return [IsAdminRole()]
