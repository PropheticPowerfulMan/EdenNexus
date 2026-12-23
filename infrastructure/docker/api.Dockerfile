FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
RUN groupadd --system eden && useradd --system --gid eden --home /app eden
COPY apps/api/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=eden:eden apps/api/ /app/
COPY --chown=eden:eden apps/web/src/lib/anniversaries.json /app/participation/anniversaries.json
RUN mkdir -p /app/staticfiles && chown -R eden:eden /app
USER eden
EXPOSE 8000
CMD ["daphne", "-b", "0.0.0.0", "-p", "8000", "config.asgi:application"]

