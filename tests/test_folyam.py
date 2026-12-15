"""2.10.0: saját folyam – a számok egyetlen, hézag nélküli hangfolyammá fűzve (folyam.py).

A próbához kitalált, rövid szinuszos hangfájlok készülnek (ffmpeg kell hozzá; ha nincs, a tesztek kimaradnak).
"""

import asyncio
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer

from custom_components.cantabile import folyam

FFMPEG = shutil.which("ffmpeg")
pytestmark = pytest.mark.skipif(FFMPEG is None, reason="nincs ffmpeg")
KARTYA = Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www"


def _hang(ut: Path, mp: float, hz: int, rate: int = 44100, kit: str = "flac") -> str:
    f = ut / f"proba_{hz}.{kit}"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"sine=frequency={hz}:sample_rate={rate}:duration={mp}",
                    "-ac", "2", str(f)], check=True)
    return str(f)


class _Sor:
    """Egyszerű sorrend (mint a runtime.Sorrend): a számok egyszer, a kezdő számtól."""

    def __init__(self, szamok: list[str]) -> None:
        self.szamok, self._i, self.most = szamok, 0, None

    def __iter__(self):
        return self

    def __next__(self) -> str:
        if self._i >= len(self.szamok):
            raise StopIteration
        self._i += 1
        return self.szamok[self._i - 1]


async def _letolt(fl: folyam.Folyam) -> bytes:
    async def kezelo(request: web.Request) -> web.StreamResponse:
        return await fl.kiszolgal(request)

    app = web.Application()
    app.router.add_get("/f", kezelo)
    srv = TestServer(app)
    await srv.start_server()
    try:
        async with ClientSession() as s, s.get(srv.make_url("/f")) as v:
            assert v.status == 200
            return await v.read()
    finally:
        await srv.close()


def _pcm_hossz(adat: bytes, tmp: Path) -> float:
    f = tmp / "ki.bin"
    f.write_bytes(adat)
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "s16le", "-ar", "44100", "-ac", "2", "pipe:1"],
                         capture_output=True, check=True).stdout
    return len(pcm) / folyam.BPS


def _folyam(tmp: Path, fajlok: dict[str, str], formatum: str, kezdet: float = 0.0, kimarad: set[str] | None = None):
    bejelentve: list[folyam.Szakasz] = []

    async def feloldo(mcid: str):
        if kimarad and mcid in kimarad:
            return None
        return f"/media/local/{mcid}", fajlok[mcid], {"title": mcid}

    hass = SimpleNamespace(data={"cantabile": {}})
    fl = folyam.Folyam(hass, _Sor(list(fajlok)), formatum, feloldo, bejelentve.append, kezdet)
    return fl, bejelentve


@pytest.mark.parametrize("formatum", ["mp3", "flac"])
def test_harom_szam_egy_folyamban_hezag_nelkul(tmp_path, formatum):
    # két 44,1 kHz-es és egy 48 kHz-es (átmintavételezett) szám
    fajlok = {"a": _hang(tmp_path, 2.0, 440), "b": _hang(tmp_path, 1.5, 660, kit="mp3"), "c": _hang(tmp_path, 1.0, 880, rate=48000)}
    fl, bej = _folyam(tmp_path, fajlok, formatum)
    adat = asyncio.run(_letolt(fl))
    assert [s.mcid for s in bej] == ["a", "b", "c"]
    # a szakaszok kezdete a pontos PCM-hosszból: 0, 2,0, 3,5 (az MP3-forrás kódolói késleltetését az ffmpeg levágja)
    assert bej[0].start == 0
    assert bej[1].start == pytest.approx(2.0, abs=0.01)
    assert bej[2].start == pytest.approx(3.5, abs=0.03)
    # a kimenet hossza a számok összege: nincs csend a számok között (MP3-nál a kódoló pár ezredmásodpercnyi párnája)
    assert _pcm_hossz(adat, tmp_path) == pytest.approx(4.5, abs=0.1)


def test_koztes_pontrol_indul(tmp_path):
    fajlok = {"a": _hang(tmp_path, 3.0, 440), "b": _hang(tmp_path, 1.0, 660)}
    fl, bej = _folyam(tmp_path, fajlok, "flac", kezdet=1.0)
    adat = asyncio.run(_letolt(fl))
    # az első szám 1 mp-től: a nulla pontja a folyamban −1, a második szám 2 mp-nél kezdődik
    assert bej[0].start == pytest.approx(-1.0) and bej[0].eltol == 1.0
    assert bej[1].start == pytest.approx(2.0, abs=0.02)
    assert _pcm_hossz(adat, tmp_path) == pytest.approx(3.0, abs=0.05)


def test_nem_helyi_szam_kimarad(tmp_path):
    fajlok = {"a": _hang(tmp_path, 1.0, 440), "web": "", "b": _hang(tmp_path, 1.0, 660)}
    fl, bej = _folyam(tmp_path, fajlok, "flac", kimarad={"web"})
    asyncio.run(_letolt(fl))
    assert [(s.n, s.mcid) for s in bej] == [(0, "a"), (2, "b")]
    assert bej[1].start == pytest.approx(1.0, abs=0.02)


def test_elokeszit_es_ujrakapcsolodas(tmp_path):
    fajlok = {"a": _hang(tmp_path, 1.0, 440), "b": _hang(tmp_path, 1.0, 660)}
    fl, bej = _folyam(tmp_path, fajlok, "mp3")

    async def fut():
        elso = await fl.elokeszit()
        assert elso.mcid == "a" and elso.start == 0
        await _letolt(fl)
        await _letolt(fl)                     # a böngésző újra kéri: ugyanazok a számok, ugyanott, nem jelenti be újra
    asyncio.run(fut())
    assert [s.mcid for s in bej] == ["a", "b"]


def test_leallitott_folyam_nem_szolgalhato_ki(tmp_path):
    fajlok = {"a": _hang(tmp_path, 1.0, 440)}
    fl, _ = _folyam(tmp_path, fajlok, "mp3")
    folyam.bejegyez(fl.hass, fl)
    nezet = folyam.FolyamNezet(fl.hass)
    assert nezet._folyam(f"{fl.kulcs}.mp3") is fl
    assert nezet._folyam(f"{fl.kulcs}.flac") is None          # más formátum nem kérhető
    fl.leallit()
    assert nezet._folyam(f"{fl.kulcs}.mp3") is None


def test_tv_oldal_kezeli_a_folyamot():
    tv = (KARTYA / "cantabile-tv.js").read_text("utf-8")
    kartya = (KARTYA / "cantabile-card.js").read_text("utf-8")
    assert '"flow"' in kartya.split("const TV_KEPES")[1].split("\n")[0], "a TV-oldal jelzi, hogy ismeri a folyamot"
    assert 'm.cmd === "flow_add"' in tv and "_flowKovet()" in tv
    assert "flow: this._flowI" in tv


def test_tv_lejatszo_a_szakaszbol_mutat():
    """A TV-lejátszó a folyam idejéből a szóló szám adatait és a számon belüli időt adja."""
    from custom_components.cantabile.media_player import CantabileTv

    lj = CantabileTv.__new__(CantabileTv)
    hass = SimpleNamespace(data={"cantabile": {}})
    sor = _Sor(["a", "b"])
    fl = folyam.Folyam(hass, sor, "mp3", None, lambda sz: None)
    fl.szakaszok = [folyam.Szakasz(0, "a", "/media/local/a.flac", "/x/a.flac", {"title": "A", "duration": 200.0}, 30.0, -30.0),
                    folyam.Szakasz(1, "b", "/media/local/b.flac", "/x/b.flac", {"title": "B", "duration": 100.0}, 0.0, 170.0)]
    lj.dlna, lj._folyam, lj._szakasz_i, lj._meta, lj._mcid, lj._hossz = False, fl, 0, fl.szakaszok[0].meta, "a", 200.0
    lj._poz, lj._cue_i, lj._tukor = 10.0, None, None
    assert lj.media_title == "A" and lj.media_position == 40.0            # 30 mp-től indult, 10 mp-e szól
    lj._szakasz_valt(1)
    lj._poz = 175.0
    assert lj.media_title == "B" and lj.media_duration == 100.0 and lj.media_position == 5.0
    assert sor.most == "b", "a sorozatlejátszó a szóló számtól léptet"
    lj._szakasz_valt(7)                                                   # ismeretlen szakasz: nem vált
    assert lj.media_title == "B"


def test_tv_jelentes_elfogadja_a_folyam_sorszamat():
    """2.10.0b1 élő hiba: a TV-oldal jelentésében a `flow` mezőt a séma elutasította (invalid_format)."""
    from custom_components.cantabile import tv

    sema = tv.ws_report._ws_schema
    msg = sema({"id": 1, "type": "cantabile/tv/report", "tv": "media_player.cantabile_tv_proba", "state": "playing",
                "position": 12.5, "duration": None, "src": "/api/cantabile/flow/x.mp3", "flow": 2})
    assert msg["flow"] == 2
