"""Единый формат ошибок API: {detail, code, fields?}."""
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.views import exception_handler


class BusinessError(APIException):
    """Бизнес-ошибка с понятным машинным кодом."""

    status_code = 409

    def __init__(self, detail, code='business_error', status_code=None):
        super().__init__(detail, code)
        self.code = code
        if status_code is not None:
            self.status_code = status_code


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None

    data = response.data

    if isinstance(exc, ValidationError) and isinstance(data, dict):
        fields = {key: [str(item) for item in value] for key, value in data.items()}
        response.data = {
            'detail': 'Проверьте правильность заполнения полей',
            'code': 'validation_error',
            'fields': fields,
        }
        return response

    code = getattr(exc, 'code', None)
    if not code:
        detail = getattr(exc, 'detail', None)
        code = getattr(detail, 'code', None) or getattr(exc, 'default_code', 'error')

    if isinstance(data, dict) and 'detail' in data:
        response.data = {'detail': str(data['detail']), 'code': code}
    else:
        response.data = {'detail': str(data), 'code': code}
    return response
