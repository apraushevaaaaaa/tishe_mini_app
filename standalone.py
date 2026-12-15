"""Create the portable HTML edition from the built client."""

from pathlib import Path
import base64, json, re, sys

base = Path(__file__).parent
web = base / "public"


def encode(p):
    return base64.b64encode(p.read_bytes()).decode("ascii")


def safe(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace(
        "<", "\\u003c"
    )


def make(out, client=None):
    html = (web / "index.html").read_text()
    logo = "data:image/svg+xml;base64," + encode(web / "icon.svg")
    html = html.replace('href="icon.svg"', 'href="' + logo + '"')
    sdk = (web / "lib/telegram-web-app.js").read_text()
    html = html.replace(
        '<script src="lib/telegram-web-app.js"></script>',
        '<script>\n' + sdk.replace("</script", "<\\/script") + '\n</script>',
    )
    if client:
        html = html.replace("<html", """<!--
тише • автономная версия с поддержкой Telegram Mini Apps.
Откройте в браузере или разместите под именем index.html на HTTPS-хостинге.
Черновики и ответы сохраняются на устройстве. Для общей карты настройте сервер по DEPLOY.md.
Основной код приложения ищите ниже по комментарию «// src/app.js».
Не вставляйте токен бота в этот файл.
-->
<html""", 1)
    css = (web / "app.css").read_text()
    for f in (web / "still.webp", web / "pin.webp"):
        css = css.replace(f.name, "data:image/webp;base64," + encode(f))
    for f in (web / "fonts").iterdir():
        css = css.replace("fonts/" + f.name, "data:font/woff2;base64," + encode(f))
    css = (web / "lib/leaflet.css").read_text() + css
    html = re.sub('<link rel="stylesheet".*?\n', "", html).replace(
        "</head>", "<style>" + css + "</style></head>"
    )
    photos = json.loads((base / "src/credits.json").read_text())
    payload = {
        "CATALOG": json.loads((base / "catalog.json").read_text()),
        "LOGO": logo,
        "CHURCH": "data:image/svg+xml;base64," + encode(web / "moscow.svg"),
        "PICS": {
            str(row["file"]): "data:image/webp;base64," + encode(web / "images" / f"{row['file']}.webp")
            for row in photos.values()
        },
        "OFFLINE": {f.stem: encode(f) for f in (web / "atlas").glob("*.gz")},
    }
    script = "".join("window." + k + "=" + safe(v) + ";\n" for k, v in payload.items())
    script += (
        (web / "lib/leaflet.js").read_text() + "\n;" + (client or web / "app.js").read_text()
    )
    html = (
        html[: html.index('<script src="lib/leaflet.js"')]
        + "<script>"
        + script.replace("</script", "<\\/script")
        + "\n</script></body></html>"
    )
    out.write_text(html)


if __name__ == "__main__":
    make(Path(sys.argv[1] if len(sys.argv) > 1 else "tishe.html"),
         Path(sys.argv[2]) if len(sys.argv) > 2 else None)
