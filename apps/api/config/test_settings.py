import os

# Isolate tests from any configured queue, cache, or live database.
os.environ["DJANGO_ENV"] = "development"
os.environ.pop("REDIS_URL", None)
os.environ.pop("DATABASE_URL", None)
from .settings import *  # noqa: F403
