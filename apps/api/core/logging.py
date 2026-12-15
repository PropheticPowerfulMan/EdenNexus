import json
import logging
from datetime import datetime, timezone
from django.conf import settings


class JSONFormatter(logging.Formatter):
    def format(self, record):
        payload = {
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "module": record.module,
            "line": record.lineno,
        }
        request = getattr(record, "request", None)
        match = getattr(request, "resolver_match", None)
        if match:
            payload.update(method=request.method, route=match.route)
        if isinstance(getattr(record, "status_code", None), int):
            payload["status"] = record.status_code
        if record.exc_info and record.exc_info[0]:
            payload["exception"] = record.exc_info[0].__name__
        if settings.DEVELOPMENT and not record.name.startswith(("django.", "celery.")):
            payload["message"] = record.getMessage()
        else:
            payload["event"] = getattr(record, "funcName", "application")
        return json.dumps(payload, ensure_ascii=False)

