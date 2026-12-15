"""One explicit address lookup at a time, never per keystroke or pan."""

import json
import os
import threading
import time
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from community import Invalid, clean, suspicious

_lock = threading.Lock()
_cache = {}
_last = 0


def search(data):
    global _last
    address = clean(data.get("addr"), 180)
    city = clean(data.get("city"), 70)
    if suspicious(address) or suspicious(city):
        raise Invalid("Укажите только город и адрес.")
    query = city + ", " + address
    with _lock:
        now = time.monotonic()
        if query in _cache and now - _cache[query][0] < 86400:
            return _cache[query][1]
        if now - _last < 1.1:
            raise Invalid("Повторите поиск через несколько секунд.")
        _last = now
        base = os.getenv(
            "TISHE_GEOCODER_URL", "https://nominatim.openstreetmap.org/search"
        )
        url = (
            base
            + "?"
            + urlencode(
                {"q": query, "format": "jsonv2", "limit": 1, "accept-language": "ru"}
            )
        )
        req = Request(
            url,
            headers={
                "User-Agent": "TisheMap/2.0 (+https://github.com/apraushevaaaaaa/tishe_mini_app)"
            },
        )
        try:
            with urlopen(req, timeout=6) as f:
                items = json.load(f)
            result = {
                "point": [float(items[0]["lat"]), float(items[0]["lon"])]
                if items
                else None
            }
        except (OSError, ValueError, TypeError, KeyError, IndexError):
            raise Invalid("Не удалось найти адрес. Выберите точку вручную.") from None
        if len(_cache) >= 500:
            _cache.pop(next(iter(_cache)))
        _cache[query] = now, result
        return result
