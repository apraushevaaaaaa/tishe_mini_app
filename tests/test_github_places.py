"""No network or real users. Exercise actual SQLite transactions, bot boundary and SHA writes."""

import base64, contextlib, json, sys, tempfile, threading, time, unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import community
import github_places as gh
import server
import poll


class Contents:
    def __init__(self):
        self.raw = gh.encode(gh.EMPTY)
        self.writes = 0
        self.fail = None

    def __call__(self, payload=None):
        sha = gh.blob(self.raw)
        if payload is None:
            return dict(
                size=len(self.raw),
                encoding="base64",
                type="file",
                sha=sha,
                content=base64.b64encode(self.raw).decode(),
            )
        assert payload["branch"] == "tishe-places"
        if payload["sha"] != sha:
            raise gh.Conflict
        fail, self.fail = self.fail, None
        if fail == "external":
            self.raw = gh.encode({"version": 1, "places": [{"id": "other"}]})
            raise gh.Conflict
        if fail == "conflict":
            raise gh.Conflict
        if fail == "offline":
            raise gh.Unavailable
        self.raw = base64.b64decode(payload["content"])
        self.writes += 1
        if fail == "lost":
            raise gh.Unavailable
        return {"content": {"sha": gh.blob(self.raw)}}


class GithubPlaces(unittest.TestCase):
    def setUp(self):
        stack = self.enterContext(contextlib.ExitStack())
        folder = stack.enter_context(tempfile.TemporaryDirectory())
        stack.enter_context(patch.object(server, "DB", folder + "/private.db"))
        stack.enter_context(patch.object(server, "PROD", True))
        stack.enter_context(patch.object(server, "BOT", "test-only"))
        stack.enter_context(
            patch.dict(
                "os.environ",
                {"TISHE_GITHUB_ENABLED": "1", "TISHE_GITHUB_TOKEN": "test-only"},
            )
        )
        self.gh = Contents()
        stack.enter_context(patch.object(gh, "api", self.gh))
        server.setup()
        self.now = int(time.time() * 1000)
        self.data = dict(
            id="a" * 24,
            name="Тестовое кафе",
            city="Москва",
            kind="Кафе",
            addr="Улица Теста, 4",
            point=[55.75, 37.61],
            noise="Тихо",
            light=["Мягкое"],
            crowd="Мало",
            features=["Есть тихие зоны"],
            confirmed=True,
            comment="Закрытый тест",
            sharePublic=True,
        )

    def call(self, owner="Alice", path="report", method="POST", **changes):
        with contextlib.closing(server.db()) as c, c:
            return server.api(
                c, owner, 1, path, method, {**self.data, **changes}, self.now
            )

    def places(self):
        return json.loads(self.gh.raw)["places"]

    def visible(self):
        return self.call("Bob", "catalog", "GET")["places"]

    def test_old_submissions_are_not_exported(self):
        old = {**self.data}
        old.pop("sharePublic")
        with contextlib.closing(server.db()) as c, c:
            community.submit(c, "old", old, self.now, [])
        with self.assertRaises(community.Invalid):
            self.call("Bob")
        self.call(name="Место 2")
        self.assertEqual([p["name"] for p in self.places()], ["Место 2"])

    def test_mismatched_retry(self):
        self.call()
        with self.assertRaises(community.Invalid):
            self.call(name="Изменено")
        self.assertEqual(self.gh.writes, 1)

    def test_api_projection_duplicates_and_deletion(self):
        first = self.call()
        self.assertEqual(self.call(), first)
        self.assertEqual(self.gh.writes, 1)
        self.assertEqual(len(self.visible()), len(server.CAT) + 1)
        self.assertEqual(self.call("Bob", noise="Громко")["place"], first["place"])
        (record,) = self.places()
        self.assertEqual(record["reports"]["count"], 2)
        self.assertEqual(record["traits"]["noise"], 4)
        for key in [
            "Alice",
            "Bob",
            "Закрытый",
            "author",
            "chat",
            "owner",
            "comment",
            "request_key",
            "photo",
            self.data["id"],
        ]:
            self.assertNotIn(key, self.gh.raw.decode())
        self.call(path="me", method="DELETE")
        self.call("Bob", "me", "DELETE")
        self.assertEqual(self.places(), [])

    def test_existing_place_retains_official_data(self):
        p = server.CAT[0]
        self.call(
            target=p["id"],
            **{k: p[k] for k in ("name", "addr", "kind", "city", "point")},
        )
        self.assertEqual(set(self.places()[0]), {"id", "traits", "reports"})
        self.assertEqual(len(self.visible()), len(server.CAT))

    def test_missing_consent_validation_and_pending(self):
        for invalid in [
            dict(sharePublic=False),
            dict(city="нет"),
            dict(addr="github_pat_test"),
            dict(point=[91, 0]),
            dict(name="mail@example.org"),
        ]:
            with self.assertRaises(community.Invalid):
                self.call(**invalid)
        self.assertEqual(self.call(comment="https://example.test")["status"], "pending")
        self.assertEqual(self.places(), [])
        with contextlib.closing(server.db()) as c, c:
            rid = c.execute("SELECT id FROM sensory_reports").fetchone()[0]
            for cmd, count in [("report-approve", 1), ("report-hide", 0)]:
                community.moderate(c, cmd, rid)
                gh.queue(c)
                gh.flush(c, server.CAT)
                self.assertEqual(len(self.places()), count)

    def test_outage_and_retry(self):
        self.gh.fail = "offline"
        with self.assertRaises(gh.Unavailable):
            self.call()
        self.assertEqual(len(self.visible()), len(server.CAT))
        self.assertEqual(self.places(), [])
        self.assertEqual(self.call()["status"], "published")
        self.assertEqual(self.gh.writes, 1)
        self.assertEqual(len(self.visible()), len(server.CAT) + 1)

    def test_lost_acknowledgement(self):
        self.gh.fail = "lost"
        with self.assertRaises(gh.Unavailable):
            self.call()
        self.assertEqual(len(self.visible()), len(server.CAT))
        self.call("Bob", name="Другое кафе")
        self.assertEqual(len(self.places()), 2)
        self.assertEqual(self.gh.writes, 2)

    def test_external_conflict_stops_writes(self):
        self.gh.fail = "external"
        with self.assertRaises(gh.Conflict):
            self.call()
        with self.assertRaises(gh.Conflict):
            self.call()
        self.assertEqual(self.places(), [{"id": "other"}])
        self.assertEqual(self.gh.writes, 0)

    def test_concurrent_users(self):
        barrier = threading.Barrier(4)

        def submit(i):
            barrier.wait(timeout=5)
            return self.call(
                str(i), name="Кафе " + str(i), addr="Улица Теста, " + str(i)
            )

        self.gh.fail = "conflict"
        with ThreadPoolExecutor(max_workers=4) as pool:
            result = list(pool.map(submit, range(4)))
        self.assertEqual({p["id"] for p in self.places()}, {r["place"] for r in result})
        self.assertEqual(len(self.places()), 4)

    def test_bot_private_chat_only_and_no_false_success(self):
        send = Mock()
        msg = {
            "chat": {"type": "private", "id": 123},
            "from": {"id": 124},
            "text": "/add",
        }
        poll.process({"update_id": 1, "message": msg}, send)
        send.assert_not_called()
        msg["from"]["id"] = 123
        poll.process({"update_id": 2, "message": msg}, send)
        self.assertIn(
            "via=keyboard",
            send.call_args.args[1]["reply_markup"]["keyboard"][0][0]["web_app"]["url"],
        )
        msg["web_app_data"] = {"data": json.dumps(self.data)}
        self.gh.fail = "offline"
        poll.process({"update_id": 3, "message": msg}, send)
        self.assertIn("Нет подтверждения", send.call_args.args[1]["text"])
        for _ in range(2):
            poll.process({"update_id": 4, "message": msg}, send)
        self.assertEqual(send.call_count, 3)
        self.assertIn("Место добавлено", send.call_args.args[1]["text"])
        self.assertEqual(len(self.places()), 1)

    def test_polling_never_removes_existing_webhook(self):
        with (
            patch.object(
                server, "telegram", return_value={"url": "https://existing.test"}
            ) as api,
            patch.dict("os.environ", {"TELEGRAM_BOT_TOKEN": "test-only"}),
        ):
            with self.assertRaises(SystemExit):
                poll.configure()
            api.assert_called_once_with("getWebhookInfo", {})
