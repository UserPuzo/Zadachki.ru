"""Django Admin: удобное управление всеми предметными моделями."""
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.db.models import Count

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


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ('username', 'display_name', 'email', 'role', 'is_staff', 'date_joined')
    list_filter = ('role', 'is_staff', 'is_superuser', 'is_active')
    search_fields = ('username', 'first_name', 'last_name', 'email')
    ordering = ('username',)
    fieldsets = BaseUserAdmin.fieldsets + (
        ('Геймификация', {'fields': ('role',)}),
    )
    add_fieldsets = BaseUserAdmin.add_fieldsets + (
        ('Профиль', {'fields': ('first_name', 'last_name', 'email', 'role')}),
    )


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ('title', 'owner', 'status', 'start_date', 'due_date', 'tasks_count', 'created_at')
    list_filter = ('status', 'owner', 'created_at')
    search_fields = ('title', 'description', 'owner__username')
    list_select_related = ('owner',)
    ordering = ('-created_at',)
    readonly_fields = ('created_at', 'updated_at')
    date_hierarchy = 'created_at'

    def get_queryset(self, request):
        return super().get_queryset(request).select_related('owner').annotate(
            _tasks_count=Count('tasks')
        )

    @admin.display(description='Задач', ordering='_tasks_count')
    def tasks_count(self, obj):
        return obj._tasks_count


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ('title', 'project', 'assignee', 'status', 'priority', 'due_date', 'points', 'created_at')
    list_filter = ('status', 'priority', 'project', 'assignee')
    search_fields = ('title', 'description', 'project__title', 'assignee__username')
    list_select_related = ('project', 'assignee', 'author')
    autocomplete_fields = ('project', 'assignee', 'author')
    ordering = ('-created_at',)
    readonly_fields = ('created_at', 'updated_at')
    date_hierarchy = 'created_at'


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ('short_text', 'task', 'author', 'created_at')
    list_filter = ('created_at', 'author')
    search_fields = ('text', 'task__title', 'author__username')
    list_select_related = ('task', 'author')

    @admin.display(description='Текст')
    def short_text(self, obj):
        return obj.text[:60]


@admin.register(TaskHistory)
class TaskHistoryAdmin(admin.ModelAdmin):
    list_display = ('task', 'user', 'action', 'field', 'old_value', 'new_value', 'created_at')
    list_filter = ('action', 'created_at')
    search_fields = ('task__title', 'user__username', 'comment')
    list_select_related = ('task', 'user')
    readonly_fields = ('task', 'user', 'action', 'field', 'old_value', 'new_value', 'comment', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Achievement)
class AchievementAdmin(admin.ModelAdmin):
    list_display = ('icon', 'title', 'metric', 'threshold', 'slug')
    list_filter = ('metric',)
    search_fields = ('title', 'description', 'slug')
    ordering = ('metric', 'threshold')


@admin.register(UserAchievement)
class UserAchievementAdmin(admin.ModelAdmin):
    list_display = ('user', 'achievement', 'earned_at')
    list_filter = ('achievement', 'earned_at')
    search_fields = ('user__username', 'achievement__title')
    list_select_related = ('user', 'achievement')


@admin.register(UserStat)
class UserStatAdmin(admin.ModelAdmin):
    list_display = ('user', 'xp', 'level', 'tasks_done')
    search_fields = ('user__username', 'user__first_name', 'user__last_name')
    list_select_related = ('user',)
    ordering = ('-xp',)
