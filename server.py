"""Тише. Local demo or a single-instance Telegram Mini App server (Python 3.11+)."""

import bot
import community
import github_places
import geocoder
import survey
import photos
import contextlib, hashlib, hmac, http.server, json, mimetypes, os, re, sqlite3
import threading, time, urllib.parse, urllib.request, urllib.error
from pathlib import Path
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict, deque

HERE = Path(__file__).parent.resolve()
ROOT = HERE / "public"
DB = os.getenv("TISHE_DB", str(HERE / "data/tishe.db"))
BOT = os.getenv("TELEGRAM_BOT_TOKEN", "")
BOTNAME = os.getenv("BOT_USERNAME", "").lstrip("@")
APP_URL = os.getenv("MINI_APP_URL", "")
DOWNLOADS = os.getenv("TISHE_DOWNLOADS", "")
PROD = os.getenv("APP_MODE", "preview") == "telegram"
CAT = json.loads((HERE / "catalog.json").read_text())
NAMES = {p["id"]: p["name"] for p in CAT}
IDS = set(NAMES)
QUESTION = "Помогла ли тебе эта информация принять решение о посещении места?"
TIMEZONES = {
    "Берлин": "Europe/Berlin",
    "Томск": "Asia/Tomsk",
    "Ижевск": "Europe/Samara",
    "Пермь": "Asia/Yekaterinburg",
    "Екатеринбург": "Asia/Yekaterinburg",
}
ZONES = {p["id"]: TIMEZONES.get(p["city"], "Europe/Moscow") for p in CAT}
lock = threading.RLock()
limits = defaultdict(deque)


def db():
    conn = sqlite3.connect(DB, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def setup():
    Path(DB).parent.mkdir(parents=True, exist_ok=True)
    with contextlib.closing(db()) as con, con:
        con.execute(bot.SCHEMA)
        con.executescript(photos.SCHEMA)
        con.executescript("""PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS visits(owner TEXT,id TEXT,js TEXT NOT NULL, chat INTEGER, due INTEGER, status TEXT,tries INTEGER DEFAULT 0, PRIMARY KEY(owner,id));
        CREATE TABLE IF NOT EXISTS replies(owner TEXT,id TEXT,place TEXT,answer INTEGER,time INTEGER, PRIMARY KEY(owner,id));
        CREATE TABLE IF NOT EXISTS observations(owner TEXT NOT NULL,id TEXT PRIMARY KEY,answers TEXT NOT NULL,created INTEGER NOT NULL,allow_public INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS submissions(owner TEXT,id TEXT,js TEXT,created INTEGER, status TEXT DEFAULT 'pending', PRIMARY KEY(owner,id));
        CREATE INDEX IF NOT EXISTS visit_due ON visits(status,due);""")
        community.setup(con, CAT, published(con))
        github_places.setup(con)


def init_user(raw, bot, now=None):
    if not bot or not raw or len(raw) > 10000:
        raise PermissionError
    try:
        pairs = urllib.parse.parse_qsl(raw, keep_blank_values=True, strict_parsing=True)
        d = dict(pairs)
        if len(pairs) != len(d):
            raise PermissionError
        signature = d.pop("hash")
        text = "\n".join(f"{k}={d[k]}" for k in sorted(d))
        secret = hmac.digest(b"WebAppData", bot.encode(), "sha256")
        if not hmac.compare_digest(
            signature, hmac.new(secret, text.encode(), hashlib.sha256).hexdigest()
        ):
            raise PermissionError
        if not -120 <= (now or time.time()) - int(d["auth_date"]) <= 86400:
            raise PermissionError
        uid = json.loads(d["user"])["id"]
        if type(uid) != int or uid <= 0:
            raise PermissionError
        return uid
    except (ValueError, TypeError, KeyError):
        raise PermissionError from None


def identity(headers):
    raw = headers.get("X-Telegram-Init-Data", "")
    if PROD or BOT and raw:
        uid = init_user(raw, BOT)
        return "tg-" + hmac.new(
            BOT.encode(), str(uid).encode(), hashlib.sha256
        ).hexdigest(), uid
    token = headers.get("X-Session-Key", "")
    if not re.fullmatch("[a-f0-9]{48}", token):
        raise PermissionError
    return "web-" + hashlib.sha256(token.encode()).hexdigest(), None


def telegram(method, data):
    r = urllib.request.Request(
        "https://api.telegram.org/bot" + BOT + "/" + method,
        json.dumps(data).encode(),
        {"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(
        r, timeout=35 if method == "getUpdates" else 8
    ) as response:
        result = json.load(response)
        if not result.get("ok"):
            raise ValueError
        return result["result"]


def quiet_due(at, delay, zone):
    tz = ZoneInfo(zone)
    stamp = datetime.fromtimestamp((at + delay * 3600000) / 1000, tz=tz)
    if stamp.hour >= 22:
        stamp += timedelta(days=1)
    if stamp.hour >= 22 or stamp.hour < 9:
        stamp = stamp.replace(hour=9, minute=0, second=0, microsecond=0)
    return int(stamp.timestamp() * 1000)


def next_notification():
    now = int(time.time() * 1000)
    with lock, contextlib.closing(db()) as c, c:
        cell = c.execute(
            "SELECT * FROM visits WHERE status='waiting' AND due<=? AND chat IS NOT NULL ORDER BY due LIMIT 1",
            (now,),
        ).fetchone()
        if not cell:
            return False
        key = (cell["owner"], cell["id"])
        v = json.loads(cell["js"])
        if v.get("answer") or not v["remind"] or now > v["due"] + 12 * 3600000:
            c.execute(
                "UPDATE visits SET status='expired',chat=NULL WHERE owner=? AND id=?",
                key,
            )
            return True
        safe = quiet_due(now, 0, v.get("tz", ZONES.get(v["place"], "Europe/Moscow")))
        if safe > now:
            c.execute("UPDATE visits SET due=? WHERE owner=? AND id=?", (safe, *key))
            return True
        url = APP_URL.rstrip("/") + "/?review=" + cell["id"]
        button = {"text": "Ответить", "web_app": {"url": url}}
        msg = {
            "chat_id": cell["chat"],
            "text": "После визита · "
            + NAMES.get(v["place"], "тише")
            + "\n\n"
            + QUESTION,
            "disable_notification": True,
            "reply_markup": {"inline_keyboard": [[button]]},
        }
        c.execute("UPDATE visits SET status='sending' WHERE owner=? AND id=?", key)
        c.commit()
        state = "sent"
        try:
            telegram("sendMessage", msg)
        except urllib.error.HTTPError as e:
            state = (
                "waiting"
                if cell["tries"] < 2 and (e.code >= 500 or e.code == 429)
                else "failed"
            )
        except Exception:
            state = "failed"
        c.execute(
            "UPDATE visits SET status=?,tries=tries+1,due=?,chat=CASE WHEN ? THEN chat ELSE NULL END WHERE owner=? AND id=?",
            (state, now + 120000, state == "waiting", *key),
        )
        return True


def worker():
    while True:
        try:
            if next_notification():
                time.sleep(0.12)
                continue
        except Exception:
            print("Reminder queue unavailable", flush=True)
        time.sleep(20)


def check(test):
    if not test:
        raise ValueError


def published(c):
    return [
        json.loads(r[0])
        for r in c.execute(
            "SELECT js FROM submissions WHERE status='approved' ORDER BY created"
        )
    ]


def api(c, owner, chat, path, method, payload, now):
    if method == "GET":
        if path == "catalog":
            visible = community.catalog(c, CAT + published(c))
            ids = {p["id"] for p in visible}
            return {
                "places": visible,
                "githubPlaces": PROD and github_places.enabled(),
                "photos": {k: v for k, v in photos.published(c).items() if k in ids},
                "photoUpload": photos.AVAILABLE,
                "downloads": bool(DOWNLOADS and not PROD),
                "reminders": False,
                "bot": BOTNAME if chat else "",
            }
        if path == "me":
            return {
                "plans": [
                    json.loads(r[0])
                    for r in c.execute(
                        "SELECT js FROM visits WHERE owner=? ORDER BY rowid DESC",
                        (owner,),
                    )
                ],
                "replies": [
                    dict(r)
                    for r in c.execute(
                        "SELECT id,place,answer FROM replies WHERE owner=?", (owner,)
                    )
                ],
                "submissions": [
                    json.loads(r[0])
                    for r in c.execute(
                        "SELECT js FROM submissions WHERE owner=? AND status='pending'",
                        (owner,),
                    )
                ],
            }
        raise LookupError
    if method == "DELETE" and path == "me":
        for row in c.execute("SELECT id FROM photos WHERE owner=?", (owner,)):
            photos.remove_review(Path(DB).resolve().parent, row[0])
        c.execute("DELETE FROM sensory_reports WHERE author_id=?", (owner,))
        community.orphan_check(c, now)
        for table in ("photos", "observations", "submissions", "visits", "replies"):
            c.execute("DELETE FROM " + table + " WHERE owner=?", (owner,))
        if PROD and github_places.enabled():
            github_places.queue(c)
            github_places.flush(c, CAT)
        return {"ok": True}
    check(method == "POST")
    d = payload
    ident = d.get("id", "")
    check(isinstance(ident, str) and re.fullmatch("[a-z0-9_-]{2,52}", ident))
    key = owner, ident
    if path == "report":
        if PROD and github_places.enabled():
            return github_places.submit(c, CAT, owner, d, now, published(c))
        return community.submit(c, owner, d, now, published(c))
    if path == "photo":
        return photos.submit(
            c,
            owner,
            d,
            now,
            {p["id"] for p in community.catalog(c, CAT + published(c))},
        )
    if path == "suggest":
        check(re.fullmatch("[a-f0-9]{24}", ident))
        answers = survey.validate(d.get("answers"))
        allowed = survey.public_allowed(answers)
        city = d.get("city", "")
        check(isinstance(city, str) and len(city) <= 120)
        check(set(d) <= {"id", "answers", "city"})
        check(
            not c.execute("SELECT 1 FROM submissions WHERE id=?", (ident,)).fetchone()
        )
        check(
            not c.execute("SELECT 1 FROM observations WHERE id=?", (ident,)).fetchone()
        )
        check(
            c.execute(
                "SELECT count(*) FROM observations WHERE owner=?", (owner,)
            ).fetchone()[0]
            < 100
        )
        c.execute(
            "INSERT INTO observations(owner,id,answers,created,allow_public) VALUES(?,?,?,?,?)",
            (*key, json.dumps(answers, ensure_ascii=False), now, int(allowed)),
        )
        if allowed:
            data = survey.summary(answers, ident, city.strip() or "Город не указан")
            c.execute(
                "INSERT INTO submissions(owner,id,js,created) VALUES(?,?,?,?)",
                (*key, json.dumps(data, ensure_ascii=False), now),
            )
            return {"ok": True, "submission": data}
        return {"ok": True, "researchOnly": True}
    v = c.execute("SELECT js FROM visits WHERE owner=? AND id=?", key).fetchone()
    if path == "visits" and d.get("remove") is True:
        c.execute("DELETE FROM visits WHERE owner=? AND id=?", key)
        return {"ok": True}
    place = d.get("place", "")
    check(
        isinstance(place, str)
        and (
            place in IDS
            or (
                path == "answer"
                and c.execute(
                    "SELECT 1 FROM places WHERE id=? AND source='community' AND status='published'",
                    (place,),
                ).fetchone()
            )
            or c.execute(
                "SELECT 1 FROM submissions WHERE (owner=? OR status='approved') AND id=?",
                (owner, place),
            ).fetchone()
        )
    )
    if path == "visits":
        check(
            re.fullmatch("[a-f0-9]{24}", ident)
            and isinstance(d["zone"], str)
            and 0 < len(d["zone"]) <= 65
        )
        check(
            type(d["remind"]) is bool
            and type(d["at"]) is int
            and type(d["delay"]) is int
            and d["delay"] in (1, 2, 3)
        )
        if (
            v
            and not d["remind"]
            and d["at"] == json.loads(v[0])["at"]
            and not json.loads(v[0]).get("answer")
            and d["at"] <= now
        ):
            data = json.loads(v[0])
            data["remind"] = False
        else:
            check(
                now - 60000 < d["at"] <= now + 366 * 86400000
                and not (v and json.loads(v[0]).get("answer"))
            )
            data = {k: d[k] for k in ("id", "place", "at", "delay", "zone", "remind")}
            data["localOnly"] = bool(d.get("localOnly"))
            tz = ZONES.get(place)
            if not tz:
                record = json.loads(
                    c.execute(
                        "SELECT js FROM submissions WHERE id=? AND (owner=? OR status='approved')",
                        (place, owner),
                    ).fetchone()[0]
                )
                tz = TIMEZONES.get(
                    record.get("city", record.get("pcity")), "Europe/Moscow"
                )
            data["tz"] = tz
            data["due"] = quiet_due(data["at"], data["delay"], tz)
        enabled = bool(
            data["remind"] and not data.get("localOnly") and chat and APP_URL
        )
        check(
            v
            or c.execute(
                "SELECT count(*) FROM visits WHERE owner=?", (owner,)
            ).fetchone()[0]
            < 100
        )
        c.execute(
            "INSERT OR REPLACE INTO visits(owner,id,js,chat,due,status) VALUES(?,?,?,?,?,?)",
            (
                *key,
                json.dumps(data),
                chat if enabled else None,
                data["due"],
                "waiting" if enabled else "local",
            ),
        )
        return data
    if path == "answer":
        check(type(d.get("answer")) is int and d["answer"] in [1, 2])
        check(
            (v and json.loads(v[0])["place"] == place)
            or (not v and ident == "at_" + place)
        )
        c.execute(
            "INSERT OR IGNORE INTO replies VALUES(?,?,?,?,?)",
            (*key, place, d["answer"], now),
        )
        if v:
            data = json.loads(v[0])
            data["answer"] = c.execute(
                "SELECT answer FROM replies WHERE owner=? AND id=?", key
            ).fetchone()[0]
            data["remind"] = False
            c.execute(
                "UPDATE visits SET js=?,status='answered',chat=NULL WHERE owner=? AND id=?",
                (json.dumps(data), *key),
            )
        return {"ok": True}
    raise LookupError


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(
        self,
        data,
        status=200,
        content="application/json; charset=utf-8",
        gzip=False,
        cache=False,
    ):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", content)
        self.send_header(
            "Cache-Control", "public,max-age=604800" if cache else "no-store"
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=(self)"
        )
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://tiles.openfreemap.org; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors https://web.telegram.org https://webk.telegram.org https://webz.telegram.org"
            if PROD
            else "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://tiles.openfreemap.org; object-src 'none'; base-uri 'none'",
        )
        if gzip:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def dispatch(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == bot.PATH and self.command == "POST" and BOT:
            bot.authorize(self.headers.get("X-Telegram-Bot-Api-Secret-Token", ""))
            length = int(self.headers.get("Content-Length", "0"))
            check(
                0 < length <= 1024 * 1024
                and self.headers.get_content_type() == "application/json"
            )
            update = json.loads(self.rfile.read(length))
            check(type(update) is dict)
            with contextlib.closing(db()) as c, c:
                bot.handle(c, update, APP_URL, telegram, BOTNAME)
            return self.reply({"ok": True})
        if path == "/api/health":
            return self.reply({"status": "ok"})
        if (
            DOWNLOADS
            and not PROD
            and path in ["/downloads/tishe.zip", "/downloads/tishe.html"]
        ):
            name = Path(path).name
            f = Path(DOWNLOADS) / name
            if not f.is_file():
                raise LookupError
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
            self.send_header("Content-Length", str(f.stat().st_size))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(f.read_bytes())
            return
        photo = re.fullmatch(r"/media/([a-f0-9]{24})/(preview|original)\.webp", path)
        if photo and self.command in ("GET", "HEAD"):
            with contextlib.closing(db()) as c:
                image = photos.read(c, photo[1], photo[2] == "original")
            return self.reply(image, content="image/webp")
        if not path.startswith("/api/"):
            f = (ROOT / (path.lstrip("/") or "index.html")).resolve()
            if (
                self.command not in ("GET", "HEAD")
                or ROOT not in f.parents
                or not f.is_file()
            ):
                raise LookupError
            compressed = f.suffix == ".gz"
            return self.reply(
                f.read_bytes(),
                content="application/json"
                if compressed
                else mimetypes.guess_type(f.name)[0] or "application/octet-stream",
                gzip=compressed,
                cache=compressed or f.suffix in (".woff2", ".webp"),
            )
        now = int(time.time() * 1000)
        with lock:
            # Compose exposes only Caddy, which rewrites X-Forwarded-For.
            ip = self.client_address[0]
            if PROD and os.getenv("TISHE_CADDY") == "1":
                ip = (
                    self.headers.get("X-Forwarded-For", ip).split(",")[-1].strip() or ip
                )
            dq = limits[ip]
            while dq and dq[0] < now - 60000:
                dq.popleft()
            if len(dq) >= 180:
                return self.reply(
                    {"error": "Подождите минуту и попробуйте снова."}, 429
                )
            dq.append(now)
        owner, chat = identity(self.headers)
        length = int(self.headers.get("Content-Length", "0"))
        check(
            0
            <= length
            <= {
                "/api/report": 7_020_000,
                "/api/photo": 7_000_000,
                "/api/suggest": 131072,
            }.get(path, 8192)
        )
        data = {}
        if self.command == "POST":
            check(self.headers.get_content_type() == "application/json")
            data = json.loads(self.rfile.read(length))
            check(type(data) is dict)
        if path == "/api/geocode" and self.command == "POST":
            return self.reply(geocoder.search(data))
        if path in ("/api/visits", "/api/suggest"):
            raise LookupError
        with lock, contextlib.closing(db()) as c, c:
            result = api(c, owner, chat, path[5:], self.command, data, now)
        self.reply(result)

    def do_GET(self):
        try:
            self.dispatch()
        except PermissionError:
            self.reply({"error": "Откройте мини-приложение заново из Telegram."}, 401)
        except github_places.Unavailable:
            self.reply(
                {
                    "error": "Нет подтверждения от GitHub. Проверьте карту позже или повторите отправку."
                },
                503,
            )
        except community.Invalid as e:
            self.reply({"error": str(e)}, 400)
        except (KeyError, ValueError, TypeError, OverflowError):
            self.reply({"error": "Проверьте введённые данные."}, 400)
        except LookupError:
            self.reply({"error": "Не найдено"}, 404)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.reply({"error": "Сервис временно недоступен."}, 500)

    do_POST = do_HEAD = do_DELETE = do_GET


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


if __name__ == "__main__":
    if os.getenv("APP_MODE", "preview") not in ("preview", "telegram"):
        raise SystemExit("APP_MODE must be preview or telegram")
    if PROD and not (
        BOT
        and APP_URL.startswith("https://")
        and re.fullmatch("[A-Za-z0-9_]{5,32}", BOTNAME)
    ):
        raise SystemExit("Set TELEGRAM_BOT_TOKEN, MINI_APP_URL and BOT_USERNAME.")
    setup()
    if PROD:
        bot.app_url(APP_URL)
    # Keep historical visits, without sending retired meeting prompts.
    port = int(os.getenv("PORT", "3000"))
    print("Tishe listening on", port, flush=True)
    Server(("0.0.0.0", port), Handler).serve_forever()
