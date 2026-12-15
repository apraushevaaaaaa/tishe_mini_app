import base64
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import photos
from PIL import Image
from scripts import media


class Catalog(unittest.TestCase):
    def test_exact_credits(self):
        credits = json.loads((server.HERE / "src/credits.json").read_text())
        links = json.loads((server.HERE / "scripts/photo_links.json").read_text())
        self.assertEqual(set(credits), {p["id"] for p in server.CAT if p["img"]})
        self.assertEqual(set(credits), set(links))
        self.assertEqual(
            {p.stem for p in (server.ROOT / "images").glob("*.webp")},
            {str(d["file"]) for d in credits.values()},
        )
        for place in server.CAT:
            if not place["img"]:
                continue
            d = credits[place["id"]]
            self.assertEqual(d["file"], place["img"])
            self.assertTrue(
                d["author"] and d["caption"] and d["license"].startswith("CC ")
            )
            self.assertTrue(
                d["terms"].startswith("https://creativecommons.org/licenses/")
            )
            self.assertTrue(
                d["source"].startswith("https://commons.wikimedia.org/wiki/File:")
            )
            self.assertTrue(d["original"].startswith("https://upload.wikimedia.org/"))
            with Image.open(server.ROOT / "images" / f"{d['file']}.webp") as im:
                im.load()
                self.assertFalse(im.is_animated)

    def test_candidates_require_license_and_author(self):
        photo = json.loads((server.HERE / "src/credits.json").read_text())["gallery"]
        entry = dict(
            url=photo["original"],
            descriptionurl=photo["source"],
            mime="image/jpeg",
            extmetadata={
                key: dict(value=photo[field])
                for key, field in [
                    ("LicenseShortName", "license"),
                    ("LicenseUrl", "terms"),
                    ("Artist", "author"),
                ]
            },
        )
        pages = {
            "query": {
                "pages": {"42": dict(title="File:Gallery.jpg", imageinfo=[entry])}
            }
        }
        claims = {
            "entities": {
                "Q42": {
                    "claims": {
                        "P18": [
                            dict(
                                rank="normal",
                                mainsnak=dict(datavalue=dict(value="Gallery.jpg")),
                            )
                        ]
                    }
                }
            }
        }
        with patch.object(media, "lookup", side_effect=[claims, pages, pages, pages]):
            self.assertEqual(
                next(media.discover([dict(id="gallery", wikidata="Q42")]))["place"],
                "gallery",
            )
            tagged = [dict(id="gallery", wikimedia_commons="File:Gallery.jpg")]
            entry["extmetadata"]["LicenseUrl"]["value"] = ""
            self.assertEqual(list(media.discover(tagged)), [])
            entry["extmetadata"]["LicenseUrl"]["value"] = photo["terms"]
            del entry["extmetadata"]["Artist"]
            self.assertEqual(list(media.discover(tagged)), [])


class Uploads(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        db = patch.object(server, "DB", str(self.folder / "test.db"))
        db.start()
        self.addCleanup(db.stop)
        server.setup()
        self.c = server.db()
        self.addCleanup(self.c.close)
        buf = io.BytesIO()
        img = Image.new("RGB", (1300, 720), "teal")
        meta = img.getexif()
        meta[270] = "private"
        img.save(buf, format="JPEG", exif=meta)
        self.item = dict(
            id="a" * 24,
            role="representative",
            place="pena",
            author="Автор",
            rights=True,
            image=base64.b64encode(buf.getvalue()).decode(),
        )

    def send(self, **kwargs):
        return server.api(
            self.c, "author", None, "photo", "POST", dict(self.item, **kwargs), 1000
        )

    def test_invalid(self):
        for d in [
            dict(rights=False),
            dict(rights="true"),
            dict(role="admin"),
            dict(place="absent"),
            dict(author=" "),
            dict(image="YWJj"),
            dict(image="!!!!"),
        ]:
            with self.assertRaises(ValueError):
                self.send(**d)
        self.assertFalse(self.c.execute("SELECT 1 FROM photos").fetchone())

    def test_queue_and_deletion(self):
        key = self.item["id"]
        self.assertEqual(self.send(), dict(status="pending"))
        self.assertEqual(photos.published(self.c), {})
        for full in (False, True):
            with self.assertRaises(LookupError):
                photos.read(self.c, key, full)
        with contextlib.redirect_stdout(io.StringIO()):
            photos.moderate(self.c, "photo-review", key, self.folder)
        preview = self.folder / "photo-review" / (key + ".webp")
        self.assertTrue(preview.exists())
        photos.moderate(self.c, "photo-approve", key, self.folder)
        self.assertFalse(preview.exists())
        pub = photos.published(self.c)["pena"][0]
        self.assertEqual(
            pub,
            dict(
                place="pena",
                id=key,
                author="Автор",
                role="representative",
                license=photos.GRANT,
            ),
        )
        for full, width in [(True, 1300), (False, 1000)]:
            with Image.open(io.BytesIO(photos.read(self.c, key, full))) as picture:
                self.assertFalse(picture.getexif())
                self.assertEqual(picture.width, width)
        self.c.execute("UPDATE places SET status='hidden' WHERE id='pena'")
        with self.assertRaises(LookupError):
            photos.read(self.c, key, True)
        self.c.execute("UPDATE places SET status='published' WHERE id='pena'")
        server.api(self.c, "author", None, "me", "DELETE", {}, 2000)
        self.assertEqual(photos.published(self.c), {})
        with self.assertRaises(LookupError):
            photos.read(self.c, key, True)

    def test_reject(self):
        self.send(role="visitor")
        photos.moderate(self.c, "photo-reject", self.item["id"])
        with self.assertRaises(ValueError):
            photos.moderate(self.c, "photo-approve", self.item["id"])
