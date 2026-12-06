#!/bin/sh
set -e
alembic upgrade head
if [ "${EMBED_WORKER:-false}" = "true" ]; then
    celery -A app.core.celery_app:celery_app worker --beat --pool=threads --concurrency=4 \
        --loglevel=info --schedule=/tmp/celerybeat-schedule &
fi
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
