from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsManagerOrAdmin(BasePermission):
    message = 'Действие доступно менеджеру или администратору'

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in ('manager', 'admin')
        )


class IsAdminRole(BasePermission):
    message = 'Действие доступно только администратору'

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == 'admin'
        )


class IsProjectOwnerOrAdmin(BasePermission):
    message = 'Изменять проект может только его владелец'

    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role == 'admin':
            return True
        return obj.owner_id == user.id


class IsTaskEditorOrAdmin(BasePermission):
    """Изменять/удалять задачу может автор, владелец проекта или администратор."""

    message = 'Недостаточно прав для изменения задачи'

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        user = request.user
        if user.role == 'admin':
            return True
        return obj.project.owner_id == user.id or obj.author_id == user.id
