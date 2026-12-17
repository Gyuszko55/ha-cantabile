"""2.10.0b4: rádió tükrözésekor a TV-oldal az előadót mutatja (az állomás az album sorába kerül), a dalszöveg rádiónál
is megjelenik, és az adó formátuma (kodek, kHz, kbps) is látszik. Futó HA nélkül, kitalált adatokkal."""

import asyncio
from pathlib import Path

from custom_components.cantabile import media_player as mp
from custom_components.cantabile import vu

TV = Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www" / "cantabile-tv.js"


def test_radio_formatum_cim_es_gyorstar(monkeypatch):
    hivas = []

    async def vizsgal(cim):
        hivas.append(cim)
        return {"kodek": "MP3", "khz": 44.1, "bit": None, "kbps": 128}

    monkeypatch.setattr(vu, "formatum_vizsgal", vizsgal)
    mp._RADIO_FORMATUM.clear()
    assert asyncio.run(mp._radio_formatum("x-rincon-mp3radio://http://radio.example.org:8000/")) == {"codec": "MP3", "rate": 44100, "kbps": 128}
    assert asyncio.run(mp._radio_formatum("x-rincon-mp3radio://radio.example.org:8000/;"))["kbps"] == 128
    assert hivas == ["http://radio.example.org:8000/"]                    # a második a gyorstárból
    assert asyncio.run(mp._radio_formatum("x-sonosapi-stream:s1234?sid=254")) == {}   # nem URL: nem vizsgál


def test_radio_formatum_hibanal_ures(monkeypatch):
    async def hibas(cim):
        raise OSError("nincs ffprobe")

    monkeypatch.setattr(vu, "formatum_vizsgal", hibas)
    mp._RADIO_FORMATUM.clear()
    assert asyncio.run(mp._radio_formatum("https://radio.example.org/stream")) == {}


def test_tv_oldal_radio_eloado_allomas_dalszoveg():
    src = TV.read_text(encoding="utf-8")
    assert 'radio ? (m.title ? m.artist || m.station || "" : "")' in src          # előadó, ha van; különben az állomás
    assert "[allomasSor, m.album, m.year]" in src                                  # az állomás az album sorában
    dsz = src[src.index("async _dszKer(m, radio)"):]
    dsz = dsz[: dsz.index("let v = null;")]
    assert "if (!this._dszBe || !this._h) return;" in dsz and "|| radio ||" not in dsz   # rádiónál is keres
    assert "if (radio) return;" in dsz                                             # rádiónál nincs „nem találtam” felirat
    assert "this._hossz || z.hossz" in src                                         # sima szövegnél a szolgáltató hossza
