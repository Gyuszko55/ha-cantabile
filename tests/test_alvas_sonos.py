"""2.10.0b3: a Sonos-alvásidőzítő lejártakor a bejegyzés kikerül (eddig a következő beállításig aktívnak látszott),
és a kártya PLAY gombja a leállított hangszóró utolsó adóját indítja újra. Futó HA nélkül, kitalált adatokkal."""

import asyncio
import re
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace

from custom_components.cantabile import runtime as rtm

KARTYA = Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www" / "cantabile-card.js"


def _rt(monkeypatch):
    idozitok, jelek, hivasok = [], [], []

    def call_later(hass, mp, fn):
        idozitok.append((mp, fn))
        return lambda: idozitok.remove((mp, fn)) if (mp, fn) in idozitok else None

    async def async_call(*a, **k):
        hivasok.append(a)

    monkeypatch.setattr(rtm, "async_call_later", call_later)
    monkeypatch.setattr(rtm, "async_dispatcher_send", lambda hass, sig: jelek.append(sig))
    monkeypatch.setattr(rtm, "sonos_e", lambda hass, e: True)
    rt = object.__new__(rtm.Cantabile)
    rt.hass = SimpleNamespace(services=SimpleNamespace(async_call=async_call))
    rt.sleep, rt._alvas = {}, {}
    return rt, idozitok, jelek, hivasok


def test_sonos_idozito_lejartakor_kikerul(monkeypatch):
    rt, idozitok, jelek, hivasok = _rt(monkeypatch)
    asyncio.run(rt.set_sleep("media_player.halo", 60))
    assert "media_player.halo" in rt.sleep and hivasok[0][:2] == ("sonos", "set_sleep_timer")
    assert len(idozitok) == 1 and 3600 <= idozitok[0][0] <= 3602
    idozitok[0][1](None)                       # lejárt
    assert rt.sleep == {} and jelek[-1] == rtm.SIGNAL_SLEEP and rt._alvas == {}


def test_sonos_idozito_ujrabeallitasnal_a_regi_lejarat_nem_torol(monkeypatch):
    rt, idozitok, _jelek, _h = _rt(monkeypatch)
    asyncio.run(rt.set_sleep("media_player.halo", 30))
    regi = idozitok[0][1]
    asyncio.run(rt.set_sleep("media_player.halo", 60))   # a régi lejárat-figyelő lemondva
    assert len(idozitok) == 1
    regi(None)                                 # ha mégis lefutna: az új bejegyzést nem törli
    assert "media_player.halo" in rt.sleep


def test_visszaallitasnal_sonosra_is_van_lejarat(monkeypatch):
    rt, idozitok, _j, _h = _rt(monkeypatch)
    vege = rtm.dt_util.utcnow() + timedelta(minutes=10)
    rt.restore_sleep({"media_player.halo": vege.isoformat(), "media_player.regi": "2020-01-01T00:00:00+00:00"})
    assert list(rt.sleep) == ["media_player.halo"] and len(idozitok) == 1


def test_kartya_play_allo_hangszoron_az_utolso_adot_inditja():
    src = KARTYA.read_text(encoding="utf-8")
    assert re.search(r"_adoIndex\(hsz, alloIs = false\) \{\s*const s = this\._allapot\(hsz\);\s*if \(!s \|\| \(!alloIs && !SZOL\(s\)\)\) return -1;", src)
    blokk = src[src.index("if (SZOL(s) && this._adoIndex(hsz) < 0) return;"):]
    blokk = blokk[: blokk.index("return this._polcNyit();")]
    assert "this._adoIndex(hsz, true)" in blokk and "return this._hangol(ai)" in blokk
    assert blokk.index("_hangol(ai)") < blokk.index("if (kaz) return this._betolt(kaz)")
