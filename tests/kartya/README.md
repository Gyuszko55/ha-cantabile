# A kártya próbapadja

A `cantabile-card.js` kirajzolása élő Home Assistant nélkül: a `proba.html` a kártyát hamis HA-adatokkal tölti be
(két hangszóró, két adó, a lenyíló előlap adatai), a szkriptek fej nélküli Chromiumban fényképezik és ellenőrzik.
Kell hozzá: Node.js, `playwright-core` (vagy `PLAYWRIGHT=<útvonal>`), Chromium (`CHROMIUM=<útvonal>`, alap
`/usr/bin/chromium`), az összevetéshez ImageMagick.

| Parancs | Mit csinál |
| --- | --- |
| `tests/kartya/osszevet.sh [ref]` | A `ref` (alap: `HEAD`) és a munkapéldány kártyája, 32-32 kép: 2 szélesség × ezüst/fekete × 8 állapot (rádió, magnó, ⚙, könyvtár, lenyíló előlap: hangszín, EQ, AUTO, PAIR). Kiírja az eltérőket; CSS-átalakítás után 0 kell. |
| `node tests/kartya/ellenoriz.js` | Előlap-jelzők, új előlap egy változókészlettel, csökkentett mozgás (orsó, skálamutató, kazetta, TV) – normál és csökkentett mozgással; lusta betöltés (induláskor csak a kártyafájl, a polc az első EJECT-re, a TV az első TV-oldalnál). |
| `node tests/kartya/kepek.js <kártya> <mappa>` | Csak a képek, egy kártyafájlról. |

A képek a `tests/kartya/ki/` mappába kerülnek (nincs a gitben). Az idő és a véletlen rögzített, az animációk állnak,
így két futás képe pixelre egyezik.
