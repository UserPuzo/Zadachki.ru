from django.contrib import admin
from django.urls import include, path

admin.site.site_header = 'Задачки — платформа задач и проектов'
admin.site.site_title = 'Задачки'
admin.site.index_title = 'Администрирование платформы'

urlpatterns = [
    path('django-admin/', admin.site.urls),
    path('api/', include('tracker.urls')),
]
