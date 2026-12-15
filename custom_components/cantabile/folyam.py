"""Saját folyam (2.10.0): a kazetta számait a Cantabile egyetlen, folyamatos hangfolyammá kódolja.

A lejátszó (első lépésben a Cast-os Cantabile TV-oldal) egyetlen címet kap: `/api/cantabile/flow/<kulcs>.mp3|.flac`.
A számokat egyenként egy-egy ffmpeg nyers PCM-mé (44,1 kHz, 16 bit, sztereó) bontja, ezt egy közös kódoló ffmpeg
folyamatos MP3-má vagy FLAC-ká fűzi – a számok között nincs szünet, és a lejátszónak nem kell címet váltania.

Minden szám előtt a folyam bejelenti, hol kezdődik a folyamban (szakasz: a szám „nulla” pontja a folyam idejében, a
pontos bájtszámból számolva) és mik az adatai; a TV-oldal az audioelem idejéből tudja, melyik szakasz szól. A kódolás
legfeljebb ELORE másodperccel jár a lejátszás előtt (szünetben megáll), így a léptetés / tekerés – ami új folyamot
indít a kért ponttól – nem terheli feleslegesen a gépet.

Ha ugyanarra a címre új kérés jön (a böngésző újrakapcsolódik), a folyam elölről, ugyanazokkal a számokkal indul: a
szakaszok kezdete bájtpontosan ugyanaz, így a már bejelentett lista érvényes marad.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import secrets
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

FOLYAM_URL = "/api/cantabile/flow"
RATE = 44100
CSATORNA = 2
BPS = RATE * CSATORNA * 2           # bájt / mp a nyers PCM-ben
ELORE = 20.0                        # mp: ennyivel járhat a kódolás a lejátszás előtt
DARAB = 65536
# formátum → (kódoló kapcsolói, tartalomtípus)
FORMATUMOK: dict[str, tuple[list[str], str]] = {
    "mp3": (["-c:a", "libmp3lame", "-b:a", "320k", "-f", "mp3"], "audio/mpeg"),
    "flac": (["-c:a", "flac", "-compression_level", "5", "-f", "flac"], "audio/flac"),
}


@dataclass
class Szakasz:
    """Egy szám a folyamban. `start`: a szám nulla pontja a folyam idejében (mp; az első szám köztes pontról indulhat,
    ilyenkor negatív), `eltol`: ahonnan a szám a folyamban kezdődik (mp, a számon belül)."""

    n: int
    mcid: str
    src: str                        # a fájl aláírt /media/… címe (a kártya erről ismeri fel a számot)
    fajl: str
    meta: dict[str, Any]
    eltol: float = 0.0
    start: float = 0.0

    def oldalnak(self) -> dict[str, Any]:
        return {"n": self.n, "start": round(self.start, 3), "meta": self.meta}


# feloldó: zene-azonosító → (aláírt /media cím, helyi fájl, adatok) vagy None, ha nem helyi fájl
Feloldo = Callable[[str], Awaitable[tuple[str, str, dict[str, Any]] | None]]


@dataclass
class _Tetel:
    mcid: str
    eltol: float
    adat: tuple[str, str, dict[str, Any]] | None = None
    kesz: bool = False


class Folyam:
    """Egy lejátszó egy folyama: a sorrend számai a kért ponttól, a bejelentett szakaszokkal."""

    def __init__(self, hass: HomeAssistant, sorrend: Any, formatum: str, feloldo: Feloldo,
                 uj_szakasz: Callable[[Szakasz], None], kezdet: float = 0.0) -> None:
        self.hass = hass
        self.kulcs = secrets.token_hex(10)
        self.formatum = formatum if formatum in FORMATUMOK else "mp3"
        self.sorrend = sorrend
        self._feloldo = feloldo
        self._uj = uj_szakasz
        self._kezdet = max(0.0, float(kezdet))
        self._tetelek: list[_Tetel] = []        # a folyam számai a sorrendből (újrakapcsolódáskor ugyanezek jönnek)
        self._vege_sor = False
        self.szakaszok: list[Szakasz] = []      # bejelentett szakaszok (n szerint)
        self.leallitva = False
        self._gen = 0                           # a legutóbbi kérés sorszáma (a régebbi kiszolgálás leáll)
        self._t0: float | None = None
        self._szunet_ossz = 0.0
        self._szunet_kezd: float | None = None

    # ---- a lejátszó felől ----
    def cim(self) -> str:
        from .tv import ALAIRAS  # noqa: PLC0415

        return async_sign_path(self.hass, f"{FOLYAM_URL}/{self.kulcs}.{self.formatum}", ALAIRAS)

    def leallit(self) -> None:
        self.leallitva = True
        self._gen += 1
        folyamok(self.hass).pop(self.kulcs, None)

    def szunet(self, be: bool) -> None:
        """A lejátszó szünetel / folytatja: a kódolás előnye addig nem nő."""
        most = time.monotonic()
        if be and self._szunet_kezd is None:
            self._szunet_kezd = most
        elif not be and self._szunet_kezd is not None:
            self._szunet_ossz += most - self._szunet_kezd
            self._szunet_kezd = None

    async def elokeszit(self) -> Szakasz | None:
        """Az első lejátszható szám feloldva (a lejátszó ezzel indul); None, ha a sorrend elején nincs helyi fájl."""
        for i in range(50):                     # legfeljebb ennyi nem helyi számot ugrik át az elején
            t = await self._tetel(i)
            if t is None:
                return None
            if t.adat is not None:
                src, fajl, meta = t.adat
                return Szakasz(i, t.mcid, src, fajl, meta, t.eltol, -t.eltol)
        return None

    # ---- a sorrend ----
    async def _tetel(self, i: int) -> _Tetel | None:
        while len(self._tetelek) <= i:
            if self._vege_sor:
                return None
            try:
                mcid = next(self.sorrend)
            except StopIteration:
                self._vege_sor = True
                return None
            self._tetelek.append(_Tetel(mcid, self._kezdet if not self._tetelek else 0.0))
        t = self._tetelek[i]
        if not t.kesz:
            try:
                t.adat = await self._feloldo(t.mcid)
            except Exception:  # noqa: BLE001 – egy hibás szám ne állítsa le a folyamot
                _LOGGER.warning("Cantabile-folyam: a(z) %s nem oldható fel, kimarad", t.mcid, exc_info=True)
                t.adat = None
            t.kesz = True
        return t

    # ---- ütemezés ----
    def _eltelt(self) -> float:
        if self._t0 is None:
            return 0.0
        most = time.monotonic()
        szunet = self._szunet_ossz + (most - self._szunet_kezd if self._szunet_kezd is not None else 0.0)
        return most - self._t0 - szunet

    # ---- kiszolgálás ----
    async def kiszolgal(self, request: web.Request) -> web.StreamResponse:
        self._gen += 1
        gen = self._gen
        kodolo, tipus = FORMATUMOK[self.formatum]
        try:
            enc = await asyncio.create_subprocess_exec(
                "ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", str(CSATORNA), "-i", "pipe:0",
                *kodolo, "pipe:1", stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        except OSError:
            return web.Response(status=503)
        ki = web.StreamResponse(status=200, headers={"Content-Type": tipus, "Cache-Control": "no-cache"})
        await ki.prepare(request)
        self._t0, self._szunet_ossz, self._szunet_kezd = None, 0.0, None

        async def masol() -> None:
            assert enc.stdout is not None
            while darab := await enc.stdout.read(DARAB):
                await ki.write(darab)
                if self._t0 is None:
                    self._t0 = time.monotonic()   # az első kiküldött bájttól számol

        iro = asyncio.create_task(masol())
        dec: asyncio.subprocess.Process | None = None
        irt = 0                                  # a kódolónak átadott PCM-bájtok
        try:
            i = 0
            while gen == self._gen and not self.leallitva and not iro.done():
                t = await self._tetel(i)
                if t is None:
                    break
                if t.adat is None:
                    i += 1
                    continue
                src, fajl, meta = t.adat
                dec = await asyncio.create_subprocess_exec(
                    "ffmpeg", "-v", "error", *(["-ss", f"{t.eltol:.2f}"] if t.eltol > 0.05 else []), "-i", fajl,
                    "-vn", "-map", "0:a:0", "-f", "s16le", "-ar", str(RATE), "-ac", str(CSATORNA), "pipe:1",
                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
                assert dec.stdout is not None and enc.stdin is not None
                elso = True
                while darab := await dec.stdout.read(DARAB):
                    if gen != self._gen or self.leallitva or iro.done():
                        break
                    if elso:
                        elso = False
                        sz = Szakasz(i, t.mcid, src, fajl, meta, t.eltol, irt / BPS - t.eltol)
                        if not any(s.n == i for s in self.szakaszok):
                            self.szakaszok.append(sz)
                            self._uj(sz)
                    enc.stdin.write(darab)
                    await enc.stdin.drain()
                    irt += len(darab)
                    while irt / BPS - self._eltelt() > ELORE and gen == self._gen and not self.leallitva and not iro.done():
                        await asyncio.sleep(0.25)
                if elso:
                    _LOGGER.warning("Cantabile-folyam: a(z) %s nem dekódolható, kimarad", fajl)
                with contextlib.suppress(ProcessLookupError):
                    if dec.returncode is None:
                        dec.kill()
                await dec.wait()
                dec = None
                i += 1
            if enc.stdin is not None and not enc.stdin.is_closing():
                enc.stdin.close()
            if gen == self._gen and not self.leallitva:
                await iro                        # a kódoló kiüríti a maradékot, a folyam véget ér
        except (ConnectionResetError, BrokenPipeError):
            pass                                 # a lejátszó leállt / másra váltott
        finally:
            iro.cancel()
            with contextlib.suppress(BaseException):
                await iro
            for p in (dec, enc):
                if p is not None and p.returncode is None:
                    with contextlib.suppress(ProcessLookupError):
                        p.kill()
                    with contextlib.suppress(Exception):
                        await p.wait()
        return ki


def folyamok(hass: HomeAssistant) -> dict[str, Folyam]:
    return hass.data[DOMAIN].setdefault("folyamok", {})


def bejegyez(hass: HomeAssistant, fl: Folyam) -> None:
    folyamok(hass)[fl.kulcs] = fl


class FolyamNezet(HomeAssistantView):
    """A folyam címe (aláírt link; a lejátszó bejelentkezés nélkül kéri)."""

    url = FOLYAM_URL + "/{v}"
    name = "api:cantabile:flow"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    def _folyam(self, v: str) -> Folyam | None:
        kulcs, _, kit = v.partition(".")
        fl = folyamok(self.hass).get(kulcs)
        return fl if fl and kit == fl.formatum and not fl.leallitva else None

    async def head(self, request: web.Request, v: str) -> web.StreamResponse:
        fl = self._folyam(v)
        if not fl:
            return web.Response(status=404)
        return web.Response(status=200, headers={"Content-Type": FORMATUMOK[fl.formatum][1], "Cache-Control": "no-cache"})

    async def get(self, request: web.Request, v: str) -> web.StreamResponse:
        fl = self._folyam(v)
        if not fl:
            return web.Response(status=404)
        return await fl.kiszolgal(request)


def regisztral(hass: HomeAssistant) -> None:
    hass.http.register_view(FolyamNezet(hass))
