"""Read the same editorial calendar that the public prototype displays."""
import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def countries():
    module = Path(__file__).resolve()
    data = module.parents[2] / "web/src/lib/anniversaries.json"
    if not data.is_file():
        data = module.with_name("anniversaries.json")  # Standalone API container.
    return json.loads(data.read_text(encoding="utf-8"))
