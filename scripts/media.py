"""Generate review candidates only. Neither an OSM tag nor P18 implies approval."""

from pathlib import Path
import html, json, re, time, urllib.parse, urllib.request

ROOT = Path(__file__).resolve().parents[1]


def get(url):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "TishePhotos/1.0 (+https://github.com/apraushevaaaaaa/tishe_mini_app)"
        },
    )
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


def text(v):
    return " ".join(html.unescape(re.sub("<[^>]*>", "", v)).split())[:500]


def lookup(host, **args):
    time.sleep(1.2)
    return get(
        "https://"
        + host
        + "/w/api.php?"
        + urllib.parse.urlencode(dict(**args, format="json"))
    )


def chunks(items):
    for i in range(0, len(items), 20):
        yield items[i : i + 20]


def discover(rows):
    titles = {}
    ids = {}
    for p in rows:
        tag = p.get("wikimedia_commons", "")
        if tag.lower().startswith("file:"):
            titles[p["id"]] = tag[5:].replace("_", " ")
        elif re.fullmatch("Q[1-9][0-9]*", p.get("wikidata", "")):
            ids[p["id"]] = p["wikidata"]
    for group in chunks(list(dict.fromkeys(ids.values()))):
        data = lookup(
            "www.wikidata.org",
            action="wbgetentities",
            ids="|".join(group),
            props="claims",
        )
        for k, q in ids.items():
            obj = data["entities"].get(q, {})
            for prop in obj.get("claims", {}).get("P18", []):
                title = prop["mainsnak"].get("datavalue", {}).get("value")
                if title and prop["rank"] != "deprecated":
                    titles[k] = title.replace("_", " ")
                    break
    for group in chunks(list(dict.fromkeys(titles.values()))):
        res = lookup(
            "commons.wikimedia.org",
            action="query",
            prop="imageinfo",
            iiprop="url|extmetadata|mime",
            titles="|".join("File:" + t for t in group),
        )
        for page in res["query"]["pages"].values():
            if not page.get("imageinfo"):
                continue
            info = page["imageinfo"][0]
            m = info.get("extmetadata", {})

            def val(k):
                return text(m.get(k, {}).get("value", ""))

            license = val("LicenseShortName")
            terms = val("LicenseUrl").replace(
                "http://creativecommons.org/", "https://creativecommons.org/"
            )
            if not (
                info["mime"] in ("image/jpeg", "image/webp", "image/png")
                and val("Artist")
                and re.fullmatch(
                    r"CC (SA 1\.0|BY(-SA)? [1-4]\.0|BY(-SA)? 2\.5)", license
                )
                and terms.startswith("https://creativecommons.org/licenses/")
                and not val("Restrictions")
                and info["descriptionurl"].startswith(
                    "https://commons.wikimedia.org/wiki/File:"
                )
                and info["url"].startswith("https://upload.wikimedia.org/")
            ):
                continue
            for key, filename in titles.items():
                if filename == page["title"][5:]:
                    yield dict(
                        place=key,
                        via=ids.get(key, "wikimedia_commons"),
                        author=val("Artist"),
                        license=license,
                        date=val("DateTimeOriginal"),
                        terms=terms,
                        source=info["descriptionurl"],
                        original=info["url"].split("?")[0],
                        description=val("ImageDescription"),
                    )


if __name__ == "__main__":
    catalog = json.loads((ROOT / "catalog.json").read_text())
    links = json.loads(Path(__file__).with_name("photo_links.json").read_text())
    for candidate in discover(
        [dict(id=p["id"], **links[p["id"]]) for p in catalog if p["id"] in links]
    ):
        print(json.dumps(candidate, ensure_ascii=False), flush=True)
