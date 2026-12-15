"""A Cantabile választói: a TV-oldal kinézete (tv_kinezet.py) és a lejátszási mód (közvetlen / saját folyam, folyam.py)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import tv_kinezet
from .const import MOD_KOZVETLEN, MODOK, UID_PLAYBACK_MODE, UID_TV_VISUAL
from .entity import CantabileEntity


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([TvKinezet(entry), LejatszasiMod(entry)])


class TvKinezet(CantabileEntity, SelectEntity):
    _attr_translation_key = "tv_visual"
    _attr_icon = "mdi:television-shimmer"
    _attr_options = tv_kinezet.KINEZETEK
    _attr_extra_state_attributes: dict[str, Any] = {tv_kinezet.ATTR: "visual"}

    def __init__(self, entry: ConfigEntry) -> None:
        super().__init__(entry, UID_TV_VISUAL)
        self._tar: tv_kinezet.TvKinezet = self.rt.tv_kinezet

    @property
    def current_option(self) -> str:
        return self._tar.visual

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self._tar.figyel(self.async_write_ha_state))

    async def async_select_option(self, option: str) -> None:
        await self._tar.beallit(visual=option)


class LejatszasiMod(CantabileEntity, SelectEntity, RestoreEntity):
    """Közvetlen lejátszás vagy saját folyam (MP3 / FLAC) – folyam.py; első lépésben a Cast-os Cantabile TV-n hat."""

    _attr_translation_key = "playback_mode"
    _attr_icon = "mdi:waveform"
    _attr_options = MODOK
    _attr_extra_state_attributes: dict[str, Any] = {tv_kinezet.ATTR: "playback"}   # a kártya ⚙ panele erről ismeri fel

    def __init__(self, entry: ConfigEntry) -> None:
        super().__init__(entry, UID_PLAYBACK_MODE)

    @property
    def current_option(self) -> str:
        return self.rt.folyam_mod

    async def async_added_to_hass(self) -> None:
        if (regi := await self.async_get_last_state()) is not None and regi.state in MODOK:
            self.rt.folyam_mod = regi.state

    async def async_select_option(self, option: str) -> None:
        self.rt.folyam_mod = option if option in MODOK else MOD_KOZVETLEN
        self.async_write_ha_state()
