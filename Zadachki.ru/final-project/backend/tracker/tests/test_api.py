"""Тесты REST API: CRUD, права, фильтры, workflow, экспорт/импорт."""
from datetime import date, timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from tracker.models import Achievement, Project, Task, User, UserStat


def create_user(username, role='performer', **extra):
    return User.objects.create_user(username=username, password='demo1234', role=role, **extra)


class ApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = create_user('admin_a', 'admin')
        cls.manager = create_user('manager_a', 'manager', first_name='Алексей')
        cls.manager2 = create_user('manager_a2', 'manager')
        cls.performer = create_user('performer_a', 'performer', first_name='Иван')
        cls.performer2 = create_user('performer_a2', 'performer')
        cls.project = Project.objects.create(title='Проект API', owner=cls.manager)
        cls.task = Task.objects.create(
            title='Задача API', project=cls.project, author=cls.manager,
            assignee=cls.performer, points=20,
        )
        UserStat.objects.create(user=cls.performer)

    def login_as(self, user):
        self.client.force_authenticate(user=user)

    # ---------- Авторизация ----------
    def test_health_is_public(self):
        response = self.client.get('/api/health/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'ok')

    def test_register_login_and_me(self):
        response = self.client.post('/api/auth/register/', {
            'username': 'newbie',
            'password': 'secret123',
            'role': 'performer',
            'first_name': 'Новый',
        })
        self.assertEqual(response.status_code, 201)

        response = self.client.post('/api/auth/login/', {'username': 'newbie', 'password': 'secret123'})
        self.assertEqual(response.status_code, 200)
        self.assertIn('access', response.data)
        self.assertIn('refresh', response.data)
        self.assertEqual(response.data['user']['username'], 'newbie')

        token = response.data['access']
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
        me = self.client.get('/api/auth/me/')
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data['username'], 'newbie')
        self.assertIn('stats', me.data)
        self.client.credentials()

    def test_me_requires_auth(self):
        self.assertEqual(self.client.get('/api/auth/me/').status_code, 401)

    def test_api_requires_auth(self):
        self.assertEqual(self.client.get('/api/tasks/').status_code, 401)

    def test_register_duplicate_username(self):
        response = self.client.post('/api/auth/register/', {
            'username': 'performer_a', 'password': 'secret123',
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data['fields'])

    def test_register_admin_role_forbidden(self):
        response = self.client.post('/api/auth/register/', {
            'username': 'hacker', 'password': 'secret123', 'role': 'admin',
        })
        self.assertEqual(response.status_code, 400)

    # ---------- Проекты ----------
    def test_manager_creates_project(self):
        self.login_as(self.manager)
        response = self.client.post('/api/projects/', {'title': 'Новый проект', 'description': 'Описание'})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['owner']['id'], self.manager.id)

    def test_performer_cannot_create_project(self):
        self.login_as(self.performer)
        response = self.client.post('/api/projects/', {'title': 'Чужой проект'})
        self.assertEqual(response.status_code, 403)

    def test_duplicate_project_title(self):
        self.login_as(self.manager)
        response = self.client.post('/api/projects/', {'title': 'Проект API'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('title', response.data['fields'])

    def test_project_pagination_and_search(self):
        for index in range(12):
            Project.objects.create(title=f'Проект {index}', owner=self.manager2)
        self.login_as(self.performer)
        response = self.client.get('/api/projects/?page_size=5')
        self.assertEqual(response.data['count'], 13)
        self.assertEqual(len(response.data['results']), 5)
        response = self.client.get('/api/projects/?search=API')
        self.assertEqual(response.data['count'], 1)

    def test_foreign_project_update_forbidden(self):
        self.login_as(self.manager2)
        response = self.client.patch(f'/api/projects/{self.project.id}/', {'title': 'Взлом'})
        self.assertEqual(response.status_code, 403)

    # ---------- Задачи ----------
    def test_manager_creates_task(self):
        self.login_as(self.manager)
        response = self.client.post('/api/tasks/', {
            'title': 'Новая задача',
            'project': self.project.id,
            'assignee_id': self.performer.id,
            'priority': 'high',
            'points': 25,
            'due_date': (date.today() + timedelta(days=5)).isoformat(),
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['author']['id'], self.manager.id)
        self.assertEqual(response.data['status'], 'new')
        self.assertEqual(response.data['priority'], 'high')

    def test_task_past_due_date_rejected(self):
        self.login_as(self.manager)
        response = self.client.post('/api/tasks/', {
            'title': 'Просроченная',
            'project': self.project.id,
            'due_date': (date.today() - timedelta(days=1)).isoformat(),
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn('due_date', response.data['fields'])

    def test_task_points_validation(self):
        self.login_as(self.manager)
        response = self.client.post('/api/tasks/', {
            'title': 'Много баллов', 'project': self.project.id, 'points': 500,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn('points', response.data['fields'])

    def test_assignee_must_be_performer(self):
        self.login_as(self.manager)
        response = self.client.post('/api/tasks/', {
            'title': 'Плохой исполнитель',
            'project': self.project.id,
            'assignee_id': self.manager2.id,
        })
        self.assertEqual(response.status_code, 400)
        self.assertIn('assignee_id', response.data['fields'])

    def test_status_cannot_be_set_via_create(self):
        self.login_as(self.manager)
        response = self.client.post('/api/tasks/', {
            'title': 'Хочу done', 'project': self.project.id, 'status': 'done',
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'new')

    def test_foreign_project_task_forbidden(self):
        self.login_as(self.manager2)
        response = self.client.post('/api/tasks/', {'title': 'В чужой проект', 'project': self.project.id})
        self.assertEqual(response.status_code, 400)
        self.assertIn('project', response.data['fields'])

    def test_task_filters(self):
        Task.objects.create(title='Высокий приоритет', project=self.project, priority='high', status='done')
        Task.objects.create(title='Низкий приоритет', project=self.project, priority='low')
        self.login_as(self.performer)

        response = self.client.get('/api/tasks/?priority=high')
        self.assertEqual(response.data['count'], 1)
        response = self.client.get('/api/tasks/?status=done')
        self.assertEqual(response.data['count'], 1)
        response = self.client.get(f'/api/tasks/?project={self.project.id}')
        self.assertEqual(response.data['count'], 3)
        response = self.client.get('/api/tasks/?search=Высокий')
        self.assertEqual(response.data['count'], 1)

    def test_task_date_range_filter(self):
        self.login_as(self.performer)
        today = date.today().isoformat()
        response = self.client.get(f'/api/tasks/?due_from={today}&due_to={today}')
        self.assertEqual(response.status_code, 200)

    def test_task_detail_available_transitions(self):
        self.login_as(self.performer)
        response = self.client.get(f'/api/tasks/{self.task.id}/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['available_transitions'][0]['to'], 'in_progress')

    # ---------- Workflow ----------
    def test_transition_full_flow(self):
        self.login_as(self.performer)
        url = f'/api/tasks/{self.task.id}/transition/'

        response = self.client.post(url, {'status': 'in_progress'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['task']['status'], 'in_progress')

        response = self.client.post(url, {'status': 'review'})
        self.assertEqual(response.data['task']['status'], 'review')

        self.login_as(self.manager)
        response = self.client.post(url, {'status': 'done'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['task']['status'], 'done')
        self.assertEqual(response.data['xp_awarded'], 20)

        stat = UserStat.objects.get(user=self.performer)
        self.assertEqual(stat.xp, 20)
        self.assertEqual(stat.tasks_done, 1)

    def test_transition_wrong_role(self):
        self.login_as(self.manager)
        response = self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': 'in_progress'})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'forbidden_transition')

    def test_transition_not_assignee(self):
        self.login_as(self.performer2)
        response = self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': 'in_progress'})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.data['code'], 'not_assignee')

    def test_transition_invalid(self):
        self.login_as(self.performer)
        response = self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': 'done'})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data['code'], 'invalid_transition')

    def test_transition_duplicate_protection(self):
        self.login_as(self.performer)
        url = f'/api/tasks/{self.task.id}/transition/'
        self.client.post(url, {'status': 'in_progress'})
        response = self.client.post(url, {'status': 'in_progress'})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data['code'], 'duplicate_transition')

    def test_history_endpoint(self):
        self.login_as(self.performer)
        self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': 'in_progress'})
        response = self.client.get(f'/api/tasks/{self.task.id}/history/')
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(response.data['count'], 1)

    # ---------- Комментарии ----------
    def test_comments_permissions(self):
        self.login_as(self.performer)
        response = self.client.post('/api/comments/', {'task': self.task.id, 'text': 'Первый комментарий'})
        self.assertEqual(response.status_code, 201)
        comment_id = response.data['id']

        self.login_as(self.performer2)
        response = self.client.delete(f'/api/comments/{comment_id}/')
        self.assertEqual(response.status_code, 403)

        self.login_as(self.performer)
        response = self.client.delete(f'/api/comments/{comment_id}/')
        self.assertEqual(response.status_code, 204)

    # ---------- Статистика и рейтинг ----------
    def test_leaderboard(self):
        self.login_as(self.performer)
        response = self.client.get('/api/leaderboard/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('results', response.data)
        self.assertIn('me', response.data)

    def test_stats_overview_series(self):
        self.login_as(self.performer)
        response = self.client.get('/api/stats/overview/?date_from=2026-01-01&date_to=2026-01-07')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data['series']), 7)
        self.assertIn('status_distribution', response.data)

    def test_admin_stats_permissions(self):
        self.login_as(self.performer)
        self.assertEqual(self.client.get('/api/admin/stats/').status_code, 403)

        self.login_as(self.admin)
        response = self.client.get('/api/admin/stats/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('users', response.data)
        self.assertIn('series', response.data)

    # ---------- Экспорт / импорт ----------
    def test_export_csv(self):
        self.login_as(self.manager)
        response = self.client.get('/api/export/tasks/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('text/csv', response['Content-Type'])
        content = response.content.decode('utf-8-sig')
        self.assertIn('title', content)

    def test_import_csv(self):
        self.login_as(self.admin)
        content = (
            'title;project_id;assignee_username;priority;due_date;points\n'
            f'Импорт;{self.project.id};performer_a;high;;15\n'
        )
        upload = SimpleUploadedFile('tasks.csv', content.encode('utf-8'), content_type='text/csv')
        response = self.client.post('/api/import/tasks/', {'file': upload}, format='multipart')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['created'], 1)
        self.assertEqual(response.data['errors'], [])

    def test_achievements_earned_flag(self):
        Achievement.objects.create(slug='first', title='Первая', metric='tasks_done', threshold=1)
        self.login_as(self.performer)
        for status in ('in_progress', 'review'):
            self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': status})
        self.login_as(self.manager)
        self.client.post(f'/api/tasks/{self.task.id}/transition/', {'status': 'done'})

        self.login_as(self.performer)
        response = self.client.get('/api/achievements/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(any(item['earned'] for item in response.data))

    # ---------- Пользователи (админ-панель) ----------
    def test_users_list_and_role_change_permissions(self):
        self.login_as(self.manager)
        self.assertEqual(self.client.get('/api/users/').status_code, 200)
        response = self.client.patch(f'/api/users/{self.performer.id}/', {'role': 'manager'})
        self.assertEqual(response.status_code, 403)

        self.login_as(self.admin)
        response = self.client.patch(f'/api/users/{self.performer.id}/', {'role': 'manager'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['role'], 'manager')
