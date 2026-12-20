import time

from .models import RequestLog
from .utils import client_ip


class RequestLogMiddleware:
    """Records every public API request (admin dashboard polling is excluded to keep the log meaningful)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        start = time.monotonic()
        response = self.get_response(request)
        path = request.path
        if path.startswith("/api/") and not path.startswith("/api/admin/"):
            try:
                RequestLog.objects.create(
                    method=request.method,
                    path=path[:300],
                    status=response.status_code,
                    duration_ms=int((time.monotonic() - start) * 1000),
                    ip=client_ip(request),
                    user_agent=request.META.get("HTTP_USER_AGENT", "")[:300],
                    visitor_id=request.headers.get("X-Visitor-Id", "")[:36],
                )
            except Exception:  # logging must never break the request
                pass
        return response
