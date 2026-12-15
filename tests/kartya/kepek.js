// Képek a kártyáról: 2 szélesség × 2 előlap × 8 állapot (rádió, magnó, ⚙, könyvtár, lenyíló előlap: hangszín, EQ, AUTO, PAIR).
// node tests/kartya/kepek.js <kártyafájl a tároló gyökeréből> <kimeneti mappa>
const fs = require('fs'), path = require('path');
const { kiszolgalo, bongeszo, GYOKER } = require('./kozos');
const ALLAPOTOK = ['radio', 'magno', 'beall', 'polc', 'fedel0', 'fedel1', 'fedel2', 'fedel3'];
(async () => {
  const [, , kartya = 'custom_components/cantabile/www/cantabile-card.js', ki = 'tests/kartya/ki/most'] = process.argv;
  const kiM = path.resolve(GYOKER, ki); fs.mkdirSync(kiM, { recursive: true });
  const { s, url } = await kiszolgalo(), b = await bongeszo(), hibak = [];
  for (const [w, wn] of [[1100, 'sz'], [420, 'k']]) for (const finish of ['silver', 'black']) for (const mod of ALLAPOTOK) {
    const p = await b.newPage({ viewport: { width: w + 40, height: 1400 } });
    p.on('pageerror', (e) => hibak.push(`${wn}_${finish}_${mod}: ${e.message.slice(0, 150)}`));
    // állandó idő és véletlen: két futás képe pixelre egyezzen
    await p.addInitScript(() => { Date.now = () => 1797300000000; Math.random = (() => { let x = 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; })(); });
    await p.goto(`${url}?f=/${kartya}&finish=${finish}&w=${w}`);
    await p.waitForFunction(() => window._kesz && window._k.shadowRoot?.querySelector('ha-card'));
    await p.waitForTimeout(1200);
    await p.evaluate(async (mod) => {
      const k = window._k, sr = k.shadowRoot, var_ = (ms) => new Promise((r) => setTimeout(r, ms));
      if (mod !== 'radio' && mod !== 'beall' && k._mod !== 'magno') { sr.querySelector('.valto')?.click(); await var_(400); }
      if (mod === 'beall') k._beallNyit?.();
      if (mod === 'polc') k._polcNyit?.();
      if (mod.startsWith('fedel')) {
        k._fedelNyit?.(); await var_(500);
        const ful = [...sr.querySelectorAll('.fful')], i = +mod.slice(5);
        if (i === 1 || i === 2) ful[1]?.click();
        if (i >= 2) { await var_(400); [...sr.querySelectorAll('#fedel button')].find((x) => x.textContent.trim().toUpperCase() === (i === 2 ? 'AUTO' : 'PAIR'))?.click(); }
      }
      await var_(900);
      (sr.activeElement || document.activeElement)?.blur?.();   // villogó kurzor nélkül
      const st = document.createElement('style');
      st.textContent = '*,*::before,*::after{animation-play-state:paused!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important}';
      sr.appendChild(st);
    }, mod);
    await p.waitForTimeout(400);
    await (await p.$('#h')).screenshot({ path: path.join(kiM, `${wn}_${finish}_${mod}.png`), animations: 'disabled' });
    await p.close();
  }
  await b.close(); s.close();
  console.log(`${fs.readdirSync(kiM).length} kép: ${kiM}`);
  if (hibak.length) { console.log('Hibák a lapon:\n' + [...new Set(hibak)].join('\n')); process.exit(1); }
})();
