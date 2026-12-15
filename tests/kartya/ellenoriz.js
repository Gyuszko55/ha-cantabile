// Viselkedés-ellenőrzés (hiba esetén 1-es kilépési kód):
//  – előlap: az elolap/sotet jelzők, és hogy egy új sötét előlaphoz elég egy változókészlet (:host([elolap="…"]) { --el-… });
//  – csökkentett mozgás: az orsók, a futó feliratok, a TV háttere állnak, a skálamutató és a kazetta nem csúszik;
//    mozgás-csökkentés nélkül mindez mozog;
//  – lusta betöltés (2.9.4): induláskor csak a kártyafájl töltődik le, a polc (cantabile-polc.js) az első EJECT-re,
//    a TV (cantabile-tv.js) az első TV-oldalnál; a záró / frissítő hívások betöltés előtt sem hibáznak.
// node tests/kartya/ellenoriz.js [kártyafájl a tároló gyökeréből]
const { kiszolgalo, bongeszo } = require('./kozos');
(async () => {
  const kartya = process.argv[2] || 'custom_components/cantabile/www/cantabile-card.js';
  const { s, url } = await kiszolgalo(), b = await bongeszo(), hibak = [];
  const elvar = (nev, kapott, vart) => { const jo = kapott === vart; console.log(`${jo ? 'OK  ' : 'HIBA'} ${nev}: ${kapott}${jo ? '' : ` (várt: ${vart})`}`); if (!jo) hibak.push(nev); };
  for (const rm of ['no-preference', 'reduce']) {
    const keves = rm === 'reduce';
    const p = await b.newPage({ viewport: { width: 1140, height: 900 }, reducedMotion: rm });
    p.on('pageerror', (e) => hibak.push('lapon: ' + e.message.slice(0, 150)));
    await p.goto(`${url}?f=/${kartya}&finish=black`); await p.waitForFunction(() => window._kesz); await p.waitForTimeout(600);
    const r = await p.evaluate(async () => {
      const k = window._k, sr = k.shadowRoot, cs = (e, pr) => (e ? getComputedStyle(e)[pr] : 'NINCS');
      const o = { elolap: k.getAttribute('elolap'), sotet: k.hasAttribute('sotet'), mutato: cs(sr.querySelector('.mutato'), 'transitionProperty') };
      sr.querySelector('.valto').click(); await new Promise((r) => setTimeout(r, 400));
      const orso = sr.querySelector('.orso'); orso?.closest('svg')?.classList.add('fut');
      o.orso = cs(orso, 'animationName'); o.kaz = cs(sr.querySelector('.kaz'), 'transitionProperty');
      const st = document.createElement('style'); st.textContent = ':host([elolap="proba"]) { --el-felirat-halvany: rgb(255, 0, 0); }'; sr.appendChild(st);
      const bs = sr.querySelector('.bill small'); k.setAttribute('elolap', 'proba'); o.proba = cs(bs, 'color'); k.setAttribute('elolap', 'black'); o.black = cs(bs, 'color');
      const tv = document.createElement('cantabile-tv'); document.body.appendChild(tv);
      tv.setConfig({ elonezet: 'media_player.nappali', visual: 'cover' }); tv.hass = window._hass; await new Promise((r) => setTimeout(r, 500));
      o.tvHat = cs(tv.shadowRoot?.querySelector('.hat'), 'animationName'); o.tvCimke = cs(tv.shadowRoot?.querySelector('.cimke i'), 'animationName');
      return o;
    });
    console.log(`-- ${keves ? 'csökkentett mozgás' : 'normál mozgás'}`);
    elvar('elolap', r.elolap, 'black'); elvar('sotet', r.sotet, true);
    elvar('új előlap egy változóval', r.proba, 'rgb(255, 0, 0)'); elvar('fekete felirat', r.black, 'rgb(154, 158, 165)');
    elvar('orsó', r.orso, keves ? 'none' : 'forog'); elvar('skálamutató', r.mutato, keves ? 'opacity' : 'left');
    elvar('kazetta', r.kaz, keves ? 'opacity' : 'transform, opacity');
    elvar('TV háttér', r.tvHat, keves ? 'none' : 'kb'); elvar('TV jelző', r.tvCimke, keves ? 'none' : 'pis');
    await p.close();
  }
  {
    const p = await b.newPage({ viewport: { width: 1140, height: 900 } }), kert = [];
    p.on('pageerror', (e) => hibak.push('lapon: ' + e.message.slice(0, 150)));
    p.on('request', (q) => { const m = q.url().match(/cantabile-(polc|tv)\.js/); if (m) kert.push(m[1]); });
    await p.goto(`${url}?f=/${kartya}`); await p.waitForFunction(() => window._kesz); await p.waitForTimeout(600);
    console.log('-- lusta betöltés');
    elvar('induláskor betöltött modulok', kert.join(',') || 'nincs', 'nincs');
    const r = await p.evaluate(async () => {
      const k = window._k, sr = k.shadowRoot, var_ = (ms) => new Promise((r) => setTimeout(r, ms));
      k._polcZar(); k._netZar(); k._dalZar(); k._jelutZar(); k._tvAblakZar(); k._sorKiemel(); k._tvAblakFigyel();
      const o = { polcElotte: !!sr.getElementById('polc') && !sr.getElementById('polc').hidden };
      const v = k._polcNyit(); k._polcNyit();   // dupla kattintás betöltés közben: egy megnyitás
      await v; await var_(300);
      const pf = sr.getElementById('polc'); o.polc = !!pf && !pf.hidden && pf.querySelectorAll('[data-ful]').length > 0;
      o.polcModul = k._polcRajz === Object.getPrototypeOf(k)._polcRajz && !/csonk|RESZ/.test(String(k._polcRajz));
      return o;
    });
    elvar('polc betöltés előtt zárva', r.polcElotte, false);
    elvar('polc az első EJECT-re megnyílik', r.polc, true);
    elvar('polc-metódusok a helyükön', r.polcModul, true);
    elvar('betöltött modulok az EJECT után', kert.join(','), 'polc');
    await p.evaluate(async () => {
      const tv = document.createElement('cantabile-tv'); document.body.appendChild(tv);
      tv.setConfig({ elonezet: 'media_player.nappali', visual: 'cover' }); tv.hass = window._hass;
      await new Promise((r) => setTimeout(r, 600));
    });
    elvar('TV-oldal felépül a betöltés után', await p.evaluate(() => !!document.querySelector('cantabile-tv').shadowRoot?.querySelector('.hat')), true);
    elvar('betöltött modulok a TV után', kert.join(','), 'polc,tv');
    await p.close();
  }
  await b.close(); s.close();
  if (hibak.length) { console.log(`\n${hibak.length} hiba: ${hibak.join(', ')}`); process.exit(1); }
  console.log('\nminden rendben');
})();
