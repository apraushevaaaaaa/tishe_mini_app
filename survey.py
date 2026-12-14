"""Public Google Form snapshot. Never submit to Google on a visitor's behalf."""
import json
from pathlib import Path

FORM = json.loads(Path(__file__).with_name("survey.json").read_text())
FIELDS = FORM["questions"]


def validate(raw):
    if not isinstance(raw, dict):
        raise ValueError
    answers = {}
    for key, q in FIELDS.items():
        multi = q["type"] == "checkbox"
        value = raw.get(key, [] if multi else "")
        if multi:
            if (not isinstance(value, list) or len(value) > len(q["options"])
                or any(not isinstance(x, str) or x not in q["options"] for x in value)
                or len(set(value)) != len(value)):
                raise ValueError
        else:
            if not isinstance(value, str):
                raise ValueError
            value = value.strip()
            if "options" in q and value and value not in q["options"]:
                raise ValueError
            if len(value) > q.get("limit", 300):
                raise ValueError
        if q["required"] and not value:
            raise ValueError
        answers[key] = value
        if q.get("other") and "Другое" in (value if multi else [value]):
            other = key + "Other"
            text = raw.get(other)
            if not isinstance(text, str) or not 1 <= len(text.strip()) <= 500:
                raise ValueError
            answers[other] = text.strip()
    if raw.keys() - answers.keys():
        raise ValueError
    return answers


def public_allowed(a):
    return a["permission"] == FIELDS["permission"]["options"][0]


def summary(a, ident, city):
    """Only predefined answers go into the public sensory details."""
    def label(key, value=None):
        q = FIELDS[key]
        val = a[key] if value is None else value
        return q["labels"][q["options"].index(val)] if val else ""

    sounds = a["sounds"]
    return dict(
        id=ident, consent=True, survey=True, pname=a["place"], pcity=city, paddr=a["location"],
        pkind=label("kind"), pperiod=label("period"), pnoise=label("noise"),
        plight=label("light"), pcrowd=label("crowd"),
        pmusic="Отмечена" if "Музыка" in sounds else "Не отмечена" if sounds and "Не помню" not in sounds else "Нет данных",
        pquiet="Да" if a["quiet"] in FIELDS["quiet"]["options"][:2] else "Нет" if a["quiet"] == FIELDS["quiet"]["options"][2] else "Не знаю",
        pnote=a["note"], sound=", ".join(label("sounds", x) for x in sounds),
        flicker=label("flicker"), smell=label("smell"), navigation=label("navigation"),
        quietDetail=label("quiet"), recency=a["recency"], comfort=a["comfort"],
        aids=", ".join(a["aids"]),
    )
