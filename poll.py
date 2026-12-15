"""Optional Telegram KeyboardButton transport for Pages. Runs on the owner's machine.
No web server, inbound ports, scheduled workflows or third-party accounts required.
"""

import contextlib
import hashlib
import hmac
import json
import os
import time
from urllib.error import HTTPError

import bot
import server
import github_places as gh
import community

PAGES = "https://apraushevaaaaaa.github.io/tishe_mini_app/"
BUTTON = "Открыть ТИШЕ"


def process(update, send):
    msg = update.get("message") or {}
    chat = msg.get("chat") or {}
    author = msg.get("from") or {}
    user = chat.get("id")
    update_id = update.get("update_id")
    if (
        chat.get("type") != "private"
        or type(user) != int
        or user <= 0
        or type(update_id) != int
        or author.get("id") != user
        or author.get("is_bot")
        or msg.get("forward_origin")
    ):
        return
    web = msg.get("web_app_data")
    command = (msg.get("text") or "").split()
    if not web and (
        not command or command[0].lower().split("@")[0] not in ("/start", "/add")
    ):
        return
    now = int(time.time())
    with contextlib.closing(server.db()) as c, c:
        if c.execute("SELECT 1 FROM bot_updates WHERE id=?", (update_id,)).fetchone():
            return
        response = {"chat_id": user}
        if not web:
            add = command[0].split("@")[0] == "/add" or command[1:] == ["add"]
            response.update(
                text="Откройте анкету кнопкой ниже." if add else bot.GREETING,
                reply_markup={
                    "keyboard": [
                        [
                            {
                                "text": BUTTON,
                                "web_app": {
                                    "url": PAGES
                                    + "?via=keyboard"
                                    + ("&add=1" if add else "")
                                },
                            }
                        ]
                    ],
                    "resize_keyboard": True,
                },
            )
        else:
            # Trust only the sender from the private Bot API update. All form fields are untrusted.
            owner = (
                "tg-"
                + hmac.new(
                    server.BOT.encode(), str(user).encode(), hashlib.sha256
                ).hexdigest()
            )
            try:
                raw = web["data"]
                community.check(type(raw) == str and len(raw.encode()) <= 4096)
                payload = json.loads(raw)
                community.check(type(payload) == dict and "photo" not in payload)
                result = gh.submit(
                    c, server.CAT, owner, payload, now * 1000, server.published(c)
                )
                c.commit()
                if result["status"] == "pending":
                    response["text"] = "Запись на проверке. Пока её нет на общей карте."
                else:
                    response["text"] = (
                        "Место добавлено на общую карту."
                        if result["created"]
                        else "Оценка добавлена в карточку места."
                    ) + " Обновление карты может занять несколько минут."
                    response["reply_markup"] = {
                        "inline_keyboard": [
                            [
                                {
                                    "text": "Посмотреть место",
                                    "web_app": {
                                        "url": PAGES + "?place=" + result["place"]
                                    },
                                }
                            ]
                        ]
                    }
            except gh.Unavailable as exc:
                c.rollback()
                print("Нет подтверждения записи.", str(exc), flush=True)
                response["text"] = (
                    "Нет подтверждения от GitHub. Проверьте карту позже. Повторно отправлять те же ответы не нужно."
                )
            except (TypeError, KeyError, ValueError, RecursionError, OverflowError):
                c.rollback()
                response["text"] = (
                    "Не удалось принять анкету. Проверьте поля и лимит отправок. Откройте /add для повторной попытки."
                )
        send("sendMessage", response)
        c.execute("DELETE FROM bot_updates WHERE received<?", (now - 7 * 86400,))
        c.execute("INSERT OR IGNORE INTO bot_updates VALUES (?,?)", (update_id, now))


def configure():
    gh.load_settings()
    server.BOT = os.getenv("TELEGRAM_BOT_TOKEN", "")
    if not (gh.enabled() and server.BOT and os.getenv("TISHE_GITHUB_TOKEN")):
        raise SystemExit(
            "Настройте три параметра в .env по инструкции GITHUB_PLACES.md."
        )
    if server.telegram("getWebhookInfo", {}).get("url"):
        raise SystemExit(
            "У бота есть webhook. Он не изменён. Используйте серверный режим."
        )
    server.setup()
    with contextlib.closing(server.db()) as c:
        gh.flush(c, server.CAT, force=True)


def run():
    offset = None
    retry_at = 0
    while True:
        try:
            if time.monotonic() >= retry_at:
                retry_at = time.monotonic() + 60
                try:
                    with contextlib.closing(server.db()) as c:
                        gh.flush(c, server.CAT)
                except gh.Unavailable as e:
                    print("Отложена синхронизация.", str(e), flush=True)
            data = {"timeout": 25, "allowed_updates": ["message"]}
            if offset is not None:
                data["offset"] = offset
            for update in server.telegram("getUpdates", data):
                try:
                    process(update, server.telegram)
                except HTTPError as exc:
                    if exc.code not in (400, 403):
                        raise
                    print("Telegram не смог доставить ответ.", flush=True)
                offset = update["update_id"] + 1
        except HTTPError as exc:
            if exc.code in (401, 409):
                raise SystemExit(
                    "Проверьте токен и отсутствие второго обработчика Telegram."
                )
            time.sleep(10)
        except (OSError, ValueError):
            time.sleep(10)


if __name__ == "__main__":
    try:
        configure()
        print("Бот ожидает сообщения. Для остановки нажмите Ctrl+C.", flush=True)
        run()
    except KeyboardInterrupt:
        pass
    except gh.Unavailable as exc:
        raise SystemExit(str(exc))
    except Exception:
        raise SystemExit(
            "Проверьте .env, сеть, доступ к Telegram и локальную базу. Данные не выводятся."
        ) from None
