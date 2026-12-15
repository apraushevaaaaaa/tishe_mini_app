"""Transactional publication and the public projection of visitor reports."""

from collections import Counter, defaultdict
from pathlib import Path
import hashlib, json, math, re, time, uuid
import photos

ROOT = Path(__file__).resolve().parent
FIELDS = json.loads((ROOT / "feedback.json").read_text())
UNKNOWN = "Не знаю"
EMPTY = "Нет данных"
CROWD = {
    "Мало": "Мало людей",
    "Много": "Многолюдно",
    "Умеренно": "Умеренно",
    UNKNOWN: EMPTY,
}
EXCLUSIVE = {UNKNOWN, "Ничего особенного"}


class Invalid(ValueError):
    pass


def check(ok, message="Проверьте заполнение анкеты."):
    if not ok:
        raise Invalid(message)


def clean(text, limit, required=True):
    check(
        type(text) == str
        and len(text) <= limit
        and not re.search(r"[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]", text)
    )
    value = " ".join(text.split())
    if required:
        check(norm(value))
    return value


def norm(s):
    return re.sub(r"[\W_]+", "", s.casefold().replace("ё", "е"))


def key(city, name, address):
    return "|".join(map(norm, (city, name, address)))


def register(c, p, source):
    pt = p.get("point") or (None, None)
    now = int(time.time() * 1000)
    c.execute(
        """INSERT INTO places(id,name,address,city,category,latitude,longitude,source,match_key,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,'published',?,?) ON CONFLICT(id) DO UPDATE SET
      name=excluded.name,address=excluded.address,city=excluded.city,category=excluded.category,
      latitude=excluded.latitude,longitude=excluded.longitude,match_key=excluded.match_key
      WHERE places.source=excluded.source AND (places.match_key!=excluded.match_key OR places.name!=excluded.name
       OR places.address!=excluded.address OR places.category!=excluded.category OR places.latitude IS NOT excluded.latitude
       OR places.longitude IS NOT excluded.longitude)""",
        (
            p["id"],
            p["name"],
            p["addr"],
            p["city"],
            p["kind"],
            *pt,
            source,
            key(p["city"], p["name"], p["addr"]),
            now,
            now,
        ),
    )


def setup(c, catalog, legacy):
    c.executescript((ROOT / "migrations/002_community.sql").read_text())
    for p in catalog:
        register(c, p, "catalog")
    for p in legacy:
        register(c, p, "legacy")


def choices(d, field):
    options = d[field]
    check(
        type(options) == list
        and 0 < len(options) <= len(FIELDS[field])
        and all(x in FIELDS[field] for x in options)
    )
    check(len(set(options)) == len(options))
    check(len(options) == 1 or not EXCLUSIVE.intersection(options))
    check(not {"Просторно", "Тесно"}.issubset(options))
    return [v for v in FIELDS[field] if v in options]


def suspicious(text):
    return bool(
        re.search(
            r"https?[:/]|www\.|@|(?:\d[ \-()+]*){9}|[<>]|(.)\1{7}|(?:телефон|пишите мне|промокод|паспорт|меня зовут)\b|\b[\w-]+\.(?:ru|com|net|me)\b",
            text,
            re.I,
        )
    )


def receipt(row):
    if row["moderation_status"] != "published" or row["status"] != "published":
        return dict(status="pending")
    return dict(
        status="published", place=row["place_id"], created=bool(row["created_place"])
    )


def submit(c, owner, d, now, legacy, share=False):
    check(
        set(d)
        <= {
            "id",
            "name",
            "addr",
            "city",
            "kind",
            "target",
            "point",
            "confirmed",
            "noise",
            "light",
            "crowd",
            "features",
            "comment",
            "photo",
        }
    )
    check(isinstance(d.get("id"), str) and re.fullmatch("[a-f0-9]{24}", d["id"]))
    if not c.in_transaction:
        c.execute("BEGIN IMMEDIATE")
    if share:
        fingerprint = hashlib.sha256(
            json.dumps(d, sort_keys=True, allow_nan=False).encode()
        ).hexdigest()
    previous = c.execute(
        """SELECT r.*,p.status FROM sensory_reports r JOIN places p ON r.place_id=p.id
             WHERE author_id=? AND request_key=?""",
        (owner, d["id"]),
    ).fetchone()
    if previous:
        if share:
            check(
                c.execute(
                    "SELECT 1 FROM github_reports WHERE report_id=? AND payload_hash=?",
                    (previous["id"], fingerprint),
                ).fetchone(),
                "Создайте новую заявку.",
            )
        return receipt(previous)
    check(
        c.execute(
            "SELECT count(*) FROM sensory_reports WHERE author_id=? AND created_at>?",
            (owner, now - 3600000),
        ).fetchone()[0]
        < 10,
        "Лимит отправок за час исчерпан. Черновик сохранён.",
    )
    city, name, addr, kind = (
        clean(d[k], n)
        for k, n in [("city", 70), ("name", 100), ("addr", 180), ("kind", 80)]
    )
    comment = clean(d.get("comment", ""), 500, False)
    noise, crowd = d["noise"], d["crowd"]
    check(noise in FIELDS["noise"] and crowd in FIELDS["crowd"])
    light, features = choices(d, "light"), choices(d, "features")
    pt = d.get("point")
    check(
        d.get("confirmed") is True
        and type(pt) == list
        and len(pt) == 2
        and all(type(v) in (float, int) and math.isfinite(v) for v in pt)
        and abs(pt[0]) <= 85
        and abs(pt[1]) <= 180
    )
    for p in legacy:
        register(c, p, "legacy")
    lookup = key(city, name, addr)
    target = d.get("target")
    check(isinstance(target if target is not None else "", str))
    pending = any(suspicious(s) for s in (city, name, addr, comment))
    if target:
        found = c.execute(
            'SELECT * FROM places WHERE id=? AND status="published"', (target,)
        ).fetchone()
        check(
            found and found["match_key"] == lookup and found["category"] == kind,
            "Проверьте выбранное место.",
        )
    else:
        check(kind in FIELDS["kinds"])
        found = c.execute(
            "SELECT * FROM places WHERE match_key=?", (lookup,)
        ).fetchone()
    if found:
        if found["status"] != "published":
            pending = True
        place = found["id"]
        if share and found["source"] != "catalog":
            check(
                found["source"] == "community"
                and c.execute(
                    """SELECT 1 FROM sensory_reports r JOIN github_reports g ON g.report_id=r.id
                WHERE r.place_id=?""",
                    (place,),
                ).fetchone(),
                "Для этого места публикация в GitHub недоступна.",
            )
        check(found["source"] != "legacy" or any(p["id"] == place for p in legacy))
        if (
            found["latitude"] is not None
            and math.dist(pt, (found["latitude"], found["longitude"])) > 0.003
        ):
            pending = True
    else:
        for other in c.execute(
            "SELECT name,latitude,longitude FROM places WHERE city=? AND latitude IS NOT NULL",
            (city,),
        ):
            if norm(name) == norm(other[0]) and math.dist(pt, other[1:]) < 0.001:
                pending = True
                break
        place = str(uuid.uuid4())
        c.execute(
            """INSERT INTO places(id,name,address,city,category,latitude,longitude,source,match_key,status,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,'community',?,?,?,?)""",
            (
                place,
                name,
                addr,
                city,
                kind,
                *pt,
                lookup,
                "pending" if pending else "published",
                now,
                now,
            ),
        )
    digest = hashlib.sha256(
        json.dumps([place, noise, light, crowd, features, comment]).encode()
    ).hexdigest()
    recent = c.execute(
        """SELECT r.*,p.status FROM sensory_reports r JOIN places p ON p.id=r.place_id
        WHERE author_id=? AND digest=? AND r.created_at>?""",
        (owner, digest, now - 600000),
    ).fetchone()
    if recent:
        if share:
            check(
                c.execute(
                    "SELECT 1 FROM github_reports WHERE report_id=?", (recent["id"],)
                ).fetchone(),
                "Эта оценка уже есть в базе.",
            )
        return receipt(recent)
    if c.execute(
        "SELECT 1 FROM sensory_reports WHERE place_id=? AND author_id=? AND created_at>?",
        (place, owner, now - 3600000),
    ).fetchone():
        pending = True
    status = "pending" if pending else "published"
    c.execute(
        """INSERT INTO sensory_reports(id,place_id,author_id,noise_level,lighting,crowd_level,features,comment,created_at,updated_at,moderation_status,request_key,digest,created_place)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (
            str(uuid.uuid4()),
            place,
            owner,
            noise,
            json.dumps(light),
            crowd,
            json.dumps(features),
            comment,
            now,
            now,
            status,
            d["id"],
            digest,
            int(not found),
        ),
    )
    if share:
        c.execute(
            "INSERT INTO github_reports(report_id,payload_hash) SELECT id,? FROM sensory_reports WHERE author_id=? AND request_key=?",
            (fingerprint, owner, d["id"]),
        )
        if not pending:
            c.execute("UPDATE github_state SET dirty=1")
    if "photo" in d:
        check(type(d["photo"]) == dict)
        photos.submit(
            c,
            owner,
            {**d["photo"], "place": place, "id": uuid.uuid4().hex[:24]},
            now,
            {place},
        )
    if pending:
        return dict(status=status)
    return dict(status=status, place=place, created=not found)


def summary(rows):
    def distribution(items):
        counts = Counter(EMPTY if v == UNKNOWN else v for v in items)
        return " · ".join(
            v if len(counts) == 1 else f"{v} ({n})" for v, n in counts.items()
        )

    lights = [json.loads(r["lighting"]) for r in rows]
    features = [json.loads(r["features"]) for r in rows]
    noises = [r["noise_level"] for r in rows]
    crowds = [CROWD[r["crowd_level"]] for r in rows]
    reported = [r["observed_at"] for r in rows if r["observed_at"]]
    report = dict(
        count=len(rows),
        lastObserved=max(reported, default=None),
        noise=distribution(sorted(noises, key=FIELDS["noise"].index)),
        light=distribution(", ".join(v) for v in lights),
        crowd=distribution(crowds),
        features=distribution(", ".join(v) for v in features),
        comments=[r["comment"] for r in rows if r["comment"]][:15],
    )
    traits = dict(
        noise=FIELDS["noise"].index(noises[0]) if len(set(noises)) == 1 else 4,
        noiseLabel=report["noise"],
        crowd=report["crowd"],
        light=report["light"],
        consistentLight=sorted(set.intersection(*map(set, lights)) - {UNKNOWN}),
        quiet=all("Есть тихие зоны" in v for v in features),
    )
    return report, traits


def catalog(c, original, export=False):
    grouped = defaultdict(list)
    for r in c.execute(
        "SELECT r.* FROM sensory_reports r LEFT JOIN github_reports g ON g.report_id=r.id "
        "WHERE r.moderation_status='published' AND "
        + (
            "g.report_id IS NOT NULL "
            if export
            else "(g.report_id IS NULL OR g.confirmed=1) "
        )
        + "ORDER BY r.created_at DESC,r.id"
    ):
        grouped[r["place_id"]].append(r)
    places = {p["id"]: dict(p) for p in original}
    for p in c.execute(
        "SELECT * FROM places WHERE status='published' AND source='community' ORDER BY created_at"
    ):
        k = p["id"]
        if k not in grouped:
            continue
        places[k] = dict(
            id=k,
            community=True,
            name=p["name"],
            addr=p["address"],
            kind=p["category"],
            city=p["city"],
            area=p["city"],
            point=[p["latitude"], p["longitude"]],
            zones=[],
            feature="Добавлено пользователем",
        )
    for k, rows in grouped.items():
        if k not in places:
            continue
        report, traits = summary(rows)
        places[k]["reports"] = report
        if not places[k].get("community"):
            report["traits"] = traits
        if places[k].get("community"):
            places[k].update(traits)
            places[k]["note"] = " ".join(
                f"{label} — {report[field]}."
                for label, field in [
                    ("Шум", "noise"),
                    ("Освещение", "light"),
                    ("Людность", "crowd"),
                    ("Особенности", "features"),
                ]
            )
    return list(places.values())


def orphan_check(c, now):
    c.execute(
        """UPDATE places SET status='hidden',updated_at=? WHERE source='community' AND status='published'
        AND NOT EXISTS(SELECT 1 FROM sensory_reports WHERE place_id=places.id AND moderation_status='published')""",
        (now,),
    )


def moderate(c, cmd, ident=None):
    now = int(time.time() * 1000)
    if cmd == "reports":
        for row in c.execute(
            """SELECT r.id,r.moderation_status,p.id,p.status,p.city,p.name,p.address,r.noise_level,r.lighting,r.crowd_level,r.features,r.comment FROM sensory_reports r JOIN places p ON r.place_id=p.id ORDER BY r.created_at DESC"""
        ):
            print(
                *[json.loads(x) if i in (8, 10) else x for i, x in enumerate(row)],
                sep=" · ",
            )
        return
    if cmd == "place-hide":
        check(
            c.execute(
                "UPDATE places SET status='hidden', updated_at=? WHERE id=? AND source='community'",
                (now, ident),
            ).rowcount
        )
        return
    state = "published" if cmd == "report-approve" else "hidden"
    check(
        c.execute(
            "UPDATE sensory_reports SET moderation_status=?,updated_at=? WHERE id=?",
            (state, now, ident),
        ).rowcount
    )
    if state == "published":
        c.execute(
            """UPDATE places SET status='published', updated_at=? WHERE source='community' AND status='pending' AND id=(SELECT place_id FROM sensory_reports WHERE id=?)""",
            (now, ident),
        )
    orphan_check(c, now)
