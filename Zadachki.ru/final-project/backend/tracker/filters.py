from datetime import date

import django_filters

from .models import Project, Task


class ProjectFilter(django_filters.FilterSet):
    status = django_filters.CharFilter(field_name='status')
    owner = django_filters.NumberFilter(field_name='owner_id')
    created_from = django_filters.DateFilter(field_name='created_at', lookup_expr='date__gte')
    created_to = django_filters.DateFilter(field_name='created_at', lookup_expr='date__lte')

    class Meta:
        model = Project
        fields = ['status', 'owner']


class TaskFilter(django_filters.FilterSet):
    status = django_filters.CharFilter(field_name='status')
    priority = django_filters.CharFilter(field_name='priority')
    project = django_filters.NumberFilter(field_name='project_id')
    assignee = django_filters.NumberFilter(field_name='assignee_id')
    created_from = django_filters.DateFilter(field_name='created_at', lookup_expr='date__gte')
    created_to = django_filters.DateFilter(field_name='created_at', lookup_expr='date__lte')
    due_from = django_filters.DateFilter(field_name='due_date', lookup_expr='gte')
    due_to = django_filters.DateFilter(field_name='due_date', lookup_expr='lte')
    overdue = django_filters.BooleanFilter(method='filter_overdue')
    mine = django_filters.BooleanFilter(method='filter_mine')

    class Meta:
        model = Task
        fields = ['status', 'priority', 'project', 'assignee']

    def filter_overdue(self, queryset, name, value):
        if value:
            return queryset.filter(due_date__lt=date.today()).exclude(
                status__in=[Task.Status.DONE, Task.Status.CANCELLED]
            )
        return queryset

    def filter_mine(self, queryset, name, value):
        if value:
            return queryset.filter(assignee=self.request.user)
        return queryset
