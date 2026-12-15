// Viselkedés-ellenőrzés (hiba esetén 1-es kilépési kód):
//  – előlap: az elolap/sotet jelzők, és hogy egy új sötét előlaphoz elég egy változókészlet (:host([elolap="…"]) { --el-… });
//  – csökkentett mozgás: az orsók, a futó feliratok, a TV háttere állnak, a skálamutató és a kazetta nem csúszik;
//    mozgás-csökkentés nélkül mindez mozog.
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
  await b.close(); s.close();
  if (hibak.length) { console.log(`\n${hibak.length} hiba: ${hibak.join(', ')}`); process.exit(1); }
  console.log('\nminden rendben');
})();
