// Cantabile – a kazettapolc (zenetár: NAS, Deezer, Spotify, előadók, műfajok, listák, party, sor, telefon), a NET-katalógus, a dalszöveg és a jelút / mátrix ablak.
// A cantabile-card.js tölti be, amikor először kell (2.9.4); a közös neveket (fordítás, segédfüggvények, állandók) ő
// adja át, a metódusokat a kártya / a TV-oldal osztályára teszi. Külön nem használható.
export default (K) => {
const { BEMENET_NEV, CIM, ESC, ESZKOZ, FAJLNEV, FEL_MAX, HELYI, HELYI_TAR, KERES_NORM, KEVES_MOZGAS, KN, KULSO, MAGYAR, MATRIX_SOR, MHZ, MUFAJ_CSALAD, MUFAJ_NEV, NYELV, ROVID, SAFE_DECODE, SI, SZIN, SZOL, SZUNETEL, T, TAR, URLSZERU, ZENE } = K;
// a változó modulszintű értékek (MATRIX, MATRIX_IDO) a K-n át, hogy az írás is a kártyáé legyen
return {
CantabileCard: class {
  // a médiaböngésző elemei a lejátszás sorrendjében (a szerver sorszám-címke szerinti sorrendje)
  async _sorrendben(id, elemek) {
    if (elemek.length < 2 || this._nincsIntegracio || !/^media-source:\/\/media_source\//.test(id)) return elemek;
    try {
      const v = await this._hass.callWS({ type: "cantabile/album_order", mappa: id }), hely = new Map((v?.szamok || []).map((x, i) => [x, i]));
      return [...elemek].sort((x, y) => (hely.get(x.media_content_id) ?? 1e9) - (hely.get(y.media_content_id) ?? 1e9));
    } catch (_) { return elemek; }
  }

  _polcNyit() {
    if (this._mod !== "magno") { this._mod = "magno"; this._frissit(); }
    const ful = TAR.olvas("tablet-magno-ful");
    const lehet = ["eloado", "mind", "party", "listak", "nas", "tel", ...(this._config.magno?.nas || this._config.deezer !== false ? ["mufaj"] : []), ...(this._vanSonos() ? ["stream", ...(this._config.deezer !== false ? ["deezer"] : [])] : []), ...["spotify", "tidal"].filter((x) => this._szolgLatszik(x)), ...(this._maInfo?.available ? ["ma"] : [])];
    this._polc = { ful: lehet.includes(ful) ? ful : "eloado", ut: [] };
    this._polcRajz();
    // a Music Assistant (ha van) fülét az első megnyitáskor tudjuk meg: utána megjelenik a fejlécben
    this._maInfoLeker().then(() => {
      if (this._maInfo?.available) this._maKonyvtar(this._polc?.maTip || "album").catch(() => {});
      const pf = this.shadowRoot.getElementById("polc");
      if (this._polc && this._maInfo?.available && pf && !pf.querySelector('[data-ful="ma"]')) {
        if (ful === "ma") this._polc.ful = "ma";
        this._polcRajz();
      }
    });
  }

  // a STREAMING (Sonos-kedvencek) és a DEEZER fül csak Sonos hangszóró mellett van
  _vanSonos() { return this._config.hangszorok.some((x) => x.mod === "sonos"); }

  // ---- dalszöveg (cantabile/lyrics → LRCLIB): a kazetta címére vagy a rádió dalt mutató műsorinfójára koppintva ----
  // a magnón az időzített szövegből a lejátszással együtt kiemeli és középre görgeti az épp szóló sort; a rádiónál
  // (élő adás, nincs pozíció) kiemelés nélkül; ha közben másik dal jön, magától újra lekéri
  async _dalNyit(hol) {
    const d = hol === "r" ? this._radioDal : this._kazDal;
    if (!d) return;
    this._polcZar(); if (this._net) this._netZar();
    const kulcs = `${d.artist}|${d.title}`;
    this._dal = { hol, d, kulcs, v: null, most: -1, kezi: 0 };
    this._dalRajz(T("Betöltés…"));
    if (!this._dalOra) this._dalOra = setInterval(() => this._dalLep(), 300);
    let v;
    try {
      v = await this._hass.callWS({ type: "cantabile/lyrics", artist: d.artist, title: d.title, album: d.album || null, duration: d.duration || null, ...(d.media_id ? { media_id: d.media_id } : {}) });
    } catch (e) {
      if (this._dal?.kulcs === kulcs) this._dalRajz(T(e?.code === "unknown_command" ? "A Cantabile integráció nincs telepítve." : "A dalszöveg-szolgáltatás nem érhető el."));
      return;
    }
    if (this._dal?.kulcs !== kulcs) return;
    this._dal.v = v;
    this._dalRajz(!v.found ? T("Nincs dalszöveg ehhez a dalhoz.") : v.instrumental && !v.synced && !v.plain ? T("Instrumentális szám – nincs szövege.") : null);
  }

  // rossz dalszöveg (2.7.1): a szerver törli a letöltöttet, megjegyzi, és másikat keres – a rosszat többé nem hozza
  async _dalElvet() {
    const dl = this._dal;
    if (!dl) return;
    const d = dl.d, kulcs = dl.kulcs;
    this._dalRajz(T("A rossz szöveget törlöm, másikat keresek…"));
    let v;
    try {
      v = await this._hass.callWS({ type: "cantabile/lyrics/reject", artist: d.artist, title: d.title, album: d.album || null, duration: d.duration || null, ...(d.media_id ? { media_id: d.media_id } : {}) });
    } catch (e) {
      if (this._dal?.kulcs === kulcs) this._dalRajz(T("A dalszöveg-szolgáltatás nem érhető el."));
      return;
    }
    this._naplo("rossz dalszöveg elvetve", "info", { eloado: d.artist, cim: d.title, uj: !!v?.found });
    if (this._dal?.kulcs !== kulcs) return;
    this._dal.v = v; this._dal.most = -1;
    this._dalRajz(!v.found ? T("Nincs másik dalszöveg ehhez a dalhoz – a rosszat töröltem, többé nem jön elő.") : null);
  }

  _dalRajz(uzenet) {
    const dl = this._dal, sr = this.shadowRoot;
    if (!dl) return;
    const p = sr.getElementById(dl.hol === "r" ? "dalpolc_r" : "dalpolc_m");
    p.hidden = false;
    const v = dl.v, szinkron = dl.hol === "m" && v?.synced?.length;
    // nincs időzítés: fiktív időzítéssel gördülő szöveg (a magnón, ha a szám hossza ismert)
    const gordul = !szinkron && dl.hol === "m" && !!(v?.plain || v?.synced?.length) && !uzenet;
    dl.gordul = gordul;
    let test = `<div class="duzenet">${ESC(uzenet || "")}</div>`;
    if (!uzenet && v) {
      const sorok = szinkron ? v.synced.map(([t, x]) => [t, x]) : (v.plain || (v.synced || []).map((x) => x[1]).join("\n")).split("\n").map((x) => [null, x]);
      test = `<div class="dlista${szinkron ? " szinkron" : gordul ? " gordul" : ""}">${sorok.map(([t, x]) => `<p${t != null ? ` data-t="${t}"` : ""}${x.trim() ? "" : ' class="szunet"'}>${x.trim() ? ESC(x) : "♪ ♪ ♪"}</p>`).join("")}</div>`;
    }
    p.innerHTML = `
      <div class="pfej"><span class="pful akt">LYRICS</span><div class="put">${ESC(dl.d.artist)} – ${ESC(dl.d.title)}</div>${v?.found && !this._nincsIntegracio ? `<span class="pful drossz" role="button" tabindex="0" title="${ESC(T("Rossz dalszöveg: törlöm, és másikat keresek (ezt többé nem hozza)"))}">WRONG LYRICS</span>` : ""}<button class="pzar" title="${T("Bezár")}">×</button></div>
      ${test}
      <div class="dlab"><span>${dl.hol === "r" && v?.found ? ESC(T("Rádióadásnál a pontos hely nem ismert, a szöveg kiemelés nélkül látszik.")) : ""}</span><span>lrclib.net</span></div>`;
    p.querySelector(".pzar").addEventListener("click", () => this._dalZar());
    p.querySelector(".drossz")?.addEventListener("click", () => this._dalElvet());
    const l = p.querySelector(".dlista");
    if (l) ["wheel", "touchstart", "mousedown"].forEach((e) => l.addEventListener(e, () => { dl.kezi = Date.now(); }, { passive: true }));
    // időzített szövegnél fent-lent fél doboznyi hely, hogy az első és az utolsó sor is középre görgethető legyen
    if (l && szinkron) l.style.paddingBlock = `${Math.round(l.clientHeight * 0.42)}px`;
    if (l && gordul) {
      // annyi sor, amennyi a panelen elfér (legalább 3); fent-lent fél ablaknyi hely, hogy a szöveg alulról jöjjön és felül
      // menjen ki
      const sor = l.querySelector("p:not(.szunet)")?.offsetHeight || 26;
      const hely = l.parentElement ? l.parentElement.clientHeight - 70 : sor * 6;
      const mag = Math.max(sor * 3, Math.floor(hely / sor) * sor);
      l.style.height = `${Math.round(mag)}px`;
      l.style.paddingBlock = `${Math.round(mag / 2)}px`;
    }
    dl.most = -1;
    this._dalLep();
  }

  _dalLep() {
    const dl = this._dal;
    if (!dl || !this.isConnected) return this._dalZar();
    // másik dal szól → új szöveg (ha épp semmi, a régi marad)
    const uj = dl.hol === "r" ? this._radioDal : this._kazDal;
    if (uj && `${uj.artist}|${uj.title}` !== dl.kulcs) return this._dalNyit(dl.hol);
    if (dl.hol === "m" && dl.gordul) return this._dalGordit();
    if (dl.hol !== "m" || !dl.v?.synced?.length) return;
    const a = this._magnoAllapot?.s?.attributes || {}, fut = this._magnoAllapot?.szol;
    if (a.media_position == null) return;
    const poz = a.media_position + (fut && a.media_position_updated_at ? (Date.now() - Date.parse(a.media_position_updated_at)) / 1000 : 0);
    const s = dl.v.synced;
    let i = -1;
    for (let k = 0; k < s.length && s[k][0] <= poz + 0.25; k++) i = k;
    if (i === dl.most) return;
    dl.most = i;
    const l = this.shadowRoot.querySelector("#dalpolc_m .dlista");
    if (!l) return;
    l.querySelectorAll("p.most").forEach((x) => x.classList.remove("most"));
    const el = i >= 0 ? l.children[i] : null;
    if (!el) return;
    el.classList.add("most");
    if (Date.now() - dl.kezi > 4000) l.scrollTo({ top: el.offsetTop - l.clientHeight / 2 + el.clientHeight / 2, behavior: KEVES_MOZGAS() ? "auto" : "smooth" });
  }

  // időzítés nélküli szöveg: a szám helye szerint (eleje ~6 %, vége ~92 % – a bevezető és a lecsengés szöveg nélkül)
  _dalGordit() {
    const dl = this._dal, l = this.shadowRoot.querySelector("#dalpolc_m .dlista.gordul");
    if (!dl || !l || Date.now() - dl.kezi < 4000) return;
    const a = this._magnoAllapot?.s?.attributes || {}, fut = this._magnoAllapot?.szol;
    const hossz = Number(a.media_duration) || Number(dl.d.duration) || 0;
    if (!hossz || a.media_position == null) return;
    const poz = a.media_position + (fut && a.media_position_updated_at ? (Date.now() - Date.parse(a.media_position_updated_at)) / 1000 : 0);
    const f = Math.max(0, Math.min(1, (poz / hossz - 0.06) / 0.86));
    l.scrollTop = f * (l.scrollHeight - l.clientHeight);
  }

  _dalZar() {
    this._dal = null;
    if (this._dalOra) { clearInterval(this._dalOra); this._dalOra = null; }
    this.shadowRoot?.querySelectorAll(".dalpolc").forEach((p) => { p.hidden = true; p.innerHTML = ""; });
  }

  _polcZar() {
    this._polc = null;
    const p = this.shadowRoot.getElementById("polc");
    if (p) { p.hidden = true; p.innerHTML = ""; }
  }

  _netNyit() {
    const ful = TAR.olvas("tablet-radio-netful");
    this._net = { ful: ["hu", "vilag", "mufaj"].includes(ful) ? ful : "hu", tag: null, keres: "" };
    this._netRajz();
    this._frissit();
  }

  _netZar() {
    this._net = null;
    const p = this.shadowRoot?.getElementById("netpolc");
    if (p) { p.hidden = true; p.innerHTML = ""; }
    this._frissit();
  }

  _netRajz() {
    const p = this.shadowRoot.getElementById("netpolc"), n = this._net;
    if (!p || !n) return;
    p.hidden = false;
    const orszag = this._orszag(), fulek = [["hu", orszag], ["vilag", "WORLD"], ["mufaj", "GENRE"]];
    const ut = n.ful === "mufaj" && n.tag && !n.keres ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(n.tag)}`
      : `<input class="pkeres" id="nkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Adó keresése név szerint…")}" value="${ESC(n.keres || "")}">`;
    p.innerHTML = `
      <div class="pfej">
        ${fulek.map(([k, t]) => `<button class="pful ${n.ful === k ? "akt" : ""}" data-ful="${k}">${t}</button>`).join("")}
        <div class="put">${ut}</div>
        <button class="pzar" title="${T("Bezár")}">×</button>
      </div>
      <div class="ptest"><div class="plista"></div></div>`;
    p.querySelectorAll(".pful").forEach((b) => b.addEventListener("click", () => {
      Object.assign(n, { ful: b.dataset.ful, tag: null, keres: "" }); TAR.ir("tablet-radio-netful", n.ful); this._netRajz();
    }));
    p.querySelector(".pzar").addEventListener("click", () => this._netZar());
    p.querySelector("[data-vissza]")?.addEventListener("click", () => { n.tag = null; this._netRajz(); });
    const lista = p.querySelector(".plista"), inp = p.querySelector("#nkeres");
    inp?.addEventListener("input", () => {
      n.keres = inp.value; clearTimeout(this._netIdo);
      this._netIdo = setTimeout(() => this._netLista(lista), 450);
    });
    inp?.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
    this._mikHozza(inp);
    this._netLista(lista);
  }

  async _netLista(lista) {
    const n = this._net; if (!n) return;
    const kulcs = (x) => JSON.stringify([x?.ful, x?.tag, KERES_NORM(x?.keres || "").trim()]), most = kulcs(n);
    const q = "hidebroken=true&order=clickcount&reverse=true&limit=60";
    const nev = (n.keres || "").trim();
    lista.innerHTML = `<div class="puzenet">${T("Betöltés…")}</div>`;
    try {
      let adok;
      if (n.ful === "mufaj" && !n.tag && nev.length < 2) {
        const tagek = (await this._rb("/json/tags?order=stationcount&reverse=true&limit=60&hidebroken=true")).filter((t) => t.name && /^[\p{L}0-9 &'-]{2,24}$/u.test(t.name));
        if (most !== kulcs(this._net)) return;
        lista.innerHTML = `<div class="eloadok">${tagek.map((t, i) => `<button data-t="${i}">${ESC(t.name)} <small>${t.stationcount}</small></button>`).join("")}</div>`;
        lista.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { n.tag = tagek[Number(b.dataset.t)].name; this._netRajz(); }));
        return;
      }
      adok = await this._netLeker(n);
      if (most !== kulcs(this._net)) return;
      if (!adok.length) { lista.innerHTML = `<div class="puzenet">${nev ? T("Nincs találat erre: „{q}”.", { q: ESC(nev) }) : T("Nincs találat.")}</div>`; return; }
      const k = this._radioAll?.i === KULSO ? this._kulso() : null;
      lista.innerHTML = `<div class="netlista">${adok.map((t, i) => {
        const meta = [t.countrycode, [t.codec, t.bitrate ? `${t.bitrate} kbps` : ""].filter(Boolean).join(" "), (t.tags || "").split(",").filter(Boolean).slice(0, 2).join(", ")].filter(Boolean).join(" · ");
        const akt = k && CIM(k.url) === CIM(t.url_resolved || t.url);
        return `<div class="nsor${akt ? " akt" : ""}"><button class="nado" data-i="${i}"><span class="nlogo">${t.favicon ? `<img src="${ESC(t.favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>
          <span class="st"><b>${ESC((t.name || "").trim())}</b><small>${ESC(meta)}</small></span></button>
          <button class="ngomb" data-g="${i}" title="${T("Gombra (⚙ beállításokban)")}">${T("+ gombra")}</button></div>`;
      }).join("")}</div>`;
      lista.querySelectorAll(".nlogo img").forEach((im) => im.addEventListener("error", () => im.remove()));
      const sor = { q: { ful: n.ful, tag: n.tag, keres: nev }, adok };
      lista.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => { this._netSorAllit(sor); this._netIndit(adok[Number(b.dataset.i)]); }));
      lista.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => this._netGombra(adok[Number(b.dataset.g)])));
    } catch (err) {
      if (most === kulcs(this._net)) lista.innerHTML = `<div class="puzenet">${T("A Radio Browser most nem érhető el: {h}", { h: ESC(err?.message || err) })}</div>`;
    }
  }

  _netGombra(t) {
    this._netZar(); this._beallNyit();
    const f = this._savFrek(t.name);
    this._szerk.adok.push({ nev: (t.name || "").trim(), frekvencia: f, url: t.url_resolved || t.url });
    this._beallRajz(f ? T("„{n}” felvéve – a Mentéssel gombként is megmarad.", { n: (t.name || "").trim() }) : T("„{n}” felvéve – add meg a frekvenciáját (MHz), majd Mentés.", { n: (t.name || "").trim() }));
  }

  // ---- kereső: a NAS teljes listája egyszer jön a szervertől (cantabile/nas_list), a szűrés itt történik ----
  async _nasLista(frissit = false) {
    const nas = this._config.magno?.nas;
    if (!frissit && this._nasTar && this._nasTar.nas === nas && Date.now() - this._nasTar.ido < 30 * 60000) return this._nasTar.l;
    const l = await this._hass.callWS({ type: "cantabile/nas_list", mappa: nas, frissit });
    const nev = (x) => x.split("/").pop();
    l.m = l.mappak.map((x) => ({ rel: x, kulcs: KERES_NORM(x), nev: nev(x) }));
    l.f = l.fajlok.map((x) => ({ rel: x, kulcs: KERES_NORM(x), nev: nev(x).replace(/\.[^.]+$/, "") }));
    this._nasTar = { nas, ido: Date.now(), l };
    return l;
  }

  // nem helyi zenetár (pl. Jellyfin, DLNA-médiaszerver): a HA médiakeresője; ahol nincs ilyen, böngészni kell
  async _kulsoKeresRajz(lista) {
    const pl = this._polc, kerdes = pl.keres || "";
    lista.innerHTML = `<div class="puzenet">${T("Keresés…")}</div>`;
    let r;
    try { r = await this._hass.callWS({ type: "media_source/search_media", media_content_id: this._config.magno.nas, search_query: kerdes }); }
    catch (e) { if (this._polc === pl) lista.innerHTML = `<div class="puzenet">${T("Ebben a zenetárban nincs keresés – böngéssz a mappák között (töröld a keresőt).")}</div>`; return; }
    if (this._polc !== pl || pl.keres !== kerdes) return;
    const elemek = (r?.result || []).slice(0, 80), mappak = elemek.filter((x) => x.can_expand), szamok = elemek.filter(ZENE);
    const sor = (t, i, x) => `<div class="ktsor"><button data-${t}="${i}"><b>${ESC(x.title)}</b>${x.media_class ? `<small>${ESC(x.media_class)}</small>` : ""}</button></div>`;
    lista.innerHTML = !mappak.length && !szamok.length ? `<div class="puzenet">${T("Nincs találat erre: „{q}”.", { q: ESC(kerdes) })}</div>`
      : (mappak.length ? `<h5 class="kcsop">ALBUMS<span>${mappak.length}</span></h5><div class="ktalal">${mappak.map((x, i) => sor("m", i, x)).join("")}</div>` : "")
      + (szamok.length ? `<h5 class="kcsop">TRACKS<span>${szamok.length}</span></h5><div class="ktalal">${szamok.map((x, i) => sor("s", i, x)).join("")}</div>` : "");
    lista.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => { const x = mappak[Number(b.dataset.m)]; pl.ut = [{ id: x.media_content_id, cim: x.title }]; pl.keres = ""; this._polcRajz(); }));
    lista.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => {
      const x = szamok[Number(b.dataset.s)]; this._polcZar();
      this._betolt({ cim: x.title, alcim: "", forras: "nas", id: x.media_content_id, szamok: [x.media_content_id] });
    }));
  }

  async _keresRajz(lista) {
    if (!HELYI_TAR(this._config.magno?.nas)) return this._kulsoKeresRajz(lista);
    const pl = this._polc, nas = this._config.magno?.nas; if (!pl || !nas) return;
    const kerdes = pl.keres || "", szavak = KERES_NORM(kerdes).split(/\s+/).filter(Boolean);
    lista.innerHTML = `<div class="puzenet">${T("Keresés…")}</div>`;
    let l;
    try { l = await this._nasLista(); } catch (err) {
      lista.innerHTML = `<div class="puzenet">${T("A keresés nem érhető el: {h}", { h: ESC(err?.message || err) })}</div>`; return;
    }
    if (this._polc !== pl || pl.keres !== kerdes) return;
    const illik = (x) => szavak.every((w) => x.kulcs.includes(w));
    const MAX = 30;
    const kihagy = [this._telMappa(), this._config.magno?.hires].filter(Boolean);
    const eloadok = l.m.filter((x) => !x.rel.includes("/") && !kihagy.includes(x.rel) && illik(x)).slice(0, MAX);
    const albumok = l.m.filter((x) => x.rel.includes("/") && illik(x)).slice(0, MAX);
    const szamok = l.f.filter(illik).slice(0, MAX);
    const szulo = (rel) => rel.split("/").slice(0, -1).join(" › ");
    const hsz = this._hangszoro(), hs = this._hass?.states[hsz.entity]?.attributes || {};
    const sorba = hsz.mod === "sonos" && Number(hs.queue_size) > 0 && !hs.shuffle;
    const gombok = (tipus, i) => sorba ? `<span class="sorm"><button class="sm" data-${tipus}n="${i}" title="${T("Következőnek")}">${SI.kov}</button><button class="sm" data-${tipus}v="${i}" title="${T("Sor végére")}">${SI.vegere}</button></span>` : "";
    const csoport = (cim, db, belso) => db ? `<h5 class="kcsop">${cim}<span>${db >= MAX ? `${MAX}+` : db}</span></h5>${belso}` : "";
    lista.innerHTML = (eloadok.length + albumok.length + szamok.length === 0)
      ? `<div class="puzenet">${T("Nincs találat erre: „{q}”.", { q: ESC(kerdes) })}</div>`
      : csoport("ARTISTS", eloadok.length, `<div class="eloadok">${eloadok.map((x, i) => `<button data-e="${i}">${ESC(x.nev)}</button>`).join("")}</div>`)
        + csoport("ALBUMS", albumok.length, `<div class="ktalal">${albumok.map((x, i) => `<div class="ktsor"><button data-a="${i}"><b>${ESC(x.nev)}</b><small>${ESC(szulo(x.rel))}</small></button>${gombok("a", i)}</div>`).join("")}</div>`)
        + csoport("TRACKS", szamok.length, `<div class="ktalal">${szamok.map((x, i) => `<div class="ktsor"><button data-s="${i}"><b>${ESC(x.nev)}</b><small>${ESC(szulo(x.rel) || "NAS")}</small></button>${gombok("s", i)}</div>`).join("")}</div>`)
        + (hsz.mod === "sonos" && Number(hs.queue_size) > 0 && hs.shuffle ? `<div class="puzenet">${T("Keverés közben a „következőnek” és a „sor végére” nem érhető el (a Sonos véletlen helyre tenné).")}</div>` : "");
    lista.scrollTop = 0;
    lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => {
      const x = eloadok[Number(b.dataset.e)]; pl.ful = "nas"; pl.ut = [{ id: `${nas}/${x.rel}`, cim: x.nev }]; this._polcRajz();
    }));
    lista.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", async () => {
      const x = albumok[Number(b.dataset.a)], id = `${nas}/${x.rel}`, sz = await this._albumSzamok(id);
      if (!sz.length) { pl.ful = "nas"; pl.ut = x.rel.split("/").map((_, i, t) => ({ id: `${nas}/${t.slice(0, i + 1).join("/")}`, cim: t[i] })); this._polcRajz(); return; }
      this._polcZar();
      this._betolt({ cim: x.nev, alcim: x.rel.split("/")[0], forras: "nas", id, szamok: sz });
    }));
    lista.querySelectorAll("[data-sn], [data-sv]").forEach((b) => b.addEventListener("click", () => {
      const x = szamok[Number(b.dataset.sn ?? b.dataset.sv)]; this._sorbaTesz([`${nas}/${x.rel}`], b.dataset.sn != null ? "next" : "add");
    }));
    lista.querySelectorAll("[data-an], [data-av]").forEach((b) => b.addEventListener("click", async () => {
      const x = albumok[Number(b.dataset.an ?? b.dataset.av)], sz = await this._albumSzamok(`${nas}/${x.rel}`);
      if (!sz.length) return this._uzen(T("Ebben a mappában nincs lejátszható szám."));
      this._sorbaTesz(sz, b.dataset.an != null ? "next" : "add");
    }));
    lista.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", async () => {
      // a szám albuma töltődik be, és ettől a számtól indul
      const x = szamok[Number(b.dataset.s)], mappa = x.rel.split("/").slice(0, -1).join("/");
      const id = mappa ? `${nas}/${mappa}` : nas, sz = await this._albumSzamok(id), fajl = `${nas}/${x.rel}`;
      let kezdo = sz.findIndex((y) => y === fajl || SAFE_DECODE(y) === fajl);
      if (kezdo < 0) kezdo = sz.findIndex((y) => SAFE_DECODE(y).endsWith(`/${x.rel.split("/").pop()}`));
      this._polcZar();
      this._betolt({ cim: mappa ? mappa.split("/").pop() : "NAS", alcim: mappa ? mappa.split("/")[0] : "", forras: "nas", id, szamok: sz.length ? sz : [fajl] }, Math.max(0, kezdo));
    }));
  }

  // ---- DEEZER fül: a teljes Deezer-katalógus (nyilvános API a cantabile/deezer közvetítőn át); a Sonos a saját Deezer-fiókjával
  // játssza a linkeket (album, lista, szám), sorba is tehetők. Üres keresőnél a Deezer toplistája, előadóra koppintva az oldala.
  _dz(ut) { return this._hass.callWS({ type: "cantabile/deezer", ut }); }

  // a Deezer-fiók azonosítója a „My Library”-hez: a kártya deezer_user beállítása, különben a Sonos kedvenceiből (szerver)
  async _dzFelhasznalo() {
    if (this._config.deezer_user) return String(this._config.deezer_user);
    if (this._dzUid === undefined && !this._nincsIntegracio) {
      try { this._dzUid = (await this._hass.callWS({ type: "cantabile/deezer_user" })).user || null; } catch (_) { this._dzUid = null; }
    }
    return this._dzUid || null;
  }

  // a SPOTIFY / TIDAL fül akkor látszik, ha a szolgáltatás használható (kulcs vagy HA Spotify-integráció) és van hol szólnia
  _szolgLatszik(szolg) {
    const s = this._stream || {};
    if (szolg === "spotify") return !!s.spotify && (this._vanSonos() || !!s.spotify_entity);
    return !!s.tidal && this._vanSonos();
  }

  // SPOTIFY / TIDAL fül (kísérleti): keresés a szerveren át (cantabile/spotify, cantabile/tidal), előadó-oldal,
  // a Spotify saját könyvtára a HA Spotify-integrációján át; kazettaként Sonoson linkkel, Spotify Connecten a Spotifyval
  async _szolgRajz(lista, szolg) {
    const pl = this._polc; if (!pl) return;
    const nev = szolg === "spotify" ? "Spotify" : "Tidal", kerdes = pl.keres || "", hely = pl.ut[pl.ut.length - 1];
    const allapot = JSON.stringify([szolg, kerdes, pl.ut.map((x) => x.id)]), friss = () => this._polc === pl && pl.ful === szolg && allapot === JSON.stringify([szolg, pl.keres || "", pl.ut.map((x) => x.id)]);
    const hsz = this._hangszoro(), connect = szolg === "spotify" && !!this._stream?.spotify_entity;
    const jo = hsz.mod === "sonos" || (szolg === "spotify" ? hsz.entity !== HELYI : false) || (connect && hsz.entity !== HELYI);
    const figy = (jo ? "" : `<div class="puzenet">${szolg === "spotify" && connect ? T("A Spotify Sonoson vagy Spotify Connect-hangszórón szól – válts hangszórót.") : T("A(z) {s} Sonoson szól – válts Sonos hangszóróra.", { s: nev })}</div>`)
      + `<div class="puzenet">${T("{s}: kísérleti funkció – élő fiókkal még nincs visszaigazolva.", { s: nev })}</div>`;
    const api = (ut) => this._hass.callWS({ type: `cantabile/${szolg}`, ut });
    const orszag = this._orszag();
    const link = (tip, id) => (szolg === "spotify" ? `https://open.spotify.com/${tip}/${id}` : `https://tidal.com/browse/${tip}/${id}`);
    const kazLista = (kaz) => {
      lista.innerHTML = figy + (kaz.length ? `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : `<div class="puzenet">${T("Nincs találat.")}</div>`);
      lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.i)]); }));
    };
    const kaz = (cim, alcim, tip, id, kep, extra = {}) => ({ cim, alcim, forras: "stream", tipus: szolg, id: link(tip, id), uri: szolg === "spotify" ? `spotify:${tip}:${id}` : undefined, mtype: tip, kep: kep || null, ...extra });
    lista.innerHTML = `<div class="puzenet">${T("Betöltés…")}</div>`;
    try {
      // MY LIBRARY: a Spotify-fiók listái, mentett albumai és követett előadói (2.8.0: a Cantabile SAJÁT Spotify-
      // bejelentkezésével – Újrakonfigurálás –, a Spotify API-ból, akkor is, ha épp nem szól semmi); alatta a keresés.
      // Bejelentkezés nélkül az API-hívások hibát adnak (null), és a HA Spotify-lejátszójának médiaböngészője a tartalék.
      if (szolg === "spotify" && !hely && KERES_NORM(kerdes).length < 2 && connect) {
        // a fiók Spotify-eszközei (a szerver megjegyzi a nevüket, amikor névvel látja – a tétlenül csak azonosítóval
        // listázott hangszóró így később is felismerhető)
        this._hass.callWS({ type: "cantabile/spotify_devices" }).catch(() => {});
        const [ul, ua, ue] = await Promise.all(["/me/playlists?limit=50", "/me/albums?limit=50", "/me/following?type=artist&limit=50"].map((u) => api(u).catch(() => null)));
        if (!friss()) return;
        if (ul || ua || ue) {
          const lap = [
            ...(ul?.items || []).filter(Boolean).map((x) => kaz(x.name, T("lista · {o}", { o: x.owner?.display_name || "Spotify" }), "playlist", x.id, x.images?.[0]?.url)),
            ...(ua?.items || []).map((x) => x?.album).filter(Boolean).map((x) => kaz(x.name, (x.artists || []).map((a) => a.name).join(", "), "album", x.id, x.images?.[1]?.url || x.images?.[0]?.url)),
          ];
          const eloadok = (ue?.artists?.items || []).filter(Boolean);
          lista.innerHTML = figy + `<h5 class="kcsop">MY LIBRARY<span>${lap.length + eloadok.length}</span></h5>`
            + (lap.length ? `<div class="kazettak">${lap.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : "")
            + (eloadok.length ? `<div class="eloadok">${eloadok.map((x, i) => `<button data-e="${i}">${ESC(x.name)}</button>`).join("")}</div>` : "")
            + (lap.length + eloadok.length ? "" : `<div class="puzenet">${T("A Spotify-könyvtárad üres.")}</div>`)
            + `<div class="puzenet">${T("Írd be, mit keresel: előadó, album, szám vagy lista.")}</div>`;
          lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(lap[Number(b.dataset.i)]); }));
          lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => { const x = eloadok[Number(b.dataset.e)]; pl.ut = [{ id: x.id, cim: x.name }]; pl.dzKeres = ""; pl.keres = ""; this._polcRajz(); }));
          return;
        }
      }
      // a Spotify saját könyvtára (HA Spotify-integráció): mappák a HA médiaböngészőjéből (tartalék, ha az API nem válaszol)
      if (hely?.konyvtar || (!hely && KERES_NORM(kerdes).length < 2 && connect)) {
        let r;
        try {
          r = await this._hass.callWS({ type: "media_player/browse_media", entity_id: this._stream.spotify_entity, ...(hely?.konyvtar ? { media_content_id: hely.id, media_content_type: hely.mtype } : {}) });
        } catch (err) {
          // a HA Spotify-lejátszója csak akkor böngészhető, ha épp szól rajta valami: üres keresőnél ilyenkor a keresés a teendő
          if (hely || err?.code !== "not_supported") throw err;
          if (friss()) lista.innerHTML = figy + `<div class="puzenet">${T("Írd be, mit keresel: előadó, album, szám vagy lista.")}</div>`;
          return;
        }
        if (!friss()) return;
        const elemek = r.children || [], mappak = elemek.filter((x) => x.can_expand && !x.can_play), jatszhato = elemek.filter((x) => x.can_play);
        lista.innerHTML = figy + (mappak.length ? `<div class="eloadok">${mappak.map((x, i) => `<button data-k="${i}">${ESC(x.title)}</button>`).join("")}</div>` : "")
          + (jatszhato.length ? `<div class="kazettak">${jatszhato.map((x, i) => this._kazettaCsempe({ cim: x.title, alcim: x.media_class || "", kep: x.thumbnail }, i)).join("")}</div>` : "")
          + (!mappak.length && !jatszhato.length ? `<div class="puzenet">${T("Nincs találat.")}</div>` : "");
        lista.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { const x = mappak[Number(b.dataset.k)]; pl.ut.push({ id: x.media_content_id, mtype: x.media_content_type, cim: x.title, konyvtar: true }); this._polcRajz(); }));
        lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => {
          const x = jatszhato[Number(b.dataset.i)]; this._polcZar();
          const uri = /^spotify:/.test(x.media_content_id) ? x.media_content_id : undefined;
          this._betolt({ cim: x.title, alcim: x.media_class || "Spotify", forras: "stream", tipus: "spotify", id: x.media_content_id, uri, mtype: x.media_content_type, kep: x.thumbnail || null });
        }));
        return;
      }
      if (hely) {
        // előadó-oldal: népszerű számai egy kazettán (Spotify), alatta az albumai
        const lap = [];
        if (szolg === "spotify") {
          // fejlesztői módban a top-tracks nem érhető el (403), és legfeljebb 10 elem kérhető egyszerre: a népszerű számok
          // egy előadóra szűrt keresésből jönnek, az albumok 10-esével lapozva; egy hibás rész nem viszi el a többit
          const [ker, ...albLap] = await Promise.all([api(`/search?q=${encodeURIComponent(`artist:"${hely.cim}"`)}&type=track&limit=10&market=${orszag}`), ...[0, 10, 20].map((o) => api(`/artists/${hely.id}/albums?include_groups=album,single,compilation&limit=10&offset=${o}&market=${orszag}`))].map((p) => p.catch(() => null)));
          if (!friss()) return;
          const latott = new Set(), top = (ker?.tracks?.items || []).filter((t) => t && (t.artists || []).some((a) => a.id === hely.id) && !latott.has(t.name) && latott.add(t.name));
          if (top.length) lap.push({ cim: T("{e} – népszerű számok", { e: hely.cim }), alcim: T("{n} szám", { n: top.length }), forras: "stream", tipus: "spotify", id: link("track", top[0].id), szamok: top.map((t) => link("track", t.id)), uri: `spotify:artist:${hely.id}`, mtype: "artist", kep: top[0].album?.images?.[1]?.url || null });
          for (const x of albLap.flatMap((a) => a?.items || [])) lap.push(kaz(x.name, `${x.album_type || "album"} · ${String(x.release_date || "").slice(0, 4)}`, "album", x.id, x.images?.[1]?.url || x.images?.[0]?.url));
          if (!lap.length && !ker && !albLap.some(Boolean)) throw new Error(T("az előadó oldala nem tölthető be"));
        } else {
          const alb = await api(`/artists/${hely.id}/relationships/albums?countryCode=${orszag}&include=albums`);
          if (!friss()) return;
          const inc = new Map((alb.included || []).map((x) => [x.id, x.attributes || {}]));
          for (const x of alb.data || []) lap.push(kaz(inc.get(x.id)?.title || x.id, hely.cim, "album", x.id));
        }
        return kazLista(lap);
      }
      if (KERES_NORM(kerdes).length < 2) { lista.innerHTML = figy + `<div class="puzenet">${T("Írd be, mit keresel: előadó, album, szám vagy lista.")}</div>`; return; }
      let eloadok = [], albumok = [], szamok = [], listak = [];
      if (szolg === "spotify") {
        const r = await api(`/search?q=${encodeURIComponent(kerdes.trim())}&type=artist,album,track,playlist&limit=10&market=${orszag}`);
        if (!friss()) return;
        eloadok = (r.artists?.items || []).filter(Boolean).sort((x, y) => (y.popularity || 0) - (x.popularity || 0)).map((x) => ({ id: x.id, nev: x.name }));
        albumok = (r.albums?.items || []).filter(Boolean).map((x) => kaz(x.name, (x.artists || []).map((a) => a.name).join(", "), "album", x.id, x.images?.[1]?.url || x.images?.[0]?.url));
        szamok = (r.tracks?.items || []).filter(Boolean).map((x) => {
          const al = [(x.artists || []).map((a) => a.name).join(", "), x.album?.name].filter(Boolean).join(" · ");
          // a szám az albumával töltődik be, attól a számtól (csak az első lemezen biztos a sorszám)
          return x.album?.id && (x.disc_number || 1) === 1 ? { ...kaz(x.album.name, al, "album", x.album.id, x.album.images?.[1]?.url), cimSor: x.name, kezdo: Math.max(0, (x.track_number || 1) - 1) }
            : { ...kaz(x.name, al, "track", x.id), cimSor: x.name, kezdo: 0 };
        });
        listak = (r.playlists?.items || []).filter(Boolean).map((x) => kaz(x.name, T("lista · {o}", { o: x.owner?.display_name || "Spotify" }), "playlist", x.id, x.images?.[0]?.url));
      } else {
        const r = await api(`/searchResults/${encodeURIComponent(kerdes.trim())}?countryCode=${orszag}&include=artists,albums,tracks,playlists`);
        if (!friss()) return;
        const inc = new Map((r.included || []).map((x) => [`${x.type}:${x.id}`, x.attributes || {}])), rel = r.data?.relationships || {};
        const elem = (k) => (rel[k]?.data || []).map((x) => ({ id: x.id, a: inc.get(`${x.type}:${x.id}`) || {} }));
        eloadok = elem("artists").map((x) => ({ id: x.id, nev: x.a.name || x.id }));
        albumok = elem("albums").map((x) => kaz(x.a.title || x.id, "album", "album", x.id));
        szamok = elem("tracks").map((x) => ({ ...kaz(x.a.title || x.id, "", "track", x.id), cimSor: x.a.title || x.id, kezdo: 0 }));
        listak = elem("playlists").map((x) => kaz(x.a.name || x.a.title || x.id, T("lista"), "playlist", x.id));
      }
      const csoport = (cim, db, belso) => (db ? `<h5 class="kcsop">${cim}<span>${db}</span></h5>${belso}` : "");
      const sor = (t, i, cim, al) => `<div class="ktsor"><button data-${t}="${i}"><b>${ESC(cim)}</b><small>${ESC(al || "")}</small></button></div>`;
      lista.innerHTML = figy + (eloadok.length + albumok.length + szamok.length + listak.length === 0
        ? `<div class="puzenet">${T("Nincs találat ({s}): „{q}”.", { s: nev, q: ESC(kerdes) })}</div>`
        : csoport("ARTISTS", eloadok.length, `<div class="eloadok">${eloadok.map((x, i) => `<button data-e="${i}">${ESC(x.nev)}</button>`).join("")}</div>`)
          + csoport("ALBUMS", albumok.length, `<div class="ktalal">${albumok.map((x, i) => sor("a", i, x.cim, x.alcim)).join("")}</div>`)
          + csoport("TRACKS", szamok.length, `<div class="ktalal">${szamok.map((x, i) => sor("s", i, x.cimSor, x.alcim)).join("")}</div>`)
          + csoport("PLAYLISTS", listak.length, `<div class="ktalal">${listak.map((x, i) => sor("l", i, x.cim, x.alcim)).join("")}</div>`));
      lista.scrollTop = 0;
      lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => { const x = eloadok[Number(b.dataset.e)]; pl.ut = [{ id: x.id, cim: x.nev }]; pl.dzKeres = kerdes; pl.keres = ""; this._polcRajz(); }));
      lista.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(albumok[Number(b.dataset.a)]); }));
      lista.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(listak[Number(b.dataset.l)]); }));
      lista.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { const x = szamok[Number(b.dataset.s)]; this._polcZar(); this._betolt(x, x.kezdo || 0); }));
    } catch (err) {
      if (friss()) lista.innerHTML = figy + `<div class="puzenet">${T("A(z) {s} most nem érhető el: {h}", { s: nev, h: ESC(err?.message || err) })}</div>`;
    }
  }

  async _deezerRajz(lista) {
    const pl = this._polc; if (!pl) return;
    const kerdes = pl.keres || "", eloado = pl.ut[pl.ut.length - 1];
    const allapot = JSON.stringify([kerdes, pl.ut.map((x) => x.id)]), friss = () => this._polc === pl && pl.ful === "deezer" && allapot === JSON.stringify([pl.keres || "", pl.ut.map((x) => x.id)]);
    const hsz = this._hangszoro(), hs = this._hass?.states[hsz.entity]?.attributes || {};
    // a Deezer a Sonoson a Sonos saját Deezerén, WiiM-en a WiiM saját Deezerén, MA-tartalékúttal az MA Deezerén szól;
    // ahol egyik sincs (TV, BT), csak a zenemappából, ha ott megvan
    const figy = hsz.mod === "sonos" || this._wiim(hsz) || this._maE(hsz) ? ""
      : hsz.entity === HELYI ? `<div class="puzenet">${T("A BT-n (a telefon / tablet hangja) a Deezer nem szól – válassz hangszórót.")}</div>`
      : `<div class="puzenet">${T("Ezen a hangszórón a Deezer-számok a zenemappából szólnak, ha ott megvannak.")}</div>`;
    lista.innerHTML = `<div class="puzenet">${eloado ? T("Betöltés…") : KERES_NORM(kerdes).length >= 2 ? T("Keresés a Deezeren…") : T("Deezer toplista…")}</div>`;
    const kazLista = (kaz) => {
      lista.innerHTML = figy + (kaz.length ? `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : `<div class="puzenet">${T("Nincs találat.")}</div>`);
      lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.i)]); }));
    };
    const albumKaz = (x, al) => ({ cim: x.title, alcim: al ?? x.artist?.name ?? "album", forras: "stream", tipus: "deezer", id: x.link, kep: x.cover_medium || null });
    const listaKaz = (x) => ({ cim: x.title, alcim: T("Deezer-lista · {n} szám", { n: x.nb_tracks }), forras: "stream", tipus: "deezer", id: x.link, kep: x.picture_medium || null });
    try {
      if (eloado) {
        // előadó oldala: népszerű számai egy kazettán, alatta az albumai
        const [top, alb] = await Promise.all([this._dz(`/artist/${eloado.id}/top?limit=25`), this._dz(`/artist/${eloado.id}/albums?limit=60`)]);
        if (!friss()) return;
        const kaz = [];
        if (top.data?.length) kaz.push({ cim: T("{e} – népszerű számok", { e: eloado.cim }), alcim: T("{n} szám", { n: top.data.length }), forras: "stream", tipus: "deezer", id: top.data[0].link, szamok: top.data.map((t) => t.link), kep: eloado.kep || null });
        for (const x of alb.data || []) kaz.push(albumKaz(x, `${x.record_type === "single" ? T("kislemez") : x.record_type === "compile" ? T("válogatás") : T("album")} · ${String(x.release_date || "").slice(0, 4)}`));
        return kazLista(kaz);
      }
      if (KERES_NORM(kerdes).length < 2) {
        // MY LIBRARY: a Deezer-fiók listái (elöl a kedvencek), albumai, előadói – ugyanaz, mint a WiiM „My Library”-je;
        // a fiók a Sonos kedvenceiből (vagy a kártya deezer_user beállításából); alatta a Deezer toplistája
        const uid = await this._dzFelhasznalo();
        const [c, ul, ua, ue] = await Promise.all([this._dz("/chart/0"), ...(uid ? ["playlists?limit=100", "albums?limit=100", "artists?limit=50"].map((t) => this._dz(`/user/${uid}/${t}`).catch(() => ({}))) : [{}, {}, {}])]);
        if (!friss()) return;
        const sajatListak = (ul.data || []).sort((x, y) => (y.is_loved_track ? 1 : 0) - (x.is_loved_track ? 1 : 0));
        const kaz = [...sajatListak.map(listaKaz), ...(ua.data || []).map((x) => albumKaz(x))], n1 = kaz.length;
        kaz.push(...(c.playlists?.data || []).map(listaKaz), ...(c.albums?.data || []).map((x) => albumKaz(x)));
        const eloadok = ue.data || [];
        const csempe = (tol, ig) => `<div class="kazettak">${kaz.slice(tol, ig).map((k, i) => this._kazettaCsempe(k, tol + i)).join("")}</div>`;
        const fej = (cim, db) => `<h5 class="kcsop">${cim}<span>${db}</span></h5>`;
        lista.innerHTML = figy
          + (n1 || eloadok.length ? fej("MY LIBRARY", n1 + eloadok.length) + (n1 ? csempe(0, n1) : "")
            + (eloadok.length ? `<div class="eloadok">${eloadok.map((x, i) => `<button data-e="${i}">${ESC(x.name)}</button>`).join("")}</div>` : "") : "")
          + (uid ? "" : `<div class="puzenet">${T("A saját Deezer-könyvtárad (listák, albumok, előadók) itt jelenik meg, ha a Sonos kedvenceiben ott vannak a Deezer-kedvenceid, vagy a kártyán megadod: deezer_user.")}</div>`)
          + fej("DEEZER CHART", kaz.length - n1) + csempe(n1, kaz.length);
        lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.i)]); }));
        lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => {
          const x = eloadok[Number(b.dataset.e)]; pl.ut = [{ id: String(x.id), cim: x.name, kep: x.picture_medium }]; pl.dzKeres = ""; pl.keres = ""; this._polcRajz();
        }));
        return;
      }
      const q = encodeURIComponent(kerdes.trim());
      const [ea, aa, sa, la] = await Promise.all(["artist&limit=8", "album&limit=20", "track&limit=25", "playlist&limit=10"].map((t) => this._dz(`/search/${t.split("&")[0]}?q=${q}&${t.split("&")[1]}`)));
      if (!friss()) return;
      // azonos nevű előadók közül a népszerűbb elöl (a Deezer keresője ezt nem mindig teszi)
      const eloadok = (ea.data || []).sort((x, y) => (y.nb_fan || 0) - (x.nb_fan || 0)), albumok = aa.data || [], szamok = sa.data || [], listak = la.data || [];
      const sorba = hsz.mod === "sonos" && Number(hs.queue_size) > 0 && !hs.shuffle;
      const gombok = (tipus, i) => sorba ? `<span class="sorm"><button class="sm" data-${tipus}n="${i}" title="${T("Következőnek")}">${SI.kov}</button><button class="sm" data-${tipus}v="${i}" title="${T("Sor végére")}">${SI.vegere}</button></span>` : "";
      const csoport = (cim, db, belso) => db ? `<h5 class="kcsop">${cim}<span>${db}</span></h5>${belso}` : "";
      const sor = (t, i, cim, al) => `<div class="ktsor"><button data-${t}="${i}"><b>${ESC(cim)}</b><small>${ESC(al)}</small></button>${gombok(t, i)}</div>`;
      lista.innerHTML = figy + ((eloadok.length + albumok.length + szamok.length + listak.length === 0)
        ? `<div class="puzenet">${T("Nincs találat a Deezeren erre: „{q}”.", { q: ESC(kerdes) })}</div>`
        : csoport("ARTISTS", eloadok.length, `<div class="eloadok">${eloadok.map((x, i) => `<button data-e="${i}">${ESC(x.name)}</button>`).join("")}</div>`)
          + csoport("ALBUMS", albumok.length, `<div class="ktalal">${albumok.map((x, i) => sor("a", i, x.title, x.artist?.name || "")).join("")}</div>`)
          + csoport("TRACKS", szamok.length, `<div class="ktalal">${szamok.map((x, i) => sor("s", i, x.title, [x.artist?.name, x.album?.title].filter(Boolean).join(" · "))).join("")}</div>`)
          + csoport("PLAYLISTS", listak.length, `<div class="ktalal">${listak.map((x, i) => sor("l", i, x.title, `${T("{n} szám", { n: x.nb_tracks })} · ${x.user?.name || "Deezer"}`)).join("")}</div>`)
          + (hsz.mod === "sonos" && Number(hs.queue_size) > 0 && hs.shuffle ? `<div class="puzenet">${T("Keverés közben a „következőnek” és a „sor végére” nem érhető el (a Sonos véletlen helyre tenné).")}</div>` : ""));
      lista.scrollTop = 0;
      const elem = { a: albumok, s: szamok, l: listak };
      lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => {
        const x = eloadok[Number(b.dataset.e)]; pl.ut = [{ id: String(x.id), cim: x.name, kep: x.picture_medium }]; pl.dzKeres = kerdes; pl.keres = ""; this._polcRajz();
      }));
      lista.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(albumKaz(albumok[Number(b.dataset.a)])); }));
      lista.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(listaKaz(listak[Number(b.dataset.l)])); }));
      lista.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", async () => {
        // a szám albuma töltődik be, és ettől a számtól indul
        const x = szamok[Number(b.dataset.s)];
        let kezdo = 0;
        try { kezdo = Math.max(0, ((await this._dz(`/album/${x.album.id}/tracks?limit=200`)).data || []).findIndex((t) => t.id === x.id)); } catch (err) { /* az album elejéről */ }
        this._polcZar();
        this._betolt({ cim: x.album?.title || x.title, alcim: x.artist?.name || "", forras: "stream", tipus: "deezer", id: `https://www.deezer.com/album/${x.album.id}`, kep: x.album?.cover_medium || null }, kezdo);
      }));
      lista.querySelectorAll("[data-an], [data-av], [data-sn], [data-sv], [data-ln], [data-lv]").forEach((b) => b.addEventListener("click", () => {
        const [k, v] = Object.entries(b.dataset)[0], x = elem[k[0]][Number(v)];
        this._sorbaTesz([x.link], k[1] === "n" ? "next" : "add");
      }));
    } catch (err) {
      if (friss()) lista.innerHTML = `<div class="puzenet">${T("A Deezer most nem érhető el: {h}", { h: ESC(err?.message || err) })}</div>`;
    }
  }

  async _wiimPresetek(cel) {
    // a Cantabile kiolvassa, mi van a preset mögött: a Deezer-album / -lista Deezer-kazettaként, a TuneIn-adó rádióként
    // bármelyik hangszórón szól (minden forrás mindenhol); a többi (Tidal, Qobuz…) csak a WiiM-en, a WiiM saját presetjeként
    if (!this._nincsIntegracio) {
      try {
        const v = await this._hass.callWS({ type: "cantabile/wiim_presets", entity_id: cel.entity });
        return (v.presets || []).map((x) => {
          const kep = x.image || null, n = x.number;
          if (x.deezer) return { cim: x.name, alcim: T("WiiM-preset {n} · Deezer", { n }), forras: "stream", tipus: "deezer", id: x.deezer, kep, wiimPreset: n };
          if (x.radio) return { cim: x.name, alcim: T("WiiM-preset {n} · rádió", { n }), forras: "stream", tipus: "preset_radio", id: x.radio, kep, wiimPreset: n };
          return { cim: x.name, alcim: T("WiiM-preset {n}", { n }), forras: "stream", tipus: "wiim_preset", id: String(n), kep };
        });
      } catch (_) { /* régebbi integráció / nem válaszol: a HA WiiM-integrációjának presetjei */ }
    }
    const r = await this._hass.callWS({ type: "media_player/browse_media", entity_id: cel.entity, media_content_id: "wiim_library/library_root/favorites", media_content_type: "playlist" });
    return (r.children || []).filter((x) => x.can_play).map((x) => ({ cim: x.title, alcim: T("WiiM-preset {n}", { n: x.media_content_id }), forras: "stream", tipus: "wiim_preset", id: String(x.media_content_id), kep: x.thumbnail || null }));
  }

  // ---- KERESÉS fül: egy keresőmező, minden forrásban egyszerre (NAS, Deezer, Spotify, WiiM-presetek, Sonos-kedvencek, rádiók).
  // Az azonos album / szám egy sorba kerül, címkékkel, hogy honnan érhető el; koppintásra az ezen a hangszórón szóló
  // legjobb forrásból indul (a NAS mindenhol szól), a címkére koppintva abból; ha sehol nem szól itt, megmondja, hol igen.
  _forrasSzol(forras, hsz) {
    // az útmátrixból, ha megvan: a WiiM-preset itt a WiiM saját presetje (a fordított preset a Deezer / rádió útján megy)
    if (forras === "wiim") {
      const c = this._matrixCella("wiim_preset", hsz);
      if (c) return c.utak.some((u) => u.ut === "wiim_preset" && u.allapot !== "hianyzik");
    } else if (MATRIX_SOR[forras]) {
      const v = this._matrixSzol(MATRIX_SOR[forras], hsz);
      if (v !== null) return v;
    }
    if (forras === "nas" || forras === "radio") return true;
    if (!hsz || hsz.entity === HELYI) return false;
    if (forras === "wiim") return this._wiim(hsz);
    if (forras === "spotify") return hsz.mod === "sonos" || !!(this._stream?.spotify_entity && this._spotifyEszkoz(hsz));
    return hsz.mod === "sonos";                                  // deezer, sonos-kedvenc
  }

  async _mindRajz(lista) {
    const pl = this._polc, kerdes = (pl.keres || "").trim(), hsz = this._hangszoro();
    if (KERES_NORM(kerdes).length < 2) {
      lista.innerHTML = `<div class="puzenet">${T("Írd be, mit keresel – egyszerre keres a zenemappában, a Deezeren, a Spotifyn, a WiiM-presetek, a kedvencek és a rádiók között.")}</div>`;
      return;
    }
    lista.innerHTML = `<div class="puzenet">${T("Keresés mindenhol…")}</div>`;
    const szavak = KERES_NORM(kerdes).split(/\s+/).filter(Boolean), illik = (t) => { const k = KERES_NORM(t); return szavak.every((w) => k.includes(w)); };
    const kulcs = (...t) => t.map((x) => KERES_NORM(String(x || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ")).replace(/[^\p{L}\p{N}]+/gu, "") || String(x || "")).join("|");
    const nas = this._config.magno?.nas, q = encodeURIComponent(kerdes), orszag = this._orszag();
    const wiimCel = this._wiim(hsz) ? hsz : this._kimenetek.find((h) => this._wiim(h));
    const kerdesek = {
      nas: nas && HELYI_TAR(nas) ? this._nasLista() : null,
      dz: this._config.deezer !== false && this._vanSonos() ? Promise.all(["album&limit=12", "track&limit=15", "artist&limit=6"].map((t) => this._dz(`/search/${t.split("&")[0]}?q=${q}&${t.split("&")[1]}`))) : null,
      sp: this._szolgLatszik("spotify") ? this._hass.callWS({ type: "cantabile/spotify", ut: `/search?q=${q}&type=artist,album,track&limit=8&market=${orszag}` }) : null,
      wiim: wiimCel ? this._wiimPresetek(wiimCel) : null,
      kedv: this._vanSonos() ? this._streamKazettak() : null,
      rb: this._rb(`/json/stations/search?name=${q}&limit=8&hidebroken=true&order=clickcount&reverse=true`),
    };
    // a lassú forrás (pl. elérhetetlen Radio Browser) ne tartsa fel a többit: forrásonként legfeljebb 6 mp
    const korlat = (pr) => Promise.race([pr, new Promise((_, nem) => setTimeout(() => nem(new Error("timeout")), 6000))]);
    const nevek = Object.keys(kerdesek), eredm = await Promise.allSettled(nevek.map((k) => (kerdesek[k] ? korlat(kerdesek[k]) : Promise.resolve(null))));
    if (this._polc !== pl || pl.ful !== "mind" || (pl.keres || "").trim() !== kerdes) return;
    const v = Object.fromEntries(nevek.map((k, i) => [k, eredm[i].status === "fulfilled" ? eredm[i].value : null]));
    const hibak = nevek.filter((k, i) => kerdesek[k] && eredm[i].status === "rejected").map((k) => ({ nas: T("Zenemappa"), dz: "Deezer", sp: "Spotify", wiim: "WiiM", kedv: T("Sonos kedvencek"), rb: "Radio Browser" })[k]);

    // összefésülés: kulcs = előadó + cím; forrásonként egy kazetta (a NAS-számnál az albuma, ettől a számtól)
    const albumok = new Map(), szamok = new Map(), eloadok = new Map();
    const tesz = (tar, k, alap, forras, kaz) => { if (!tar.has(k)) tar.set(k, { ...alap, f: {} }); const x = tar.get(k); if (!x.f[forras]) x.f[forras] = kaz; if (!x.kep && kaz.kep) x.kep = kaz.kep; };
    if (v.nas) {
      const MAX = 25;
      v.nas.m.filter((x) => !x.rel.includes("/") && illik(x.nev)).slice(0, 6).forEach((x) => tesz(eloadok, kulcs(x.nev), { cim: x.nev }, "nas", { ut: [{ id: `${nas}/${x.rel}`, cim: x.nev }] }));
      // a mappanévből a tiszta albumcím: „(1978) Dire Straits - Dire Straits [16Bit-44.1kHz]” → „Dire Straits” (1978)
      const albumNev = (nev, el) => {
        // évszám: „(1979)” vagy a név elején „1979 - ” (1900–2039); a „2050 Before the Massacre” nem év
        const evM = /\(((?:19\d|20[0-3])\d)\)/.exec(nev) || /^\s*((?:19\d|20[0-3])\d)\s*[-–.]\s/.exec(nev), ev = evM ? evM[1] : "";
        let c = nev.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/^\s*(?:19\d|20[0-3])\d\s*[-–.]\s+/, "").replace(/\s+/g, " ").trim();
        if (el && KERES_NORM(c).startsWith(KERES_NORM(el) + " ") && / [-–] /.test(c)) c = c.replace(/^.*? [-–] /, "");
        return { c: c || nev, ev };
      };
      v.nas.m.filter((x) => x.rel.includes("/") && illik(x.rel)).slice(0, MAX).forEach((x) => {
        const el = x.rel.split("/")[0], { c, ev } = albumNev(x.nev, el);
        tesz(albumok, kulcs(el, c), { cim: c, al: [el, ev].filter(Boolean).join(" · ") }, "nas", { cim: c, alcim: el, forras: "nas", id: `${nas}/${x.rel}` });
      });
      v.nas.f.filter((x) => illik(x.rel)).slice(0, MAX).forEach((x) => {
        const t = x.rel.split("/"), el = t[0], alb = t.length > 2 ? albumNev(t[t.length - 2], el).c : "", cim = x.nev.replace(/^\s*\d{1,3}[\s.\-_]+/, "");
        tesz(szamok, kulcs(el, cim), { cim, al: [el, alb].filter(Boolean).join(" · ") }, "nas", { nasSzam: x.rel });
      });
    }
    if (v.dz) {
      const [aa, sa, ea] = v.dz;
      (ea?.data || []).filter((x) => illik(x.name)).forEach((x) => tesz(eloadok, kulcs(x.name), { cim: x.name }, "deezer", { ut: [{ id: String(x.id), cim: x.name, kep: x.picture_medium }], kep: x.picture_medium }));
      (aa?.data || []).filter((x) => illik(`${x.artist?.name} ${x.title}`)).forEach((x) => tesz(albumok, kulcs(x.artist?.name, x.title), { cim: x.title, al: x.artist?.name || "" }, "deezer", { cim: x.title, alcim: x.artist?.name || "", forras: "stream", tipus: "deezer", id: x.link, kep: x.cover_medium || null }));
      (sa?.data || []).filter((x) => illik(`${x.artist?.name} ${x.title} ${x.album?.title}`)).forEach((x) => tesz(szamok, kulcs(x.artist?.name, x.title), { cim: x.title, al: [x.artist?.name, x.album?.title].filter(Boolean).join(" · ") }, "deezer",
        { cim: x.album?.title || x.title, alcim: x.artist?.name || "", forras: "stream", tipus: "deezer", id: `https://www.deezer.com/album/${x.album?.id}`, kep: x.album?.cover_medium || null, dzSzam: x.id, dzAlbum: x.album?.id }));
    }
    if (v.sp) {
      const sp = (tip, id) => ({ id: `https://open.spotify.com/${tip}/${id}`, uri: `spotify:${tip}:${id}`, mtype: tip, forras: "stream", tipus: "spotify" });
      (v.sp.artists?.items || []).filter((x) => illik(x.name)).forEach((x) => tesz(eloadok, kulcs(x.name), { cim: x.name }, "spotify", { ut: [{ id: x.id, cim: x.name }], kep: x.images?.[1]?.url || null }));
      (v.sp.albums?.items || []).filter((x) => illik(`${x.artists?.[0]?.name} ${x.name}`)).forEach((x) => tesz(albumok, kulcs(x.artists?.[0]?.name, x.name), { cim: x.name, al: x.artists?.[0]?.name || "" }, "spotify", { cim: x.name, alcim: x.artists?.[0]?.name || "", kep: x.images?.[1]?.url || x.images?.[0]?.url || null, ...sp("album", x.id) }));
      (v.sp.tracks?.items || []).filter((x) => illik(`${x.artists?.[0]?.name} ${x.name} ${x.album?.name}`)).forEach((x) => tesz(szamok, kulcs(x.artists?.[0]?.name, x.name), { cim: x.name, al: [x.artists?.[0]?.name, x.album?.name].filter(Boolean).join(" · ") }, "spotify", { cim: x.name, alcim: x.artists?.[0]?.name || "", kep: x.album?.images?.[1]?.url || null, ...sp("track", x.id) }));
    }
    const presetek = [...(v.wiim || []).filter((k) => illik(k.cim)).map((k) => ({ k, f: "wiim" })), ...(v.kedv || []).filter((k) => illik(k.cim)).map((k) => ({ k, f: "sonos" }))];
    const adok = [...this._config.adok.map((a, i) => ({ a, i })).filter((x) => illik(x.a.nev) || illik(x.a.rovid || "")).map((x) => ({ cim: x.a.nev, al: x.a.virt ? "WEB" : `${MHZ(x.a.frekvencia)} MHz`, sajat: x.i })),
      ...(v.rb || []).filter((t) => t.url_resolved || t.url).map((t) => ({ cim: (t.name || "").trim(), al: [t.countrycode, t.codec, t.bitrate ? `${t.bitrate} kbps` : ""].filter(Boolean).join(" · "), rb: t }))];

    const SORREND = ["nas", "deezer", "spotify", "wiim", "sonos"], CIMKE = { nas: "NAS", deezer: "DEEZER", spotify: "SPOTIFY", wiim: "WIIM", sonos: "SONOS" };
    const cimkek = (x) => SORREND.filter((f) => x.f[f]).map((f) => `<span class="fchip${this._forrasSzol(f, hsz) ? " ok" : ""}" data-f="${f}">${CIMKE[f]}</span>`).join("");
    const MAXS = 20, eL = [...eloadok.values()].slice(0, 10), aL = [...albumok.values()].slice(0, MAXS), sL = [...szamok.values()].slice(0, MAXS);
    const csoport = (cim, db, belso) => db ? `<h5 class="kcsop">${cim}<span>${db}</span></h5>${belso}` : "";
    const sor = (t, i, x) => `<div class="ktsor mindsor"><button data-${t}="${i}"><b>${ESC(x.cim)}</b><small>${ESC(x.al || "")}</small></button><span class="fchipek" data-${t}c="${i}">${cimkek(x)}</span></div>`;
    lista.innerHTML = (hibak.length ? `<div class="puzenet">${T("Nem érhető el most: {h}", { h: hibak.join(", ") })}</div>` : "")
      + ((eL.length + aL.length + sL.length + adok.length + presetek.length === 0) ? `<div class="puzenet">${T("Nincs találat erre: „{q}”.", { q: ESC(kerdes) })}</div>`
      : csoport("ARTISTS", eL.length, `<div class="eloadok">${eL.map((x, i) => `<button data-e="${i}">${ESC(x.cim)} <small>${SORREND.filter((f) => x.f[f]).map((f) => CIMKE[f]).join(" · ")}</small></button>`).join("")}</div>`)
        + csoport("ALBUMS", aL.length, `<div class="ktalal">${aL.map((x, i) => sor("a", i, x)).join("")}</div>`)
        + csoport("TRACKS", sL.length, `<div class="ktalal">${sL.map((x, i) => sor("s", i, x)).join("")}</div>`)
        + csoport(T("RÁDIÓK"), adok.length, `<div class="ktalal">${adok.map((x, i) => `<div class="ktsor"><button data-r="${i}"><b>${ESC(x.cim)}</b><small>${ESC(x.al)}</small></button></div>`).join("")}</div>`)
        + csoport("PRESETS", presetek.length, `<div class="kazettak">${presetek.map((x, i) => this._kazettaCsempe(x.k, i)).join("")}</div>`));
    lista.scrollTop = 0;

    // indítás: a megadott forrásból, vagy az ezen a hangszórón szóló első forrásból; ha egyik sem szól itt, megmondja, hol
    const indit = async (x, forras) => {
      const hsz = this._hangszoro();                              // közben válthatott hangszórót
      const valaszt = forras || SORREND.find((f) => x.f[f] && this._forrasSzol(f, hsz));
      if (!valaszt) {
        const hol = SORREND.filter((f) => x.f[f]).map((f) => `${CIMKE[f]}: ${this._kepesek({ forras: "stream", tipus: f === "wiim" ? "wiim_preset" : f })}`).join(" · ");
        const kepes = this._kimenetek.filter((h) => h !== hsz && !h.tagok && h.entity !== HELYI && this._hass?.states[h.entity]?.state !== "unavailable" && SORREND.some((f) => x.f[f] && this._forrasSzol(f, h)));
        return this._uzen(T("A(z) {h} hangszórón ez egyik forrásból sem szól – {l}.", { h: KN(hsz), l: hol }), this._valtGombok(kepes, () => indit(x)));
      }
      const kaz = x.f[valaszt];
      if (kaz.nasSzam) {
        const t = kaz.nasSzam.split("/"), mappa = t.slice(0, -1).join("/"), id = mappa ? `${nas}/${mappa}` : nas, fajl = `${nas}/${kaz.nasSzam}`;
        let sz;
        try { sz = await this._albumSzamok(id); } catch (err) { return this._uzen(T("A zenemappa nem olvasható: {h}", { h: err?.message || err })); }
        let kezdo = sz.findIndex((y) => y === fajl || SAFE_DECODE(y) === fajl);
        if (kezdo < 0) kezdo = sz.findIndex((y) => SAFE_DECODE(y).endsWith(`/${t[t.length - 1]}`));
        this._polcZar();
        return this._betolt({ cim: mappa ? mappa.split("/").pop() : "NAS", alcim: mappa ? mappa.split("/")[0] : "", forras: "nas", id, szamok: sz.length ? sz : [fajl] }, Math.max(0, kezdo));
      }
      let kezdo = 0;
      if (kaz.dzSzam && kaz.dzAlbum) { try { kezdo = Math.max(0, ((await this._dz(`/album/${kaz.dzAlbum}/tracks?limit=200`)).data || []).findIndex((t) => t.id === kaz.dzSzam)); } catch (e) { /* az album elejéről */ } }
      this._polcZar();
      return this._betolt(kaz, kezdo);
    };
    const elem = { a: aL, s: sL };
    lista.querySelectorAll("[data-a], [data-s]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.a != null ? "a" : "s"; indit(elem[k][Number(b.dataset[k])]); }));
    lista.querySelectorAll(".fchipek .fchip").forEach((c) => c.addEventListener("click", () => {
      const sz = c.parentElement, k = sz.dataset.ac != null ? "a" : "s"; indit(elem[k][Number(sz.dataset[`${k}c`])], c.dataset.f);
    }));
    lista.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => {
      // előadó: a zenemappában ha ott van, különben a Deezer / Spotify előadó-oldala
      // az ELŐADÓK közös lapja (zenemappa + Music Assistant + Deezer); csak Spotify-találatnál a Spotify előadó-oldala
      const x = eL[Number(b.dataset.e)];
      pl.vissza = { ful: "mind", keres: kerdes };                  // a „‹ Vissza” ide hoz vissza
      if (!x.f.nas && !x.f.deezer && x.f.spotify) { pl.ful = "spotify"; pl.ut = x.f.spotify.ut; pl.dzKeres = ""; pl.keres = ""; return this._polcRajz(); }
      const sajat = this._eloTar?.l.find((y) => y.kulcs === KERES_NORM(x.cim).trim());
      const nasUt = x.f.nas?.ut?.[0], dzUt = x.f.deezer?.ut?.[0];
      pl.ful = "eloado"; pl.keres = "";
      pl.ut = [{ id: `e:${KERES_NORM(x.cim).trim()}`, cim: x.cim, nas: nasUt?.id || sajat?.nas, ma: sajat?.ma, dz: dzUt?.id, kep: x.kep || sajat?.kep || null }];
      this._polcRajz();
    }));
    lista.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
      const x = adok[Number(b.dataset.r)]; this._polcZar();
      if (this._mod !== "radio") { this._mod = "radio"; TAR.ir("tablet-radio-mod", "radio"); this._frissit(); this._igazitKesobb(); }
      if (x.sajat != null) this._hangol(x.sajat); else this._netIndit(x.rb);
    }));
    lista.querySelectorAll(".kazettak .kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._presetIndit(presetek[Number(b.dataset.i)].k); }));
  }

  async _wiimRajz(lista) {
    const pl = this._polc, hsz = this._hangszoro();
    const cel = this._wiim(hsz) ? hsz : this._kimenetek.find((h) => this._wiim(h));
    if (!cel) { lista.innerHTML = `<div class="puzenet">${T("Nincs WiiM a hangszórók között.")}</div>`; return; }
    lista.innerHTML = `<div class="puzenet">${T("Betöltés…")}</div>`;
    let kaz;
    try { kaz = await this._wiimPresetek(cel); }
    catch (err) { lista.innerHTML = `<div class="puzenet">${T("A WiiM-presetek nem olvashatók: {h}", { h: ESC(err?.message || err) })}</div>`; return; }
    if (this._polc !== pl || pl.ful !== "wiim") return;
    lista.innerHTML = (this._wiim(hsz) || !kaz.some((k) => k.tipus === "wiim_preset") ? "" : `<div class="puzenet">${T("A Deezer- és a rádió-presetek itt is szólnak; a többi (pl. Tidal) csak a(z) {h} hangszórón – ahhoz válts rá.", { h: ESC(KN(cel)) })}</div>`)
      + (kaz.length ? `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : "")
      + `<div class="puzenet">${kaz.length ? "" : T("Még nincs WiiM-preset.") + " "}${T("Presetet a WiiM Home appban menthetsz – bármelyik zenei szolgáltatásból (Tidal, Qobuz, Amazon, Deezer, rádió…).")}</div>`;
    lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._presetIndit(kaz[Number(b.dataset.i)]); }));
  }

  _sorForras() {
    const hsz = this._hangszoro();
    if (hsz.entity === HELYI) {
      const l = this._helyiLista;
      if (l?.szamok?.length) return { mod: "helyi", hsz, kulcs: `helyi|${l.szamok.length}|${l.szamok[0]}`, akt: l.i };
      return { mod: "nincs", hsz };
    }
    const vez = this._hass?.states[hsz.entity]?.attributes?.group_members?.[0] || hsz.entity;
    const a = this._hass?.states[vez]?.attributes || {}, cid = a.media_content_id || "";
    if (/^x-rincon-mp3radio|^x-sonosapi-stream|^x-sonosapi-radio/.test(cid) || (this._mod === "radio" && SZOL(this._allapot(hsz)))) return { mod: "radio", hsz };
    if (hsz.mod === "sonos") return { mod: "sonos", hsz, vez, kulcs: `sonos|${vez}|${a.queue_size}`, akt: a.queue_size ? (Number(a.queue_position) || 1) - 1 : -1 };
    const kaz = this._kazetta();
    if (kaz?.szamok?.length) return { mod: "wiim", hsz, kaz, kulcs: `wiim|${kaz.id}`, akt: this._szamIndex(kaz, a) };
    // WiiM saját sora (pl. presetből vagy a WiiM appból indított album): a HA wiim-integrációjának böngészőjéből
    if (this._wiim(hsz)) {
      const cimek = this._wiimSorCimek?.[hsz.entity] || [], akt = cimek.indexOf(a.media_title || "");
      // a sor csak akkor töltődik újra, ha a szóló szám nincs a listában (új preset / album), nem minden számváltáskor
      return { mod: "wiimsor", hsz, kulcs: `wiimsor|${hsz.entity}|${cimek.length}|${akt < 0 ? a.media_title || "" : ""}`, akt };
    }
    return { mod: "nincs", hsz };
  }

  async _sorRajz(lista) {
    const pl = this._polc; if (!pl) return;
    const mh = this._maE(this._hangszoro());
    if (mh && this._maSorGomb(this._hangszoro())) return this._maSorRajz(lista, mh);
    const f = this._sorForras();
    if (f.mod === "radio") { lista.innerHTML = `<div class="puzenet">${T("Rádióadó szól – ott nincs lejátszási sor.")}</div>`; return; }
    if (f.mod === "nincs") { lista.innerHTML = `<div class="puzenet">${T("A(z) {h} hangszórón most nincs lejátszási sor. Tegyél be egy kazettát.", { h: ESC(KN(f.hsz)) })}</div>`; return; }
    lista.innerHTML = `<div class="puzenet">${T("Betöltés…")}</div>`;
    let elemek;
    try {
      if (f.mod === "sonos") {
        const v = await this._hass.callWS({ type: "call_service", domain: "sonos", service: "get_queue", target: { entity_id: f.vez }, return_response: true });
        elemek = (v?.response?.[f.vez] || []).map((x) => ({
          cim: x.media_title && !/[?&]authSig=|^[a-z0-9+.-]+:\/\//i.test(x.media_title) ? x.media_title
            : /^https?:/i.test(x.media_content_id || "") ? FAJLNEV(x.media_content_id) || T("(cím nélkül)") : /^x-sonos-http:/i.test(x.media_content_id || "") ? T("(cím nélkül – Deezer)") : T("(cím nélkül)"),
          al: [x.media_artist, x.media_album_name].filter(Boolean).join(" · "),
          id: x.media_content_id, nas: /^https?:\/\/[^/]+\/media\/local\//i.test(x.media_content_id || "") }));
      } else if (f.mod === "wiimsor") {
        const v = await this._hass.callWS({ type: "media_player/browse_media", entity_id: f.hsz.entity, media_content_id: "wiim_library/library_root/playlists", media_content_type: "playlist" });
        elemek = (v.children || []).map((x) => ({ cim: x.title || T("(cím nélkül)"), al: "", idx: x.media_content_id }));
        this._wiimSorCimek = { ...(this._wiimSorCimek || {}), [f.hsz.entity]: elemek.map((e) => e.cim) };
        if (!elemek.length) { lista.innerHTML = `<div class="puzenet">${T("A(z) {h} hangszórón most nincs lejátszási sor. Tegyél be egy kazettát.", { h: ESC(KN(f.hsz)) })}</div>`; return; }
      } else {
        const szamok = f.mod === "helyi" ? this._helyiLista.szamok : f.kaz.szamok;
        const kiir = (id) => this._helyiNevek?.get(id) || FAJLNEV(id);
        elemek = szamok.map((id) => ({ cim: kiir(id), al: f.mod === "wiim" ? f.kaz.cim || "" : "" }));
      }
    } catch (err) {
      lista.innerHTML = `<div class="puzenet">${T("A sor nem olvasható: {h}", { h: ESC(err?.message || err) })}</div>`; return;
    }
    if (this._polc !== pl || pl.ful !== "sor") return;
    pl.sor = { kulcs: f.mod === "wiimsor" ? this._sorForras().kulcs : f.kulcs, db: elemek.length, elemek };
    const kevert = !!this._hass?.states[f.vez || ""]?.attributes?.shuffle, szerk = f.mod === "sonos";
    // húzással átrendezhető: Sonoson (keverés nélkül – ott a sor sorrendje nem a lejátszásé), WiiM-en és BT-n
    const huz = elemek.length > 1 && !(szerk && kevert) && f.mod !== "wiimsor";
    lista.innerHTML = `<div class="sorfej">${ESC(KN(f.hsz))} · ${T("{n} szám", { n: elemek.length })}${kevert ? ` · ${T("keverve")}` : ""}${szerk && kevert ? `<span> – ${T("keverés közben a „következőnek” nem érhető el")}</span>` : ""}</div>
      <div class="sorlista${huz ? " huzhato" : ""}">${elemek.map((e, i) => `<div class="sorsor">${huz ? `<span class="foga" title="${T("Húzd az átrendezéshez")}"><i></i><i></i><i></i></span>` : ""}<button data-q="${i}"><span class="sn">${i + 1}</span><span class="st"><b>${ESC(e.cim)}</b>${e.al ? `<small>${ESC(e.al)}</small>` : ""}</span></button>${szerk
        ? `<span class="sorm">${e.nas && !kevert ? `<button class="sm" data-kov="${i}" title="${T("Következőnek")}">${SI.kov}</button>` : ""}<button class="sm" data-tor="${i}" title="${T("Törlés a sorból")}">${SI.torol}</button></span>` : ""}</div>`).join("")}</div>`;
    lista.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => this._sorUgrik(Number(b.dataset.q))));
    if (huz) this._sorHuzas(lista, f);
    lista.querySelectorAll("[data-kov]").forEach((b) => b.addEventListener("click", () => this._sorKovetkezo(f, Number(b.dataset.kov))));
    lista.querySelectorAll("[data-tor]").forEach((b) => b.addEventListener("click", () => {
      // kétlépcsős: első koppintás „Biztos?”, a 3 mp-en belüli második töröl
      if (!b.classList.contains("biztos")) { b.classList.add("biztos"); b.textContent = T("Biztos?"); setTimeout(() => { b.classList.remove("biztos"); b.innerHTML = SI.torol; }, 3000); return; }
      this._sorTorol(f, Number(b.dataset.tor));
    }));
    this._sorKiemel(true);
  }

  // a szóló szám kiemelése; ha közben más lett a sor (új kazetta), újrarajzol
  _sorKiemel(gorget = false) {
    const pl = this._polc;
    // MA-sor: számváltáskor (az MA-lejátszó új címe) a lista újra, a szóló számmal kiemelve (2.7.1)
    if (pl?.ful === "sor" && pl.maSor) {
      const st = this._hass?.states[pl.maSor.e], cid = `${st?.attributes?.media_content_id || ""}|${st?.attributes?.media_title || ""}`;
      if (cid !== pl.maSor.cid && !pl.maSor.tolt) { pl.maSor.tolt = true; this._maSorRajz(this.shadowRoot.querySelector(".plista"), pl.maSor.e, true); }
      return;
    }
    if (pl?.ful !== "sor" || !pl.sor) return;
    const lista = this.shadowRoot.querySelector(".plista"), f = this._sorForras();
    if (f.kulcs !== pl.sor.kulcs) { pl.sor = null; this._sorRajz(lista); return; }
    let ujra = false;
    lista.querySelectorAll(".sorlista [data-q]").forEach((b, i) => {
      const akt = i === f.akt;
      b.parentElement.classList.toggle("akt", akt);
      if (akt !== b.classList.contains("akt")) { b.classList.toggle("akt", akt); b.querySelector(".sn").textContent = akt ? "▶" : String(i + 1); ujra = ujra || akt; }
    });
    const el = lista.querySelector(".sorlista .akt");
    if (el && (gorget || ujra)) lista.scrollTop = Math.max(0, el.offsetTop - lista.offsetTop - lista.clientHeight / 3);
  }

  // húzás a fogantyúnál (egér és érintés): a sor az ujjal mozog, a beszúrás helyét vonal jelzi; a lista széléhez érve
  // görget; elengedéskor áthelyez
  _sorHuzas(lista, f) {
    lista.querySelectorAll(".sorlista .foga").forEach((h) => h.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0) return;
      ev.preventDefault();
      const sor = h.closest(".sorsor"), sorok = [...lista.querySelectorAll(".sorlista .sorsor")], honnan = sorok.indexOf(sor);
      const kezdY = ev.clientY, kezdG = lista.scrollTop;
      let hova = honnan, y = ev.clientY, gorgeto = null;
      try { h.setPointerCapture(ev.pointerId); } catch (e) { /* régi böngésző */ }
      sor.classList.add("huz");
      const jelol = () => {
        sor.style.transform = `translateY(${y - kezdY + lista.scrollTop - kezdG}px)`;
        let k = sorok.length;
        for (let j = 0; j < sorok.length; j++) {
          if (sorok[j] === sor) continue;
          const t = sorok[j].getBoundingClientRect();
          if (y < t.top + t.height / 2) { k = j; break; }
        }
        hova = k > honnan ? k - 1 : k;
        sorok.forEach((x, j) => { x.classList.toggle("ide", j === k && k !== honnan && k !== honnan + 1); x.classList.toggle("ideala", k === sorok.length && j === sorok.length - 1 && honnan !== sorok.length - 1); });
      };
      const mozog = (e) => {
        y = e.clientY; jelol();
        const t = lista.getBoundingClientRect(), szel = 36;
        const seb = y < t.top + szel ? -8 : y > t.bottom - szel ? 8 : 0;
        if (seb && !gorgeto) gorgeto = setInterval(() => { lista.scrollTop += seb; jelol(); }, 16);
        if (!seb && gorgeto) { clearInterval(gorgeto); gorgeto = null; }
        if (seb && gorgeto) { clearInterval(gorgeto); gorgeto = setInterval(() => { lista.scrollTop += seb; jelol(); }, 16); }
      };
      const vege = () => {
        h.removeEventListener("pointermove", mozog); h.removeEventListener("pointerup", vege); h.removeEventListener("pointercancel", vege);
        if (gorgeto) clearInterval(gorgeto);
        sor.classList.remove("huz"); sor.style.transform = "";
        sorok.forEach((x) => x.classList.remove("ide", "ideala"));
        if (hova !== honnan) {
          // azonnal a helyére (a valódi sorrendet a frissítés hozza)
          const sl = sor.parentElement;
          sl.insertBefore(sor, hova > honnan ? sorok[hova].nextSibling : sorok[hova]);
          this._sorAthelyez(f, honnan, hova);
        }
      };
      h.addEventListener("pointermove", mozog); h.addEventListener("pointerup", vege); h.addEventListener("pointercancel", vege);
    }));
  }

  async _sorAthelyez(f, honnan, hova) {
    const mozgat = (t) => { const x = [...t]; x.splice(hova, 0, x.splice(honnan, 1)[0]); return x; };
    try {
      if (f.mod === "sonos") await this._hiv("cantabile", "move_queue_item", { entity_id: f.vez, from: honnan, to: hova });
      else if (f.mod === "wiim") {
        const kaz = { ...f.kaz, szamok: mozgat(f.kaz.szamok) };
        TAR.ir("tablet-magno-kazetta", JSON.stringify({ ...kaz, entity: f.hsz.entity }));
        if (!this._config.magno?.szkript && !this._nincsIntegracio) await this._hiv("cantabile", "set_order", { entity_id: f.hsz.entity, tracks: kaz.szamok });
      } else if (f.mod === "helyi") {
        const l = this._helyiLista, most = l.szamok[l.i];
        l.szamok = mozgat(l.szamok); l.i = l.szamok.indexOf(most);
        this._helyiElore = null;
      }
    } catch (err) { this._uzen(T("Az áthelyezés nem sikerült: {h}", { h: err?.message || err })); }
    this._sorFrissitKesobb();
  }

  async _sorTorol(f, i) {
    try {
      await this._hiv("sonos", "remove_from_queue", { entity_id: f.vez, queue_position: i });
      this._sorFrissitKesobb();
    } catch (err) { this._uzen(T("A törlés nem sikerült: {h}", { h: err?.message || err })); }
  }

  // „következőnek”: a szám a szóló után kerül (Sonos enqueue: next), a régi helyéről törlődik (csak NAS-számnál: a
  // Deezer-elem újra beszúrva elveszti a címét; keverés közben a Sonos véletlen helyre szúr, ezért ott nem kínáljuk)
  async _sorKovetkezo(f, i) {
    const e = this._polc?.sor?.elemek?.[i], akt = f.akt;
    if (!e?.id || i === akt) return;
    try {
      await this._hiv("media_player", "play_media", { entity_id: f.vez, media_content_id: e.id, media_content_type: "music", enqueue: "next" });
      await this._hiv("sonos", "remove_from_queue", { entity_id: f.vez, queue_position: i > akt ? i + 1 : i });
      this._sorFrissitKesobb();
    } catch (err) { this._uzen(T("Az áthelyezés nem sikerült: {h}", { h: err?.message || err })); }
  }

  // NAS-számok (kazetta vagy kereső) a szóló Sonos sorába: „next” = a szóló után (fordított sorrendben, hogy egymás után
  // jöjjenek), „add” = a végére
  async _sorbaTesz(szamok, mod) {
    const hsz = this._hangszoro(), s = this._hass?.states[hsz.entity];
    const vez = s?.attributes?.group_members?.[0] || hsz.entity;
    if (hsz.mod !== "sonos") return this._uzen(T("Sorba tenni csak Sonos hangszórón lehet."));
    if (this._hass.states[vez]?.attributes?.shuffle) return this._uzen(T("Keverés közben a Sonos véletlen helyre teszi – kapcsold ki a SHUFFLE-t."));
    const lista = await this._sonosValtozat(szamok);
    try {
      for (const id of mod === "next" ? [...lista].reverse() : lista)
        await this._hiv("media_player", "play_media", { entity_id: vez, media_content_id: id, media_content_type: "music", enqueue: mod });
      this._uzen(T(mod === "next" ? "{m} a szóló után következik." : "{m} a sor végére került.", { m: lista.length === 1 ? T("A szám") : T("{n} szám", { n: lista.length }) }));
      if (this._polc?.ful === "sor") this._sorFrissitKesobb();
    } catch (err) { this._uzen(T("A sorba tétel nem sikerült: {h}", { h: err?.message || err })); }
  }

  _sorFrissitKesobb() {
    clearTimeout(this._sorIdo);
    this._sorIdo = setTimeout(() => { if (this._polc?.ful === "sor") { this._polc.sor = null; this._sorRajz(this.shadowRoot.querySelector(".plista")); } }, 900);
  }

  async _sorUgrik(i) {
    const f = this._sorForras();
    try {
      if (f.mod === "sonos" && await this._ujratoltElavult(f.hsz, i)) return;
      if (f.mod === "sonos") await this._hiv("sonos", "play_queue", { entity_id: f.vez, queue_position: i });
      else if (f.mod === "helyi") await this._helyiSzam(i);
      else if (f.mod === "wiim") await this._sorozat(f.hsz, f.kaz.szamok, i);
      else if (f.mod === "wiimsor") await this._hiv("media_player", "play_media", { entity_id: f.hsz.entity, media_content_id: String(this._polc?.sor?.elemek?.[i]?.idx ?? i), media_content_type: "track" });
    } catch (err) { this._uzen(T("Nem sikerült a számra ugrani: {h}", { h: err?.message || err })); }
  }

  async _polcRajz() {
    const p = this.shadowRoot.getElementById("polc"), pl = this._polc;
    if (!pl) return;
    p.hidden = false;
    const nasGyoker = this._config.magno?.nas;
    const szolg = ["spotify", "tidal"].includes(pl.ful), szolgNev = pl.ful === "spotify" ? "Spotify" : "Tidal";
    const ut = pl.ful === "eloado" ? (pl.ut.length ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(pl.ut.map((x) => x.cim).join(" › "))}`
        : `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Előadó keresése…")}" value="${ESC(pl.keres || "")}">`)
      : (pl.ful === "nas" || pl.ful === "deezer" || szolg) && pl.ut.length
      ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(pl.ut.map((x) => x.cim).join(" › "))}`
      : pl.ful === "sor" ? ""
      : pl.ful === "party" ? T("Végtelen keverés · vendégkívánságok")
      : pl.ful === "listak" ? (pl.ut.length ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(pl.ut[0].cim)}` : T("Listák"))
      : pl.ful === "mufaj" ? (pl.ut.length ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(pl.ut[0].cim)}` : T("Műfajok"))
      : pl.ful === "mind" ? `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Keresés mindenhol…")}" value="${ESC(pl.keres || "")}">`
      : pl.ful === "wiim" ? T("WiiM-presetek")
      : pl.ful === "ma" ? (pl.ut.length ? `<button data-vissza>${T("‹ Vissza")}</button>${ESC(pl.ut[pl.ut.length - 1].cim)}` : `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Keresés a Music Assistantban…")}" value="${ESC(pl.keres || "")}">`)
      : pl.ful === "deezer" ? `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Keresés a Deezeren…")}" value="${ESC(pl.keres || "")}">`
      : szolg ? `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Keresés: {s}…", { s: szolgNev })}" value="${ESC(pl.keres || "")}">`
      : nasGyoker ? `<input class="pkeres" id="pkeres" type="search" enterkeyhint="search" autocomplete="off" placeholder="${T("Keresés a zenemappában…")}" value="${ESC(pl.keres || "")}">`
      : (pl.ful === "tel" ? T("Saját zene") : pl.ful === "nas" ? T("Zenemappa") : T("Sonos kedvencek"));
    const forrasok = this._polcForrasok(), forrasban = forrasok.includes(pl.ful);
    p.innerHTML = `
      <div class="uzfej"><i></i>CANTABILE · LIBRARY</div>
      <div class="pfej">
        <button class="pful ${pl.ful === "mind" ? "akt" : ""}" data-ful="mind">${T("KERESÉS")}</button>
        <button class="pful ${pl.ful === "eloado" ? "akt" : ""}" data-ful="eloado">${T("ELŐADÓK")}</button>
        ${nasGyoker || this._config.deezer !== false ? `<button class="pful ${pl.ful === "mufaj" ? "akt" : ""}" data-ful="mufaj">${T("MŰFAJOK")}</button>` : ""}
        ${nasGyoker ? `<button class="pful ${pl.ful === "party" ? "akt" : ""}" data-ful="party">PARTY</button>` : ""}
        <button class="pful ${pl.ful === "listak" ? "akt" : ""}" data-ful="listak">${T("LISTÁK")}</button>
        <button class="pful ${forrasban ? "akt" : ""}" data-ful="forras">${T("FORRÁSOK")}<i class="pnyil"></i></button>
        <button class="pful ${pl.ful === "sor" ? "akt" : ""}" data-ful="sor">QUEUE</button>
        <div class="put">${ut}</div>
        <button class="pzar" title="${T("Bezár")}">×</button>
      </div>
      ${forrasban ? `<div class="pforras">
        ${this._vanSonos() ? `<button class="pful ${pl.ful === "stream" ? "akt" : ""}" data-ful="stream">STREAMING</button>` : ""}
        ${this._config.deezer !== false && (this._vanSonos() || this._kimenetek.some((h) => this._wiim(h) || h.ma)) ? `<button class="pful ${pl.ful === "deezer" ? "akt" : ""}" data-ful="deezer">DEEZER</button>` : ""}
        ${this._szolgLatszik("spotify") ? `<button class="pful ${pl.ful === "spotify" ? "akt" : ""}" data-ful="spotify" title="${T("kísérleti")}">SPOTIFY<sup>β</sup></button>` : ""}
        ${this._szolgLatszik("tidal") ? `<button class="pful ${pl.ful === "tidal" ? "akt" : ""}" data-ful="tidal" title="${T("kísérleti")}">TIDAL<sup>β</sup></button>` : ""}
        ${this._kimenetek.some((h) => this._wiim(h)) ? `<button class="pful ${pl.ful === "wiim" ? "akt" : ""}" data-ful="wiim">WIIM</button>` : ""}
        ${this._maInfo?.available ? `<button class="pful ${pl.ful === "ma" ? "akt" : ""}" data-ful="ma" title="Music Assistant">MA</button>` : ""}
        <button class="pful ${pl.ful === "nas" ? "akt" : ""}" data-ful="nas">NAS</button>
        <button class="pful ${pl.ful === "tel" ? "akt" : ""}" data-ful="tel">PHONE</button>
      </div>` : ""}
      <div class="ptest"><div class="plista"><div class="puzenet">${T("Betöltés…")}</div></div></div>`;
    p.querySelectorAll(".pfej .pful, .pforras .pful").forEach((b) => b.addEventListener("click", () => {
      let f = b.dataset.ful;
      // FORRÁSOK: a legutóbb használt forrás (vagy az első) nyílik, alatta a többi forrás sora
      if (f === "forras") { const t = TAR.olvas("tablet-magno-forras"); f = forrasok.includes(t) ? t : forrasok.includes("nas") ? "nas" : forrasok[0]; }
      if (forrasok.includes(f)) TAR.ir("tablet-magno-forras", f);
      pl.vissza = null; pl.ful = f; pl.ut = []; pl.keres = ""; if (pl.ful !== "sor") TAR.ir("tablet-magno-ful", pl.ful); this._polcRajz();
    }));
    p.querySelector(".pzar").addEventListener("click", () => this._polcZar());
    p.querySelector("[data-vissza]")?.addEventListener("click", () => {
      pl.ut.pop();
      if (!pl.ut.length && pl.vissza) { Object.assign(pl, pl.vissza); pl.vissza = null; }   // a KERESÉS találataihoz
      else if ((pl.ful === "deezer" || szolg) && !pl.ut.length) pl.keres = pl.dzKeres || "";
      this._polcRajz();
    });
    const lista = p.querySelector(".plista");
    const kereso = p.querySelector("#pkeres");
    if (kereso) {
      // gépelés közben csak a találati lista frissül (a mező és a billentyűzet marad)
      kereso.addEventListener("input", () => {
        pl.keres = kereso.value; clearTimeout(this._keresIdo);
        this._keresIdo = setTimeout(() => (pl.ful === "eloado" ? this._eloadoRajz(lista) : pl.ful === "mind" ? this._mindRajz(lista) : pl.ful === "ma" ? this._maRajz(lista) : KERES_NORM(pl.keres).length >= 2 ? (pl.ful === "deezer" ? this._deezerRajz(lista) : szolg ? this._szolgRajz(lista, pl.ful) : this._keresRajz(lista)) : this._polcRajz()), pl.ful === "deezer" || szolg || pl.ful === "mind" || pl.ful === "ma" ? 450 : 180);
      });
      kereso.addEventListener("keydown", (e) => { if (e.key === "Enter") kereso.blur(); });
      this._mikHozza(kereso);
    }
    if (pl.ful === "mind") return this._mindRajz(lista);
    if (pl.ful === "eloado") return this._eloadoRajz(lista);
    if (pl.ful === "party") return this._partyRajz(lista);
    if (pl.ful === "listak") return this._listakRajz(lista);
    if (pl.ful === "ma") return this._maRajz(lista);
    if (pl.ful === "deezer") return this._deezerRajz(lista);
    if (szolg) return this._szolgRajz(lista, pl.ful);
    if (KERES_NORM(pl.keres || "").length >= 2 && !(pl.ful === "nas" && pl.ut.length)) return this._keresRajz(lista);
    const kulcs = (x) => JSON.stringify([x?.ful, x?.ut.map((y) => y.id), KERES_NORM(x?.keres || "").length >= 2 && !x?.ut.length]);
    const allapot = kulcs(pl);
    try {
      if (pl.ful === "tel") return this._telRajz(lista);
      if (pl.ful === "sor") return this._sorRajz(lista);
      if (pl.ful === "wiim") return this._wiimRajz(lista);
      if (pl.ful === "mufaj") return this._mufajRajz(lista);
      if (pl.ful === "stream") {
        const kaz = await this._streamKazettak();
        if (allapot !== kulcs(this._polc)) return;
        const hsz = this._hangszoro(), sonos = hsz.mod === "sonos";
        // nem Sonoson: a mátrix szerint a kedvenc tartalma (Deezer, Spotify, rádió) szólhat itt (2.7.0b8 óta)
        const mx = sonos ? null : this._matrixSzol("sonos_kedvenc", hsz);
        const megj = sonos ? "" : mx ? T("A(z) {h} hangszórón a kedvenc tartalma szól (Deezer-album / -lista, Spotify vagy rádió); ami csak a Sonos saját szolgáltatásából érhető el, az Sonoson szól.", { h: KN(hsz) })
          : T("A streaming kazetták csak Sonos hangszórón szólnak – válts Sonos hangszóróra.");
        lista.innerHTML = (megj ? `<div class="puzenet">${ESC(megj)}</div>` : "")
          + (kaz.length ? `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : `<div class="puzenet">${T("Nincs Sonos-kedvenc lista vagy album.")}</div>`);
        lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.i)]); }));
        return;
      }
      if (!nasGyoker) { lista.innerHTML = `<div class="puzenet">${T("Nincs megadva zenemappa (⚙ → Tape deck → Zenemappa).")}</div>`; return; }
      const hol = pl.ut.length ? pl.ut[pl.ut.length - 1] : { id: nasGyoker, cim: "NAS" };
      const r = await this._bongesz(hol.id);
      if (allapot !== kulcs(this._polc)) return;
      // a gyökérben a feltöltési és a 48 kHz-es mappa, meg a .nomedia jelzésű (pl. archívum) mappák nem látszanak
      const rejtett = !pl.ut.length ? ((await this._nasLista().catch(() => null))?.rejtett || []) : [];
      const mappak = (r.children || []).filter((x) => x.can_expand && !(!pl.ut.length && [this._telMappa(), this._config.magno?.hires, ...rejtett].includes(x.title))).sort((x, y) => x.title.localeCompare(y.title, NYELV(), { numeric: true }));
      const szamok = await this._sorrendben(hol.id, (r.children || []).filter(ZENE));
      if (allapot !== kulcs(this._polc)) return;
      if (!pl.ut.length) {
        // előadók betűrenddel, bal oldalt betű-ugró
        const betu = (t) => { const b = t.normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase(); return /[A-Z]/.test(b) ? b : "#"; };
        const betuk = [...new Set(mappak.map((m) => betu(m.title)))];
        p.querySelector(".ptest").insertAdjacentHTML("afterbegin", `<div class="betuk">${betuk.map((b) => `<button data-b="${b}">${b}</button>`).join("")}</div>`);
        lista.innerHTML = `<div class="eloadok">${mappak.map((m, i) => `<button data-i="${i}" data-b="${betu(m.title)}">${ESC(m.title)}</button>`).join("")}</div>`;
        p.querySelectorAll(".betuk button").forEach((b) => b.addEventListener("click", () => {
          const cel = lista.querySelector(`.eloadok button[data-b="${b.dataset.b}"]`);
          if (cel) lista.scrollTop = cel.offsetTop - lista.offsetTop;
        }));
        lista.querySelectorAll(".eloadok button").forEach((b) => b.addEventListener("click", () => {
          const m = mappak[Number(b.dataset.i)]; pl.ut.push({ id: m.media_content_id, cim: m.title }); this._polcRajz();
        }));
        return;
      }
      // album-szint: almappák kazettaként; ha maga a mappa is tartalmaz számokat, az is egy kazetta
      const eloado = pl.ut[0].cim;
      const kaz = mappak.map((m) => ({ cim: m.title, alcim: eloado, forras: "nas", id: m.media_content_id, mappa: true }));
      if (szamok.length) kaz.unshift({ cim: hol.cim, alcim: T("{n} szám", { n: szamok.length }), forras: "nas", id: hol.id });
      lista.innerHTML = kaz.length ? `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : `<div class="puzenet">${T("Üres mappa.")}</div>`;
      lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", async () => {
        const k = kaz[Number(b.dataset.i)];
        if (k.mappa) {
          // ha az albummappában nincs szám, csak további mappák (pl. CD1, CD2), akkor belépünk
          const sz = await this._albumSzamok(k.id);
          if (!sz.length) { pl.ut.push({ id: k.id, cim: k.cim }); this._polcRajz(); return; }
          k.szamok = sz;
        }
        this._polcZar();
        this._betolt({ cim: k.cim, alcim: k.alcim, forras: "nas", id: k.id, szamok: k.szamok });
      }));
    } catch (err) {
      lista.innerHTML = `<div class="puzenet">${T("Hiba: {h}", { h: ESC(err?.message || err) })}</div>`;
    }
  }

  // a FORRÁSOK alatti fülek (amelyik ezen a kártyán értelmes)
  _polcForrasok() {
    return [...(this._vanSonos() ? ["stream", ...(this._config.deezer !== false ? ["deezer"] : [])] : []), ...["spotify", "tidal"].filter((x) => this._szolgLatszik(x)),
      ...(this._kimenetek.some((h) => this._wiim(h)) ? ["wiim"] : []), ...(this._maInfo?.available ? ["ma"] : []), "nas", "tel"];
  }

  _dzLehet() { return this._config.deezer !== false && this._vanSonos(); }

  // ---- ELŐADÓK: a zenemappa (előadó/album/szám) és a Music Assistant előadói egy névsorban; az előadó lapja minden forrásból ----
  async _eloadoIndex() {
    const t = this._eloTar;
    if (t && Date.now() - t.ido < 300000) return t.l;
    const nas = this._config.magno?.nas, m = new Map();
    const tesz = (nev, adat) => {
      const k = KERES_NORM(nev).trim(); if (!k) return;
      const x = m.get(k) || { nev: String(nev).trim(), kulcs: k };
      m.set(k, Object.assign(x, adat, { kep: x.kep || adat.kep || null }));
    };
    let hibas = false;
    const [nr, mr] = await Promise.all([nas ? this._bongesz(nas).catch(() => { hibas = true; return null; }) : null,
      this._maInfo?.available ? this._maMind("artist").catch(() => { hibas = true; return null; }) : null]);
    const kihagy = [this._telMappa(), this._config.magno?.hires];
    for (const x of nr?.children || []) if (x.can_expand && !kihagy.includes(x.title)) tesz(x.title, { nas: x.media_content_id });
    // a címkézetlen fájlokból az MA „01”, „02_Sweet”-féle előadókat is felvesz – ezek kimaradnak (a „50 Cent” nem)
    for (const x of mr?.items || []) if (x.name && !/^\d{1,3}(\s*[-_.)]|\s*$)/.test(x.name)) tesz(x.name, { ma: x.uri, kep: x.image || null });
    const l = [...m.values()].sort((a, b) => a.nev.localeCompare(b.nev, NYELV(), { numeric: true }));
    this._eloTar = { ido: hibas ? 0 : Date.now(), l };     // ha egy forrás nem válaszolt, legközelebb újra kéri
    return l;
  }

  async _eloadoRajz(lista) {
    const pl = this._polc; if (!pl) return;
    const hely = pl.ut[pl.ut.length - 1];
    lista.parentElement?.querySelector(".betuk")?.remove();
    if (hely) return this._eloadoLap(lista, hely);
    const kerdes = (pl.keres || "").trim(), q = KERES_NORM(kerdes);
    const friss = () => this._polc === pl && pl.ful === "eloado" && !pl.ut.length && (pl.keres || "").trim() === kerdes;
    if (!this._eloTar) lista.innerHTML = `<div class="puzenet">${T("Előadók összegyűjtése…")}</div>`;
    await this._maInfoLeker();
    let l;
    try { l = await this._eloadoIndex(); }
    catch (e) { if (friss()) lista.innerHTML = `<div class="puzenet">${T("Hiba: {h}", { h: ESC(e?.message || e) })}</div>`; return; }
    if (!friss()) return;
    const szurt = q ? l.filter((x) => x.kulcs.includes(q)) : l;
    const betu = (t) => { const b = KERES_NORM(t).charAt(0).toUpperCase(); return /[A-Z]/.test(b) ? b : "#"; };
    const pont = (x) => `<span class="edot">${x.nas ? `<i class="fp f-nas"></i>` : ""}${x.ma ? `<i class="fp f-ma"></i>` : ""}${x.dz ? `<i class="fp f-dz"></i>` : ""}</span>`;
    const gombok = (lst, el) => `<div class="eloadok elista">${lst.map((x, i) => `<button data-${el}="${i}" data-b="${betu(x.nev)}">${pont(x)}<span>${ESC(x.nev)}</span></button>`).join("")}</div>`;
    lista.innerHTML = szurt.length ? gombok(szurt, "x")
      : `<div class="puzenet">${l.length ? T("Nincs ilyen előadó a könyvtárban.") : T("Nincs előadó: se zenemappa, se Music Assistant-könyvtár.")}</div>`;
    lista.scrollTop = 0;
    if (!q && szurt.length > 30) {
      const betuk = [...new Set(szurt.map((x) => betu(x.nev)))];
      lista.parentElement?.querySelector(".betuk")?.remove();
      lista.insertAdjacentHTML("beforebegin", `<div class="betuk">${betuk.map((b) => `<button data-b="${b}">${b}</button>`).join("")}</div>`);
      lista.parentElement.querySelectorAll(".betuk button").forEach((b) => b.addEventListener("click", () => {
        const cel = lista.querySelector(`.elista button[data-b="${b.dataset.b}"]`);
        if (cel) lista.scrollTop = cel.offsetTop - lista.offsetTop;
      }));
    }
    const nyit = (x) => { pl.ut.push({ id: `e:${x.kulcs || x.dz}`, cim: x.nev, nas: x.nas, ma: x.ma, dz: x.dz, kep: x.kep }); pl.keres = ""; this._polcRajz(); };
    lista.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", () => nyit(szurt[Number(b.dataset.x)])));
    // kereséskor a Deezer előadói is (amelyek nincsenek a saját könyvtárban)
    if (q.length < 2 || !this._dzLehet()) return;
    let dz;
    try { dz = ((await this._dz(`/search/artist?q=${encodeURIComponent(kerdes)}&limit=12`)).data || []).sort((x, y) => (y.nb_fan || 0) - (x.nb_fan || 0)); } catch (e) { return; }
    if (!friss()) return;
    const van = new Set(szurt.map((x) => x.kulcs));
    const uj = dz.filter((x) => !van.has(KERES_NORM(x.name).trim())).map((x) => ({ nev: x.name, dz: String(x.id), kep: x.picture_medium || null }));
    if (!uj.length) return;
    lista.querySelector(".puzenet")?.remove();
    lista.insertAdjacentHTML("beforeend", `<h5 class="kcsop"><i class="fp f-dz"></i>${T("A DEEZEREN")}<span>${uj.length}</span></h5>${gombok(uj, "d")}`);
    lista.querySelectorAll("[data-d]").forEach((b) => b.addEventListener("click", () => nyit(uj[Number(b.dataset.d)])));
  }

  // az előadó lapja: fejléc (kép, források, KEVERVE · RÁDIÓ), alatta forrásonként: saját zenemappa, Music Assistant, Deezer (+ hasonló előadók)
  async _eloadoLap(lista, e) {
    const pl = this._polc, nas = String(this._config.magno?.nas || "").replace(/\/$/, "");
    const friss = () => this._polc === pl && pl.ful === "eloado" && pl.ut[pl.ut.length - 1] === e;
    const monogram = e.cim.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    lista.innerHTML = `<div class="ehos" style="--c:${SZIN(e.cim)}">
        <div class="ekep">${e.kep ? `<img src="${ESC(e.kep)}" alt="">` : `<span>${ESC(monogram)}</span>`}</div>
        <div class="enev"><small>ARTIST</small><b>${ESC(e.cim)}</b><span class="echip"></span></div>
        <div class="egomb"><button class="uzgomb" data-ea="kever">▶ ${T("KEVERVE")}</button><button class="uzgomb" data-ea="radio" hidden>◉ ${T("RÁDIÓ")}</button></div>
      </div>
      <div class="eszak" data-sz="nas"></div><div class="eszak" data-sz="ma"></div><div class="eszak" data-sz="dz"></div>
      <div class="puzenet" data-sz="ures" hidden>${T("Nincs találat ennél az előadónál.")}</div>`;
    lista.scrollTop = 0;
    const hos = lista.querySelector(".ehos"), chip = hos.querySelector(".echip"), szak = (k) => lista.querySelector(`[data-sz="${k}"]`);
    const chipek = new Set(), chipTesz = (k, n) => { if (chipek.has(k)) return; chipek.add(k); chip.insertAdjacentHTML("beforeend", `<i class="f-${k}">${n}</i>`); };
    const kepTesz = (u) => { if (u && !hos.querySelector(".ekep img")) { e.kep = u; hos.querySelector(".ekep").innerHTML = `<img src="${ESC(u)}" alt="">`; } };
    const fej = (k, cim, db) => `<h5 class="kcsop"><i class="fp f-${k}"></i>${cim}<span>${db}</span></h5>`;
    hos.querySelector('[data-ea="kever"]').addEventListener("click", () => this._eloadoKever(e));
    hos.querySelector('[data-ea="radio"]').addEventListener("click", () => this._eloadoRadio(e));
    let talalt = 0;
    const kesz = () => { if (friss()) szak("ures").hidden = talalt > 0; };
    const albumNorm = (t) => KERES_NORM(t).replace(/\(.*?\)|\[.*?\]|\b(19|20)\d\d\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    // 1) saját zenemappa: az előadó mappájának albumai
    const nasP = (async () => {
      if (!e.nas) return [];
      const r = await this._bongesz(e.nas);
      const mappak = (r.children || []).filter((x) => x.can_expand).sort((x, y) => x.title.localeCompare(y.title, NYELV(), { numeric: true }));
      const kaz = mappak.map((m) => ({ cim: m.title, alcim: e.cim, forras: "nas", id: m.media_content_id, mappa: true, kep: m.thumbnail || null }));
      const szamok = (r.children || []).filter(ZENE);
      if (szamok.length) kaz.unshift({ cim: e.cim, alcim: T("{n} szám", { n: szamok.length }), forras: "nas", id: e.nas });
      if (!friss() || !kaz.length) return kaz;
      talalt++; chipTesz("nas", "NAS");
      szak("nas").innerHTML = fej("nas", T("SAJÁT ZENEMAPPA"), kaz.length) + `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>`;
      szak("nas").querySelectorAll(".kt").forEach((b) => b.addEventListener("click", async () => {
        const k = kaz[Number(b.dataset.i)];
        let sz;
        try {
          sz = await this._albumSzamok(k.id);
          // CD1 / CD2 almappák: egymás után
          if (!sz.length && k.mappa) for (const x of ((await this._bongesz(k.id)).children || []).filter((y) => y.can_expand)) sz.push(...await this._albumSzamok(x.media_content_id));
        } catch (err) { return this._uzen(T("A zenemappa nem olvasható: {h}", { h: err?.message || err })); }
        if (!sz.length) return this._uzen(T("Ebben a mappában nincs lejátszható szám."));
        this._polcZar();
        this._betolt({ cim: k.cim, alcim: k.alcim, forras: "nas", id: k.id, szamok: sz.slice(0, 80) });
      }));
      return kaz;
    })().catch(() => []);
    // 2) Music Assistant: az előadó albumai, a zenemappában is meglévők nélkül (az MA gyakran ugyanazt a NAS-t olvassa)
    const maP = (async () => {
      if (!e.ma || !this._maInfo?.available) return;
      const [r, nasKaz] = await Promise.all([this._hass.callWS({ type: "cantabile/ma/search", query: e.cim, media_type: ["album"], limit: 50 }), nasP]);
      const nasNev = new Set(nasKaz.map((k) => albumNorm(k.cim)));
      const alb = (r.albums || []).filter((a) => a.name && String(a.artist || "").split(", ").some((n) => KERES_NORM(n) === KERES_NORM(e.cim)) && !nasNev.has(albumNorm(a.name)));
      if (!friss()) return;
      chipTesz("ma", "MA");
      if (!alb.length) return;
      talalt++;
      szak("ma").innerHTML = fej("ma", "MUSIC ASSISTANT", alb.length) + `<div class="kazettak">${alb.map((x, i) => this._kazettaCsempe({ cim: x.name, alcim: x.year ? String(x.year) : x.artist, kep: x.image }, i)).join("")}</div>`;
      szak("ma").querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => this._maJatszik(alb[Number(b.dataset.i)])));
    })().catch(() => {});
    // 3) Deezer: népszerű számok, albumok, hasonló előadók (Sonoson szól)
    const dzP = (async () => {
      if (!this._dzLehet()) return;
      if (!e.dz) {
        const r = await this._dz(`/search/artist?q=${encodeURIComponent(e.cim)}&limit=8`);
        const x = (r.data || []).filter((a) => KERES_NORM(a.name).trim() === KERES_NORM(e.cim).trim()).sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0))[0];
        if (!x) return;
        e.dz = String(x.id); e.dzKep = x.picture_medium || null;
      }
      const [top, alb, hason] = await Promise.all([`/artist/${e.dz}/top?limit=25`, `/artist/${e.dz}/albums?limit=60`, `/artist/${e.dz}/related?limit=12`].map((u) => this._dz(u).catch(() => ({ data: [] }))));
      if (!friss()) return;
      kepTesz(e.dzKep || e.kep);
      chipTesz("dz", "DEEZER");
      hos.querySelector('[data-ea="radio"]').hidden = false;
      const kaz = [];
      if (top.data?.length) kaz.push({ cim: T("{e} – népszerű számok", { e: e.cim }), alcim: T("{n} szám", { n: top.data.length }), forras: "stream", tipus: "deezer", id: top.data[0].link, szamok: top.data.map((t) => t.link), kep: e.dzKep || e.kep || null });
      for (const x of alb.data || []) kaz.push({ cim: x.title, alcim: `${x.record_type === "single" ? T("kislemez") : x.record_type === "compile" ? T("válogatás") : T("album")} · ${String(x.release_date || "").slice(0, 4)}`, forras: "stream", tipus: "deezer", id: x.link, kep: x.cover_medium || null });
      const rok = (hason.data || []).map((x) => ({ nev: x.name, dz: String(x.id), kep: x.picture_medium || null }));
      if (!kaz.length && !rok.length) return;
      talalt++;
      const figy = this._hangszoro().mod === "sonos" ? "" : `<div class="puzenet">${T("A Deezer csak Sonos hangszórón szól – válts Sonos hangszóróra.")}</div>`;
      szak("dz").innerHTML = (kaz.length ? fej("dz", "DEEZER", kaz.length) + figy + `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>` : "")
        + (rok.length ? fej("dz", T("HASONLÓ ELŐADÓK"), rok.length) + `<div class="ehason">${rok.map((x, i) => `<button data-h="${i}"><span class="ekis">${x.kep ? `<img src="${ESC(x.kep)}" alt="" loading="lazy">` : ""}</span><b>${ESC(x.nev)}</b></button>`).join("")}</div>` : "");
      szak("dz").querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.i)]); }));
      szak("dz").querySelectorAll("[data-h]").forEach((b) => b.addEventListener("click", () => {
        const x = rok[Number(b.dataset.h)], sajat = this._eloTar?.l.find((y) => y.kulcs === KERES_NORM(x.nev).trim());
        pl.ut.push({ id: `e:${x.dz}`, cim: x.nev, nas: sajat?.nas, ma: sajat?.ma, dz: x.dz, kep: x.kep || sajat?.kep }); this._polcRajz();
      }));
    })().catch(() => {});
    await Promise.all([nasP, maP, dzP]);
    kesz();
  }

  // ▶ KEVERVE: a zenemappából az előadó összes száma véletlen sorrendben (kazettaként bárhol szól);
  // ha nincs a zenemappában: Music Assistanton az előadó, különben a Deezer népszerű számai keverve
  async _eloadoKever(e) {
    const nas = String(this._config.magno?.nas || "").replace(/\/$/, "");
    const kever = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    try {
      if (e.nas && nas) {
        const rel = e.nas.slice(nas.length + 1), l = await this._nasLista();
        const sz = kever(l.fajlok.filter((f) => f.startsWith(`${rel}/`))).slice(0, 80).map((f) => `${nas}/${f}`);
        if (sz.length) { this._polcZar(); return this._betolt({ cim: T("{e} – keverve", { e: e.cim }), alcim: T("{n} szám, véletlen sorrendben", { n: sz.length }), forras: "nas", id: e.nas, szamok: sz }); }
      }
      if (e.ma && this._maInfo?.available && this._maLejatszo(this._hangszoro()?.entity) && !this._hangszoro()?.ma) return this._maJatszik({ name: e.cim, uri: e.ma, type: "artist" });
      if (e.dz) {
        const t = (await this._dz(`/artist/${e.dz}/top?limit=50`)).data || [];
        if (t.length) { const l = kever(t.map((x) => x.link)); this._polcZar(); return this._betolt({ cim: T("{e} – keverve", { e: e.cim }), alcim: T("{n} szám, véletlen sorrendben", { n: l.length }), forras: "stream", tipus: "deezer", id: l[0], szamok: l, kep: e.kep || null }); }
      }
      if (e.ma && this._maInfo?.available) return this._maJatszik({ name: e.cim, uri: e.ma, type: "artist" });
      this._uzen(T("Ennek az előadónak nincs lejátszható száma."));
    } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
  }

  // ◉ RÁDIÓ: a Deezer előadó-rádiója (az előadó és hasonlók számai), Sonoson
  async _eloadoRadio(e) {
    try {
      const t = (await this._dz(`/artist/${e.dz}/radio?limit=40`)).data || [];
      if (!t.length) return this._uzen(T("Ennek az előadónak nincs lejátszható száma."));
      this._polcZar();
      this._betolt({ cim: T("{e} rádió", { e: e.cim }), alcim: T("{n} szám · hasonlók is", { n: t.length }), forras: "stream", tipus: "deezer", id: t[0].link, szamok: t.map((x) => x.link), kep: e.kep || null });
    } catch (err) { this._uzen(T("A Deezer most nem érhető el: {h}", { h: err?.message || err })); }
  }

  // hozzáadás egy listához: a meglévők közül, vagy új néven
  async _listaValaszto(lista, elemek) {
    const pl = this._polc;
    let r;
    try { r = await this._hass.callWS({ type: "cantabile/lists" }); } catch (err) { return this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
    lista.innerHTML = `<div class="lvalaszt">
        <h5 class="kcsop"><i class="fp f-dz"></i>${ESC(T("HOZZÁADÁS LISTÁHOZ · {n} szám", { n: elemek.length }))}</h5>
        <div class="ltetel">${elemek.slice(0, 3).map((x) => `<span>${ESC([x.eloado, x.cim].filter(Boolean).join(" – "))}</span>`).join("")}${elemek.length > 3 ? `<span>…</span>` : ""}</div>
        <div class="malcim pval">${r.listak.map((x, i) => `<button data-li="${i}">${ESC(x.nev)} <small>${x.db}</small></button>`).join("")}</div>
        <div class="lujsor"><input class="pkeres" id="lujnev" maxlength="60" placeholder="${T("Új lista neve")}"><button class="uzgomb" data-luj>${T("LÉTREHOZÁS")}</button><button class="uzgomb" data-lmegse>${T("Mégse")}</button></div>
      </div>`;
    const kesz = (nev, db) => { this._uzen(T("{n} szám hozzáadva: „{l}”.", { n: db, l: nev })); if (this._polc === pl) this._listakRajz(lista); };
    lista.querySelectorAll("[data-li]").forEach((b) => b.addEventListener("click", async () => {
      const x = r.listak[Number(b.dataset.li)];
      try { const v = await this._hass.callWS({ type: "cantabile/list/add", lista: x.id, elemek }); kesz(x.nev, v.hozzaadva); } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
    }));
    const inp = lista.querySelector("#lujnev");
    lista.querySelector("[data-luj]").addEventListener("click", async () => {
      const nev = inp.value.trim(); if (!nev) return inp.focus();
      try { await this._hass.callWS({ type: "cantabile/list/create", nev, elemek }); kesz(nev, elemek.length); } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
    });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") lista.querySelector("[data-luj]").click(); });
    lista.querySelector("[data-lmegse]").addEventListener("click", () => this._listakRajz(lista));
  }

  async _listakRajz(lista) {
    const pl = this._polc; if (!pl) return;
    const hely = pl.ut[pl.ut.length - 1];
    const friss = () => this._polc === pl && pl.ful === "listak" && pl.ut[pl.ut.length - 1] === hely && lista.isConnected;
    if (hely) return this._listaLap(lista, hely, friss);
    const hsz = this._hangszoro(), szol = hsz && hsz.entity !== HELYI && (SZOL(this._allapot(hsz)) || SZUNETEL(this._allapot(hsz)));
    let r;
    try { r = await this._hass.callWS({ type: "cantabile/lists" }); }
    catch (err) { if (friss()) lista.innerHTML = `<div class="puzenet">${T("Hiba: {h}", { h: ESC(err?.message || err) })}</div>`; return; }
    if (!friss()) return;
    const pont = (f) => f.map((t) => `<i class="fp f-${t}"></i>`).join("");
    lista.innerHTML = `<div class="tsor lfelso">${szol ? `<button class="uzgomb" data-ln="1">${T("＋ A MOST SZÓLÓ SZÁM")}</button><button class="uzgomb" data-ln="2">${T("＋ A TELJES SOR")}</button>` : ""}</div>
      <h5 class="kcsop"><i class="fp f-nas"></i>${T("SAJÁT LISTÁK")}<span>${r.listak.length}</span></h5>
      <div class="mcsempek">${r.listak.map((x, i) => `<button class="mcs" data-l="${i}" style="--c:${SZIN(x.nev)}">${x.kep ? `<img src="${ESC(x.kep)}" alt="" loading="lazy">` : ""}
          <span class="mcsn"><b>${ESC(x.nev)}</b><small>${pont(x.forrasok)}${ESC(T("{n} szám", { n: x.db }))}${x.gazda_nev ? ` · ${ESC(x.gazda_nev)}` : ""}</small></span></button>`).join("")}
        <button class="mcs luj" data-luj><span class="mcsn"><b>${T("＋ ÚJ LISTA")}</b></span></button></div>
      ${r.listak.length ? "" : `<div class="puzenet">${T("Még nincs saját lista. Hozz létre egyet, vagy tedd listába a most szóló számot.")}</div>`}
      <div class="eszak" data-sz="ma"></div><div class="eszak" data-sz="sonos"></div>`;
    lista.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { const x = r.listak[Number(b.dataset.l)]; pl.ut = [{ id: x.id, cim: x.nev }]; this._polcRajz(); }));
    lista.querySelector("[data-luj]").addEventListener("click", () => this._listaValaszto(lista, []));
    lista.querySelectorAll("[data-ln]").forEach((b) => b.addEventListener("click", async () => {
      let v;
      try { v = await this._hass.callWS({ type: "cantabile/list/now", entity_id: hsz.entity, mind: b.dataset.ln === "2" }); } catch (err) { return this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
      if (!v.elemek.length) return this._uzen(T("Most nem szól semmi, amit listába lehetne tenni."));
      this._listaValaszto(lista, v.elemek);
    }));
    // a Music Assistant listái (köztük a Deezer kedvencei) és a Sonos-kedvencek
    const fej = (k, cim, db) => `<h5 class="kcsop"><i class="fp f-${k}"></i>${cim}<span>${db}</span></h5>`;
    await this._maInfoLeker();
    if (this._maInfo?.available) {
      try {
        const l = ((await this._maMind("playlist")).items || []).filter((x) => x.name);
        if (friss() && l.length) {
          const sz = lista.querySelector('[data-sz="ma"]');
          sz.innerHTML = fej("ma", "MUSIC ASSISTANT · DEEZER", l.length) + `<div class="kazettak">${l.map((x, i) => this._kazettaCsempe({ cim: x.name, alcim: T("lejátszási lista"), kep: x.image }, i)).join("")}</div>`
            + `<div class="puzenet">${T("A Deezer Flow és a mixek a Music Assistant felületén ♥-vel kerülnek ide (Böngészés → Deezer).")}</div>`;
          sz.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => this._maJatszik(l[Number(b.dataset.i)])));
        }
      } catch (_) { /* az MA most nem érhető el */ }
    }
    if (this._vanSonos()) {
      try {
        const k = (await this._streamKazettak()).filter((x) => x.alcim === T("lejátszási lista"));
        if (friss() && k.length) {
          const sz = lista.querySelector('[data-sz="sonos"]');
          sz.innerHTML = fej("dz", T("SONOS KEDVENCEK"), k.length) + `<div class="kazettak">${k.map((x, i) => this._kazettaCsempe(x, i)).join("")}</div>`;
          sz.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(k[Number(b.dataset.i)]); }));
        }
      } catch (_) { /* nincs Sonos-kedvenc */ }
    }
  }

  async _listaLap(lista, hely, friss) {
    let l;
    try { l = await this._hass.callWS({ type: "cantabile/list/get", lista: hely.id }); }
    catch (err) { if (friss()) lista.innerHTML = `<div class="puzenet">${T("Hiba: {h}", { h: ESC(err?.message || err) })}</div>`; return; }
    if (!friss()) return;
    const hsz = this._hangszoro(), kepes = this._listaKepes(hsz), jo = l.elemek.filter((x) => kepes.t.includes(x.t)).length;
    const nev = { nas: "NAS", dz: "DEEZER", ma: "MA" }, db = (t) => l.elemek.filter((x) => x.t === t).length;
    lista.innerHTML = `<div class="ehos" style="--c:${SZIN(l.nev)}">
        <div class="ekep">${l.kep ? `<img src="${ESC(l.kep)}" alt="">` : `<span>${ESC(l.nev.slice(0, 2).toUpperCase())}</span>`}</div>
        <div class="enev"><small>PLAYLIST${l.gazda_nev ? ` · ${ESC(l.gazda_nev)}` : ""}</small><b>${ESC(l.nev)}</b><span class="echip">${["nas", "dz", "ma"].filter(db).map((t) => `<i class="f-${t}">${nev[t]} ${db(t)}</i>`).join("")}</span></div>
        <div class="egomb">${l.elemek.length ? `<button class="uzgomb" data-la="play">${T("▶ LEJÁTSZÁS")}</button>` : ""}${l.sajat ? `<button class="uzgomb" data-la="atnev">${T("ÁTNEVEZÉS")}</button><button class="uzgomb pvege" data-la="torol">${T("TÖRLÉS")}</button>` : ""}</div>
      </div>
      ${l.elemek.length && jo < l.elemek.length ? `<div class="puzenet">${ESC(T("Ezen a hangszórón {n} szám szól, {k} kimarad ({m}).", { n: jo, k: l.elemek.length - jo, m: kepes.m }))}</div>` : ""}
      ${l.elemek.length ? `<div class="lelemek">${l.elemek.map((x, i) => `<div class="lelem${kepes.t.includes(x.t) ? "" : " nem"}"><button data-le="${i}"><i class="fp f-${x.t}"></i><span><b>${ESC(x.cim || x.id.split("/").pop())}</b><small>${ESC(x.eloado || nev[x.t])}</small></span></button>${l.sajat ? `<button class="sm" data-lx="${i}" title="${T("Törlés")}">×</button>` : ""}</div>`).join("")}</div>`
        : `<div class="puzenet">${T("Üres lista.")}</div>`}`;
    lista.querySelector('[data-la="play"]')?.addEventListener("click", () => this._listaJatszik(l.id, l.nev, 0));
    lista.querySelectorAll("[data-le]").forEach((b) => b.addEventListener("click", () => this._listaJatszik(l.id, l.nev, Number(b.dataset.le))));
    lista.querySelectorAll("[data-lx]").forEach((b) => b.addEventListener("click", async () => {
      // egyszerre egy törlés: a sorszámok a következő rajzolásig érvényesek
      lista.querySelectorAll("[data-lx]").forEach((x) => { x.disabled = true; });
      try { await this._hass.callWS({ type: "cantabile/list/remove", lista: l.id, index: Number(b.dataset.lx) }); } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
      if (friss()) this._listaLap(lista, hely, friss);
    }));
    lista.querySelector('[data-la="atnev"]')?.addEventListener("click", () => {
      const b = lista.querySelector(".enev b");
      b.innerHTML = `<input class="pkeres" id="latnev" maxlength="60" value="${ESC(l.nev)}">`;
      const inp = b.querySelector("input"); inp.focus(); inp.select();
      let kesz = false;
      const ment = async () => {
        if (kesz) return; kesz = true;
        const v = inp.value.trim();
        if (v && v !== l.nev) { try { await this._hass.callWS({ type: "cantabile/list/rename", lista: l.id, nev: v }); hely.cim = v; } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); } }
        this._polcRajz();
      };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ment(); if (e.key === "Escape") { kesz = true; this._polcRajz(); } });
      inp.addEventListener("blur", ment);
    });
    lista.querySelector('[data-la="torol"]')?.addEventListener("click", async (ev) => {
      const b = ev.currentTarget;
      if (!b.classList.contains("biztos")) { b.classList.add("biztos"); b.textContent = T("Biztos? Koppints újra"); return; }
      const pl = this._polc;
      try { await this._hass.callWS({ type: "cantabile/list/delete", lista: l.id }); } catch (err) { return this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
      if (pl && this._polc === pl) { pl.ut = []; this._polcRajz(); }
    });
  }

  // ---- PARTY (party.py): végtelen keverés a zenemappából a szerveren, vendégkívánságok QR-kóddal ----
  async _partyIndit(hsz, cfg, folytat = null) {
    cfg = cfg || { cim: "PARTY" };
    const nas = String(this._config.magno?.nas || "").replace(/\/$/, "");
    if (!nas) { this._uzen(T("A PARTY a zenemappából szól – adj meg zenemappát (⚙ → Tape deck → Zenemappa).")); return false; }
    if (!hsz || hsz.entity === HELYI) { this._uzen(T("A PARTY hangszórón szól, nem ezen a készüléken – válassz hangszórót.")); return false; }
    const fr = this._foglaloIds(hsz.tagok || [hsz.entity]);
    if (fr) { this._foglaltUzen(fr); return false; }
    this._szkriptLeallit();
    try {
      await this._hass.callWS({ type: "cantabile/party/start", entity_id: hsz.entity, tagok: hsz.tagok || [hsz.entity], mod: hsz.mod === "sonos" ? "sonos" : "url",
        mappa: nas, ...(cfg.albumok ? { albumok: cfg.albumok } : {}), cim: cfg.cim, hires: this._config.magno?.hires || null, device: ESZKOZ(),
        ...(folytat ? { folytat: folytat.entity, ...(folytat.poz != null ? { poz: folytat.poz } : {}) } : {}) });
    } catch (err) {
      const m = String(err?.message || err);
      this._uzen(m.startsWith("busy:") ? T("A(z) {h} foglalt: {n} használja.", { h: KN(hsz), n: m.slice(5) }) : T("A PARTY nem indult: {h}", { h: m }));
      return false;
    }
    TAR.ir("tablet-magno-kazetta", JSON.stringify({ cim: "PARTY", alcim: cfg.cim, forras: "nas", id: nas, entity: hsz.entity, party: true, cfg }));
    if (this._mod !== "magno") { this._mod = "magno"; TAR.ir("tablet-radio-mod", this._mod); }
    this._frissit();
    return true;
  }

  async _partyRajz(lista) {
    const pl = this._polc; if (!pl) return;
    clearTimeout(this._partyIdo);
    const friss = () => this._polc === pl && pl.ful === "party" && lista.isConnected;
    const hsz = this._hangszoro(), e = hsz?.entity;
    let r;
    try { r = await this._hass.callWS({ type: "cantabile/party/state", qr: true }); }
    catch (err) { if (friss()) lista.innerHTML = `<div class="puzenet">${T("Hiba: {h}", { h: ESC(err?.message || err) })}</div>`; return; }
    if (!friss()) return;
    const p = r.parties.find((x) => x.entity_id === e || (x.tagok || []).includes(e));
    const masutt = r.parties.filter((x) => x !== p);
    const masHtml = masutt.length ? `<div class="puzenet">${ESC(T("PARTY szól: {h}", { h: masutt.map((x) => this._hszNev(x.entity_id)).join(", ") }))}</div>` : "";
    if (p) {
      // fut: most szól, kívánságok, gombok; jobbra a QR-kód
      const m = p.most;
      lista.innerHTML = `<div class="party">
        <div class="pbal">
          <div class="ehos" style="--c:#b48cff"><div class="ekep pkep"><span>♫</span></div>
            <div class="enev"><small>${T("MOST SZÓL")} · ${ESC(KN(hsz))}</small><b>${ESC(m ? m.cim : T("Mindjárt szól…"))}</b>
              <span class="psub">${ESC(m ? [m.eloado, m.album].filter(Boolean).join(" · ") : "")}</span>${m?.ki ? `<span class="pki">${ESC(T("♥ {n} kérte", { n: m.ki }))}</span>` : ""}</div></div>
          <div class="pgombok"><button class="uzgomb" data-pa="skip">${T("⏭ KÖVETKEZŐ")}</button><button class="uzgomb" data-pa="vendeg">${p.vendeg ? T("VENDÉGEK: BE") : T("VENDÉGEK: KI")}</button><button class="uzgomb pvege" data-pa="stop">${T("■ PARTY VÉGE")}</button></div>
          <h5 class="kcsop"><i class="fp f-dz"></i>${T("SORON KÖVETKEZŐ KÍVÁNSÁGOK")}<span>${p.kivansag.length}</span></h5>
          ${p.kivansag.length ? `<div class="ktalal">${p.kivansag.map((k, i) => `<div class="pkiv"><b>${i + 1}. ${ESC(k.cim)}</b><small>${ESC([k.eloado, k.ki ? `♥ ${k.ki}` : ""].filter(Boolean).join(" · "))}</small></div>`).join("")}</div>` : `<div class="puzenet">${T("Még nincs kívánság.")}</div>`}
          <div class="puzenet pinfo">${ESC(p.cim)} · ${ESC(T("{n} szám a válogatásban · indította: {g}", { n: p.db, g: p.gazda || "?" }))}</div>${masHtml}
        </div>
        <div class="pjobb">${p.vendeg ? (p.qr ? `<div class="pqr">${p.qr}</div><small>${T("Kívánság: olvasd be a telefonoddal (az otthoni Wi-Fin).")}</small><code>${ESC(p.url || "")}</code>`
          : `<div class="puzenet">${T("A QR-kódhoz a Home Assistant belső címe kell (Beállítások → Rendszer → Hálózat).")}</div>${p.url ? `<code>${ESC(p.url)}</code>` : ""}`)
          : `<div class="puzenet">${T("A vendégkívánságok szünetelnek – a régi QR-kód már nem érvényes.")}</div>`}</div>
      </div>`;
      // a QR-kód a dobozhoz méreteződjön: méret helyett viewBox (különben a CSS-méret levágja)
      lista.querySelectorAll(".pqr svg").forEach((sv) => {
        const w = sv.getAttribute("width"), h = sv.getAttribute("height");
        if (!sv.getAttribute("viewBox") && w && h) sv.setAttribute("viewBox", `0 0 ${parseFloat(w)} ${parseFloat(h)}`);
        sv.removeAttribute("width"); sv.removeAttribute("height");
      });
      lista.querySelectorAll("[data-pa]").forEach((b) => b.addEventListener("click", async () => {
        const a = b.dataset.pa;
        try {
          if (a === "skip") await this._hass.callWS({ type: "cantabile/party/skip", entity_id: p.entity_id });
          else if (a === "vendeg") await this._hass.callWS({ type: "cantabile/party/guests", entity_id: p.entity_id, on: !p.vendeg });
          else if (a === "stop") {
            await this._hass.callWS({ type: "cantabile/party/stop", entity_id: p.entity_id });
            await this._hiv("media_player", "media_stop", { entity_id: p.entity_id }).catch(() => {});
          }
        } catch (err) { this._maHiba(p.entity_id, err); }
        setTimeout(() => friss() && this._partyRajz(lista), 1200);
      }));
      this._partyIdo = setTimeout(() => friss() && this._partyRajz(lista), 5000);
      return;
    }
    // nem fut: miből szóljon (az egész zenetár vagy műfajcsaládok), indítás
    let csal = [];
    try { csal = (await this._mufajAdat()).l.filter((x) => x.albumok.length); } catch (_) { /* csak az egész zenetár */ }
    if (!friss()) return;
    const val = pl.partyVal = pl.partyVal || new Set();
    const rajz = () => {
      lista.innerHTML = `<div class="ehos" style="--c:#b48cff"><div class="ekep pkep"><span>♫</span></div>
          <div class="enev"><small>CANTABILE</small><b>PARTY</b><span class="psub">${T("Végtelen keverés a zenemappából: ugyanaz a szám sokáig nem jön újra, ugyanaz az előadó nem jön kétszer egymás után. Akkor is szól, ha a kártyát bezárod. A vendégek a telefonjukkal kérhetnek számot (QR-kód).")}</span></div></div>
        <h5 class="kcsop"><i class="fp f-nas"></i>${T("MIBŐL SZÓLJON?")}</h5>
        <div class="malcim pval"><button class="${val.size ? "" : "akt"}" data-pv="">${T("EGÉSZ ZENETÁR")}</button>${csal.map((x, i) => `<button class="${val.has(x.id) ? "akt" : ""}" data-pv="${i}">${ESC(x.cim)} <small>${x.albumok.length}</small></button>`).join("")}</div>
        <div class="tsor pindul"><button class="uzgomb pnagy" data-pi>${ESC(T("▶ PARTY INDUL · {h}", { h: KN(hsz) }))}</button></div>${masHtml}`;
      lista.querySelectorAll("[data-pv]").forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.pv === "") val.clear(); else { const id = csal[Number(b.dataset.pv)].id; if (val.has(id)) val.delete(id); else val.add(id); }
        rajz();
      }));
      lista.querySelector("[data-pi]").addEventListener("click", async () => {
        const v = csal.filter((x) => val.has(x.id));
        const cfg = v.length ? { cim: `PARTY · ${v.map((x) => x.cim).join(" + ")}`, albumok: [...new Set(v.flatMap((x) => x.albumok))] } : { cim: `PARTY · ${T("EGÉSZ ZENETÁR")}` };
        if (await this._partyIndit(this._hangszoro(), cfg)) setTimeout(() => friss() && this._partyRajz(lista), 2500);
      });
    };
    rajz();
  }

  // ---- MŰFAJOK: a Deezer mintájára nagy, képes műfajcsaládok; a zenefájlok (gyakran aprólékos) címkéi a családjukba kerülnek ----
  // (a címkéket a szerver gyűjti albumonként, a háttérben – mufaj.py); ami egyikbe sem illik, a TOVÁBBI MŰFAJOK közé
  async _mufajAdat(frissit = false) {
    const nas = String(this._config.magno?.nas || "").replace(/\/$/, "");
    const [nr, dr] = await Promise.all([
      nas ? this._hass.callWS({ type: "cantabile/genres", mappa: nas, kihagy: [this._telMappa(), this._config.magno?.hires].filter(Boolean), frissit }) : { genres: [] },
      this._config.deezer !== false ? (this._dzMufajP ||= this._dz("/genre").catch((e) => { this._dzMufajP = null; return { data: [] }; })) : { data: [] }]);
    const dzNev = new Map((dr.data || []).filter((g) => g.id).map((g) => [g.id, g]));
    const csal = new Map(), tobbi = [];
    for (const [id, nev] of MUFAJ_NEV) {
      const d = dzNev.get(id);
      csal.set(id, { id, cim: d?.name || nev, kep: d?.picture_big || d?.picture_medium || null, dz: dzNev.size ? (d ? id : null) : null, al: [], albumok: [] });
    }
    for (const g of nr.genres || []) {
      const k = KERES_NORM(g.name || ""), c = g.name ? MUFAJ_CSALAD.find(([, re]) => re.test(k)) : null;
      if (c) { const x = csal.get(c[0]); x.al.push({ nev: g.name, albumok: g.albums }); x.albumok.push(...g.albums); }
      else tobbi.push({ nev: g.name, albumok: g.albums });
    }
    for (const x of csal.values()) x.albumok = [...new Set(x.albumok)];
    // a sorrend: amiből több saját album van, elöl; utána a Deezer sorrendje
    const dzSor = [...dzNev.keys()];
    const l = [...csal.values()].filter((x) => x.albumok.length || x.dz)
      .sort((a, b) => b.albumok.length - a.albumok.length || dzSor.indexOf(a.id) - dzSor.indexOf(b.id));
    return { nas, l, tobbi: tobbi.sort((a, b) => b.albumok.length - a.albumok.length), running: nr.running, done: nr.done, total: nr.total };
  }

  async _mufajRajz(lista) {
    const pl = this._polc;
    clearTimeout(this._mufajIdo);
    const hely = pl.ut[pl.ut.length - 1];
    let r;
    try { r = await this._mufajAdat(!!pl.mufajFrissit); }
    catch (e) { if (this._polc === pl && pl.ful === "mufaj") lista.innerHTML = `<div class="puzenet">${T("A műfajok nem olvashatók: {h}", { h: ESC(e?.message || e) })}</div>`; return; }
    pl.mufajFrissit = false;
    if (this._polc !== pl || pl.ful !== "mufaj" || pl.ut[pl.ut.length - 1] !== hely) return;
    const fut = r.running ? `<div class="puzenet">${T("Műfajok gyűjtése a zenefájlok címkéiből… {k} / {n} album", { k: r.done, n: r.total || "…" })}</div>` : "";
    if (r.running) this._mufajIdo = setTimeout(() => { if (this._polc === pl && pl.ful === "mufaj" && lista.isConnected && !pl.ut.length) this._mufajRajz(lista); }, 2500);
    if (hely) return this._mufajLap(lista, hely, r);
    const pont = (x) => `${x.albumok.length ? `<i class="fp f-nas"></i>` : ""}${x.dz ? `<i class="fp f-dz"></i>` : ""}`;
    lista.innerHTML = fut + (r.l.length || r.tobbi.length ? "" : `<div class="puzenet">${T("Nincs műfaj: a zenefájlokban nincs címke, a Deezer pedig ki van kapcsolva.")}</div>`)
      + `<div class="mcsempek">${r.l.map((x, i) => `<button class="mcs" data-c="${i}" style="--c:${SZIN(x.cim)}">${x.kep ? `<img src="${ESC(x.kep)}" alt="" loading="lazy">` : ""}
          <span class="mcsn"><b>${ESC(x.cim)}</b><small>${pont(x)}${x.albumok.length ? ESC(T("{n} album", { n: x.albumok.length })) : "Deezer"}</small></span></button>`).join("")}</div>`
      + (r.tobbi.length ? `<h5 class="kcsop"><i class="fp f-nas"></i>${T("TOVÁBBI MŰFAJOK")}<span>${r.tobbi.length}</span></h5>
          <div class="eloadok">${r.tobbi.map((x, i) => `<button data-t="${i}">${ESC(x.nev || T("Nincs műfaj"))} <small>${x.albumok.length}</small></button>`).join("")}</div>` : "")
      + (r.nas && !r.running ? `<div class="tsor"><button class="tgomb halk" data-frissit>${T("↻ Újraolvasás")}</button></div>` : "");
    lista.querySelectorAll("[data-c]").forEach((b) => b.addEventListener("click", () => { const x = r.l[Number(b.dataset.c)]; pl.ut = [{ id: `c:${x.id}`, cim: x.cim, cs: x.id }]; this._polcRajz(); }));
    lista.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", () => { const x = r.tobbi[Number(b.dataset.t)]; pl.ut = [{ id: `n:${x.nev}`, cim: x.nev || T("Nincs műfaj"), nev: x.nev }]; this._polcRajz(); }));
    lista.querySelectorAll(".mcs img").forEach((im) => im.addEventListener("error", () => im.remove()));
    lista.querySelector("[data-frissit]")?.addEventListener("click", () => { pl.mufajFrissit = true; this._mufajRajz(lista); });
  }

  // a műfaj lapja: fejléc (kép, KEVERVE · RÁDIÓ), alcímkék szűrője, saját albumok, Deezer: toplista, albumok, listák, rádiók, előadók
  async _mufajLap(lista, hely, r) {
    const pl = this._polc, friss = () => this._polc === pl && pl.ful === "mufaj" && pl.ut[pl.ut.length - 1] === hely;
    const c = hely.cs != null ? r.l.find((x) => x.id === hely.cs) : null, tobb = c ? null : r.tobbi.find((x) => x.nev === hely.nev);
    const al = c ? c.al : tobb ? [tobb] : [], valasztott = al.find((x) => x.nev === hely.al);
    const albumok = valasztott ? valasztott.albumok : c ? c.albumok : tobb?.albumok || [];
    const dz = c?.dz && this._config.deezer !== false ? c.dz : null, dzSzol = dz && this._dzLehet();
    const nas = r.nas;
    lista.innerHTML = `<div class="ehos" style="--c:${SZIN(hely.cim)}">
        <div class="ekep">${c?.kep ? `<img src="${ESC(c.kep)}" alt="">` : `<span>${ESC(hely.cim.slice(0, 2).toUpperCase())}</span>`}</div>
        <div class="enev"><small>GENRE</small><b>${ESC(hely.cim)}</b><span class="echip">${albumok.length ? `<i class="f-nas">${ESC(T("{n} album", { n: albumok.length }))}</i>` : ""}${dz ? `<i class="f-dz">DEEZER</i>` : ""}</span></div>
        <div class="egomb">${albumok.length ? `<button class="uzgomb" data-ea="kever">▶ ${T("KEVERVE")}</button>` : ""}${dzSzol ? `<button class="uzgomb" data-ea="radio">◉ ${T("RÁDIÓ")}</button>` : ""}</div>
      </div>
      ${al.length > 1 ? `<div class="malcim"><button class="${valasztott ? "" : "akt"}" data-al="">${T("Mind")} <small>${c.albumok.length}</small></button>${al.map((x, i) => `<button class="${x === valasztott ? "akt" : ""}" data-al="${i}">${ESC(x.nev)} <small>${x.albumok.length}</small></button>`).join("")}</div>` : ""}
      <div class="eszak" data-sz="nas"></div><div class="eszak" data-sz="dz"></div>`;
    lista.scrollTop = 0;
    const fej = (k, cim, db) => `<h5 class="kcsop"><i class="fp f-${k}"></i>${cim}<span>${db}</span></h5>`, szak = (k) => lista.querySelector(`[data-sz="${k}"]`);
    lista.querySelectorAll("[data-al]").forEach((b) => b.addEventListener("click", () => { hely.al = b.dataset.al === "" ? null : al[Number(b.dataset.al)].nev; this._mufajLap(lista, hely, r); }));
    lista.querySelector('[data-ea="kever"]')?.addEventListener("click", () => this._mufajKever(hely.cim, albumok, nas));
    // saját albumok
    if (albumok.length) {
      const kaz = albumok.map((rel) => { const t = rel.split("/"); return { cim: t[t.length - 1], alcim: t.length > 1 ? t[t.length - 2] : "", forras: "nas", id: `${nas}/${rel}` }; })
        .sort((a, b) => a.alcim.localeCompare(b.alcim, NYELV(), { numeric: true }) || a.cim.localeCompare(b.cim, NYELV(), { numeric: true }));
      szak("nas").innerHTML = fej("nas", T("SAJÁT ZENEMAPPA"), kaz.length) + `<div class="kazettak">${kaz.map((k, i) => this._kazettaCsempe(k, i)).join("")}</div>`;
      szak("nas").querySelectorAll(".kt").forEach((b) => b.addEventListener("click", async () => {
        const k = kaz[Number(b.dataset.i)];
        let sz;
        try { sz = await this._albumSzamok(k.id); } catch (e) { return this._uzen(T("A zenemappa nem olvasható: {h}", { h: e?.message || e })); }
        if (!sz.length) return this._uzen(T("Ebben a mappában nincs lejátszható szám."));
        this._polcZar();
        this._betolt({ ...k, szamok: sz });
      }));
    }
    if (!dz) return;
    // Deezer: a műfaj toplistája (számok, albumok, listák), rádiói és előadói
    hely.dzAdat ||= Promise.all([`/chart/${dz}`, `/genre/${dz}/radios`, `/genre/${dz}/artists`].map((u) => this._dz(u).catch(() => ({}))));
    const [ch, rad, art] = await hely.dzAdat;
    if (![ch, rad, art].some((x) => Object.keys(x || {}).length)) hely.dzAdat = null;   // mind hibás: legközelebb újra kéri
    if (!friss()) return;
    const tr = ch.tracks?.data || [], kaz = [];
    if (tr.length) kaz.push({ cim: T("{g} – toplista", { g: hely.cim }), alcim: T("{n} szám", { n: tr.length }), forras: "stream", tipus: "deezer", id: tr[0].link, szamok: tr.map((t) => t.link), kep: c.kep });
    for (const x of ch.albums?.data || []) kaz.push({ cim: x.title, alcim: x.artist?.name || T("album"), forras: "stream", tipus: "deezer", id: x.link, kep: x.cover_medium || null });
    const listak = (ch.playlists?.data || []).map((x) => ({ cim: x.title, alcim: T("Deezer-lista · {n} szám", { n: x.nb_tracks }), forras: "stream", tipus: "deezer", id: x.link, kep: x.picture_medium || null }));
    const radiok = (rad.data || []).slice(0, 18), eloadok = (art.data || []).slice(0, 24);
    hely.radiok = radiok;
    const figy = this._hangszoro().mod === "sonos" ? "" : `<div class="puzenet">${T("A Deezer csak Sonos hangszórón szól – válts Sonos hangszóróra.")}</div>`;
    const kazHtml = (l, el) => `<div class="kazettak">${l.map((k, i) => this._kazettaCsempe(k, i).replace('class="kt"', `class="kt" data-${el}="${i}"`)).join("")}</div>`;
    szak("dz").innerHTML = (kaz.length ? fej("dz", T("TOPLISTA"), kaz.length) + figy + kazHtml(kaz, "k") : "")
      + (listak.length ? fej("dz", "PLAYLISTS", listak.length) + kazHtml(listak, "l") : "")
      + (radiok.length ? fej("dz", T("DEEZER RÁDIÓK"), radiok.length) + kazHtml(radiok.map((x) => ({ cim: x.title, alcim: "Deezer · RADIO", kep: x.picture_medium })), "r") : "")
      + (eloadok.length ? fej("dz", T("ELŐADÓK"), eloadok.length) + `<div class="ehason">${eloadok.map((x, i) => `<button data-h="${i}"><span class="ekis">${x.picture_medium ? `<img src="${ESC(x.picture_medium)}" alt="" loading="lazy">` : ""}</span><b>${ESC(x.name)}</b></button>`).join("")}</div>` : "");
    const d = szak("dz");
    d.querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(kaz[Number(b.dataset.k)]); }));
    d.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => { this._polcZar(); this._betolt(listak[Number(b.dataset.l)]); }));
    d.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => this._dzRadio(radiok[Number(b.dataset.r)])));
    d.querySelectorAll("[data-h]").forEach((b) => b.addEventListener("click", () => {
      // az előadó lapja az ELŐADÓK fülön nyílik; a „‹ Vissza” ide hoz vissza
      const x = eloadok[Number(b.dataset.h)], sajat = this._eloTar?.l.find((y) => y.kulcs === KERES_NORM(x.name).trim());
      pl.vissza = { ful: "mufaj", ut: [...pl.ut], keres: "" };
      Object.assign(pl, { ful: "eloado", keres: "", ut: [{ id: `e:${x.id}`, cim: x.name, nas: sajat?.nas, ma: sajat?.ma, dz: String(x.id), kep: x.picture_medium || sajat?.kep || null }] });
      this._polcRajz();
    }));
    lista.querySelector('[data-ea="radio"]')?.addEventListener("click", () => radiok.length ? this._dzRadio(radiok[0]) : this._uzen(T("Ennél a műfajnál nincs lejátszható szám.")));
  }

  // ▶ KEVERVE egy műfajra: a műfaj saját albumainak számai véletlen sorrendben, egy kazettán (bárhol szól)
  async _mufajKever(cim, albumok, nas) {
    try {
      const l = await this._nasLista(), al = new Set(albumok);
      const sz = l.fajlok.filter((f) => { const d = f.slice(0, f.lastIndexOf("/")); return al.has(d) || al.has(d.slice(0, d.lastIndexOf("/"))); });
      for (let i = sz.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sz[i], sz[j]] = [sz[j], sz[i]]; }
      if (!sz.length) return this._uzen(T("Ennél a műfajnál nincs lejátszható szám."));
      const v = sz.slice(0, 80).map((f) => `${nas}/${f}`);
      this._polcZar();
      this._betolt({ cim: T("{g} – keverve", { g: cim }), alcim: T("{n} szám, véletlen sorrendben", { n: v.length }), forras: "nas", id: v[0].slice(0, v[0].lastIndexOf("/")), szamok: v });
    } catch (err) { this._uzen(T("Hiba: {h}", { h: err?.message || err })); }
  }

  // egy Deezer-rádió (műfaj- vagy hangulat-rádió) számai egy kazettán, Sonoson
  async _dzRadio(x) {
    try {
      const t = (await this._dz(`/radio/${x.id}/tracks?limit=40`)).data || [];
      if (!t.length) return this._uzen(T("Ennél a műfajnál nincs lejátszható szám."));
      this._polcZar();
      this._betolt({ cim: x.title, alcim: T("{n} szám · Deezer-rádió", { n: t.length }), forras: "stream", tipus: "deezer", id: t[0].link, szamok: t.map((y) => y.link), kep: x.picture_medium || null });
    } catch (err) { this._uzen(T("A Deezer most nem érhető el: {h}", { h: err?.message || err })); }
  }

  // TELEFON fül: (1) zene választása erről a készülékről → azonnal szól a BT kimeneten, feltöltés nélkül;
  // (2) feltöltés a NAS „Telefonrol” mappájába → kazettaként bármelyik hangszórón szól (törölhető)
  async _telRajz(lista) {
    const nas = this._config.magno?.nas, cel = nas ? `${nas}/${this._telMappa()}` : null;
    let fel = [];
    if (cel) { try { fel = await this._albumSzamok(cel); } catch (e) { /* még nincs mappa */ } }
    if (this._polc?.ful !== "tel" || KERES_NORM(this._polc?.keres || "").length >= 2) return;
    const tk = this._telKaz;
    lista.innerHTML = `<div class="tel">
      <section class="tblokk"><h4>${T("EZEN A KÉSZÜLÉKEN · BÁRMELYIK HANGSZÓRÓN")}</h4>
        <p>${T("Válassz zenét erről a készülékről: a BT kimeneten közvetlenül szól; más hangszórón átmenetileg feltöltődik a Home Assistantra (a kazettán TEMP jelzés), és 24 óra múlva magától törlődik.")}</p>
        <div class="tsor"><button class="tgomb" data-t="helyi">${T("♪ Zene választása…")}</button></div>
        ${tk ? `<div class="kazettak">${this._kazettaCsempe({ cim: tk.cim, alcim: tk.alcim }, "tk")}</div>` : ""}
      </section>
      <section class="tblokk"><h4>${T("FELTÖLTVE · BÁRMELYIK HANGSZÓRÓN")}</h4>
        <p>${T("A kiválasztott számok a zenemappa „{m}” mappájába kerülnek (fájlonként legfeljebb 20 MB), utána bármelyik hangszóró és a BT is lejátssza.", { m: ESC(this._telMappa()) })}</p>
        <div class="tsor"><button class="tgomb" data-t="fel" ${cel ? "" : "disabled"}>${T("↑ Feltöltés…")}</button><span class="tall" id="tall"></span></div>
        ${fel.length ? `<div class="kazettak">${this._kazettaCsempe({ cim: T("Telefonról"), alcim: T("{n} szám a zenemappában", { n: fel.length }) }, "fel")}</div>
          <div class="tsor"><button class="tgomb halk" data-t="urit">${T("Ürítés ({n} szám törlése)", { n: fel.length })}</button></div>` : `<div class="puzenet">${T("Még nincs feltöltött szám.")}</div>`}
      </section>
      <input type="file" id="tfajl" accept="audio/*" multiple hidden></div>`;
    const input = lista.querySelector("#tfajl");
    let mod = null;
    input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; if (f.length) (mod === "fel" ? this._telFeltolt(f, cel) : this._telHelyi(f)); });
    lista.querySelectorAll("[data-t]").forEach((b) => b.addEventListener("click", async () => {
      const t = b.dataset.t;
      if (t === "helyi" || t === "fel") { mod = t; input.click(); return; }
      if (t === "urit") {
        if (!b.classList.contains("biztos")) { b.classList.add("biztos"); b.textContent = T("Biztos? Koppints újra a törléshez"); return; }
        b.disabled = true; b.textContent = T("Törlés…");
        try { for (const id of fel) await this._hass.callWS({ type: "media_source/local_source/remove", media_content_id: id }); }
        catch (e) { this._uzen(/unauthorized|admin/i.test(String(e?.message || e?.code)) ? T("A törléshez rendszergazdai felhasználó kell.") : T("Törlés: {h}", { h: e?.message || e })); }
        this._polcRajz();
      }
    }));
    lista.querySelectorAll(".kt").forEach((b) => b.addEventListener("click", () => {
      this._polcZar();
      if (b.dataset.i === "tk") this._betolt(this._telKaz);
      else this._betolt({ cim: T("Telefonról"), alcim: T("{n} szám", { n: fel.length }), forras: "nas", id: cel, szamok: fel });
    }));
  }

  _telHelyi(fajlok) {
    fajlok.sort((a, b) => a.name.localeCompare(b.name, NYELV(), { numeric: true }));
    this._telKaz?.szamok?.forEach((u) => URL.revokeObjectURL(u));
    this._helyiNevek = new Map();
    this._helyiMeret = new Map();
    this._telFajlok = new Map();          // a fájlok maguk is kellenek: más hangszórón átmeneti feltöltéssel szólnak
    const szamok = fajlok.map((f) => {
      const u = URL.createObjectURL(f);
      this._telFajlok.set(u, f);
      this._helyiNevek.set(u, f.name.replace(/\.[^.]+$/, ""));
      this._helyiMeret.set(u, { size: f.size, ext: (f.name.match(/\.([^.]+)$/) || [])[1] || "" });
      return u;
    });
    this._polcZar();
    this._betolt({ cim: fajlok.length === 1 ? fajlok[0].name.replace(/\.[^.]+$/, "") : T("Saját válogatás"), alcim: T("{n} szám a telefonról", { n: fajlok.length }), forras: "tel", id: `tel:${Date.now()}`, szamok });
  }

  async _telFeltolt(fajlok, cel) {
    const all = () => this.shadowRoot.getElementById("tall");
    const kihagy = [], hibas = [];
    let kesz = 0;
    for (const [k, f] of fajlok.entries()) {
      if (f.size > FEL_MAX) { kihagy.push(f.name); continue; }
      if (all()) all().textContent = `${k + 1}/${fajlok.length}: ${f.name}`;
      const fd = new FormData();
      fd.append("media_content_id", cel);
      fd.append("file", f, f.name);
      try {
        const v = await this._hass.fetchWithAuth("/api/media_source/local_source/upload", { method: "POST", body: fd });
        if (v.status === 401 || v.status === 403) { this._uzen(T("A feltöltéshez rendszergazdai felhasználó kell.")); return this._polcRajz(); }
        if (!v.ok) throw new Error(String(v.status));
        kesz++;
      } catch (e) { hibas.push(f.name); }
    }
    this._uzen([T("Feltöltve: {n} szám.", { n: kesz }), kihagy.length ? T("20 MB fölött, kihagyva: {h}.", { h: kihagy.join(", ") }) : "", hibas.length ? T("Nem sikerült: {h}.", { h: hibas.join(", ") }) : ""].filter(Boolean).join(" "));
    this._polcRajz();
  }

  _kazettaCsempe(k, i) {
    return `<button class="kt" data-i="${i}"><div class="test"><div class="cl" style="--szin:${SZIN(k.cim)}">${k.kep ? `<img src="${ESC(k.kep)}" alt="">` : ""}<span>${ESC(ROVID(k.cim, 46))}</span></div><div class="ab"></div></div><small>${ESC(k.alcim || "")}</small></button>`;
  }

  // a Sonos-kedvencek listái és albumai (a háztartás közös kedvencei, bármelyik Sonos-on át olvasható)
  async _streamKazettak() {
    if (this._streamCache && Date.now() - this._streamCache.ido < 600000) return this._streamCache.lista;
    const sonos = this._config.hangszorok.find((x) => x.mod === "sonos");
    if (!sonos) return [];
    const lista = [];
    for (const [mappa, fajta] of [["object.container.playlistContainer", "lista"], ["object.container.album.musicAlbum", "album"]]) {
      const r = await this._hass.callWS({ type: "media_player/browse_media", entity_id: sonos.entity, media_content_type: "favorites_folder", media_content_id: mappa });
      for (const x of r.children || []) {
        if (!x.can_play) continue;
        lista.push({ cim: x.title, alcim: fajta === "lista" ? T("lejátszási lista") : T("album"), forras: "stream", id: x.media_content_id, tipus: x.media_content_type, kep: x.thumbnail || null });
      }
    }
    this._streamCache = { ido: Date.now(), lista };
    return lista;
  }

  // ---- jelút (ⓘ): honnan jön a hang, mi történik vele, hol szól – élőben, a füstüveg ablakban ----

  _jelutNyit() {
    this._jelutE = true;
    this.shadowRoot.querySelectorAll(".infog").forEach((b) => b.classList.add("be"));
    this._jelutKulcs = null;
    this._jelutRajz();
    this._jelutEbreszt();
  }

  _jelutZar() {
    this._jelutE = null; clearTimeout(this._jelutIdo);
    const sr = this.shadowRoot;
    sr?.querySelectorAll(".infog").forEach((b) => b.classList.remove("be"));
    const r = sr?.querySelector(".jelreteg"), a = r?.querySelector(".uzablak");
    if (!a) return;
    a.classList.remove("lat"); a.classList.add("zar");
    setTimeout(() => { if (!this._jelutE) r.remove(); }, 600);
  }

  _jelutEbreszt() { clearTimeout(this._jelutIdo); this._jelutIdo = setTimeout(() => this._jelutZar(), 60000); }

  // ---- útmátrix-nézet: forrás × hangszóró (az integráció mátrixa), színkóddal; koppintásra a cella útjai ----
  async _matrixNyit(friss = false) {
    this._mxE = this._mxE || { mind: false, cella: null };
    await this._matrixKer(friss);
    this._matrixRajz();
  }

  _matrixZar() {
    this._mxE = null;
    const r = this.shadowRoot?.querySelector(".mxreteg"), a = r?.querySelector(".uzablak");
    if (!a) return;
    a.classList.remove("lat"); a.classList.add("zar");
    setTimeout(() => { if (!this._mxE) r.remove(); }, 600);
  }

  _matrixRajz() {
    if (!this._mxE) return;
    const kartya = this.shadowRoot?.querySelector("ha-card");
    if (!kartya) return;
    let r = kartya.querySelector(".mxreteg");
    if (!r) {
      r = document.createElement("div"); r.className = "mxreteg";
      r.innerHTML = `<div class="uzablak mxablak" role="dialog" aria-label="${T("Útmátrix")}"></div>`;
      const ab = r.firstElementChild;
      ab.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const t = ev.target;
        if (t.closest(".mxzar")) return this._matrixZar();
        if (t.closest(".mxfriss")) { t.closest(".mxfriss").disabled = true; return this._matrixNyit(true); }
        if (t.closest(".mxtorol")) {
          try { const m = await this._hass.callWS({ type: "cantabile/matrix/reset" }); if (m?.cellak) { K.MATRIX = m; K.MATRIX_IDO = Date.now(); } } catch (_) { /* régebbi integráció */ }
          return this._matrixRajz();
        }
        if (t.closest(".mxmind")) { this._mxE.mind = !this._mxE.mind; return this._matrixRajz(); }
        const td = t.closest("td[data-f]");
        if (td) { this._mxE.cella = { f: td.dataset.f, e: td.dataset.e }; this._matrixRajz(); }
      });
      kartya.appendChild(r);
      const kr = kartya.getBoundingClientRect(), fent = Math.max(0, -kr.top), lent = Math.min(kr.height, innerHeight - kr.top);
      // panelnézetben a kártya nagyítva (zoom): a képernyő-pixel a kártya saját pixelére átszámolva
      const z = kr.height && kartya.offsetHeight ? kr.height / kartya.offsetHeight : 1;
      r.style.top = `${Math.round(fent / z + 6)}px`;
      ab.style.maxHeight = `${Math.max(220, Math.round((lent - fent) / z - 12))}px`;    // a kártyán belül: a táblázat görget
      requestAnimationFrame(() => ab.classList.add("lat"));
    }
    const ab = r.firstElementChild, m = K.MATRIX;
    if (!m?.cellak) {
      ab.innerHTML = `<div class="uzfej"><i></i>CANTABILE · ROUTE MATRIX</div><div class="mxreszlet">${T("Az útmátrix most nem érhető el (régebbi integráció, vagy még nem készült el).")}</div>
        <div class="mxlab"><button class="uzgomb mxfriss" type="button">REFRESH</button><button class="uzgomb mxzar" type="button">CLOSE</button></div>`;
      return;
    }
    const most = this._matrixOszlop(this._hangszoro());
    const hs = m.hangszorok.filter((h) => this._mxE.mind || h.kartyan);
    const ALAP = { ok: "ok", helyettesites: "helyettesites", "?": "kerdes", nem: "nem" };
    const ROVID = { sajat: T("saját"), sonos_deezer: "Sonos Deezer", wiim_deezer: "WiiM Deezer", ma_deezer: "MA Deezer", nas_helyett: T("zenemappa"),
      sonos_spotify: "Sonos Spotify", spotify_connect: "Connect", deezer_tartalek: T("Deezerről"), sonos_tidal: "Sonos Tidal", wiim_preset: "WiiM preset",
      preset_forditva: T("Deezer / rádió"), sonos_kedvenc: "Sonos", ma_sajat: T("MA sora"), sonos_helyett: "Sonos Deezer", ideiglenes: T("feltöltés"),
      airplay: "AirPlay", party: T("saját sor"), sajat_lista: T("saját sor"), kedvenc_forditva: T("Deezer / rádió") };
    const rovid = (u) => (u?.ut === "sajat" && /TV-oldal/.test(u.nev || "") ? T("TV-oldal") : ROVID[u?.ut] || String(u?.nev || "").slice(0, 20));
    const tvKep = (h) => (h.tv_kep || []).filter((x) => x.tukor).map((x) => x.nev);
    const fej = `<tr><th></th>${hs.map((h) => `<th class="${h.entity_id === most ? "mxmost" : ""}${h.elerheto === false ? " mxki" : ""}" title="${ESC(h.entity_id)}">${ESC(h.nev)}${h.elerheto === false ? " !" : ""}`
      + `<small class="mxter">${ESC(h.terulet || (h.entity_id === HELYI ? "" : "?"))}${tvKep(h).length ? ` · 📺 ${ESC(tvKep(h).join(", "))}` : ""}</small></th>`).join("")}</tr>`;
    const sorok = m.forrasok.map((f) => `<tr><th class="mxsor">${ESC(f.nev)}</th>${hs.map((h) => {
      const c = m.cellak[f.k]?.[h.entity_id];
      if (!c) return `<td class="nem">—</td>`;
      const u = c.elso != null ? c.utak[c.elso] : null, val = this._mxE.cella && this._mxE.cella.f === f.k && this._mxE.cella.e === h.entity_id;
      return `<td class="${ALAP[c.allapot] || "nem"}${c.elerheto === false ? " ki" : ""}${val ? " valasztott" : ""}" data-f="${f.k}" data-e="${ESC(h.entity_id)}">${u ? ESC(rovid(u)) : c.allapot === "?" ? "?" : "—"}</td>`;
    }).join("")}</tr>`).join("");
    let reszlet = `<span>${T("Koppints egy cellára: az utak sorrendben, mindegyiknél a feltételek.")}</span>`;
    const v = this._mxE.cella, vc = v && m.cellak[v.f]?.[v.e];
    if (vc) {
      const fn = m.forrasok.find((f) => f.k === v.f)?.nev || v.f, hn = m.hangszorok.find((h) => h.entity_id === v.e)?.nev || v.e;
      const nev = (e) => (e && (this._hass?.states[e]?.attributes?.friendly_name || e)) || "—";
      const jel = (ok) => ok === true ? `<span class="j1">✓</span>` : ok === false ? `<span class="j0">✗</span>` : `<span class="jq">?</span>`;
      const ALL = { ok: T("szól"), hianyzik: T("nem szól"), "?": T("nem ellenőrizhető") };
      const hv = m.hangszorok.find((h) => h.entity_id === v.e) || {};
      const nemTukor = (hv.tv_kep || []).filter((x) => !x.tukor).map((x) => `${x.nev}: ${x.ok || T("nem tud tükröt")}`);
      const kepSzoveg = (u) => (u.kep || []).length ? `📺 ${u.kep.map((x) => x === "saját képernyő" ? T("a saját képernyőjén") : x).join(", ")}` : T("kép nélkül");
      reszlet = `<b>${ESC(fn)} · ${ESC(hn)}</b>${hv.terulet ? ` – ${ESC(hv.terulet)}` : ""}${vc.elerheto === false ? ` <em>(${T("most nem elérhető")})</em>` : ""}
        ${nemTukor.length ? `<div><small>${ESC(nemTukor.join(" · "))}</small></div>` : ""}
        ${vc.utak.length ? `<ol>${vc.utak.map((u, i) => `<li${i === vc.elso ? ` style="color:#ffcf7a"` : ""}>${ESC(u.nev)} – ${ALL[u.allapot] || u.allapot}${u.mod === "helyettesites" ? ` · ${T("helyettesítés")}` : ""}
          <small>${T("kimenet")}: ${ESC(nev(u.kimenet))} · ${ESC(kepSzoveg(u))}${u.feltetelek.length ? " · " + u.feltetelek.map((x) => `${jel(x.ok)} ${ESC(x.nev)}`).join(" · ") : ""}</small></li>`).join("")}</ol>`
          : `<div>${T("Ezen a hangszórón ennek a forrásnak nincs útja.")}</div>`}`;
    }
    const ido = m.ido ? new Date(m.ido).toLocaleTimeString(MAGYAR() ? "hu-HU" : undefined, { hour: "2-digit", minute: "2-digit" }) : "";
    const jel = (cl, t) => `<span><i class="mxjel" style="background:${cl}"></i>${t}</span>`;
    ab.innerHTML = `<div class="uzfej"><i></i>CANTABILE · ROUTE MATRIX</div>
      <div class="mxgorgo"><table class="mxt"><thead>${fej}</thead><tbody>${sorok}</tbody></table></div>
      <div class="mxreszlet">${reszlet}${(m.figyelmeztetes || []).length ? `<div class="mxfigy">⚠ ${m.figyelmeztetes.map(ESC).join("<br>⚠ ")}</div>` : ""}</div>
      <div class="mxlab">${jel("rgba(70,150,85,.8)", T("közvetlen"))}${jel("rgba(200,125,45,.8)", T("helyettesítés"))}${jel("rgba(200,170,60,.5)", T("nem ellenőrizhető"))}${jel("rgba(255,255,255,.12)", T("nem szól"))}
        <span>${T("frissítve")}: ${ido}</span>
        <button class="uzgomb mxmind" type="button">${this._mxE.mind ? "CARD ONLY" : "ALL DEVICES"}</button>
        <button class="uzgomb mxtorol" type="button">CLEAR MARKS</button><button class="uzgomb mxfriss" type="button">REFRESH</button><button class="uzgomb mxzar" type="button">CLOSE</button></div>`;
    // a táblázat annyi helyet kap, amennyi a kártyán belül marad (a többi része – részletek, gombok – mindig látszik)
    const g = ab.querySelector(".mxgorgo"), max = parseFloat(ab.style.maxHeight) || 0;
    if (g && max) {
      g.style.maxHeight = "";
      const tobbi = ab.scrollHeight - g.offsetHeight;          // a dobozt a max-height levágja: a tartalom kell
      g.style.maxHeight = `${Math.max(80, Math.floor(max - tobbi - 4))}px`;
    }
  }

  // a mostani lejátszás útja: forrás, a feldolgozás lépései, a kimenet
  _jelutModell() {
    const c = this._config, hsz = this._hangszoro(), e = hsz?.entity, s = this._allapot(hsz), a = s?.attributes || {};
    const ra = this._radioAll || {}, ma = this._magnoAllapot || {}, vez = this._vezTar?.[e]?.adat, f = this._formatum;
    const ures = (x) => !x || /^(unknown|unavailable|not provided|none|null)$/i.test(String(x).trim()) || URLSZERU(x);
    const cimSor = [a.media_artist, a.media_title].filter((x) => !ures(x)).join(" – ");
    const forma = f ? [f.kodek, f.khz ? `${String(f.khz).replace(".", ",")} kHz` : "", f.bit ? `${f.bit} bit` : "", f.kbps ? `${f.kbps} kbps` : ""].filter(Boolean).join(" · ") : "";
    const SZIN = { ma: "#9ec9ff", radio: "#ffb547", nas: "#5ad1e6", tel: "#8fd16a", deezer: "#b48cff", stream: "#ff7aa8", fav: "#ff8a5c", bem: "#e3e36a", mas: "#6d9bff", nincs: "#7d8188" };
    const helyi = e === HELYI, sonos = hsz?.mod === "sonos";
    let fajta = "nincs", forras = { cim: "—", al: [T("Most nem szól semmi.")] }, lepes = [];
    if (!helyi && e && this._bemenetrol(e)) {
      fajta = "bem";
      const ki = vez?.bt?.devices?.find((d) => d.connected);
      forras = { cim: this._airplay(e) ? "AIRPLAY" : BEMENET_NEV(a.source), al: [this._airplay(e) ? T("iPhone / iPad / Mac AirPlay-jele") : /bluetooth/i.test(a.source || "") ? (ki ? `Bluetooth · ${ki.name}` : T("telefon / tablet Bluetooth-on")) : T("külső készülék a bemeneten"), cimSor].filter(Boolean) };
      lepes = [T("Közvetlen bemenet: a hang egyenesen a hangszóróba megy, a Home Assistanton nem halad át")];
    } else if (ra.szol) {
      fajta = "radio";
      const k = ra.i === KULSO ? this._kulso() : null, ado = k ? null : c.adok[ra.i];
      forras = { cim: k ? k.nev : ado?.nev || T("Rádió"), al: [k ? `NET · Radio Browser${k.orszag ? ` · ${k.orszag}` : ""}` : ado?.virt ? "WEB" : ado?.frekvencia ? `${MHZ(ado.frekvencia)} MHz` : "", cimSor, forma].filter(Boolean) };
      lepes = [helyi ? T("Továbbító: a HA saját címén jön a böngészőbe (/api/cantabile/stream)") : sonos ? T("Közvetlen stream-cím (x-rincon-mp3radio): a Sonos maga tölti az adót") : T("Közvetlen stream-cím: a hangszóró maga tölti az adót")];
    } else if (ma.szol || ma.szun || SZOL(s) || SZUNETEL(s)) {
      const fc = String(this._kazForras || ""), kaz = ma.kaz;
      fajta = fc === "MA" ? "ma" : /^NAS/.test(fc) ? "nas" : /^(TEMP|PHONE)/.test(fc) ? "tel" : /DEEZER/.test(fc) ? "deezer" : /SPOTIFY|TIDAL|STREAM|APPLE|YOUTUBE|SOUNDCLOUD/.test(fc) ? "stream" : (ma.szol || ma.szun) && kaz ? "fav" : "mas";
      forras = { cim: (!ures(a.media_title) && a.media_title) || kaz?.cim || T("Ismeretlen szám"), al: [[fc, kaz?.cim && kaz.cim !== a.media_title ? kaz.cim : ""].filter(Boolean).join(" · "), !ures(a.media_artist) ? a.media_artist : "", forma].filter(Boolean) };
      if (fajta === "nas") lepes.push(T("Aláírt médialink a HA /media útvonalára (8 óráig érvényes)"));
      if (/^TEMP/.test(fc)) lepes.push(T("Átmeneti feltöltés a HA-ra (24 óráig)"));
      if (/^PHONE/.test(fc) && helyi) lepes.push(T("Helyi fájl: a böngésző játssza, el sem hagyja a készüléket"));
      if (fajta === "deezer" || fajta === "stream") lepes.push(T("Katalógus-link: a hangszóró a saját szolgáltatás-fiókjával tölti"));
      if (fajta === "nas" || /^TEMP/.test(fc)) lepes.push(helyi ? T("Böngésző-lejátszó (<audio> + Web Audio)") : sonos ? T("Sonos-sor (a 48 kHz-es másolat, ha van)") : T("Sorozatlejátszó: számonként, WiiM-en / DLNA-n hézagmentesen"));
      if (fajta === "ma") lepes.push(T("Music Assistant sora: az MA keresi elő, tölti és játssza le (saját motorral)"));
      if (fajta === "mas") lepes.push(T("A lejátszó saját forrása (nem a Cantabile indította)"));
    }
    if (vez?.eq) lepes.push(vez.eq.on ? T("EQ: {n}", { n: (this._eqMost(e) || "").replace(/^\w+:/, "") || vez.eq.name || "CUSTOM" }) : T("EQ: kikapcsolva"));
    else if (vez?.tone?.fajta === "sonos") lepes.push(`${T("Hangszín")}: BASS ${vez.tone.bass ?? 0} · TREBLE ${vez.tone.treble ?? 0}${vez.loudness ? " · LOUDNESS" : ""}`);
    const vu = fajta === "nincs" ? "" : fajta === "bem" ? T("utánzat – a hang nem halad át a szerveren") : this._jelAllapot === "elemzes" ? T("valódi jel (ffmpeg, 50 ms)") : T("utánzat");
    // kimenet: a hangszóró, csoportnál a tagok, és ha egy TV tükrözi, az is
    const nev = (x) => this._hass?.states[x]?.attributes?.friendly_name || x;
    const tukor = helyi ? [] : Object.values(this._hass?.states || {}).filter((st) => st.attributes?.mirror_of === e).map((st) => T("+ TV-tükör: {n}", { n: st.attributes.friendly_name || st.entity_id }));
    const vol = a.volume_level != null ? `${Math.round(a.volume_level * 100)}%` : "";
    const hol = helyi ? T("ez a készülék (böngésző)") : hsz?.tagok ? hsz.tagok.map(nev).join(" + ") : nev(e);
    const ki = { cim: KN(hsz), al: [hol !== KN(hsz) ? hol : "", [SZOL(s) ? "PLAY" : SZUNETEL(s) ? "PAUSE" : "STOP", vol].filter(Boolean).join(" · "), ...tukor].filter(Boolean) };
    return { szin: SZIN[fajta], szol: SZOL(s), forras, lepes, ki, vu };
  }

  _jelutRajz() {
    if (!this._jelutE) return;
    const kartya = this.shadowRoot?.querySelector("ha-card");
    if (!kartya) return;
    const m = this._jelutModell(), kulcs = JSON.stringify(m);
    let r = kartya.querySelector(".jelreteg");
    if (!r) {
      r = document.createElement("div"); r.className = "jelreteg";
      r.innerHTML = `<div class="uzablak jelablak" role="dialog" aria-label="${T("Jelút")}"></div>`;
      const ab = r.firstElementChild;
      ab.addEventListener("pointerdown", () => this._jelutEbreszt());
      ab.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (ev.target.closest(".jzar")) this._jelutZar();
        if (ev.target.closest(".jmx")) { this._jelutZar(); this._matrixNyit(); }
      });
      kartya.appendChild(r);
      const kr = kartya.getBoundingClientRect(), fent = Math.max(0, -kr.top), lent = Math.min(kr.height, innerHeight - kr.top);
      r.style.top = `${Math.round(fent + Math.max(8, (lent - fent) * 0.08))}px`;
      requestAnimationFrame(() => ab.classList.add("lat"));
    }
    if (kulcs === this._jelutKulcs) return;
    this._jelutKulcs = kulcs;
    const ab = r.firstElementChild, nyil = `<div class="jnyil"><svg viewBox="0 0 40 14"><line x1="0" y1="7" x2="32" y2="7"/><path d="M32 2.5 40 7l-8 4.5z"/></svg></div>`;
    const sorok = (l) => l.map((x) => `<span>${ESC(x)}</span>`).join("");
    ab.style.setProperty("--c", m.szin);
    ab.classList.toggle("jablak-szol", m.szol);
    ab.innerHTML = `<div class="uzfej"><i></i>CANTABILE · SIGNAL PATH</div>
      <div class="jsor">
        <div class="jdoboz"><small>SOURCE</small><b>${ESC(m.forras.cim)}</b>${sorok(m.forras.al)}</div>${nyil}
        <div class="jdoboz"><small>PROCESSING</small><ul>${(m.lepes.length ? m.lepes : [T("—")]).map((x) => `<li>${ESC(x)}</li>`).join("")}</ul></div>${nyil}
        <div class="jdoboz"><small>OUTPUT</small><b>${ESC(m.ki.cim)}</b>${sorok(m.ki.al)}</div>
      </div>
      <div class="jlab">${m.vu ? `<span>VU: <em>${ESC(m.vu)}</em></span>` : ""}${this._nincsIntegracio ? "" : `<button class="uzgomb jmx" type="button">ROUTE MATRIX</button>`}<button class="uzgomb jzar" type="button">CLOSE</button></div>`;
  }

  // ---- Music Assistant (ma.py): választható forrás, ha a HA-ban be van állítva ----

  // a könyvtár egy-egy típusa 5 percig megjegyezve (az első lekérés lassú lehet); a polc megnyitásakor előre letöltjük
  // az MA teljes könyvtára egy típusból, lapozva (az ELŐADÓK névsorához), 5 percig tárolva
  _maMind(tip) {
    this._maMindTar = this._maMindTar || {};
    const t = this._maMindTar[tip];
    if (t && Date.now() - t.ido < 300000) return t.p;
    const p = (async () => {
      const items = [];
      let offset = 0;
      for (let lap = 0; lap < 25; lap++) {
        const r = await this._hass.callWS({ type: "cantabile/ma/library", media_type: tip, limit: 200, offset });
        items.push(...(r.items || []));
        if (!r.more) break;
        offset = r.next ?? offset + (r.items || []).length;
      }
      return { items };
    })();
    this._maMindTar[tip] = { ido: Date.now(), p };
    p.catch(() => { if (this._maMindTar[tip]?.p === p) delete this._maMindTar[tip]; });
    return p;
  }

  _maKonyvtar(tip) {
    this._maTar = this._maTar || {};
    const t = this._maTar[tip];
    if (t && Date.now() - t.ido < 300000) return t.p;
    const p = this._hass.callWS({ type: "cantabile/ma/library", media_type: tip, limit: 150 });
    this._maTar[tip] = { ido: Date.now(), p };
    p.catch(() => { if (this._maTar[tip]?.p === p) delete this._maTar[tip]; });
    return p;
  }

  // MA fül: keresés, könyvtár (albumok, előadók, listák, számok, rádió), előadó → albumai; koppintásra MA-lejátszón szól
  async _maRajz(lista) {
    const pl = this._polc; if (!pl) return;
    const kerdes = pl.keres || "", hely = pl.ut[pl.ut.length - 1], tip = pl.maTip || "album", keres = KERES_NORM(kerdes).length >= 2;
    const allapot = JSON.stringify([kerdes, tip, pl.ut.map((x) => x.id)]);
    const friss = () => this._polc === pl && pl.ful === "ma" && allapot === JSON.stringify([pl.keres || "", pl.maTip || "album", pl.ut.map((x) => x.id)]);
    const hsz = this._hangszoro(), maNevek = this._kimenetek.filter((h) => this._maE(h)).map(KN);
    const figy = this._maE(hsz) ? "" : `<div class="puzenet">${ESC(maNevek.length ? T("A Music Assistant tartalma Music Assistant-lejátszón szól: {l}.", { l: maNevek.join(", ") }) : T("A Music Assistant tartalma Music Assistant-lejátszón szól – vegyél fel egyet a hangszórók közé (⚙)."))}</div>`;
    const TIP = [["album", "ALBUMS"], ["artist", "ARTISTS"], ["playlist", "PLAYLISTS"], ["track", "TRACKS"], ["radio", "RADIO"]];
    const fulek = hely || keres ? "" : `<div class="maful">${TIP.map(([k, n]) => `<button class="pful${tip === k ? " akt" : ""}" data-mt="${k}">${n}</button>`).join("")}</div>`;
    lista.innerHTML = figy + fulek + `<div class="puzenet">${T("Betöltés…")}</div>`;
    const kot = () => lista.querySelectorAll("[data-mt]").forEach((b) => b.addEventListener("click", () => { pl.maTip = b.dataset.mt; this._maRajz(lista); }));
    kot();
    const csempe = (x, i) => this._kazettaCsempe({ cim: x.name, alcim: x.artist || (x.year ? String(x.year) : x.type === "radio" ? "RADIO" : ""), kep: x.image }, i);
    const sor = (x, i) => `<div class="ktsor"><button data-ms="${i}"><b>${ESC(x.name)}</b><small>${ESC([x.artist, x.album].filter(Boolean).join(" · "))}</small></button></div>`;
    try {
      let elemek = [], cs = null;
      if (hely) {
        const r = await this._hass.callWS({ type: "cantabile/ma/search", query: hely.cim, media_type: ["album"], limit: 50 });
        const sajat = (r.albums || []).filter((a) => a.artist.split(", ").includes(hely.cim));
        elemek = sajat.length ? sajat : r.albums || [];
      } else if (keres) cs = await this._hass.callWS({ type: "cantabile/ma/search", query: kerdes.trim(), limit: 12 });
      else elemek = (await this._maKonyvtar(tip)).items || [];
      if (!friss()) return;
      // a címkézetlen fájlokból az MA név nélküli albumot / számot is felvesz – ezek üres csempék lennének
      elemek = elemek.filter((x) => x.name);
      if (cs) for (const k of Object.keys(cs)) cs[k] = (cs[k] || []).filter((x) => x.name);
      let html = "", osszes = [];
      const kazHtml = (l) => { const k = osszes.length; osszes.push(...l); return `<div class="kazettak">${l.map((x, i) => csempe(x, k + i)).join("")}</div>`; };
      const sorHtml = (l) => { const k = osszes.length; osszes.push(...l); return `<div class="ktalal">${l.map((x, i) => sor(x, k + i)).join("")}</div>`; };
      const eloHtml = (l) => { const k = osszes.length; osszes.push(...l); return `<div class="eloadok">${l.map((x, i) => `<button data-me="${k + i}">${ESC(x.name)}</button>`).join("")}</div>`; };
      const csoport = (cim, l, f) => (l?.length ? `<h5 class="kcsop">${cim}<span>${l.length}</span></h5>${f(l)}` : "");
      if (cs) {
        html = csoport("ARTISTS", cs.artists, eloHtml) + csoport("ALBUMS", cs.albums, kazHtml) + csoport("TRACKS", cs.tracks, sorHtml)
          + csoport("PLAYLISTS", cs.playlists, kazHtml) + csoport("RADIO", cs.radio, kazHtml);
        if (!html) html = `<div class="puzenet">${T("Nincs találat: „{q}”.", { q: ESC(kerdes) })}</div>`;
      } else if (!elemek.length) html = `<div class="puzenet">${T("A Music Assistant könyvtárában itt még nincs semmi.")}</div>`;
      else html = !hely && tip === "artist" ? eloHtml(elemek) : !hely && tip === "track" ? sorHtml(elemek) : kazHtml(elemek);
      lista.innerHTML = figy + fulek + html;
      lista.scrollTop = 0;
      kot();
      lista.querySelectorAll("[data-me]").forEach((b) => b.addEventListener("click", () => { const x = osszes[Number(b.dataset.me)]; pl.ut = [{ id: x.uri, cim: x.name }]; pl.keres = ""; this._polcRajz(); }));
      lista.querySelectorAll(".kt, [data-ms]").forEach((b) => b.addEventListener("click", () => this._maJatszik(osszes[Number(b.dataset.i ?? b.dataset.ms)])));
    } catch (err) {
      if (friss()) lista.innerHTML = figy + fulek + `<div class="puzenet">${T("A Music Assistant most nem érhető el: {h}", { h: ESC(err?.message || err) })}</div>`;
    }
  }

  // MA-tartalom indítása: csak MA-lejátszón (a sor az MA-é); máshol felajánlja a kártya MA-lejátszóit
  async _maJatszik(x, cel = null, probalt = []) {
    if (!x) return;
    const hsz = cel || this._hangszoro();
    // az útmátrix cellája szerint: az MA saját sora (a gomb mögötti MA-lejátszón), vagy egyes számnál a helyettesítés
    // (Sonos Deezere / zenemappa); ha egy út nem szól, egy óráig kimarad, és a következő indul
    if ((hsz.entity !== HELYI || K.MATRIX) && !this._nincsIntegracio) {
      await this._matrixKer();
      const cella = this._matrixCella("ma_konyvtar", hsz);
      const u = cella?.utak.find((v) => v.allapot !== "hianyzik" && !probalt.includes(v.ut) && (v.ut === "ma_sajat" || x.type === "track"));
      if (u?.ut === "ma_sajat" && u.kimenet) {
        const fr = this._foglaloIds([u.kimenet]);
        if (fr) return this._foglaltUzen(fr);
        this._polcZar();
        try {
          await this._hass.callWS({ type: "cantabile/ma/play", entity_id: u.kimenet, uri: x.uri, ...(x.type ? { media_type: x.type } : {}), enqueue: "replace", device: ESZKOZ() });
          // TV MA-lejátszója (pl. DLNA): egy pillanatra „playing”, aztán leállhat – csak a tartós szólás számít
          if (!/^media_player\.cantabile_tv_/.test(hsz.entity)) return;
          if (await this._szolMar({ entity: u.kimenet }, () => true)) await new Promise((r) => setTimeout(r, 6000));
          if (SZOL(this._hass.states[u.kimenet])) return;
          throw new Error(T("a(z) {h} nem tudja lejátszani a Music Assistant zenéjét", { h: KN(hsz) }));
        } catch (err) {
          this._matrixHiba("ma_konyvtar", hsz, u.ut);
          if (cella.utak.some((v) => v.ut !== u.ut && v.allapot !== "hianyzik" && x.type === "track")) return this._maJatszik(x, hsz, [...probalt, u.ut]);
          return this._maHiba(u.kimenet, err);
        }
      }
      if (u) {
        this._polcZar();
        const ok = await this._helyettesitJatszik({ ma: [{ uri: x.uri, cim: x.name, eloado: x.artist || "", album: x.album || "" }] }, x.name, 0, hsz, 0, null,
          { ut: u.ut === "nas_helyett" ? "nas" : undefined, csendes: true });
        if (ok) return;
        if (this._helyettesitOk === "lejatszas") this._matrixHiba("ma_konyvtar", hsz, u.ut);
        if (cella.utak.some((v) => v.ut !== u.ut && !probalt.includes(v.ut) && v.allapot !== "hianyzik" && (v.ut === "ma_sajat" || x.type === "track"))) return this._maJatszik(x, hsz, [...probalt, u.ut]);
        return this._uzen(T("„{c}” a(z) {h} hangszórón nem szólhat, és máshonnan sem találtam meg.", { c: x.name, h: KN(hsz) }));
      }
      if (cella) probalt = [...probalt, "matrix"];       // a mátrix szerint itt nincs út: a régi választó (hol szóljon)
    }
    const e = probalt.includes("matrix") ? null : this._maE(hsz);
    if (!e && x.type === "track" && hsz.entity !== HELYI && !this._nincsIntegracio) {
      this._polcZar();
      if (await this._helyettesitJatszik({ ma: [{ uri: x.uri, cim: x.name, eloado: x.artist || "", album: x.album || "" }] }, x.name, 0, hsz)) return;
    }
    if (!e) {
      const lista = this._kimenetek.map((h, i) => [h, i]).filter(([h]) => this._maE(h));
      if (!lista.length) return this._uzen(T("A Music Assistant tartalma Music Assistant-lejátszón szól – vegyél fel egyet a hangszórók közé (⚙)."));
      return this._uzen(T("„{c}” a Music Assistanté – Music Assistant-lejátszón szól. Hol szóljon?", { c: x.name }),
        lista.slice(0, 4).map(([h, i]) => ({ szoveg: `▶ ${KN(h)}`, fn: () => { this._kimenetValt(i, false); this._maJatszik(x, h); } })));
    }
    const fr = this._foglaloIds([e]);
    if (fr) return this._foglaltUzen(fr);
    this._polcZar();
    try { await this._hass.callWS({ type: "cantabile/ma/play", entity_id: e, uri: x.uri, ...(x.type ? { media_type: x.type } : {}), enqueue: "replace", device: ESZKOZ() }); }
    catch (err) { this._maHiba(e, err); }
  }

  // QUEUE fül MA-sornál: a sor a szóló szám körül (néhány előző és a következők; az MA sorát az MA szerkeszti – a HA ehhez
  // nem ad műveletet)
  async _maSorRajz(lista, e, csendes = false) {
    if (!lista) return;
    const st0 = this._hass?.states[e];
    if (this._polc) this._polc.maSor = { e, cid: `${st0?.attributes?.media_content_id || ""}|${st0?.attributes?.media_title || ""}` };
    if (!csendes) lista.innerHTML = `<div class="puzenet">${T("Betöltés…")}</div>`;
    let q;
    try { q = await this._hass.callWS({ type: "cantabile/ma/queue_items", entity_id: e, before: 3, after: 40 }); }
    catch (_) {
      try { const r = await this._hass.callWS({ type: "cantabile/ma/queue", entity_id: e }); q = r?.active ? { active: true, index: 0, offset: 0, total: r.items, shuffle: r.shuffle, repeat: r.repeat, items: [r.current, r.next].filter(Boolean) } : r; }
      catch (err) { lista.innerHTML = `<div class="puzenet">${T("A Music Assistant most nem érhető el: {h}", { h: ESC(err?.message || err) })}</div>`; return; }
    }
    if (this._polc?.ful !== "sor") return;
    if (!q?.active || !q.items?.length) { lista.innerHTML = `<div class="puzenet">${T("A Music Assistant sora üres.")}</div>`; return; }
    const elem = (x, sorsz, most) => `<div class="masorelem${most ? " most" : ""}">${x.image ? `<img src="${ESC(x.image)}" alt="">` : `<i></i>`}<div><small>${most ? "NOW PLAYING · " : ""}${sorsz}${q.total ? ` / ${q.total}` : ""}</small><b>${ESC(x.name)}</b><span>${ESC([x.artist, x.album].filter(Boolean).join(" · "))}</span></div></div>`;
    const ism = { off: T("ki"), one: T("egy szám"), all: T("az egész sor") }[q.repeat] || q.repeat || "–";
    lista.innerHTML = `<h5 class="kcsop">MUSIC ASSISTANT<span>${ESC(T("{n} szám", { n: q.total ?? "?" }))}</span></h5>
      <div class="masor">${q.items.map((x, k) => elem(x, q.offset + k + 1, q.offset + k === q.index)).join("")}</div>
      <div class="puzenet">${ESC(T("A sort a Music Assistant kezeli (keverés: {k}, ismétlés: {i}); átrendezni és törölni az MA saját felületén lehet.", { k: q.shuffle ? T("be") : T("ki"), i: ism }))}</div>`;
    const most = lista.querySelector(".masorelem.most");
    if (most) lista.scrollTop = Math.max(0, most.offsetTop - lista.offsetTop - lista.clientHeight / 3);
  }

  // ---- lenyíló előlap: bemenet és hangszín (hangszin.py) ----

},
};
};
