"""Сериализаторы API: чтение связей, валидация бизнес-правил, JWT-вход."""
from datetime import date

from rest_framework import serializers
from rest_framework.exceptions import ErrorDetail, ValidationError
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import (
    Achievement,
    Comment,
    Project,
    Task,
    TaskHistory,
    User,
    UserAchievement,
    UserStat,
)
from .services import available_transitions_for


class UserSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    role_display = serializers.CharField(source='get_role_display', read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'first_name', 'last_name', 'email',
            'role', 'role_display', 'display_name', 'date_joined',
        ]


class UserStatSerializer(serializers.ModelSerializer):
    next_level_xp = serializers.SerializerMethodField()
    level_progress = serializers.SerializerMethodField()

    class Meta:
        model = UserStat
        fields = ['xp', 'level', 'tasks_done', 'next_level_xp', 'level_progress']

    def get_next_level_xp(self, obj):
        return obj.level * 100

    def get_level_progress(self, obj):
        return obj.xp % 100


class MeSerializer(UserSerializer):
    stats = serializers.SerializerMethodField()

    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ['stats']

    def get_stats(self, obj):
        try:
            stat = obj.stats
        except UserStat.DoesNotExist:
            return None
        return UserStatSerializer(stat).data


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(
        write_only=True, min_length=6, style={'input_type': 'password'},
        error_messages={'min_length': 'Пароль должен содержать минимум 6 символов'},
    )
    role = serializers.ChoiceField(
        choices=[User.Role.MANAGER, User.Role.PERFORMER],
        default=User.Role.PERFORMER,
        error_messages={'invalid_choice': 'Можно зарегистрироваться только как менеджер или исполнитель'},
    )

    class Meta:
        model = User
        fields = ['username', 'password', 'first_name', 'last_name', 'email', 'role']

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise ValidationError(
                ErrorDetail('Пользователь с таким логином уже существует', code='duplicate_username')
            )
        return value

    def create(self, validated_data):
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        UserStat.objects.create(user=user)
        return user


class LoginSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token['role'] = user.role
        token['name'] = user.display_name
        return token

    def validate(self, attrs):
        data = super().validate(attrs)
        data['user'] = MeSerializer(self.user).data
        return data


class ProjectSerializer(serializers.ModelSerializer):
    owner = UserSerializer(read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    tasks_total = serializers.SerializerMethodField()
    tasks_done = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            'id', 'title', 'description', 'owner', 'status', 'status_display',
            'start_date', 'due_date', 'created_at', 'updated_at',
            'tasks_total', 'tasks_done', 'progress',
        ]
        read_only_fields = ['created_at', 'updated_at']

    def _total(self, obj):
        return getattr(obj, 'tasks_total_annotated', None) or obj.tasks.count()

    def _done(self, obj):
        if hasattr(obj, 'tasks_done_annotated'):
            return obj.tasks_done_annotated
        return obj.tasks.filter(status=Task.Status.DONE).count()

    def get_tasks_total(self, obj):
        return self._total(obj)

    def get_tasks_done(self, obj):
        return self._done(obj)

    def get_progress(self, obj):
        total = self._total(obj)
        return round(self._done(obj) * 100 / total) if total else 0

    def validate(self, attrs):
        request = self.context['request']
        user = request.user
        title = attrs.get('title', self.instance.title if self.instance else None)
        owner = self.instance.owner if self.instance else user

        if title:
            duplicates = Project.objects.filter(owner=owner, title__iexact=title)
            if self.instance:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise ValidationError({
                    'title': ErrorDetail('У вас уже есть проект с таким названием', code='duplicate_project_title')
                })

        start = attrs.get('start_date') or (self.instance.start_date if self.instance else date.today())
        due = attrs.get('due_date', self.instance.due_date if self.instance else None)
        if due and due < start:
            raise ValidationError({
                'due_date': ErrorDetail('Дедлайн не может быть раньше даты начала', code='invalid_due_date')
            })
        return attrs


class TaskSerializer(serializers.ModelSerializer):
    project_title = serializers.CharField(source='project.title', read_only=True)
    project_owner_id = serializers.IntegerField(source='project.owner_id', read_only=True)
    author = UserSerializer(read_only=True)
    assignee = UserSerializer(read_only=True)
    assignee_id = serializers.PrimaryKeyRelatedField(
        source='assignee',
        queryset=User.objects.filter(role=User.Role.PERFORMER),
        allow_null=True,
        required=False,
        write_only=True,
        error_messages={'does_not_exist': 'Исполнитель не найден или не имеет роли «Исполнитель»'},
    )
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    priority_display = serializers.CharField(source='get_priority_display', read_only=True)
    is_overdue = serializers.BooleanField(read_only=True)
    available_transitions = serializers.SerializerMethodField()
    comments_count = serializers.SerializerMethodField()
    points = serializers.IntegerField(
        min_value=1, max_value=100, default=10,
        error_messages={
            'min_value': 'Баллы должны быть от 1 до 100',
            'max_value': 'Баллы должны быть от 1 до 100',
        },
    )

    class Meta:
        model = Task
        fields = [
            'id', 'title', 'description', 'project', 'project_title', 'project_owner_id',
            'author', 'assignee', 'assignee_id', 'status', 'status_display',
            'priority', 'priority_display', 'due_date', 'points', 'is_overdue',
            'completed_at', 'created_at', 'updated_at', 'available_transitions', 'comments_count',
        ]
        read_only_fields = ['status', 'completed_at', 'created_at', 'updated_at']

    def get_available_transitions(self, obj):
        request = self.context.get('request')
        if not request or not request.user.is_authenticated:
            return []
        return available_transitions_for(obj, request.user)

    def get_comments_count(self, obj):
        return getattr(obj, 'comments_count_annotated', None) or obj.comments.count()

    def validate(self, attrs):
        request = self.context['request']
        user = request.user

        project = attrs.get('project') or (self.instance.project if self.instance else None)
        if not project:
            raise ValidationError({'project': ErrorDetail('Выберите проект', code='project_required')})
        if user.role != User.Role.ADMIN and project.owner_id != user.id:
            raise ValidationError({
                'project': ErrorDetail('Можно работать только со своими проектами', code='not_project_owner')
            })

        assignee = attrs.get('assignee', self.instance.assignee if self.instance else None)
        if assignee and assignee.role != User.Role.PERFORMER:
            raise ValidationError({
                'assignee_id': ErrorDetail('Назначить задачу можно только исполнителю', code='invalid_assignee')
            })

        due = attrs.get('due_date')
        if due and self.instance is None and due < date.today():
            raise ValidationError({
                'due_date': ErrorDetail('Дедлайн новой задачи не может быть в прошлом', code='invalid_due_date')
            })

        points = attrs.get('points')
        if points is not None and not (1 <= points <= 100):
            raise ValidationError({
                'points': ErrorDetail('Баллы должны быть от 1 до 100', code='invalid_points')
            })
        return attrs


class CommentSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True)

    class Meta:
        model = Comment
        fields = ['id', 'task', 'author', 'text', 'created_at']
        read_only_fields = ['created_at']

    def validate_text(self, value):
        value = value.strip()
        if not value:
            raise ValidationError(ErrorDetail('Комментарий не может быть пустым', code='empty_comment'))
        if len(value) > 2000:
            raise ValidationError(ErrorDetail('Комментарий длиннее 2000 символов', code='comment_too_long'))
        return value


class TaskHistorySerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    action_display = serializers.CharField(source='get_action_display', read_only=True)

    class Meta:
        model = TaskHistory
        fields = ['id', 'user', 'action', 'action_display', 'field', 'old_value', 'new_value', 'comment', 'created_at']


class AchievementSerializer(serializers.ModelSerializer):
    metric_display = serializers.CharField(source='get_metric_display', read_only=True)
    earned = serializers.SerializerMethodField()
    earned_at = serializers.SerializerMethodField()

    class Meta:
        model = Achievement
        fields = ['id', 'slug', 'title', 'description', 'icon', 'metric', 'metric_display', 'threshold', 'earned', 'earned_at']

    def get_earned(self, obj):
        return obj.id in self.context.get('earned_ids', set())

    def get_earned_at(self, obj):
        value = self.context.get('earned_dates', {}).get(obj.id)
        return value.isoformat() if value else None


class UserAchievementSerializer(serializers.ModelSerializer):
    achievement = AchievementSerializer(read_only=True)

    class Meta:
        model = UserAchievement
        fields = ['id', 'achievement', 'earned_at']


class UserAdminSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(read_only=True)
    role_display = serializers.CharField(source='get_role_display', read_only=True)
    stats = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'role', 'role_display', 'display_name', 'date_joined', 'stats']

    def get_stats(self, obj):
        try:
            stat = obj.stats
        except UserStat.DoesNotExist:
            return None
        return UserStatSerializer(stat).data
