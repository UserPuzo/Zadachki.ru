"""Тесты моделей, ограничений БД и бизнес-правил workflow."""
from datetime import date, timedelta

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from tracker.exceptions import BusinessError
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
from tracker.services import available_transitions_for, log_task_created, transition_task


def create_user(username, role='performer', **extra):
    return User.objects.create_user(username=username, password='demo1234', role=role, **extra)


class ModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = create_user('admin_m', 'admin')
        cls.manager = create_user('manager_m', 'manager', first_name='Алексей')
        cls.other_manager = create_user('manager_m2', 'manager')
        cls.performer = create_user('performer_m', 'performer', first_name='Иван')
        cls.performer2 = create_user('performer_m2', 'performer')
        cls.project = Project.objects.create(title='Проект А', owner=cls.manager)
        cls.task = Task.objects.create(
            title='Задача 1', project=cls.project, author=cls.manager,
            assignee=cls.performer, points=20,
        )

    def test_project_unique_title_per_owner(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Project.objects.create(title='Проект А', owner=self.manager)

    def test_same_title_allowed_for_other_owner(self):
        project = Project.objects.create(title='Проект А', owner=self.other_manager)
        self.assertEqual(project.owner, self.other_manager)

    def test_project_due_date_before_start_rejected(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Project.objects.create(
                    title='Плохой проект',
                    owner=self.manager,
                    start_date=date.today(),
                    due_date=date.today() - timedelta(days=1),
                )

    def test_task_default_status_and_points(self):
        task = Task.objects.create(title='Новая задача', project=self.project)
        self.assertEqual(task.status, Task.Status.NEW)
        self.assertEqual(task.points, 10)

    def test_task_points_validator(self):
        task = Task(title='Некорректная', project=self.project, points=0)
        with self.assertRaises(ValidationError):
            task.full_clean()

    def test_task_overdue_flag(self):
        task = Task.objects.create(
            title='Просроченная', project=self.project,
            due_date=date.today() - timedelta(days=2),
        )
        self.assertTrue(task.is_overdue)
        task.status = Task.Status.DONE
        self.assertFalse(task.is_overdue)

    def test_userstat_level_calculation(self):
        stat = UserStat(user=self.performer, xp=250)
        stat.save()
        self.assertEqual(stat.level, 3)
        stat.xp = 999
        stat.save()
        self.assertEqual(stat.level, 10)

    def test_achievement_unique_metric_threshold(self):
        Achievement.objects.create(slug='a1', title='A1', metric='xp', threshold=100)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Achievement.objects.create(slug='a2', title='A2', metric='xp', threshold=100)

    def test_user_achievement_unique(self):
        achievement = Achievement.objects.create(slug='a1', title='A1', metric='xp', threshold=100)
        UserAchievement.objects.create(user=self.performer, achievement=achievement)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                UserAchievement.objects.create(user=self.performer, achievement=achievement)

    def test_project_cascade_delete(self):
        log_task_created(self.task, self.manager)
        Comment.objects.create(task=self.task, author=self.performer, text='Комментарий')
        self.project.delete()
        self.assertFalse(Task.objects.filter(pk=self.task.pk).exists())
        self.assertEqual(TaskHistory.objects.count(), 0)
        self.assertEqual(Comment.objects.count(), 0)

    def test_project_progress(self):
        Task.objects.create(title='Готовая', project=self.project, status=Task.Status.DONE)
        self.assertEqual(self.project.progress, 50)


class WorkflowTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.manager = create_user('manager_w', 'manager')
        cls.performer = create_user('performer_w', 'performer')
        cls.performer2 = create_user('performer_w2', 'performer')
        cls.project = Project.objects.create(title='Проект W', owner=cls.manager)
        cls.task = Task.objects.create(
            title='Задача W', project=cls.project, author=cls.manager,
            assignee=cls.performer, points=30,
        )

    def test_available_transitions_for_performer(self):
        transitions = available_transitions_for(self.task, self.performer)
        self.assertEqual([item['to'] for item in transitions], ['in_progress'])
        self.assertEqual(available_transitions_for(self.task, self.performer2), [])

    def test_available_transitions_manager_can_cancel_new(self):
        transitions = available_transitions_for(self.task, self.manager)
        self.assertIn('cancelled', [item['to'] for item in transitions])

    def test_transition_assignee_takes_task(self):
        task, xp, achievements = transition_task(self.task, self.performer, 'in_progress')
        self.assertEqual(task.status, 'in_progress')
        self.assertEqual(xp, 0)
        self.assertEqual(achievements, [])
        self.assertTrue(TaskHistory.objects.filter(task=task, action='status').exists())

    def test_transition_wrong_role(self):
        with self.assertRaises(BusinessError) as ctx:
            transition_task(self.task, self.manager, 'in_progress')
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertEqual(ctx.exception.code, 'forbidden_transition')

    def test_transition_not_assignee(self):
        with self.assertRaises(BusinessError) as ctx:
            transition_task(self.task, self.performer2, 'in_progress')
        self.assertEqual(ctx.exception.code, 'not_assignee')

    def test_transition_invalid(self):
        with self.assertRaises(BusinessError) as ctx:
            transition_task(self.task, self.performer, 'done')
        self.assertEqual(ctx.exception.code, 'invalid_transition')
        self.assertEqual(ctx.exception.status_code, 409)

    def test_transition_duplicate(self):
        transition_task(self.task, self.performer, 'in_progress')
        self.task.refresh_from_db()
        with self.assertRaises(BusinessError) as ctx:
            transition_task(self.task, self.performer, 'in_progress')
        self.assertEqual(ctx.exception.code, 'duplicate_transition')

    def test_full_flow_awards_xp_and_achievement(self):
        Achievement.objects.create(slug='first', title='Первая', metric='tasks_done', threshold=1)
        transition_task(self.task, self.performer, 'in_progress')
        self.task.refresh_from_db()
        transition_task(self.task, self.performer, 'review')
        self.task.refresh_from_db()
        task, xp, achievements = transition_task(self.task, self.manager, 'done')

        self.assertEqual(task.status, 'done')
        self.assertEqual(xp, 30)
        self.assertIsNotNone(task.completed_at)
        stat = UserStat.objects.get(user=self.performer)
        self.assertEqual(stat.xp, 30)
        self.assertEqual(stat.tasks_done, 1)
        self.assertEqual(len(achievements), 1)
        self.assertTrue(UserAchievement.objects.filter(user=self.performer).exists())

    def test_manager_returns_task_to_work(self):
        transition_task(self.task, self.performer, 'in_progress')
        self.task.refresh_from_db()
        transition_task(self.task, self.performer, 'review')
        self.task.refresh_from_db()
        task, _, _ = transition_task(self.task, self.manager, 'in_progress')
        self.assertEqual(task.status, 'in_progress')

    def test_admin_can_do_any_transition(self):
        admin = create_user('admin_w', 'admin')
        task, _, _ = transition_task(self.task, admin, 'in_progress')
        self.assertEqual(task.status, 'in_progress')
