import sys, unittest, tempfile, time, hashlib, hmac, urllib.parse
from pathlib import Path
from unittest.mock import patch
from datetime import datetime
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server as s


class Service(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        s.DB = self.temp.name + "/test.sqlite"
        s.APP_URL = "https://example.test"
        s.setup()
        self.now = int(
            datetime(2026, 12, 16, 14, 0, tzinfo=ZoneInfo("Europe/Moscow")).timestamp()
            * 1000
        )
        self.visit = dict(
            id="a" * 24,
            place="pena",
            zone="Зал",
            at=self.now + 3600000,
            delay=2,
            remind=True,
        )

    def call(self, path, payload=None, user="test", method="POST"):
        c = s.db()
        try:
            with c:
                return s.api(c, user, 123, path, method, payload or {}, self.now)
        finally:
            c.close()

    def test_auth(self):
        now = int(time.time())

        def sign(t):
            d = {"auth_date": str(t), "user": '{"id":123}'}
            check = "\n".join(k + "=" + v for k, v in sorted(d.items())).encode()
            key = hmac.digest(b"WebAppData", b"token", "sha256")
            d["hash"] = hmac.new(key, check, hashlib.sha256).hexdigest()
            return urllib.parse.urlencode(d)

        raw = sign(now)
        self.assertEqual(s.init_user(raw, "token"), 123)
        for val, key in [
            (raw + "f", "token"),
            (raw, ""),
            (raw + "&user=0", "token"),
            (sign(now - 90000), "token"),
            (sign(now + 600), "token"),
        ]:
            with self.assertRaises(PermissionError):
                s.init_user(val, key)

    def test_data(self):
        self.assertEqual(len(s.CAT), len(s.IDS))
        self.assertIn("pushkin", s.IDS)
        self.assertIn("ges2", s.IDS)
        self.assertEqual(len([v for v in s.CAT if v["id"] == "remy"]), 1)
        for p in s.CAT:
            if p.get("img"):
                self.assertTrue((s.ROOT / f"images/{p['img']}.webp").exists())
            self.assertTrue(p["source"].startswith("https://") or p.get("period"))
            self.assertTrue(0 <= p["noise"] <= 4)

    def test_consent(self):
        with self.assertRaises(ValueError):
            self.call("suggest", dict(id="b" * 24, consent=False))
        self.assertFalse(self.call("me", method="GET")["submissions"])

    def test_dedup(self):
        v = self.call("visits", self.visit)
        self.call("visits", self.visit)
        with (
            patch.object(s.time, "time", return_value=v["due"] / 1000 + 60),
            patch.object(s, "telegram") as send,
        ):
            self.assertTrue(s.next_notification())
            self.assertFalse(s.next_notification())
            self.assertEqual(send.call_count, 1)
            msg = send.call_args.args[1]
            self.assertIn(s.QUESTION, msg["text"])
            self.assertTrue(
                msg["reply_markup"]["inline_keyboard"][0][0]["web_app"]["url"].endswith(
                    v["id"]
                )
            )

    def test_cancel(self):
        for action in ["answer", "disable", "remove"]:
            v = self.call(
                "visits",
                dict(
                    self.visit,
                    id={"answer": "a", "disable": "b", "remove": "c"}[action] * 24,
                ),
            )
            if action == "answer":
                self.call("answer", dict(v, answer=2))
            if action == "disable":
                self.call("visits", dict(v, remind=False))
            if action == "remove":
                self.call("visits", dict(v, remove=True))
            with (
                patch.object(s.time, "time", return_value=v["due"] / 1000 + 60),
                patch.object(s, "telegram") as send,
            ):
                self.assertFalse(s.next_notification())
                send.assert_not_called()

    def test_isolation(self):
        v = self.call("visits", self.visit)
        self.assertFalse(self.call("me", user="other", method="GET")["plans"])
        with self.assertRaises(ValueError):
            self.call("answer", dict(v, answer=2), user="other")
        with self.assertRaises(ValueError):
            self.call("answer", dict(v, answer=3))
        self.call("answer", dict(v, answer=1))
        self.call("me", method="DELETE")
        self.assertEqual(
            self.call("me", method="GET"), dict(plans=[], replies=[], submissions=[])
        )

    def survey_data(self, permission=0):
        answers={k:q["options"][0] for k,q in s.survey.FIELDS.items() if q["required"] and "options" in q}
        answers.update(place="Пример", location="https://example.test/m", note="Частный текст", permission=s.survey.FIELDS["permission"]["options"][permission])
        return dict(id="e"*24,city="Москва",answers=answers)

    def test_private_observation(self):
        import moderate
        from contextlib import closing
        body=self.survey_data(1)
        self.assertTrue(self.call("suggest",body)["researchOnly"])
        self.assertFalse(self.call("me",method="GET")["submissions"])
        with closing(s.db()) as c, c:
            self.assertEqual(c.execute("SELECT count(*) FROM submissions").fetchone()[0],0)
            self.assertEqual(c.execute("SELECT allow_public FROM observations").fetchone()[0],0)
            with self.assertRaises(ValueError):
                moderate.review(c,body["id"],55.75,37.61,"Арбат")
        self.call("me",method="DELETE")
        with closing(s.db()) as c:
            self.assertEqual(c.execute("SELECT count(*) FROM observations").fetchone()[0],0)

    def test_required_answers(self):
        for k,q in s.survey.FIELDS.items():
            if q["required"]:
                body=self.survey_data()
                del body['answers'][k]
                with self.assertRaises(ValueError):
                    self.call("suggest",body)
        for k,val in [("sounds",["Музыка","Музыка"]),("sounds","Музыка"),("comfort","6"),("kind","Другое"),("permission",True),("note",{"x":1})]:
            body=self.survey_data()
            body['answers'][k]=val
            with self.assertRaises(ValueError):
                self.call("suggest",body)

    def test_approval(self):
        import moderate
        body=self.survey_data()
        ident=body["id"]
        body["answers"].update(sounds=["Музыка","Другое"],soundsOther="Частный текст",comfort="5")
        self.call("suggest",body)
        self.assertFalse(self.call("me",user="other",method="GET")["submissions"])
        self.assertNotIn(
            ident, [p["id"] for p in self.call("catalog", method="GET")["places"]]
        )
        c = s.db()
        with c:
            with self.assertRaises(ValueError):
                moderate.review(c,ident,55.75,37.61,"Арбат")
            moderate.review(c, ident, 55.75, 37.61, "Арбат", city="Москва", address="Дом", name="Пример")
        c.close()
        self.assertIn(
            ident, [p["id"] for p in self.call("catalog", method="GET")["places"]]
        )
        item=self.call("catalog", method="GET")["places"][-1]
        self.assertNotIn("consent", item)
        self.assertNotIn("Частный текст", str(item))
        self.assertEqual(item["comfort"],"5")
        self.assertEqual(item["addr"], "Дом")
        self.call("me", method="DELETE")
        self.assertNotIn(
            ident, [p["id"] for p in self.call("catalog", method="GET")["places"]]
        )

    def test_quiet(self):
        z = "Europe/Moscow"
        for hour in [21, 22, 23]:
            after = s.quiet_due(self.now + (hour - 14) * 3600000, 2, z)
            stamp = datetime.fromtimestamp(after / 1000, ZoneInfo(z))
            self.assertEqual((stamp.day, stamp.hour), (17, 9))

    def test_no_late(self):
        self.call("visits", self.visit)
        with (
            patch.object(s.time, "time", return_value=self.now / 1000 + 86400),
            patch.object(s, "telegram") as send,
        ):
            s.next_notification()
            send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
