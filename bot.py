"""Private Telegram webhook and explicit operator commands. Never print tokens."""

import hmac
import os
import re
import time
from urllib.parse import urlsplit

GREETING = """Привет! Это ТИШЕ.

Город может быть комфортным именно для тебя.

Находи кафе, музеи, парки и другие места с подходящим уровнем шума, освещения и количеством людей.

Выбирай, куда пойти, в своём ритме"""
PATH = "/telegram/webhook"
SECRET = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
SCHEMA = "CREATE TABLE IF NOT EXISTS bot_updates(id INTEGER PRIMARY KEY, received INTEGER NOT NULL)"


def authorize(header):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{32,256}", SECRET) or not hmac.compare_digest(
        SECRET.encode(), header.encode()
    ):
        raise PermissionError


def app_url(url):
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.hostname in ("example.org", "localhost")
    ):
        raise ValueError("Укажите действующий MINI_APP_URL с HTTPS")
    return url


def handle(c, update, url, send, username):
    ident = update.get("update_id")
    msg = update.get("message") or {}
    chat = msg.get("chat") or {}
    command = (msg.get("text") or "").split(maxsplit=1)
    if (
        type(ident) is not int
        or chat.get("type") != "private"
        or type(chat.get("id")) is not int
        or not command
        or command[0].lower() not in ("/start", "/start@" + username.lower())
    ):
        return
    now = int(time.time())
    c.execute("DELETE FROM bot_updates WHERE received<?", (now - 7 * 86400,))
    if c.execute(
        "INSERT OR IGNORE INTO bot_updates VALUES (?,?)", (ident, now)
    ).rowcount:
        send(
            "sendMessage",
            {
                "chat_id": chat["id"],
                "text": GREETING,
                "reply_markup": {
                    "inline_keyboard": [
                        [{"text": "Открыть ТИШЕ", "web_app": {"url": app_url(url)}}]
                    ]
                },
            },
        )


if __name__ == "__main__":
    import argparse
    import server

    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["status", "register"])
    args = parser.parse_args()
    if not server.BOT:
        raise SystemExit("Задайте TELEGRAM_BOT_TOKEN на сервере.")
    try:
        if args.command == "register":
            authorize(SECRET)
            site = urlsplit(app_url(server.APP_URL))
            server.telegram(
                "setWebhook",
                {
                    "url": f"https://{site.netloc}{PATH}",
                    "secret_token": SECRET,
                    "allowed_updates": ["message"],
                },
            )
        info = server.telegram("getWebhookInfo", {})
        print(
            "Webhook",
            (
                "настроен для ТИШЕ"
                if info["url"] == server.APP_URL.rstrip("/") + PATH
                else "установлен другой адрес"
                if info["url"]
                else "не задан"
            ),
            "В очереди",
            info["pending_update_count"],
            "Последняя ошибка",
            info.get("last_error_message", "—"),
        )
    except Exception:
        raise SystemExit(
            "Проверьте доступ к Telegram, HTTPS-адрес, токен и секрет webhook."
        )
