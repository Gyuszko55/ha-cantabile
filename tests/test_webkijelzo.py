"""2.9.0: a webrádió-kijelző (radio_display: web) a rádió skálája helyén."""

from pathlib import Path

KARTYA = (Path(__file__).resolve().parents[1] / "custom_components" / "cantabile" / "www" / "cantabile-card.js").read_text("utf-8")


def test_a_beallitasban_valaszthato_es_megmarad():
    assert 'data-m="radio_display"' in KARTYA and 'data-m="weather"' in KARTYA
    assert 'if (sz.radio_display === "web") uj.radio_display = "web";' in KARTYA
    assert '!["deezer", "radio_display", "weather"].includes(k)' in KARTYA, "visszaállítható skálára / időjárás nélkülre"
    assert 'this.toggleAttribute("webkij", config.radio_display === "web")' in KARTYA


def test_a_kijelzo_reszei():
    for i in ("wado", "wch", "wlogo", "weloado", "wcim", "wnap", "wnevnap", "worahm", "wmp", "wjo", "wsl", "wsr", "wform", "wvol", "whsz", "wjel"):
        assert f'id="{i}"' in KARTYA, i
    assert "_webRajz()" in KARTYA and "_webOra()" in KARTYA and "_webMeroIndit()" in KARTYA
    assert 'c.nameday || "sensor.nevnap"' in KARTYA
    assert "clearInterval(this._webOraT)" in KARTYA, "a perces időzítő leáll, ha a kártya lekerül"
    assert ":host([keskeny][webkij]) .skala" in KARTYA, "telefonon is"


def test_angol_feliratok():
    for k in ("Rádió kijelző", "Webrádió-kijelző (óra, borító, jelszint)", "Időjárás a kijelzőn", "Névnap"):
        assert f'"{k}":' in KARTYA, k


def test_logo_info_jelveny_kozepes_vu():
    assert "_webLogoKer(ado)" in KARTYA and "/json/stations/byurl?url=" in KARTYA
    assert "x.countrycode === orsz && sima2(x.name) === sima2(ado.nev)" in KARTYA, "más város azonos nevű adója nem"
    assert 'be("adok", i, "logo", a.logo' in KARTYA and "o.logo = String(a.logo).trim()" in KARTYA
    assert "...(t.favicon ? { logo: t.favicon } : {})" in KARTYA, "a keresésből felvett adó logóval jön"
    assert 'id="wtip"' in KARTYA and 'id="winfo"' in KARTYA
    assert ".wsav.wbal { transform: scaleX(-1); }" in KARTYA, "a bal csatorna középről balra"
    assert "DBPOZ(db)" in KARTYA
