"""2.9.2: a rádió által sugárzott cím (ICY StreamTitle) a webrádió-kijelzőn és a skálán."""

import asyncio
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from custom_components.cantabile import vu

KARTYA = (Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www" / "cantabile-card.js").read_text("utf-8")


def test_streamtitle_kodlapok():
    assert vu.icy_szoveg(b"StreamTitle='Def Leppard - Pour Some Sugar On Me';StreamUrl='';") == "Def Leppard - Pour Some Sugar On Me"
    assert vu.icy_szoveg("StreamTitle='Hírek - Manna FM';".encode("cp1250")) == "Hírek - Manna FM", "régi magyar adó (cp1250)"
    assert vu.icy_szoveg("StreamTitle='Zenében első!';".encode()) == "Zenében első!"
    assert vu.icy_szoveg(b"") == ""


class _Tartalom:
    def __init__(self, adat: bytes) -> None:
        self.adat = adat

    async def readexactly(self, n: int) -> bytes:
        ki, self.adat = self.adat[:n], self.adat[n:]
        return ki


class _Valasz:
    def __init__(self, fej: dict, adat: bytes) -> None:
        self.headers, self.content = fej, _Tartalom(adat)

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


def _cim(fej: dict, adat: bytes):
    sess = SimpleNamespace(get=lambda *a, **k: _Valasz(fej, adat))
    with patch("homeassistant.helpers.aiohttp_client.async_get_clientsession", return_value=sess):
        return asyncio.run(vu.icy_cim(None, "http://x/stream"))


def test_icy_blokk_olvasasa():
    meta = b"StreamTitle='Michael Sembello - Maniac';"
    meta += b"\0" * (-len(meta) % 16)
    assert _cim({"icy-metaint": "8"}, b"12345678" + bytes([len(meta) // 16]) + meta) == "Michael Sembello - Maniac"
    assert _cim({}, b"") is None, "nincs icy-metaint: az adó nem küld címet"
    assert _cim({"icy-metaint": str(10 ** 7)}, b"") is None, "túl nagy blokk: nem olvassa"


def test_a_kartya_hasznalja():
    assert 'if ("icy" in m) { this._icy = m.icy || null;' in KARTYA
    assert "this._icy !== nev) dc = this._icy" in KARTYA, "webrádió-kijelző"
    assert '|| (radioSzol && this._icy) || ""' in KARTYA, "a skála felirata is"
