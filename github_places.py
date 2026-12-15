"""One private SQLite writer, one public, data-only branch. No credentials in the client."""

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import time
from urllib import request, error

import community

REPO = "apraushevaaaaaa/tishe_mini_app"
BRANCH = "tishe-places"
URL = f"https://api.github.com/repos/{REPO}/contents/places.json"
EMPTY = {"version": 1, "places": []}
LIMIT = 950_000  # Contents API returns embedded base64 up to 1 MB.
SCHEMA = """
CREATE TABLE IF NOT EXISTS github_reports(
 report_id TEXT PRIMARY KEY REFERENCES sensory_reports(id) ON DELETE CASCADE,
 confirmed INTEGER NOT NULL DEFAULT 0, payload_hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS github_state(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1), digest TEXT NOT NULL, dirty INTEGER NOT NULL);
"""


class Unavailable(Exception):
    """Only safe, fixed messages should leave the API boundary."""


class Conflict(Unavailable):
    pass


def load_settings():
    # Parse only recognized keys as literal values. Never execute .env as a shell script.
    path = Path(__file__).with_name(".env")
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            key, _, val = line.partition("=")
            if key in (
                "TISHE_GITHUB_ENABLED",
                "TISHE_GITHUB_TOKEN",
                "TELEGRAM_BOT_TOKEN",
            ):
                os.environ.setdefault(key, val.strip())


def enabled():
    return os.environ.get("TISHE_GITHUB_ENABLED") == "1"


def encode(value):
    return (
        json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
            separators=(",", ":"),
        )
        + "\n"
    ).encode()


def digest(doc):
    return hashlib.sha256(encode(doc)).hexdigest()


def setup(c):
    c.executescript(SCHEMA)
    c.execute("INSERT OR IGNORE INTO github_state VALUES(1,?,0)", (digest(EMPTY),))


def queue(c):
    c.execute("UPDATE github_state SET dirty=1")


def safe_public_fields(place):
    # Even manual approval must never copy obvious credentials or contact details to Git.
    for field in ("city", "addr", "name"):
        value = place[field]
        if community.suspicious(value) or re.search(
            r"(?i)(?:github_pat_|gh[pousr]_|(?:token|secret|password)\s*[:=]|[a-z0-9_-]{32,}|[0-9]{6,}:[a-z0-9_-]+)",
            value,
        ):
            raise community.Invalid(
                "Укажите только название и адрес общедоступного места без личных данных."
            )


def public_document(c, base):
    # Rebuild from explicit consent only. Never copy a raw report or user-supplied object.
    rows = community.catalog(c, base, export=True)
    data = []
    for p in rows:
        if not p.get("reports"):
            continue
        r = p["reports"]
        item = {
            "id": p["id"],
            "reports": {
                k: r[k] for k in ("noise", "light", "crowd", "features", "count")
            },
        }
        if p.get("community"):
            try:
                safe_public_fields(p)
            except community.Invalid:
                raise Unavailable("Не прошла проверка публичных полей.") from None
            item.update({k: p[k] for k in ("city", "addr", "name", "kind", "point")})
        t = p if p.get("community") else r["traits"]
        item["traits"] = {k: t[k] for k in ("noise", "quiet", "consistentLight")}
        data.append(item)
    return {"version": 1, "places": sorted(data, key=lambda x: x["id"])}


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def api(payload=None):
    token = os.environ.get("TISHE_GITHUB_TOKEN", "").strip()
    if not token:
        raise Unavailable("Не задан TISHE_GITHUB_TOKEN.")
    req = request.Request(
        URL if payload else URL + "?ref=" + BRANCH,
        data=encode(payload) if payload else None,
        method="PUT" if payload else "GET",
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": "Bearer " + token,
            "User-Agent": "Tishe-places/1",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
            "Cache-Control": "no-cache",
        },
    )
    try:
        with request.build_opener(NoRedirect).open(req, timeout=10) as res:
            return json.loads(res.read(1_600_000))
    except error.HTTPError as e:
        if payload and e.code in (409, 422):
            raise Conflict("Конфликт версий файла.") from None
        raise Unavailable(
            f"GitHub API вернул HTTP {e.code}. Проверьте ветку, права и лимиты."
        ) from None
    except (OSError, ValueError):
        raise Unavailable("Нет ответа GitHub API.") from None


def remote():
    try:
        row = api()
        if row["type"] != "file" or row["encoding"] != "base64" or row["size"] > LIMIT:
            raise Unavailable("Проверьте размер и формат places.json.")
        raw = base64.b64decode(row["content"])
        if len(raw) != row["size"] or blob(raw) != row["sha"]:
            raise Unavailable("Контрольная сумма файла не совпала.")
        return digest(json.loads(raw)), row["sha"]
    except (KeyError, ValueError, TypeError):
        raise Unavailable("Не удалось проверить файл places.json.") from None


def blob(raw):
    return hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()


def push(expected, doc):
    raw = encode(doc)
    if len(raw) > LIMIT:
        raise Unavailable("Превышен лимит размера places.json.")
    for attempt in range(3):
        current, sha = remote()
        if current == digest(doc):
            return  # Includes lost responses to a previous successful PUT.
        if current != expected:
            raise Conflict(
                "Файл изменён другим источником. Сверьте его с базой перед продолжением."
            )
        try:
            result = api(
                {
                    "branch": BRANCH,
                    "message": "Обновить общую карту ТИШЕ",
                    "content": base64.b64encode(raw).decode(),
                    "sha": sha,
                }
            )
            if not isinstance(result, dict) or (result.get("content") or {}).get(
                "sha"
            ) != blob(raw):
                raise Unavailable("Нет подтверждения записи GitHub.")
            return
        except Conflict:
            if attempt == 2:
                raise
            time.sleep(0.25 * (attempt + 1))


def flush(c, base, force=False):
    # Commit the private queue BEFORE network I/O. If the process crashes, polling,
    # an explicit sync or a retry with the same id can complete this exact operation.
    c.commit()
    with c:
        c.execute("BEGIN IMMEDIATE")
        expected, dirty = c.execute("SELECT digest,dirty FROM github_state").fetchone()
        if not dirty and not force:
            return
        doc = public_document(c, base)
        push(expected, doc)
        c.execute(
            "UPDATE github_reports SET confirmed=1 WHERE report_id IN (SELECT id FROM sensory_reports WHERE moderation_status='published')"
        )
        c.execute("UPDATE github_state SET digest=?,dirty=0", (digest(doc),))


def submit(c, base, owner, payload, now, legacy):
    if not os.environ.get("TISHE_GITHUB_TOKEN"):
        raise Unavailable("Не настроен доступ к GitHub.")
    data = dict(payload)
    community.check(
        data.pop("sharePublic", None) is True, "Подтвердите публикацию на общей карте."
    )
    community.check(data.get("city") in {p["city"] for p in base})
    if not data.get("target"):
        safe_public_fields(
            {
                k: community.clean(data[k], n)
                for k, n in [("city", 70), ("name", 100), ("addr", 180)]
            }
        )
    if not c.in_transaction:
        c.execute("BEGIN IMMEDIATE")
    if c.execute("SELECT dirty FROM github_state").fetchone()[0]:
        flush(c, base)

    result = community.submit(c, owner, data, now, legacy, share=True)
    if result["status"] == "published":
        flush(c, base)
    return result


if __name__ == "__main__":
    import server
    import contextlib

    load_settings()
    if not enabled():
        raise SystemExit("Сначала настройте TISHE_GITHUB_ENABLED=1.")
    try:
        server.setup()
        with contextlib.closing(server.db()) as c:
            flush(c, server.CAT, force=True)
        print("Публичная карта соответствует базе.")
    except Unavailable as e:
        raise SystemExit(str(e))
