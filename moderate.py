"""Local-only review tool. Never expose the queue or its contents as a public route."""

import argparse, contextlib, json, datetime, server


def review(c, ident, lat, lon, area, note=None, city=None, address=None, name=None):
    if not (-85 < lat < 85 and -180 <= lon <= 180 and area.strip()):
        raise ValueError("Уточните координаты и район.")
    row = c.execute(
        "SELECT * FROM submissions WHERE id=? AND status='pending'", (ident,)
    ).fetchone()
    if not row:
        raise ValueError("Заявка не найдена в очереди")
    r = json.loads(row["js"])
    if r.get("consent") is not True:
        raise ValueError("Нет согласия")
    if r.get("survey"):
        observation = c.execute(
            "SELECT allow_public, answers FROM observations WHERE id=? AND owner=?",
            (ident, row["owner"]),
        ).fetchone()
        if (
            not observation
            or not observation[0]
            or not server.survey.public_allowed(json.loads(observation[1]))
        ):
            raise ValueError("Нет согласия на публикацию")
        if not all(x and x.strip() for x in (city, address, name)):
            raise ValueError("После проверки укажите --name, --city и --address")
        r.update(
            pname=name.strip(), pcity=city.strip(), paddr=address.strip(), pnote=""
        )
    noise = ["Тихо", "Умеренно", "Громко", "По зонам", "Нет данных"].index(r["pnoise"])
    date = datetime.datetime.fromtimestamp(
        row["created"] / 1000, datetime.timezone.utc
    ).strftime("%m.%Y")
    item = dict(
        id=ident,
        point=[lat, lon],
        name=r["pname"],
        area=area,
        addr=r["paddr"],
        city=r["pcity"],
        kind=r["pkind"],
        noise=noise,
        light=r["plight"],
        crowd=r["pcrowd"],
        period=r["pperiod"],
        music=r["pmusic"],
        quiet=r["pquiet"] == "Да",
        note=(note if note is not None else r["pnote"])
        or "Дополнительного комментария нет.",
        feature="Наблюдение посетителя",
        zones=[],
        date=date,
    )
    if r.get("survey"):
        for key in (
            "sound",
            "flicker",
            "smell",
            "navigation",
            "quietDetail",
            "recency",
            "aids",
            "comfort",
        ):
            item[key] = r.get(key, "")
    c.execute(
        "UPDATE submissions SET status='approved',js=? WHERE id=? AND status='pending'",
        (json.dumps(item, ensure_ascii=False), ident),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    args = parser.add_subparsers(dest="cmd", required=True)
    args.add_parser("list")
    args.add_parser("photos")
    args.add_parser("reports")
    for cmd in ("report-approve", "report-hide", "place-hide"):
        args.add_parser(cmd).add_argument("id")
    args.add_parser("weekly")
    for cmd in ("photo-review", "photo-approve", "photo-reject"):
        args.add_parser(cmd).add_argument("id")
    args.add_parser(
        "research",
        help="Ответы для внутреннего исследования, без идентификаторов пользователей",
    )
    accept = args.add_parser("approve")
    for key in ("id", "lat", "lon", "area"):
        accept.add_argument(key, type=float if key in ["lat", "lon"] else str)
    for field in ("--name", "--city", "--address"):
        accept.add_argument(field)
    accept.add_argument("--note", help="Проверенный текст без персональных данных")
    args.add_parser("reject").add_argument("id")
    args.add_parser("feedback")
    a = parser.parse_args()
    server.github_places.load_settings()
    server.setup()
    with contextlib.closing(server.db()) as c, c:
        if a.cmd in ("reports", "report-approve", "report-hide", "place-hide"):
            server.community.moderate(c, a.cmd, getattr(a, "id", None))
            if a.cmd != "reports" and server.github_places.enabled():
                server.github_places.queue(c)
                try:
                    server.github_places.flush(c, server.CAT)
                except server.github_places.Unavailable as exc:
                    raise SystemExit(
                        "Локальная модерация сохранена. Проверьте синхронизацию. "
                        + str(exc)
                    )
        if a.cmd == "weekly":
            print(
                c.execute(
                    "SELECT count(DISTINCT owner) FROM replies WHERE answer=1 AND time>=?",
                    (int(server.time.time() * 1000) - 604800000,),
                ).fetchone()[0]
            )
        if a.cmd.startswith("photo"):
            server.photos.moderate(
                c,
                a.cmd,
                getattr(a, "id", None),
                server.Path(server.DB).resolve().parent,
            )
        if a.cmd == "list":
            for r in c.execute(
                "SELECT js FROM submissions WHERE status='pending' ORDER BY created"
            ):
                print(r[0])
        if a.cmd == "approve":
            review(c, a.id, a.lat, a.lon, a.area, a.note, a.city, a.address, a.name)
        if a.cmd == "research":
            for r in c.execute("SELECT answers FROM observations ORDER BY created"):
                print(r[0])
        if a.cmd == "reject":
            c.execute(
                "DELETE FROM observations WHERE id=? AND allow_public=1 AND id IN (SELECT id FROM submissions WHERE status='pending')",
                (a.id,),
            )
            c.execute(
                "UPDATE submissions SET status='rejected',js='{}' WHERE id=? AND status='pending'",
                (a.id,),
            )
        if a.cmd == "feedback":
            for r in c.execute(
                "SELECT place, answer, count(*) AS total FROM replies GROUP BY place,answer ORDER BY place,answer"
            ):
                print(
                    server.NAMES.get(r[0], r[0]),
                    "совпало" if r[1] == 1 else "недостаточно",
                    r[2],
                    sep=" · ",
                )
