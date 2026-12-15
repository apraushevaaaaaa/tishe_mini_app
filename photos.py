"""Private photo submissions. Only approved, re-encoded copies can be served."""

import base64
import io
import re
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    Image = None

AVAILABLE = Image is not None
MAX_BYTES = 5 * 1024 * 1024
GRANT = "Разрешение на публикацию в «тише» с указанием автора"
SCHEMA = """
CREATE TABLE IF NOT EXISTS photos(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, place TEXT NOT NULL,
 role TEXT NOT NULL, author TEXT NOT NULL, grant_text TEXT NOT NULL,
 created INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 master BLOB NOT NULL, preview BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS photos_owner ON photos(owner,created);
CREATE INDEX IF NOT EXISTS photos_status ON photos(status,created);
"""


def encode(im):
    stream = io.BytesIO()
    im.save(stream, format="WEBP", quality=88, method=3)
    return stream.getvalue()


def sanitize(data):
    if not isinstance(data, str) or len(data) > 4 * ((MAX_BYTES + 2) // 3):
        raise ValueError
    raw = base64.b64decode(data, validate=True)
    if len(raw) > MAX_BYTES:
        raise ValueError
    try:
        with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as image:
            if image.width * image.height > 16_000_000 or getattr(
                image, "is_animated", False
            ):
                raise ValueError
            # Apply orientation before discarding location and other metadata.
            full = ImageOps.exif_transpose(image).convert("RGB")
            full.info.clear()
            master = encode(full)
            full.thumbnail((1000, 1000))
            return master, encode(full)
    except (OSError, SyntaxError, Image.DecompressionBombError) as err:
        raise ValueError from err


def submit(c, owner, d, now, places):
    role = d.get("role")
    author = d.get("author")
    ident = d.get("id")
    if not (
        AVAILABLE
        and d.get("rights") is True
        and isinstance(ident, str)
        and re.fullmatch("[a-f0-9]{24}", ident)
        and d.get("place") in places
        and role in ("visitor", "representative")
        and isinstance(author, str)
        and 1 <= len(author.strip()) <= 90
        and author.isprintable()
    ):
        raise ValueError
    if c.execute("SELECT 1 FROM photos WHERE id=?", (ident,)).fetchone():
        raise ValueError
    if (
        c.execute(
            "SELECT count(*) FROM photos WHERE owner=? AND (status='pending' OR created>?)",
            (owner, now - 86400000),
        ).fetchone()[0]
        >= 5
    ):
        raise ValueError
    master, preview = sanitize(d.get("image"))
    c.execute(
        "INSERT INTO photos(id,owner,place,role,author,grant_text,created,master,preview) VALUES(?,?,?,?,?,?,?,?,?)",
        (ident, owner, d["place"], role, author.strip(), GRANT, now, master, preview),
    )
    return {"status": "pending"}


def published(c):
    result = {}
    for row in c.execute(
        "SELECT place,id,author,role,grant_text AS license FROM photos WHERE status='approved' ORDER BY created DESC"
    ):
        result.setdefault(row["place"], []).append(dict(row))
    return result


def read(c, ident, master):
    field = "master" if master else "preview"
    row = c.execute(
        f"SELECT {field} FROM photos WHERE id=? AND status='approved' AND place IN (SELECT id FROM places WHERE status='published')",
        (ident,),
    ).fetchone()
    if not row:
        raise LookupError
    return row[0]


def remove_review(folder, ident):
    if folder and re.fullmatch("[a-f0-9]{24}", ident):
        (Path(folder) / "photo-review" / (ident + ".webp")).unlink(missing_ok=True)


def moderate(c, cmd, ident=None, folder=None):
    if cmd == "photos":
        for row in c.execute(
            "SELECT id,place,role,author,grant_text FROM photos WHERE status='pending' ORDER BY created"
        ):
            print(*row, sep=" · ")
        return
    if cmd == "photo-review":
        row = c.execute(
            "SELECT master FROM photos WHERE id=? AND status='pending'", (ident,)
        ).fetchone()
        if not row or not re.fullmatch("[a-f0-9]{24}", ident):
            raise ValueError("Нет фото на проверке")
        target = Path(folder) / "photo-review"
        target.mkdir(mode=0o700, parents=True, exist_ok=True)
        path = target / (ident + ".webp")
        with path.open("xb") as f:
            f.write(row[0])
        print(path)
        return
    if cmd == "photo-approve":
        result = c.execute(
            "UPDATE photos SET status='approved' WHERE id=? AND status='pending' AND grant_text=? AND place IN (SELECT id FROM places WHERE status='published')",
            (ident, GRANT),
        )
    elif cmd == "photo-reject":
        result = c.execute("DELETE FROM photos WHERE id=?", (ident,))
    else:
        raise ValueError
    if not result.rowcount:
        raise ValueError("Нет подходящей заявки")
    remove_review(folder, ident)
