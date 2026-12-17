// Cantabile – a TV-oldal (custom:cantabile-tv) és a kártya TV-ablaka / tükrözése.
// A cantabile-card.js tölti be, amikor először kell (2.9.4); a közös neveket (fordítás, segédfüggvények, állandók) ő
// adja át, a metódusokat a kártya / a TV-oldal osztályára teszi. Külön nem használható.
export default (K) => {
const { BETU, ESC, HELYI, KN, ORA_OPC, SZOL, SZUNETEL, T, TV_IDO_SVG, TV_KEPES, TV_KINEZETEK, TV_KIN_ID, TV_SVG_LEMEZ, TV_TK_SVG } = K;
// a változó modulszintű értékek (MATRIX) a K-n át, hogy az írás is a kártyáé legyen
return {
CantabileCard: class {
  // ---- TV-ablak: a TV-oldal kicsiben, a kiválasztott hangszóró adataival (cantabile/tv/preview) ----
  _tvAblakNyit() {
    const hsz = this._hangszoro(), kartya = this.shadowRoot?.querySelector("ha-card");
    if (!kartya || !this._hass) return;
    if (!hsz || hsz.entity === HELYI || this._nincsIntegracio) return this._uzen(T("A TV-ablak hangszóróhoz tartozik – válassz hangszórót."));
    const tk = this._tvTk;                           // teljes képernyőn (pl. hangszóróváltáskor) az is marad
    this._tvAblakZar(true, !!tk);
    this._tvAblakE = hsz.entity;
    this.shadowRoot.querySelectorAll(".tvg").forEach((b) => b.classList.add("be"));
    const r = document.createElement("div"); r.className = "tvreteg";
    // a tükör (2.7.0b20): csak innen, kézzel indul – SEND TO TV; ha egy TV már ezt mutatja: MIRROR OFF
    const tukrozo = this._tukorTvk(hsz).find((t) => t.most);
    const tg = /^media_player\.cantabile_tv_/.test(hsz.entity) ? ""
      : tukrozo ? `<span class="tvtk tvki" role="button" data-ki="1" title="${ESC(T("A tükör vége a(z) {t} TV-n", { t: tukrozo.nev }))}">MIRROR OFF</span>`
      : `<span class="tvtk tvki" role="button" title="${ESC(T("Kiküldés a TV-re: a TV hang nélkül ezt a hangszórót mutatja"))}">SEND TO TV</span>`;
    r.innerHTML = `<div class="uzablak tvablak" role="dialog" aria-label="TV"><div class="tvhely"></div><div class="tvlab"><span>TV · ${ESC(KN(hsz))}</span>${tg}<span class="tvtk" role="button" title="${T("Teljes képernyő")}">${TV_TK_SVG}FULL SCREEN</span><span>CLOSE</span></div></div>`;
    const ab = r.firstElementChild;
    ab.addEventListener("click", (ev) => { ev.stopPropagation(); this._tvAblakZar(); });
    ab.querySelector(".tvtk:not(.tvki)").addEventListener("click", (ev) => { ev.stopPropagation(); this._tvTeljesBe(); });
    ab.querySelector(".tvki")?.addEventListener("click", (ev) => { ev.stopPropagation(); ev.currentTarget.dataset.ki ? this._tvTukorKi(tukrozo, hsz) : this._tvTukorKuld(hsz); });
    const tv = document.createElement("cantabile-tv");
    // az ablakban a borítós nézet (kicsiben ez a legolvashatóbb), a hangszóró adataival
    tv.setConfig({ elonezet: hsz.entity, visual: "cover", ...(this._tvIdojaras ? { weather: this._tvIdojaras } : {}) });
    if (tk) { tv.setAttribute("tk", ""); tk.o.replaceChildren(tv); } else ab.querySelector(".tvhely").appendChild(tv);
    kartya.appendChild(r);
    // a kártya tetejétől a látható gombsor (rádió: adógombok, magnó: billentyűk) tetejéig fér el – a gombokat nem takarja
    const kr = kartya.getBoundingClientRect(), gs = [...this.shadowRoot.querySelectorAll(".gombsor")].find((x) => x.offsetParent);
    const alja = gs ? gs.getBoundingClientRect().top - kr.top - 6 : kr.height * 0.6, fent = 4;
    const w = Math.max(220, Math.min(kr.width * 0.96, 760, (alja - fent - 30) / 0.5625 + 20));
    ab.style.width = `${Math.round(w)}px`;
    r.style.top = `${fent}px`;
    tv.hass = this._hass;
    requestAnimationFrame(() => ab.classList.add("lat"));
    // az időjárás ugyanaz, mint a TV-kön (a cantabile-tv kártya `weather:` beállítása) – egyszer lekérjük
    if (this._tvIdojaras === undefined) {
      this._tvIdojaras = null;
      this._hass.callWS({ type: "lovelace/config", url_path: "cantabile-tv" }).then((c) => {
        const k = JSON.stringify(c).match(/"weather":\s*"(weather\.[\w]+)"/);
        if (k) { this._tvIdojaras = k[1]; if (this._tvAblakE === hsz.entity) this._tvAblakNyit(); }
      }, () => {});
    }
  }

  _tukorTvk(hsz) {
    const forras = this._tukorForras(hsz), st = this._hass?.states || {};
    const oszlop = this._matrixOszlop(hsz), helyi = (K.MATRIX?.hangszorok || []).find((h) => h.entity_id === oszlop)?.tv_kep || [];
    const nev = (e) => KN(this._kimenetek.find((h) => h.entity === e) || { nev: st[e]?.attributes?.friendly_name || e });
    const mind = Object.keys(st).filter((e) => /^media_player\.cantabile_tv_/.test(e) && st[e].attributes?.tv_mode !== "dlna" && st[e].state !== "unavailable");
    const sor = [...helyi.filter((t) => t.tukor).map((t) => t.tv), ...mind].filter((e, i, a) => e && a.indexOf(e) === i && st[e] && st[e].state !== "unavailable" && st[e].attributes?.tv_mode !== "dlna");
    return sor.map((e) => ({ tv: e, nev: nev(e), most: !!forras && (st[e].attributes?.mirror_of === forras || (hsz?.tagok || []).includes(st[e].attributes?.mirror_of)) }));
  }

  async _tvTukorKuld(hsz) {
    const forras = this._tukorForras(hsz), tvk = this._tukorTvk(hsz);
    if (!tvk.length) return this._uzen(T("Nincs olyan TV, amelyre a tükör kiküldhető (Cast-os Cantabile TV-lejátszó)."));
    const kuld = async (t) => {
      this._uzen(T("A tükör kiküldése a(z) {t} TV-re…", { t: t.nev }));
      try {
        await this._hass.callWS({ type: "cantabile/tv/mirror", tv: t.tv, source: forras });
        this._naplo("tükör kiküldve", "info", { tv: t.tv, forras });
        this._uzen(T("A(z) {t} TV hang nélkül a(z) {h} hangszórót mutatja.", { t: t.nev, h: KN(hsz) }));
      } catch (e) {
        this._naplo("tükör kiküldése nem sikerült", "warning", { tv: t.tv, forras, hiba: String(e?.message || e?.code || e) });
        const ok = { dlna: T("ez a TV (DLNA) nem tud tükrözni"), source: T("ezt a lejátszót nem lehet tükrözni") }[e?.message] || e?.message || e?.code || e;
        this._uzen(T("A tükör kiküldése nem sikerült: {h}", { h: ok }));
      }
      setTimeout(() => { if (this._tvAblakE) this._tvAblakNyit(); }, 1500);   // a TV állapota (mirror_of) addigra megjön
    };
    if (tvk.length === 1) return kuld(tvk[0]);
    this._uzen(T("Melyik TV-re küldjem a tükröt?"), tvk.map((t) => ({ szoveg: t.nev, fn: () => kuld(t) })));
  }

  async _tvTukorKi(t, hsz) {
    if (!t) return;
    try { await this._hass.callWS({ type: "cantabile/tv/mirror", tv: t.tv, stop: true }); } catch (_) { /* régebbi integráció */ }
    this._naplo("tükör vége", "info", { tv: t.tv });
    this._uzen(T("A(z) {t} TV-n a tükör véget ért.", { t: t.nev }));
    setTimeout(() => { if (this._tvAblakE) this._tvAblakNyit(); }, 1500);
  }

  // a zene megállt (vége az albumnak, leállították): 5 mp múlva az ablak magától bezárul
  _tvAblakFigyel() {
    if (!this._tvAblakE) return;
    const st = this._hass?.states[this._tvAblakE], szol = SZOL(st) || SZUNETEL(st);
    if (szol) { clearTimeout(this._tvAblakVege); this._tvAblakVege = null; }
    else if (!this._tvAblakVege) this._tvAblakVege = setTimeout(() => { this._tvAblakVege = null; const s2 = this._hass?.states[this._tvAblakE]; if (this._tvAblakE && !SZOL(s2) && !SZUNETEL(s2)) this._tvAblakZar(); }, 5000);
  }

  _tvAblakZar(azonnal = false, tkMarad = false) {
    if (!tkMarad) this._tvTeljesKi(true);
    this._tvAblakE = null; clearTimeout(this._tvAblakVege); this._tvAblakVege = null;
    const sr = this.shadowRoot;
    sr?.querySelectorAll(".tvg").forEach((b) => b.classList.remove("be"));
    const r = sr?.querySelector(".tvreteg"), a = r?.querySelector(".uzablak");
    if (!r) return;
    if (azonnal) return r.remove();
    a.classList.remove("lat"); a.classList.add("zar");
    setTimeout(() => r.remove(), 600);
  }

  // ---- a TV-ablak teljes képernyőn: a kép a dokumentum fölé kerül (egy fedőrétegbe), és ha a böngésző engedi, valódi teljes
  // képernyő lesz (notebookon mint az F11, tableten fekvő helyzetben); ahol nem engedi, a fedőréteg takarja el a felületet.
  // Koppintás, Esc vagy az ablak bezárása visszaléptet; amíg teljes képernyő, a képernyő nem alszik el.
  async _tvTeljesBe() {
    const tv = this.shadowRoot?.querySelector(".tvablak cantabile-tv");
    if (!tv || this._tvTk) return;
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:#000;cursor:pointer";
    o.title = T("Koppintásra vissza az ablakba");
    const t = this._tvTk = { o, api: false, zar: null };
    tv.setAttribute("tk", "");
    o.appendChild(tv);
    const hang = this._tkHangero(o);
    document.body.appendChild(o);
    o.addEventListener("click", (ev) => { ev.stopPropagation(); this._tvTeljesKi(); });
    const billentyu = (ev) => {
      if (ev.key === "Escape") this._tvTeljesKi();
      else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); hang.lep(ev.key === "ArrowUp" ? 0.02 : -0.02); }
    };
    const valt = () => { if (t.api && !(document.fullscreenElement || document.webkitFullscreenElement)) this._tvTeljesKi(); };
    document.addEventListener("keydown", billentyu);
    document.addEventListener("fullscreenchange", valt); document.addEventListener("webkitfullscreenchange", valt);
    t.le = () => { hang.le(); document.removeEventListener("keydown", billentyu); document.removeEventListener("fullscreenchange", valt); document.removeEventListener("webkitfullscreenchange", valt); };
    try {
      const f = o.requestFullscreen || o.webkitRequestFullscreen;
      if (f) { await f.call(o, { navigationUI: "hide" }); t.api = true; }
    } catch (e) { /* nem engedi (pl. beágyazott nézet): marad a fedőréteg */ }
    if (this._tvTk !== t) return;
    if (t.api && matchMedia("(pointer: coarse)").matches) screen.orientation?.lock?.("landscape").catch(() => {});
    try { if ("wakeLock" in navigator) t.zar = await navigator.wakeLock.request("screen"); } catch (e) { t.zar = null; }
    if (this._tvTk !== t) t.zar?.release().catch(() => {});
  }

  // teljes képernyőn a bal szélen előbújó, lineáris hangerő-csúszka (mint a videólejátszókban): a bal sávra koppintva vagy
  // egérrel odaérve megjelenik; függőleges húzás a bal sávban relatívan, a csúszkán közvetlenül állít; görgő / ↑↓ ±2%;
  // 2,5 mp tétlenség után elbújik. A bal sávra koppintás nem lép vissza az ablakba.
  _tkHangero(o) {
    const st = document.createElement("style");
    st.textContent = `
      .ctk-zona { position: absolute; left: 0; top: 0; bottom: 0; width: 18%; z-index: 2; touch-action: none; cursor: default; }
      .ctk-hang { position: absolute; left: 28px; top: 50%; z-index: 3; width: 62px; height: min(62vh, 440px); padding: 16px 0 14px; box-sizing: border-box;
        display: flex; flex-direction: column; align-items: center; gap: 12px; border-radius: 14px; background: rgba(10,10,12,.72);
        box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 10px 30px rgba(0,0,0,.5); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
        opacity: 0; transform: translate(-16px, -50%); transition: opacity .25s ease, transform .3s ease; pointer-events: none; touch-action: none; cursor: default;
        font: 600 12px/1 "Cantabile Sans", Arial, sans-serif; letter-spacing: .14em; color: #f3ead8; }
      .ctk-hang.lat { opacity: 1; transform: translate(0, -50%); pointer-events: auto; }
      .ctk-hang b { font: 700 20px/1 "Cantabile Sans", Arial, sans-serif; letter-spacing: 0; color: #ffc65a; font-variant-numeric: tabular-nums; }
      .ctk-hang small { font-size: 9px; color: rgba(243,234,216,.6); }
      .ctk-sav { position: relative; flex: 1; width: 8px; border-radius: 4px; background: rgba(255,255,255,.14); cursor: ns-resize; }
      .ctk-sav::before { content: ""; position: absolute; left: -22px; right: -22px; top: -8px; bottom: -8px; }
      .ctk-tel { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 4px; background: linear-gradient(to top, #e8962f, #ffc65a); }
      .ctk-gomb { position: absolute; left: 50%; width: 22px; height: 22px; margin: 0 0 -11px -11px; border-radius: 50%; background: #f3ead8;
        box-shadow: 0 2px 8px rgba(0,0,0,.6); }`;
    const z = document.createElement("div"); z.className = "ctk-zona";
    const p = document.createElement("div"); p.className = "ctk-hang";
    p.innerHTML = `<b>0</b><div class="ctk-sav"><div class="ctk-tel"></div><div class="ctk-gomb"></div></div><small>VOLUME</small>`;
    o.append(st, z, p);
    const sav = p.querySelector(".ctk-sav"), tel = p.querySelector(".ctk-tel"), gomb = p.querySelector(".ctk-gomb"), szam = p.querySelector("b");
    let rejt = null, huz = null;
    const rajz = (v) => { const x = Math.round((v ?? 0) * 100); tel.style.height = `${x}%`; gomb.style.bottom = `${x}%`; szam.textContent = x; };
    const mutat = () => { p.classList.add("lat"); clearTimeout(rejt); rejt = setTimeout(() => { if (!huz) p.classList.remove("lat"); }, 2500); };
    const allit = (v) => { v = Math.max(0, Math.min(1, v)); this._hangeroKuld(v); rajz(v); mutat(); };
    const lep = (d) => allit((this._hangero ?? 0) + d);
    const savbol = (y) => { const r = sav.getBoundingClientRect(); return 1 - (y - r.top) / r.height; };
    const le = (ev) => {
      ev.stopPropagation();
      huz = { id: ev.pointerId, y: ev.clientY, v: this._hangero ?? 0, savon: sav.contains(ev.target) || ev.target === sav, mozdult: false };
      ev.currentTarget.setPointerCapture?.(ev.pointerId);
      mutat(); rajz(this._hangero);
      if (huz.savon) allit(savbol(ev.clientY));
    };
    const mozog = (ev) => {
      if (!huz || ev.pointerId !== huz.id) return;
      ev.stopPropagation();
      if (!huz.mozdult && Math.abs(ev.clientY - huz.y) < 4) return;
      huz.mozdult = true;
      if (huz.savon) allit(savbol(ev.clientY));
      else allit(huz.v + (huz.y - ev.clientY) / (sav.getBoundingClientRect().height || 300));    // a bal sávban: relatív húzás
    };
    const fel = (ev) => { if (huz && ev.pointerId === huz.id) { huz = null; mutat(); } };
    for (const el of [z, p]) {
      el.addEventListener("pointerdown", le); el.addEventListener("pointermove", mozog);
      el.addEventListener("pointerup", fel); el.addEventListener("pointercancel", fel);
      el.addEventListener("click", (ev) => ev.stopPropagation());           // a bal sáv / csúszka nem léptet vissza az ablakba
    }
    // egérrel a bal szélre érve előbújik; görgővel bárhol állítható
    const eger = (ev) => { if (ev.pointerType === "mouse" && !huz && ev.clientX < innerWidth * 0.18) { rajz(this._hangero); mutat(); } };
    o.addEventListener("pointermove", eger);
    o.addEventListener("wheel", (ev) => { ev.preventDefault(); lep((ev.deltaY || -ev.deltaX) < 0 ? 0.02 : -0.02); }, { passive: false });
    // a hangszóró saját hangerő-változása (pl. másik készülékről) is látszik
    const fris = setInterval(() => { if (!huz && p.classList.contains("lat")) rajz(this._hangero); }, 1000);
    rajz(this._hangero);
    return { lep, le: () => { clearInterval(fris); clearTimeout(rejt); } };
  }

  _tvTeljesKi(ablakIs = false) {
    const t = this._tvTk;
    if (!t) return;
    this._tvTk = null;
    t.le?.();
    if (t.api && (document.fullscreenElement || document.webkitFullscreenElement)) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    try { screen.orientation?.unlock?.(); } catch (e) { /* nincs zárva */ }
    t.zar?.release().catch(() => {});
    const tv = t.o.querySelector("cantabile-tv"), hely = !ablakIs && this.shadowRoot?.querySelector(".tvablak .tvhely");
    if (tv && hely) { tv.removeAttribute("tk"); hely.appendChild(tv); } else tv?.remove();
    t.o.remove();
  }

},
CantabileTv: class {
  // visual: cover (borító, alapértelmezés) | vinyl (forgó bakelit körspektrummal) | bars | wave | both;
  // lyrics: futó dalszöveg (borítónál és bakelitnél alapból be);
  // elonezet: <hangszóró> – a kártya TV-ablaka: nem TV-ként jelentkezik be, hanem ennek a hangszórónak az adatait mutatja
  // (a kinézetet és a dalszöveget a Cantabile két entitása adja, ha megvannak – a kártya beállítása csak tartalék)
  setConfig(c) { this._c0 = { visual: "cover", ...(c || {}) }; this._c = { ...this._c0 }; }
  get _dszBe() { return this._c.lyrics === true || (this._c.lyrics !== false && ["vinyl", "cover"].includes(this._c.visual)); }

  set hass(h) {
    this._h = h;
    if (!this._c.elonezet) this._kinKovet(h);
    if (this._kesz) return;
    this._kesz = true;
    // hibakeresés a Cast-vevőn (oda nem látunk be): a hibák és az állapot `cantabile_tv_diag` eseményként jönnek vissza
    if (!this._c.elonezet) {
      window.addEventListener("error", (e) => this._diag({ hiba: `${e.message} @${e.lineno}:${e.colno}` }));
      window.addEventListener("unhandledrejection", (e) => this._diag({ hiba: `promise: ${e.reason}` }));
    }
    BETU(this._abs("/api/cantabile/font/"));
    this._epit();
    this._feliratkozik();
  }


  // TV-kinézet: a „TV-kinézet” select és a „Futó dalszöveg” switch állapota (élőben); ha nincsenek, a kártya beállítása
  _kinKovet(h) {
    const st = h?.states || {};
    if ((!this._kinId || !(this._kinId.v in st || this._kinId.d in st)) && Date.now() - (this._kinKeresve || 0) > 30000) {
      this._kinKeresve = Date.now();
      this._kinId = TV_KIN_ID(st);
    }
    const id = this._kinId || {}, v = st[id.v]?.state, d = st[id.d]?.state;
    const visual = TV_KINEZETEK.includes(v) ? v : this._c0.visual;
    const lyrics = d === "on" ? true : d === "off" ? false : this._c0.lyrics;
    if (visual === this._c.visual && lyrics === this._c.lyrics) return;
    const regiDsz = this._dszBe;
    this._c = { ...this._c, visual, lyrics };
    if (this._v) this._kinAlkalmaz(regiDsz);
  }

  _kinAlkalmaz(regiDsz) {
    this._v.classList.toggle("bak", this._c.visual === "vinyl");
    this._v.classList.toggle("bmod", this._c.visual === "cover");
    for (const c of [this._cv, this._bk]) c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    if (this._dszBe === regiDsz) return;
    if (!this._dszBe) {
      clearTimeout(this._dszUjra);
      this._dsz = null;
      this.shadowRoot?.querySelector(".dsz")?.classList.remove("van", "uz");
      this.shadowRoot?.querySelector(".csipek .kar")?.remove();
    } else if (this._dszUtolso) {
      this._dszKulcs = null;
      this._dszKer(...this._dszUtolso);
    }
  }

  // a Cast-vevő a kártyát kétszer is létrehozhatja: csak a lejátszóhoz kapcsolódott példány látszik (felül), a többi
  // elrejti magát és nem kapcsolódik újra; a lekerült példány elengedi a kapcsolatot
  _tvBe() {
    clearTimeout(this._levesz);
    if (this._le && this._cv) { this._indit(); this._feliratkozik(); }   // visszakerült (pl. visszanavigáltak a nézetre)
  }
  _tvKi() {
    this._levesz = setTimeout(() => this._elenged(), 3000);
  }

  // óra, haladásjelző, rajzolás – a lekerült példányban leállnak (_elenged), visszakerüléskor újraindulnak
  _indit() {
    this._le = false;
    this._orak = [setInterval(this._ora, 10000), setInterval(() => this._halad(), 500), setInterval(() => this._hatterLep(), 30000)];
    this._rajzol();
  }

  // a lekerült példány elengedi a lejátszót; a hang (közös, az oldalhoz tartozik) szól tovább, az új példány átveszi
  _elenged() {
    if (this.isConnected) return;
    this._le = true;
    (this._orak || []).forEach(clearInterval); this._orak = null;
    clearInterval(this._jelIdo); this._jelIdo = null;
    clearTimeout(this._ujraIdo);
    if (this._leir) { this._leir(); this._leir = null; }
    if (window._cantabileTv === this) window._cantabileTv = null;
  }

  get _teljes() { return location.hostname === "cast.home-assistant.io" || this._c.fullscreen === true; }

  _diag(adat) {
    if (this._c.elonezet) return;                   // a kártya TV-ablaka nem TV: nincs diagnosztika
    try {
      const v = this._v;
      this._h.callWS({ type: "fire_event", event_type: "cantabile_tv_diag", event_data: { ...adat, ures: v ? v.classList.contains("ures2") : null,
        valt: this.shadowRoot?.querySelector(".tart")?.classList.contains("valt"), w: innerWidth, h: innerHeight, tr: v ? v.style.transform : "", ua: navigator.userAgent.slice(-40) } }).catch(() => {});
    } catch (e) { /* hibakeresés közben ne legyen újabb hiba */ }
  }

  _abs(p) { return !p ? "" : /^https?:/i.test(p) ? p : this._h.hassUrl ? this._h.hassUrl(p) : p; }

  _epit() {
    const sr = this.shadowRoot || this.attachShadow({ mode: "open" });
    sr.innerHTML = `<style>
      :host { display: block; position: relative; width: 100%; padding-top: 56.25%; overflow: hidden; background: #050506; }
      :host([teljes]) { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; padding: 0; z-index: 9; }
      :host([tk]) { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; }
      .v { position: absolute; left: 0; top: 0; width: 1280px; height: 720px; transform-origin: 0 0; overflow: hidden; color: #f3ead8;
        font-family: "Exo 2", "Cantabile Sans", Arial, sans-serif; background: #070708; }
      .hat { position: absolute; left: -4%; top: -4%; width: 108%; height: 108%; background: center / cover no-repeat; opacity: 0; transition: opacity 2.5s ease;
        animation: kb 38s ease-in-out infinite alternate; will-change: transform; }
      .hat.lat { opacity: 1; }
      @keyframes kb { from { transform: scale(1) translate(0, 0); } to { transform: scale(1.12) translate(-2.5%, -1.5%); } }
      .alt { position: absolute; left: 0; top: 0; width: 100%; height: 100%; opacity: 0; transition: opacity 1.6s ease;
        background: radial-gradient(60% 80% at 78% 40%, rgba(214,140,40,.28), transparent 70%), radial-gradient(50% 60% at 15% 90%, rgba(120,60,150,.22), transparent 70%), linear-gradient(160deg, #141217, #07070a); }
      .alt.lat { opacity: 1; }
      .alt .lem { position: absolute; right: -120px; top: 40px; width: 640px; height: 640px; opacity: .55; animation: forog 18s linear infinite; }
      @keyframes forog { to { transform: rotate(360deg); } }
      .sot { position: absolute; left: 0; top: 0; width: 100%; height: 100%;
        background: linear-gradient(90deg, rgba(6,6,8,.94) 0%, rgba(6,6,8,.8) 42%, rgba(6,6,8,.35) 100%), linear-gradient(0deg, rgba(4,4,5,.96) 0%, rgba(4,4,5,.55) 34%, transparent 60%); }
      .fej { position: absolute; left: 64px; right: 64px; top: 30px; display: flex; align-items: baseline; justify-content: space-between; }
      .marka { font: 400 46px/1 "Great Vibes", "Brush Script MT", cursive; color: #f3ead8; text-shadow: 0 2px 10px rgba(0,0,0,.6); }
      .ora { font: 400 24px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .08em; color: #f3ead8; text-align: right; }
      .ora small { display: block; margin-top: 8px; font-size: 11px; letter-spacing: .3em; color: rgba(243,234,216,.6); }
      .osor { display: flex; align-items: center; justify-content: flex-end; gap: 18px; }
      .ido { display: inline-flex; align-items: center; gap: 8px; color: #f3ead8; }
      .ido[hidden] { display: none; }
      .ido .iko { width: 38px; height: 38px; margin-top: -8px; filter: drop-shadow(0 2px 6px rgba(0,0,0,.5)); }
      .ido .iko svg { width: 100%; height: 100%; display: block; }
      .ido .fok { font: 400 24px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .04em; }
      .ido .fok i { font: 400 22px/1 "Cantabile Sans", Arial, sans-serif; font-style: normal; vertical-align: 6px; margin-left: 1px; }
      .tart { position: absolute; left: 64px; right: 64px; top: 128px; height: 340px; display: flex; gap: 52px; align-items: center; transition: opacity .6s ease; }
      .tart.valt { opacity: 0; }
      .bor { flex: none; width: 330px; height: 330px; border-radius: 6px; background: #111 center / cover no-repeat; position: relative;
        box-shadow: 0 24px 50px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.08); }
      .bor .lem { position: absolute; left: 6%; top: 6%; width: 88%; height: 88%; display: none; }
      .bor.ures { background: radial-gradient(circle at 30% 25%, #2a2620, #0e0d0c); } .bor.ures .lem { display: block; animation: forog 9s linear infinite; }
      .adat { min-width: 0; flex: 1; }
      .cimke { font: 400 12px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .38em; color: #ffb547; text-shadow: 0 0 10px rgba(255,170,50,.45); display: flex; align-items: center; gap: 12px; }
      .cimke i { width: 9px; height: 9px; border-radius: 50%; background: #ffb020; box-shadow: 0 0 8px #ffb020; animation: pis 1.6s ease-in-out infinite; }
      @keyframes pis { 50% { opacity: .3; } }
      .cim { margin-top: 18px; font-weight: 600; font-size: 54px; line-height: 1.08; color: #fff; text-shadow: 0 3px 18px rgba(0,0,0,.6);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .elo { margin-top: 14px; font-weight: 500; font-size: 30px; color: #f1e3c6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .alb { margin-top: 8px; font-size: 21px; color: #b9ad98; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .csipek { margin-top: 22px; display: flex; flex-wrap: wrap; gap: 10px; }
      .csipek span { font: 400 11px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .14em; padding: 7px 10px 6px; border-radius: 3px; color: #ffd08a;
        border: 1px solid rgba(255,176,32,.45); background: rgba(20,16,10,.45); }
      /* időzített (karaoke-szerűen kiemelt) dalszöveg: mikrofonos jelzés */
      .csipek span.kar { display: inline-flex; align-items: center; gap: 6px; color: #1a1206; background: linear-gradient(180deg, #ffd27a, #f0a530); border-color: #ffc45a; }
      .csipek span.kar svg { width: 12px; height: 12px; fill: currentColor; }
      canvas { position: absolute; left: 64px; bottom: 70px; width: 1152px; height: 170px; }
      .hal { position: absolute; left: 64px; right: 64px; bottom: 30px; display: flex; align-items: center; gap: 18px; font: 400 14px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .06em; color: #e7dcc6; }
      .sav { flex: 1; height: 4px; border-radius: 2px; background: rgba(255,255,255,.14); position: relative; }
      .tel { position: absolute; left: 0; top: 0; height: 100%; width: 0; border-radius: 2px; background: linear-gradient(90deg, #b8741c, #ffb020); box-shadow: 0 0 10px rgba(255,170,40,.7); }
      .gomb { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: #ffe2a8; box-shadow: 0 0 10px #ffb020; left: 0; }
      .elo2 .sav { display: none; } .elo2 .vege { display: none; }
      .eloj { display: none; color: #ff6a4d; letter-spacing: .3em; } .elo2 .eloj { display: inline; animation: pis 2s ease-in-out infinite; }
      .szun .cimke i { animation: none; opacity: .35; }
      .ures2 .tart, .ures2 .hal, .ures2 canvas, .ures2 .dsz { opacity: 0; }
      /* bakelit mód: balra a forgó lemez körspektrummal, jobbra fent az adatok, alatta a futó dalszöveg */
      canvas.bk { display: none; left: 18px; top: 82px; bottom: auto; width: 560px; height: 560px; }
      .bak canvas.bk { display: block; } .bak canvas.eq { display: none; }
      /* csak borító: nagy borító balra, spektrum nélkül; jobbra az adatok és a dalszöveg */
      .bmod canvas.eq { display: none; }
      .bmod .tart { left: 64px; top: 104px; height: 320px; gap: 48px; align-items: center; }
      .bmod .bor { width: 320px; height: 320px; border-radius: 8px; box-shadow: 0 26px 60px rgba(0,0,0,.7), 0 0 0 1px rgba(255,255,255,.1); }
      .bmod .dsz { left: 64px; right: 64px; top: 448px; height: 204px; text-align: center; align-items: center; }
      .bmod .dsz p { max-width: 100%; }
      .bmod .dsz p.d1 { font-size: 34px; }
      .bak .bor { display: none; }
      .bak .tart { left: 612px; top: 112px; height: 330px; }
      .dsz { position: absolute; left: 612px; right: 64px; top: 452px; height: 196px; display: none; flex-direction: column; justify-content: center; gap: 12px;
        transition: opacity .6s ease; pointer-events: none; }
      .dsz.van { display: flex; }
      .dsz p { margin: 0; font: 500 23px/1.28 "Exo 2", "Cantabile Sans", Arial, sans-serif; color: rgba(243,234,216,.36); white-space: nowrap; overflow: hidden;
        text-overflow: ellipsis; transition: color .4s ease, opacity .4s ease; }
      .dsz p.d1 { font-size: 33px; font-weight: 600; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
        color: transparent; background: linear-gradient(90deg, #ffc65a var(--k, 0%), rgba(255,250,240,.94) var(--k, 0%)); -webkit-background-clip: text; background-clip: text; }
      .dsz.lep p { animation: dszlep .45s ease; }
      @keyframes dszlep { from { transform: translateY(26px); opacity: .2; } to { transform: none; opacity: 1; } }
      .dsz .d2 { color: rgba(243,234,216,.5); }
      /* nincs dalszöveg: az ok vízszintesen, végtelenítve fut */
      .dsz .dszuz { display: none; overflow: hidden; white-space: nowrap; font: 400 15px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .14em;
        color: rgba(255,200,120,.75); }
      .dsz.uz p { display: none; } .dsz.uz .dszuz { display: block; }
      .dsz .dszuz span { display: inline-block; padding-left: 100%; animation: dszfut 22s linear infinite; }
      @keyframes dszfut { from { transform: translateX(0); } to { transform: translateX(-100%); } }
      /* csökkentett mozgás: a háttérkép nem úszik, a lemez nem forog, a feliratok nem futnak, a jelzők nem villognak */
      @media (prefers-reduced-motion: reduce) {
        .hat, .alt .lem, .bor.ures .lem, .cimke i, .elo2 .eloj, .dsz.lep p { animation: none; }
        .dsz .dszuz { text-overflow: ellipsis; } .dsz .dszuz span { animation: none; padding-left: 0; display: inline; }
      }
      .var { position: absolute; left: 0; right: 0; top: 250px; text-align: center; opacity: 0; transition: opacity .8s; pointer-events: none; }
      .ures2 .var { opacity: 1; }
      .var b { display: block; font: 400 110px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .04em; color: #f3ead8; }
      .var small { display: block; margin-top: 26px; font: 400 13px/1 Michroma, "Cantabile Sans", Arial, sans-serif; letter-spacing: .5em; color: rgba(243,234,216,.55); }
    </style>
    <div class="v ures2">
      <div class="alt lat"><div class="lem">${TV_SVG_LEMEZ}</div></div><div class="hat"></div><div class="hat"></div><div class="sot"></div>
      <div class="fej"><div class="marka">Cantabile</div><div class="ora"><div class="osor"><span class="ido" hidden><span class="iko"></span><span class="fok"></span></span><span class="o"></span></div><small class="d"></small></div></div>
      <div class="var"><b class="o2"></b><small>CANTABILE · READY</small></div>
      <div class="tart"><div class="bor ures"><div class="lem">${TV_SVG_LEMEZ}</div></div>
        <div class="adat"><div class="cimke"><i></i><span class="ck">NOW PLAYING</span></div><div class="cim"></div><div class="elo"></div><div class="alb"></div><div class="csipek"></div></div></div>
      <canvas class="eq"></canvas><canvas class="bk"></canvas>
      <div class="dsz"><p class="d0"></p><p class="d1"></p><p class="d2"></p><div class="dszuz"><span></span></div></div>
      <div class="hal"><span class="most">0:00</span><div class="sav"><div class="tel"></div><div class="gomb"></div></div><span class="vege">0:00</span><span class="eloj">● LIVE</span></div>
    </div>`;
    this.toggleAttribute("teljes", this._teljes);
    this._v = sr.querySelector(".v");
    this._cv = sr.querySelector("canvas.eq");
    this._bk = sr.querySelector("canvas.bk");
    this._v.classList.toggle("bak", this._c.visual === "vinyl");
    this._v.classList.toggle("bmod", this._c.visual === "cover");
    const meret = () => {
      const tk = this.hasAttribute("tk");          // a kártya TV-ablaka teljes képernyőn
      const w = this._teljes ? innerWidth : this.clientWidth, hh = this._teljes ? innerHeight : tk ? this.clientHeight : this.clientWidth * 0.5625;
      const s = Math.min(w / 1280, hh / 720) || 1;
      this._v.style.transform = `translate(${(w - 1280 * s) / 2}px, ${(hh - 720 * s) / 2}px) scale(${s})`;
      const dpr = Math.min(1.5, (window.devicePixelRatio || 1) * s);
      this._cv.width = Math.round(1152 * dpr); this._cv.height = Math.round(170 * dpr);
      const bdpr = Math.min(1.25, dpr);              // a bakelit nagyobb felület: a TV-boton kímélőbb felbontással
      this._bk.width = this._bk.height = Math.round(560 * bdpr); this._lemezTex = null;
    };
    meret();
    window.addEventListener("resize", meret);
    if (window.ResizeObserver) new ResizeObserver(meret).observe(this);
    const ora = () => {
      const d = new Date(), nyelv = this._h?.locale?.language || "en";
      const o = d.toLocaleTimeString(nyelv, { hour: "numeric", minute: "2-digit", ...ORA_OPC(this._h) });
      sr.querySelector(".o").textContent = o; sr.querySelector(".o2").textContent = o;
      sr.querySelector(".d").textContent = d.toLocaleDateString(nyelv, { weekday: "long", month: "long", day: "numeric" }).toUpperCase();
      // a pillanatnyi időjárás az óra előtt: `weather:` a kártyán, különben weather.home, különben az első időjárás-entitás
      const st = this._h?.states || {}, we = typeof this._c.weather === "string" ? this._c.weather
        : (this._idoEnt && st[this._idoEnt]) ? this._idoEnt : (this._idoEnt = st["weather.home"] ? "weather.home" : Object.keys(st).sort().find((k) => k.startsWith("weather.")));
      const w = we && st[we], t = w?.attributes?.temperature, fok = t == null || t === "" ? NaN : Number(t), ido = sr.querySelector(".ido");
      ido.hidden = !w || this._c.weather === false || !Number.isFinite(fok);
      if (!ido.hidden) {
        if (ido.dataset.a !== w.state) { ido.dataset.a = w.state; ido.querySelector(".iko").innerHTML = TV_IDO_SVG[w.state] || TV_IDO_SVG.cloudy; }
        ido.querySelector(".fok").innerHTML = `${Math.round(fok)}<i>°</i>`;
        ido.title = w.attributes.friendly_name || we;
      }
    };
    ora();
    this._ora = ora;
    this._indit();
  }

  // ---- képernyő ébren tartása ----
  // Az Android TV csak a (képes) videót tekinti „nézett” lejátszásnak: a TV-oldal hangja mellett kb. 15 perc múlva
  // képernyővédőre, majd alvásba vált (a bot leesik a hálózatról). Lejátszás közben a Screen Wake Lock-ot kéri; az
  // eredményt egyszer visszajelzi (cantabile_tv_diag „ebren”: ok / nincs / hiba). Az oldal elrejtésekor a böngésző
  // elengedi – újra láthatóvá váláskor, ha szól, megint kéri.
  async _ebren(kell) {
    if (this._c.elonezet) return;                   // a kártya TV-ablaka nem tart ébren képernyőt
    const w = window, jelez = (ertek) => { if (!w._cantabileEbrenJelzett) { w._cantabileEbrenJelzett = true; this._diag({ ebren: ertek }); } };
    if (!w._cantabileEbrenFigyel) {
      w._cantabileEbrenFigyel = true;
      document.addEventListener("visibilitychange", () => {
        const akt = w._cantabileTv;
        if (document.visibilityState === "visible" && akt && akt._allapot === "playing") akt._ebren(true);
      });
    }
    w._cantabileEbrenKell = kell;
    if (!kell) { const l = w._cantabileEbren; w._cantabileEbren = null; if (l) l.release().catch(() => {}); return; }
    if ((w._cantabileEbren && !w._cantabileEbren.released) || w._cantabileEbrenKer) return;   // már van, vagy épp kéri
    if (!("wakeLock" in navigator)) return jelez("nincs (a Cast-vevő nem ismeri a Wake Lock API-t)");
    try {
      w._cantabileEbrenKer = true;
      const l = await navigator.wakeLock.request("screen");
      if (!w._cantabileEbrenKell) l.release().catch(() => {});   // közben szünet lett: azonnal elengedi
      else w._cantabileEbren = l;
      jelez("ok");
    } catch (e) { jelez(`hiba: ${e && e.name}: ${e && e.message}`); }
    finally { w._cantabileEbrenKer = false; }
  }

  // ---- hang ----
  _hang() {
    if (this._a) return this._a;
    const a = new Audio();
    a.crossOrigin = "anonymous";
    a.preload = "auto";
    // az események mindig az épp aktív (látható) példányhoz mennek – a Cast-vevő a kártyát le is cserélheti
    ["playing", "pause", "ended", "error", "loadedmetadata", "seeked"].forEach((e) => a.addEventListener(e, () => {
      const ez = window._cantabileTv || this;
      if (ez._tukor) return;                         // tükör: a leállított hang eseményei ne engedjék el a képernyőt
      if (e === "playing") ez._ebren(true);
      else if (e === "pause" || e === "ended" || e === "error") ez._ebren(false);
      if (e === "ended") { ez._allapot = "idle"; ez._v.classList.add("ures2"); }
      if (e === "error") { ez._allapot = "idle"; ez._diag({ hiba: `audio error ${a.error?.code || ""} ${a.error?.message || ""}`, net: a.networkState, rs: a.readyState, src: String(a.src).slice(0, 90) }); }
      ez._jelent(e === "error" ? `audio ${a.error?.code || ""}` : null);
    }));
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this._ctx = new Ctx();
      const forras = this._ctx.createMediaElementSource(a);
      this._an = this._ctx.createAnalyser(); this._an.fftSize = 2048; this._an.smoothingTimeConstant = 0.78;
      forras.connect(this._an); this._an.connect(this._ctx.destination);
      this._frek = new Uint8Array(this._an.frequencyBinCount); this._ido = new Uint8Array(this._an.fftSize);
    } catch (e) { this._an = null; }
    return (this._a = a);
  }

  _feliratkozik() {
    clearTimeout(this._ujraIdo);
    if (this._leir) return;                          // már fel van iratkozva (ne legyen két előfizetés)
    if (this._c.elonezet) {
      // a kártya TV-ablaka: a kiválasztott hangszóró adatai, mint a TV-tükörben (TV-lejátszó nélkül)
      this._h.connection.subscribeMessage((m) => this._parancs(m), { type: "cantabile/tv/preview", entity_id: this._c.elonezet })
        .then((u) => { this._leir = u; }, () => { this._ujraIdo = setTimeout(() => this._feliratkozik(), 10000); });
      return;
    }
    this._msg = { type: "cantabile/tv/subscribe", features: TV_KEPES };
    if (this._c.tv || this._tv) this._msg.tv = this._c.tv || this._tv;    // a lecserélt példány utódja azonnal átveszi a lejátszót
    this._h.connection.subscribeMessage((m) => this._parancs(m), this._msg)
      .then((u) => {
        this._leir = u;
        const regi = window._cantabileTv;
        window._cantabileTv = this;
        this.style.display = ""; this.style.zIndex = "10";
        if (regi && regi !== this) regi.style.display = "none";
      })
      .catch(() => {
        const akt = window._cantabileTv;
        if (akt && akt !== this && akt.isConnected) { this.style.display = "none"; return; }
        if (akt && akt !== this) { clearTimeout(akt._levesz); akt._elenged(); this._ujraIdo = setTimeout(() => this._feliratkozik(), 800); return; }   // a régi, lekerült példány tartotta
        this._ujraIdo = setTimeout(() => this._feliratkozik(), 10000);               // még nincs hozzárendelhető lejátszó
      });
    if (!this._jelIdo) this._jelIdo = setInterval(() => { if (this._allapot === "playing" && window._cantabileTv === this) this._jelent(); }, 2000);
  }

  async _parancs(m) {
    const a = this._hang();
    if (m.cmd === "hello") {                         // újrakapcsolódáskor ugyanahhoz a lejátszóhoz
      this._tv = m.tv; this._msg.tv = m.tv;
      if (this._src && a.src && !a.ended && this._allapot !== "idle") {        // átvett, már szóló zene: azonnal mutatja
        this._mutat(this._meta || {});
        this._v.classList.toggle("szun", this._allapot === "paused");
        this._jelent(null, true);                    // a (pl. újraindult) szerver így tudja, mi szól
      }
      return;
    }
    // tükör: hang nélkül egy másik hangszórót mutat (a kártyán a TV-ről átváltottak) – adatok, képek, haladás, jelszint
    if (m.cmd === "mirror" || m.cmd === "mirror_state") {
      if (m.cmd === "mirror") {
        if (a.getAttribute("src")) { a.pause(); a.removeAttribute("src"); a.load(); }
        this._src = null; this._cueI = null;
        if (!this._tukor || this._tukor.cel !== m.target) this._tukorJel(m.target);
        this._tukor = { ...(this._tukor || {}), cel: m.target };
        if (m.meta) { this._meta = m.meta; this._mutat(m.meta); }
        this._ebren(true);                           // a tükör végéig (10 perc csend) ébren marad
      }
      if (!this._tukor) return;
      Object.assign(this._tukor, { poz: Number(m.position) || 0, at: m.at ? m.at * 1000 : Date.now(), hossz: Number(m.duration) || 0 });
      this._allapot = m.state === "playing" ? "playing" : m.state === "paused" ? "paused" : "idle";
      this._v.classList.toggle("szun", this._allapot === "paused");
      return;
    }
    if (m.cmd === "play" || m.cmd === "stop") this._tukorVege();
    if (m.cmd === "flow_add") {                     // saját folyam: a következő szám(ok) helye a folyamban
      if (this._flow && m.src === this._src) for (const x of m.items || []) if (!this._flow.some((y) => y.n === x.n)) this._flow.push(x);
      return;
    }
    if (m.cmd === "play") {
      this._src = m.src;
      this._meta = m.meta || {};
      this._flow = Array.isArray(m.flow) ? [...m.flow] : null;   // saját folyam: [{n, start, meta}] – a szám az időből derül ki
      this._flowI = this._flow ? this._flow[0]?.n ?? null : null;
      this._cueI = this._meta.cue ? -1 : null;      // az első jelzés már kiírja az „1 / N” sorszámot
      this._mutat(this._meta);
      // hangszóróváltás: rögtön onnan szól, ahol a régi tartott (médiatöredék – nincs tekerés, nem hallatszik az eleje)
      a.src = this._abs(m.src) + (m.start > 1 ? `#t=${Math.round(m.start)}` : "");
      this._allapot = "playing";
      try { if (this._ctx && this._ctx.state !== "running") await this._ctx.resume(); await a.play(); }
      catch (e) { this._allapot = "idle"; this._jelent(String(e)); this._diag({ hiba: `play: ${e}`, src: String(a.src).slice(0, 90) }); }
    } else if (m.cmd === "pause") { a.pause(); this._allapot = "paused"; }
    else if (m.cmd === "resume") { this._allapot = "playing"; try { await a.play(); } catch (e) { this._jelent(String(e)); } }
    else if (m.cmd === "seek") { try { a.currentTime = m.position; } catch (e) {} }
    else if (m.cmd === "stop") { a.pause(); a.removeAttribute("src"); a.load(); this._allapot = "idle"; this._v.classList.add("ures2"); this._flow = null; }
    this._v.classList.toggle("szun", this._allapot === "paused");
    this._jelent();
  }

  // a követett hangszóró jelszintje (cantabile/signal) az equalizerhez; ha nem elemezhető (pl. Deezer), utánzat
  _tukorJel(cel) {
    const u = this._tukorLeir; this._tukorLeir = null;
    if (u) Promise.resolve(u).then((f) => f && f()).catch(() => {});
    this._tukorSzint = 0; this._tukorNincs = false;
    if (!cel || !this._h) return;
    this._tukorLeir = this._h.connection.subscribeMessage((v) => {
      if (v.allapot === "nincs") { this._tukorNincs = true; return; }
      if (v.l == null) return;
      this._tukorNincs = false;
      this._tukorSzint = Math.max(0, Math.min(1, (Math.max(v.l, v.r) + 24) / 27));   // −24 … +3 VU → 0 … 1
    }, { type: "cantabile/signal", entity_id: cel }).catch(() => { this._tukorNincs = true; return null; });
  }

  _tukorVege() {
    if (!this._tukor) return;
    this._tukor = null; this._tukorJel(null);
    this._allapot = "idle"; this._v.classList.add("ures2");
    this._ebren(false);
  }

  _jelent(hiba, metaval) {
    if (!this._tv || this._tukor) return;           // tükörben a TV nem szól: a lejátszó állapota „idle” marad
    const a = this._a, hossz = a && isFinite(a.duration) ? a.duration : null;
    this._h.callWS({ type: "cantabile/tv/report", tv: this._tv, state: this._allapot || "idle", position: a ? a.currentTime : null,
      duration: hossz, src: this._src || null, ...(hiba ? { error: hiba } : {}), ...(this._cueI != null ? { track: this._cueI } : {}), ...(this._flow && this._flowI != null ? { flow: this._flowI } : {}),
      ...(metaval && this._meta ? { meta: this._meta } : {}) })
      .then((v) => {
        // a lejátszó nem tudja, mi szól (pl. az integráció újratöltődött): adatok újra, és újra bejelentkezés
        if (!v || !v.resend || metaval || this._ujraKer) return;
        this._ujraKer = true;
        this._jelent(null, true);
        if (this._leir) { const u = this._leir; this._leir = null; Promise.resolve(u()).catch(() => {}).then(() => this._feliratkozik()); }
        setTimeout(() => { this._ujraKer = false; }, 5000);
      }).catch(() => {});
  }

  // CUE-s album (egyetlen fájl): melyik szám szól az idő alapján – címet, előadót, sorszámot cserél, jelenti a szervernek
  _cueKovet() {
    if (this._flow) return this._flowKovet();
    const cue = this._meta?.cue, a = this._a;
    if (!cue || !a) return null;
    let i = 0;
    while (i + 1 < cue.length && a.currentTime >= cue[i + 1].start - 0.2) i++;
    if (i !== this._cueI) {
      this._cueI = i;
      this._mutat({ ...this._meta, title: cue[i].title, artist: cue[i].performer || this._meta.artist, track: `${cue[i].n} / ${cue.length}` });
      this._jelent();
    }
    const vege = i + 1 < cue.length ? cue[i + 1].start : (isFinite(a.duration) ? a.duration : 0);
    return { kezd: cue[i].start, hossz: vege - cue[i].start };
  }

  // saját folyam: a folyam ideje szerint szóló szám – számváltáskor új adatok (cím, borító, háttér), jelentés a szervernek
  _flowKovet() {
    const f = this._flow, a = this._a;
    if (!f || !f.length || !a) return null;
    let i = 0;
    while (i + 1 < f.length && a.currentTime >= f[i + 1].start - 0.2) i++;
    const sz = f[i];
    if (sz.n !== this._flowI) {
      this._flowI = sz.n;
      this._meta = sz.meta || {};
      this._mutat(this._meta);
      this._jelent();
    }
    const hossz = Number(sz.meta?.duration) || (i + 1 < f.length ? f[i + 1].start - sz.start : 0);
    return { kezd: sz.start, hossz };
  }

  // ---- megjelenítés ----
  _mutat(m) {
    const sr = this.shadowRoot, t = sr.querySelector(".tart");
    t.classList.add("valt");
    this._v.classList.remove("ures2");
    setTimeout(() => { try {
      const radio = m.kind === "stream";
      sr.querySelector(".ck").textContent = radio ? "ON AIR" : "NOW PLAYING";
      // rádió: cím + előadó, mint egy számnál; az állomás neve az előadó helyén csak akkor, ha nincs előadó, egyébként
      // az album sorában (2.10.0b4 – eddig az előadó helyén mindig az állomás állt)
      const allomasSor = radio && m.title && m.artist ? m.station : "";
      sr.querySelector(".cim").textContent = (radio ? m.title || m.station : m.title) || "";
      sr.querySelector(".elo").textContent = radio ? (m.title ? m.artist || m.station || "" : "") : m.artist || "";
      sr.querySelector(".alb").textContent = [allomasSor, m.album, m.year].filter(Boolean).join("  ·  ");
      const khz = m.rate ? `${(m.rate / 1000).toLocaleString("en", { maximumFractionDigits: 1 })} kHz${m.bits ? ` / ${m.bits} bit` : ""}` : "";
      const csip = [m.source ? `▶ ${m.source}` : "", m.codec, khz, m.kbps ? `${m.kbps} kbps` : "", m.track ? `TRACK ${m.track}` : "", m.genre ? String(m.genre).split(" / ")[0] : "", radio ? "INTERNET RADIO" : ""].filter(Boolean);
      sr.querySelector(".csipek").innerHTML = csip.map((x) => `<span>${ESC(String(x).toUpperCase())}</span>`).join("");
      const bor = sr.querySelector(".bor"), kep = m.cover || (radio ? m.image : "") || "";
      this._cimkeKep(kep);
      this._dszKer(m, radio);
      bor.classList.toggle("ures", !kep);
      bor.style.backgroundImage = kep ? `url("${this._abs(kep)}")` : "";
      // háttér: a szerver által gyűjtött képek (NAS-mappa, TheAudioDB), az előadó képe, végül a borító – 30 mp-enként váltva
      this._hatterLista = [...new Set([...(m.backgrounds || []), m.artist_image, m.cover].filter(Boolean))];
      this._hatterI = 0;
      if (this._hatterLista.length) this._hatterMutat(this._hatterLista[0]);
      else { sr.querySelectorAll(".hat").forEach((h) => h.classList.remove("lat")); sr.querySelector(".alt").classList.add("lat"); }
      sr.querySelector(".hal").classList.toggle("elo2", radio);
      t.classList.remove("valt");
    } catch (e) { this._diag({ hiba: `mutat: ${e && e.stack ? e.stack.slice(0, 300) : e}` }); } }, 450);
  }

  // a háttér következő képe a rejtett rétegbe töltődik, aztán áttűnéssel cserél (a hibás képet átugorja)
  _hatterMutat(url, probak = 0) {
    const sr = this.shadowRoot; if (!sr) return;
    const tok = this._hatterTok = {};                                // egy későn betöltődő régi kép ne írja felül az újat
    const [h1, h2] = sr.querySelectorAll(".hat"), uj = h1.classList.contains("lat") ? h2 : h1, regi = uj === h1 ? h2 : h1, alt = sr.querySelector(".alt");
    const kepb = new Image();
    kepb.onload = () => {
      if (this._hatterTok !== tok) return;
      // az új réteg a régi FÖLÖTT tűnik elő, a régi csak utána tűnik el (így nem sötétedik be közben)
      uj.style.backgroundImage = `url("${this._abs(url)}")`;
      if (regi.nextElementSibling !== uj) regi.after(uj);           // az új réteg kerül felülre (a sötétítő réteg alatt marad)
      uj.classList.add("lat"); alt.classList.remove("lat");
      clearTimeout(this._hatterLe); this._hatterLe = setTimeout(() => { if (this._hatterTok === tok) regi.classList.remove("lat"); }, 2600);
    };
    kepb.onerror = () => {
      if (this._hatterTok !== tok) return;
      this._hatterLista = (this._hatterLista || []).filter((x) => x !== url);
      if (this._hatterLista.length && probak < 3) this._hatterMutat(this._hatterLista[this._hatterI % this._hatterLista.length], probak + 1);
      else if (!this._hatterLista.length) { h1.classList.remove("lat"); h2.classList.remove("lat"); alt.classList.add("lat"); }   // egyik sem jó: a lemezes alapkép
    };
    kepb.src = this._abs(url);
  }

  _hatterLep() {
    const l = this._hatterLista || [];
    if (l.length < 2 || document.visibilityState === "hidden") return;
    this._hatterI = (this._hatterI + 1) % l.length;
    this._hatterMutat(l[this._hatterI]);
  }

  // ---- forgó bakelit körspektrummal ----
  // a borító a lemez címkéje (kör alakban); ha nincs, borostyán címke
  _cimkeKep(url) {
    if (!url) { this._cimke = null; return; }
    const src = this._abs(url);
    if (this._cimke?.src === src) return;
    const k = new Image();
    k.onload = () => { this._cimke = k; };
    k.onerror = () => { this._cimke = null; };
    k.src = src;
  }

  // a lemez barázdái egyszer, előre megrajzolva (a forgatás csak ezt a képet forgatja)
  _lemezTextura(R) {
    if (this._lemezTex?.R === R) return this._lemezTex.c;
    const c = document.createElement("canvas"); c.width = c.height = Math.ceil(2 * R);
    const g = c.getContext("2d"), m = R;
    const alap = g.createRadialGradient(m, m, R * 0.36, m, m, R);
    alap.addColorStop(0, "#141416"); alap.addColorStop(0.97, "#0c0c0e"); alap.addColorStop(1, "#030304");
    g.fillStyle = alap; g.beginPath(); g.arc(m, m, R, 0, Math.PI * 2); g.fill();
    for (let r = R * 0.39; r < R * 0.965; r += Math.max(1.2, R / 170)) {
      const sav = Math.sin(r * 0.37) * 0.5 + 0.5;          // a számok közti sima sávok halványabbak
      g.strokeStyle = `rgba(255,255,255,${(0.025 + 0.05 * Math.random() * sav).toFixed(3)})`; g.lineWidth = 0.6;
      g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2); g.stroke();
    }
    g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = 1.2; g.beginPath(); g.arc(m, m, R * 0.375, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "rgba(0,0,0,.9)"; g.lineWidth = 2; g.beginPath(); g.arc(m, m, R - 1, 0, Math.PI * 2); g.stroke();
    this._lemezTex = { R, c };
    return c;
  }

  _bakelit(simit) {
    const c = this._bk, g = c.getContext("2d"), W = c.width, s = W / 560, cx = W / 2, cy = W / 2, R = 196 * s;
    const most = performance.now() / 1000, dt = Math.min(0.1, most - (this._bakIdo || most)); this._bakIdo = most;
    // 33⅓ fordulat/perc; szünetnél a lemez másfél másodperc alatt megáll, indításkor felpörög
    const cel = this._allapot === "playing" ? (2 * Math.PI * 33.333) / 60 : 0;
    this._seb = (this._seb || 0) + (cel - (this._seb || 0)) * Math.min(1, dt * 2.2);
    this._szog = ((this._szog || 0) + this._seb * dt) % (2 * Math.PI);
    const N = simit.length, basszus = (simit[0] + simit[1] + simit[2] + simit[3] + simit[4]) / 5;
    g.clearRect(0, 0, W, W);
    // körspektrum a lemez körül: a mély hangok fent és lent középen, a magasak oldalt (tükrözve, szimmetrikus)
    const M = 128, belso = R + 8 * s, vast = ((2 * Math.PI * belso) / M) * 0.5;
    g.save(); g.translate(cx, cy);
    g.lineCap = "round"; g.lineWidth = vast; g.shadowColor = "rgba(255,160,40,.6)"; g.shadowBlur = 10 * s;
    for (let i = 0; i < M; i++) {
      const fel = i % (M / 2), j = fel < M / 4 ? fel : M / 2 - 1 - fel, v = simit[Math.min(N - 1, Math.floor((j / (M / 4)) * N * 0.85))];
      const hossz = 3 * s + v * 64 * s, sz = -Math.PI / 2 + (i / M) * 2 * Math.PI, cs = Math.cos(sz), sn = Math.sin(sz);
      const f = Math.min(1, v * 1.3);
      g.strokeStyle = `rgb(255,${Math.round(150 + 80 * f)},${Math.round(40 + 120 * f * f)})`;
      g.globalAlpha = 0.35 + 0.65 * Math.min(1, v * 1.6);
      g.beginPath(); g.moveTo(cs * belso, sn * belso); g.lineTo(cs * (belso + hossz), sn * (belso + hossz)); g.stroke();
    }
    g.restore(); g.globalAlpha = 1; g.shadowBlur = 0;
    // a lemez (a basszusra finoman lüktet), rajta a címke a borítóval
    const k = 1 + basszus * 0.022;
    g.save(); g.translate(cx, cy); g.scale(k, k);
    g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 30 * s; g.fillStyle = "#000"; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.rotate(this._szog);
    g.drawImage(this._lemezTextura(R), -R, -R, 2 * R, 2 * R);
    const L = R * 0.36;
    g.save(); g.beginPath(); g.arc(0, 0, L, 0, Math.PI * 2); g.clip();
    if (this._cimke) {
      const kw = this._cimke.naturalWidth || 1, kh = this._cimke.naturalHeight || 1, t = Math.max((2 * L) / kw, (2 * L) / kh);
      g.drawImage(this._cimke, (-kw * t) / 2, (-kh * t) / 2, kw * t, kh * t);
    } else {
      const cg = g.createRadialGradient(0, 0, 0, 0, 0, L); cg.addColorStop(0, "#e6a640"); cg.addColorStop(1, "#8d4f12");
      g.fillStyle = cg; g.fillRect(-L, -L, 2 * L, 2 * L);
      g.fillStyle = "rgba(255,240,210,.8)"; g.font = `${Math.round(17 * s)}px "Great Vibes", cursive`; g.textAlign = "center"; g.fillText("Cantabile", 0, -L * 0.35);
    }
    g.restore();
    g.fillStyle = "#1a1a1c"; g.beginPath(); g.arc(0, 0, 6 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#9a9a9e"; g.beginPath(); g.arc(0, 0, 2.6 * s, 0, Math.PI * 2); g.fill();
    g.restore();
    // a fény tükröződése a lemezen (nem forog vele: ettől látszik forgónak)
    g.save(); g.translate(cx, cy); g.beginPath(); g.arc(0, 0, R * k, 0, Math.PI * 2); g.arc(0, 0, L * k, 0, Math.PI * 2, true); g.clip();
    const fr = g.createLinearGradient(-R, -R, R, R);
    fr.addColorStop(0.3, "rgba(255,255,255,0)"); fr.addColorStop(0.46, "rgba(255,255,255,.07)"); fr.addColorStop(0.5, "rgba(255,255,255,.13)");
    fr.addColorStop(0.54, "rgba(255,255,255,.07)"); fr.addColorStop(0.7, "rgba(255,255,255,0)");
    g.fillStyle = fr; g.fillRect(-R, -R, 2 * R, 2 * R); g.restore();
    // hangkar: a szám haladásával a lemez széléről a címke felé
    const p = this._hossz ? Math.max(0, Math.min(1, (this._most || 0) / this._hossz)) : 0;
    const px = cx + R * 1.02, py = cy - R * 1.02, kar = R * 1.12;
    // a kar szöge: 0,95 = a lemez széle, 0,45 = a címke mellett; álló lemeznél a lemez mellett pihen (1,3)
    const fok = this._allapot === "playing" || p > 0 ? 0.95 - p * 0.5 : 1.3;
    this._karFok = this._karFok == null ? fok : this._karFok + (fok - this._karFok) * Math.min(1, dt * 3);
    const hx = px - Math.sin(this._karFok + 0.55) * kar, hy = py + Math.cos(this._karFok + 0.55) * kar;
    g.save(); g.lineCap = "round"; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 12 * s;
    g.strokeStyle = "#c9ccd1"; g.lineWidth = 7 * s; g.beginPath(); g.moveTo(px, py); g.lineTo(hx, hy); g.stroke();
    g.strokeStyle = "#7d8187"; g.lineWidth = 2 * s; g.beginPath(); g.moveTo(px, py); g.lineTo(hx, hy); g.stroke();
    g.fillStyle = "#2b2c30"; g.beginPath(); g.arc(px, py, 17 * s, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#c9ccd1"; g.beginPath(); g.arc(px, py, 8 * s, 0, Math.PI * 2); g.fill();
    g.translate(hx, hy); g.rotate(this._karFok + 0.55 + Math.PI / 2); g.fillStyle = "#e8e9ec"; g.fillRect(-6 * s, -11 * s, 26 * s, 22 * s);
    g.restore();
  }

  // ---- futó dalszöveg (LRCLIB, a cantabile/lyrics parancson át) ----
  // a szám adatai között: KARAOKE (időzített szöveg, a szóló sor kiemelve)
  _karJel() {
    const cs = this.shadowRoot.querySelector(".csipek");
    if (cs && this._dsz?.szinkron && !cs.querySelector(".kar")) cs.insertAdjacentHTML("beforeend", `<span class="kar"><svg viewBox="0 0 24 24"><path d="M12 2a3.5 3.5 0 0 0-3.5 3.5v6a3.5 3.5 0 0 0 7 0v-6A3.5 3.5 0 0 0 12 2zm-6.5 9.5a1 1 0 0 1 2 0 4.5 4.5 0 0 0 9 0 1 1 0 0 1 2 0 6.5 6.5 0 0 1-5.5 6.42V20h3a1 1 0 0 1 0 2H8a1 1 0 0 1 0-2h3v-2.08A6.5 6.5 0 0 1 5.5 11.5z"/></svg>KARAOKE</span>`);
  }

  async _dszKer(m, radio) {
    this._dszUtolso = [m, radio];
    const sr = this.shadowRoot, d = sr.querySelector(".dsz"), kulcs = `${m.artist}|${m.title}`;
    if (this._dszKulcs === kulcs) return this._karJel();       // ugyanaz a szám (az adatok újrarajzolva): a jelzés maradjon
    this._dszKulcs = kulcs; this._dsz = null; this._dszI = -2;
    clearTimeout(this._dszUjra);
    d.classList.remove("van", "uz");
    if (!this._dszBe || !this._h) return;
    // ha nincs dalszöveg, az ok vízszintesen fut a helyén; rádiónál csendben marad (reklám, műsor, hírek alatt ne fusson
    // „nem találtam” – 2.10.0b4: a rádió dalszövege is megjelenik, ha az adó előadót és címet sugároz)
    const uzen = (t) => { if (radio) return; d.querySelector(".dszuz span").textContent = `♪  ${t}  ♪`; d.classList.add("van", "uz"); };
    if (!m.artist || !m.title) return uzen(T("Ismeretlen előadó vagy cím – nem lehet dalszöveget keresni"));
    let v = null;
    try { v = await this._h.callWS({ type: "cantabile/lyrics", artist: String(m.artist), title: String(m.title), album: m.album || null, duration: m.duration || null, ...(m.lrc_id ? { media_id: m.lrc_id } : {}) }); }
    catch (e) {
      if (this._dszKulcs !== kulcs) return;
      uzen(T("A dalszöveg-szolgáltatások (LRCLIB, lyrics.ovh) most nem érhetők el – két perc múlva újra próbálom"));
      this._dszUjra = setTimeout(() => { if (this._dszKulcs === kulcs) { this._dszKulcs = null; this._dszKer(m, radio); } }, 120000);
      return;
    }
    if (this._dszKulcs !== kulcs) return;
    if (!v?.found) return uzen(T("Ehhez a számhoz nem találtam dalszöveget (LRCLIB, lyrics.ovh)"));
    if (v.instrumental) return uzen(T("Instrumentális szám – nincs dalszöveg"));
    if (v.synced?.length) {
      this._dsz = { szinkron: true, sorok: v.synced.filter((x) => x[1]) };
      this._karJel();
    }
    else if (v.plain) this._dsz = { szinkron: false, hossz: Number(v.duration) || 0, sorok: v.plain.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((x) => [0, x]) };
    if (this._dsz?.sorok.length) d.classList.add("van");
    else uzen(T("Ehhez a számhoz nem találtam dalszöveget (LRCLIB, lyrics.ovh)"));
  }

  _dszLep() {
    const z = this._dsz;
    if (!z || !z.sorok.length) return;
    const sr = this.shadowRoot, t = this._tukor, a = this._a;
    // a most-idő képkockánként (a _halad fél másodpercenként frissít – a karaoke-csík ennél simább legyen)
    let most = this._most || 0;
    if (this._allapot === "playing") most = t ? t.poz + (Date.now() - t.at) / 1000 : (a ? a.currentTime - (this._cueKovet()?.kezd || 0) : most);
    const l = z.sorok, n = l.length;
    let i, k = 0;
    if (z.szinkron) {
      i = -1; for (let j = 0; j < n; j++) { if (l[j][0] <= most + 0.15) i = j; else break; }
      if (i >= 0) { const kov = i + 1 < n ? l[i + 1][0] : l[i][0] + 5; k = Math.max(0, Math.min(1, (most - l[i][0]) / Math.max(0.5, kov - l[i][0]))); }
    } else {
      const h = this._hossz || z.hossz;            // rádiónál a hangszóró nem ad hosszt: a dalszöveg-szolgáltatóé számít
      i = h ? Math.min(n - 1, Math.floor((most / h) * n)) : 0;
    }
    if (i !== this._dszI) {
      this._dszI = i;
      const d = sr.querySelector(".dsz"), sor = (j) => (j >= 0 && j < n ? l[j][1] : "");
      d.querySelector(".d0").textContent = sor(i - 1); d.querySelector(".d1").textContent = i < 0 ? "♪" : sor(i); d.querySelector(".d2").textContent = sor(i + 1);
      d.classList.remove("lep"); void d.offsetWidth; d.classList.add("lep");
    }
    sr.querySelector(".dsz .d1").style.setProperty("--k", `${z.szinkron ? (k * 100).toFixed(1) : 0}%`);
  }

  _halad() {
    const a = this._a, sr = this.shadowRoot, t = this._tukor;
    if ((!a && !t) || !sr) return;
    const ido = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), p = Math.floor((s % 3600) / 60), mp = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(p).padStart(2, "0")}:${mp}` : `${p}:${mp}`; };
    const cue = t ? null : this._cueKovet();       // CUE-s albumnál a szám saját ideje
    let hossz, most;
    if (t) { hossz = t.hossz; most = t.poz + (this._allapot === "playing" ? (Date.now() - t.at) / 1000 : 0); if (hossz) most = Math.min(most, hossz); }
    else { hossz = cue ? cue.hossz : isFinite(a.duration) && a.duration > 0 ? a.duration : 0; most = a.currentTime - (cue ? cue.kezd : 0); }
    this._most = most; this._hossz = hossz;
    sr.querySelector(".most").textContent = ido(most);
    sr.querySelector(".vege").textContent = hossz ? ido(hossz) : "";
    const p = hossz ? Math.min(100, (most / hossz) * 100) : 0;
    sr.querySelector(".tel").style.width = `${p}%`; sr.querySelector(".gomb").style.left = `${p}%`;
  }

  // equalizer (logaritmikus sávok, eső csúcsjelzővel és tükörképpel) + hullámforma-vonal
  _rajzol() {
    const g = this._cv.getContext("2d"), N = 56, csucs = new Array(N).fill(0), simit = new Array(N).fill(0);
    let nyugszik = "";
    const gen = this._gen = (this._gen || 0) + 1;   // újraindításkor a régi ciklus magától leáll (ne fusson kettő)
    const kor = () => {
      if (this._le || gen !== this._gen) return;    // a lekerült példány rajzolása leáll (az új példány rajzol)
      requestAnimationFrame(kor);
      const W = this._cv.width, H = this._cv.height, alap = H * 0.72;
      if (this._tukor && this._allapot === "playing") {
        // tükör: nincs hang az oldalon – a követett hangszóró jelszintjéből (vagy utánzatból) rajzolt sávok
        nyugszik = "";
        g.clearRect(0, 0, W, H);
        const most = performance.now() / 1000, szint = this._tukorNincs || !this._tukorSzint ? 0.5 + 0.18 * Math.sin(most * 1.7) + 0.1 * Math.sin(most * 4.3) : this._tukorSzint;
        for (let i = 0; i < N; i++) {
          const alak = 1 - 0.5 * (i / N), mozg = 0.3 + 0.7 * Math.abs(Math.sin(most * (2.1 + (i % 7) * 0.53) + i * 1.37) * Math.sin(most * (0.9 + (i % 5) * 0.31) + i));
          const v = Math.min(1, 1.7 * szint * alak * mozg);
          simit[i] = v > simit[i] ? v : simit[i] * 0.86 + v * 0.14;
          csucs[i] = Math.max(csucs[i] - 0.012, simit[i]);
        }
      } else if (!this._an || this._allapot !== "playing") {
        for (let i = 0; i < N; i++) { simit[i] *= 0.9; csucs[i] *= 0.95; }
        // csendben, a sávok lecsengése (és a lemez megállása) után a kép nem változik: nem rajzol újra (kíméli a TV-botot)
        // (a méret és a címkekép is a kulcsban: átméretezéskor / új borítónál újra kell rajzolni)
        const bak = this._c.visual === "vinyl";
        const csend = csucs.every((v) => v < 0.002) && !(bak && (this._seb || 0) > 0.0005) ? `${W}x${H}|${bak ? this._bk.width + (this._cimke?.src || "") + Math.round((this._most || 0) / 5) : ""}` : "";
        if (csend && nyugszik === csend) return;
        nyugszik = csend;
        g.clearRect(0, 0, W, H);
      } else {
        nyugszik = "";
        g.clearRect(0, 0, W, H);
        this._an.getByteFrequencyData(this._frek);
        const n = this._frek.length, minB = 2, maxB = Math.floor(n * 0.72);
        for (let i = 0; i < N; i++) {
          const a0 = Math.floor(minB * Math.pow(maxB / minB, i / N)), a1 = Math.max(a0 + 1, Math.floor(minB * Math.pow(maxB / minB, (i + 1) / N)));
          let s = 0; for (let k = a0; k < a1; k++) s = Math.max(s, this._frek[k]);
          const v = Math.pow(s / 255, 1.6);
          simit[i] = v > simit[i] ? v : simit[i] * 0.88 + v * 0.12;
          csucs[i] = Math.max(csucs[i] - 0.012, simit[i]);
        }
      }
      const vis = this._c.visual, rw = W / N, bw = rw * 0.62;
      if (this._dszBe) this._dszLep();
      if (vis === "vinyl") { this._bakelit(simit); return; }
      if (vis === "cover") return;                    // csak borító: nincs spektrum
      if (vis !== "wave") {
        for (let i = 0; i < N; i++) {
          const x = i * rw + (rw - bw) / 2, h = Math.max(2, simit[i] * alap);
          const gr = g.createLinearGradient(0, alap - h, 0, alap);
          gr.addColorStop(0, "#ffe0a0"); gr.addColorStop(0.35, "#ffb020"); gr.addColorStop(1, "#9a4f12");
          g.fillStyle = gr; g.shadowColor = "rgba(255,160,40,.55)"; g.shadowBlur = 12 * (W / 1152);
          g.fillRect(x, alap - h, bw, h);
          g.shadowBlur = 0;
          g.fillStyle = "rgba(255,180,60,.16)"; g.fillRect(x, alap + 3, bw, h * 0.32);                  // tükörkép
          g.fillStyle = "#fff1cf"; g.fillRect(x, alap - csucs[i] * alap - 4, bw, 2.5 * (W / 1152));       // csúcsjelző
        }
      }
      if (vis !== "bars" && this._an && this._allapot === "playing" && !this._tukor) {
        this._an.getByteTimeDomainData(this._ido);
        g.beginPath();
        const lepes = Math.max(1, Math.floor(this._ido.length / 512));
        for (let k = 0, j = 0; k < this._ido.length; k += lepes, j++) {
          const x = (k / (this._ido.length - 1)) * W, y = alap * 0.55 + ((this._ido[k] - 128) / 128) * alap * 0.45;
          j ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.strokeStyle = vis === "wave" ? "#ffcf7a" : "rgba(255,240,210,.55)"; g.lineWidth = (vis === "wave" ? 3 : 1.6) * (W / 1152);
        g.shadowColor = "rgba(255,170,50,.8)"; g.shadowBlur = 10 * (W / 1152); g.stroke(); g.shadowBlur = 0;
      }
    };
    kor();
  }
},
};
};
