import contextlib, hashlib, hmac, json, sqlite3, sys, tempfile, time, threading, unittest
from pathlib import Path
from unittest.mock import patch
from urllib import request, parse, error

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server as s
import bot
import community


class Feedback(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        db = patch.object(s, "DB", folder.name + "/db")
        db.start()
        self.addCleanup(db.stop)
        s.setup()
        self.now = int(time.time() * 1000)
        self.d = dict(
            id="a" * 24,
            name="Кафе Автотест",
            addr="Улица Теста, 4",
            kind="Кафе",
            city="Москва",
            point=[55.75, 37.61],
            confirmed=True,
            noise="Тихо",
            light=["Мягкое", "Естественное"],
            crowd="Мало",
            features=["Есть тихие зоны"],
            comment="У окна.",
        )

    def call(self, owner="alice", path="report", method="POST", **changes):
        with contextlib.closing(s.db()) as c, c:
            return s.api(c, owner, None, path, method, {**self.d, **changes}, self.now)

    def places(self):
        return self.call("second", "catalog", "GET")["places"]

    def test_migration(self):
        with contextlib.closing(s.db()) as c, c:
            c.execute("INSERT INTO visits (owner,id,js) VALUES('old','1','{}')")
            c.execute("INSERT INTO observations VALUES('old','o','{}',1,0)")
        s.setup()
        s.setup()
        with contextlib.closing(s.db()) as c:
            for table in ("observations", "visits"):
                self.assertEqual(
                    c.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 1
                )
            self.assertEqual(
                c.execute("SELECT count(*) FROM places").fetchone()[0], len(s.CAT)
            )
            self.assertEqual(c.execute("pragma foreign_key_check").fetchall(), [])

    def test_publish_and_duplicate(self):
        a = self.call()
        self.assertTrue(a["created"])
        self.assertEqual(a, self.call())
        self.assertEqual(a, self.call(id="b" * 24))
        self.assertEqual(len(self.places()), len(s.CAT) + 1)
        p = self.places()[-1]
        self.assertEqual(p["reports"]["count"], 1)
        self.assertTrue(p["quiet"])
        self.assertNotIn("alice", json.dumps(p))
        self.assertIsNone(p["reports"]["lastObserved"])
        self.assertEqual(
            self.call("bob", noise="Громко", light=["Не знаю"])["place"], a["place"]
        )
        p = self.places()[-1]
        self.assertEqual(p["noiseLabel"], "Тихо (1) · Громко (1)")
        self.assertEqual(p["consistentLight"], [])
        self.assertEqual(p["noise"], 4)
        self.call(path="me", method="DELETE")
        self.assertEqual(self.places()[-1]["reports"]["count"], 1)
        self.call("bob", path="me", method="DELETE")
        self.assertEqual(len(self.places()), len(s.CAT))

    def test_feedback_for_community_uuid(self):
        place = self.call()["place"]
        data = {"place": place, "id": "at_" + place, "answer": 1}
        for _ in range(2):
            self.assertTrue(self.call(path="answer", **data)["ok"])
        self.assertEqual(self.call(path="me", method="GET")["replies"], [data])
        with contextlib.closing(s.db()) as c, c:
            community.moderate(c, "place-hide", place)
        with self.assertRaises(ValueError):
            self.call("bob", path="answer", **data)

    def test_original(self):
        p = next(x for x in s.CAT if x["id"] == "pushkin")
        data = {k: p[k] for k in ("name", "addr", "city", "point", "kind")}
        self.call(target=p["id"], **data)
        updated = next(x for x in self.places() if x["id"] == p["id"])
        self.assertEqual(updated.pop("reports")["count"], 1)
        self.assertEqual(updated, p)

    def test_bad_values_and_rollback(self):
        for d in [
            dict(addr="  "),
            dict(noise="?"),
            dict(confirmed=False),
            dict(features=[]),
            dict(light=["Не знаю", "Мягкое"]),
            dict(crowd="too much"),
            dict(telegram_id=2),
            dict(author_id="victim"),
            dict(kind="other"),
            dict(point=[False, 0]),
            dict(point=[90, 30]),
            dict(point=[42, float("nan")]),
            dict(comment="a" * 501),
            dict(target="pushkin"),
            dict(photo={"rights": False}),
        ]:
            with self.subTest(d=d), self.assertRaises(ValueError):
                self.call(**d)
        with contextlib.closing(s.db()) as c:
            self.assertEqual(
                c.execute(
                    "SELECT COUNT(*) FROM places WHERE source='community'"
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                c.execute("SELECT COUNT(*) FROM sensory_reports").fetchone()[0], 0
            )

    def test_moderation(self):
        self.assertEqual(self.call(comment="https://example.org")["status"], "pending")
        self.assertEqual(len(self.places()), len(s.CAT))
        with contextlib.closing(s.db()) as c, c:
            ident = c.execute("SELECT id FROM sensory_reports").fetchone()[0]
            community.moderate(c, "report-approve", ident)
        self.assertTrue(self.places()[-1]["community"])
        with contextlib.closing(s.db()) as c, c:
            community.moderate(c, "report-hide", ident)
        self.assertEqual(len(self.places()), len(s.CAT))

    def test_unknown_and_quota(self):
        self.call(
            light=["Не знаю"], crowd="Не знаю", noise="Не знаю", features=["Не знаю"]
        )
        p = self.places()[-1]
        self.assertEqual([p["light"], p["crowd"], p["noiseLabel"]], ["Нет данных"] * 3)
        self.assertFalse(p["quiet"])
        for i in range(9):
            self.call(id=f"{i:024x}", name=f"Кафе {i}")
        with self.assertRaises(community.Invalid):
            self.call(id="f" * 24)

    def test_signed_webhook_and_users(self):
        # Local HTTP, with only the outbound Bot API call replaced.
        token = "test-only"
        secret = "s" * 40
        site = "https://example.test/"
        with (
            patch.object(s, "PROD", True),
            patch.object(s, "BOT", token),
            patch.object(s, "APP_URL", site),
            patch.object(bot, "SECRET", secret),
            patch.object(s, "telegram") as send,
            s.Server(("127.0.0.1", 0), s.Handler) as httpd,
        ):
            t = threading.Thread(target=httpd.serve_forever, daemon=True)
            t.start()

            def post(path, data, headers):
                r = request.Request(
                    "http://127.0.0.1:" + str(httpd.server_port) + path,
                    None if data is None else json.dumps(data).encode(),
                    {"Content-Type": "application/json", **headers},
                )
                with request.urlopen(r, timeout=4) as resp:
                    return json.load(resp)

            def signed(user):
                d = dict(user=json.dumps({"id": user}), auth_date=str(self.now // 1000))
                secret_key = hmac.digest(b"WebAppData", token.encode(), "sha256")
                text = "\n".join(k + "=" + v for k, v in sorted(d.items()))
                d["hash"] = hmac.new(
                    secret_key, text.encode(), hashlib.sha256
                ).hexdigest()
                return {"X-Telegram-Init-Data": parse.urlencode(d)}

            try:
                payload = {
                    "update_id": 123,
                    "message": {
                        "chat": {"type": "private", "id": 42},
                        "text": "/start",
                    },
                }
                for endpoint, body in [(bot.PATH, payload), ("/api/report", self.d)]:
                    with self.assertRaises(error.HTTPError) as err:
                        post(endpoint, body, {"X-Session-Key": "a" * 48})
                    self.assertEqual(err.exception.code, 401)
                header = {"X-Telegram-Bot-Api-Secret-Token": secret}
                for _ in range(2):
                    post(bot.PATH, payload, header)
                send.assert_called_once_with(
                    "sendMessage",
                    {
                        "chat_id": 42,
                        "text": bot.GREETING,
                        "reply_markup": {
                            "inline_keyboard": [
                                [{"text": "Открыть ТИШЕ", "web_app": {"url": site}}]
                            ]
                        },
                    },
                )
                payload["update_id"] = 124
                payload["message"]["chat"]["type"] = "group"
                post(bot.PATH, payload, header)
                self.assertEqual(send.call_count, 1)
                ident = post("/api/report", self.d, signed(123))["place"]
                p = post("/api/catalog", None, signed(456))["places"][-1]
                self.assertEqual(p["id"], ident)
                self.assertNotIn("author_id", json.dumps(p))
                self.assertNotIn("tg-", json.dumps(p))
            finally:
                httpd.shutdown()
