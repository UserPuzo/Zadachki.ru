from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

router = DefaultRouter()
router.register('projects', views.ProjectViewSet, basename='project')
router.register('tasks', views.TaskViewSet, basename='task')
router.register('comments', views.CommentViewSet, basename='comment')
router.register('achievements', views.AchievementViewSet, basename='achievement')
router.register('users', views.UserAdminViewSet, basename='user')

urlpatterns = [
    path('health/', views.HealthView.as_view(), name='health'),
    path('auth/register/', views.RegisterView.as_view(), name='register'),
    path('auth/login/', views.LoginView.as_view(), name='login'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/me/', views.MeView.as_view(), name='me'),
    path('stats/overview/', views.StatsOverviewView.as_view(), name='stats_overview'),
    path('admin/stats/', views.AdminStatsView.as_view(), name='admin_stats'),
    path('leaderboard/', views.LeaderboardView.as_view(), name='leaderboard'),
    path('export/tasks/', views.TaskExportView.as_view(), name='export_tasks'),
    path('import/tasks/', views.TaskImportView.as_view(), name='import_tasks'),
    path('', include(router.urls)),
]
