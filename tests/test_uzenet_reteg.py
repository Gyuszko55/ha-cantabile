"""2.10.0b2: a kártya üzenete (kérdés gombokkal) minden fedőréteg fölött van – a TV-ablak mögé nem kerülhet."""

import re
from pathlib import Path

CARD = Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www" / "cantabile-card.js"


def _z(src, cls):
    m = re.search(r"\." + cls + r" \{[^}]*z-index: (\d+)", src)
    assert m, cls
    return int(m.group(1))


def test_message_above_tv_window_and_matrix():
    src = CARD.read_text(encoding="utf-8")
    uz = _z(src, "uzreteg")
    for other in ("tvreteg", "mxreteg", "jelreteg"):
        assert uz > _z(src, other), other
