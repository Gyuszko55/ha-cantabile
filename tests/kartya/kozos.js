// közös: Playwright és Chromium helye (környezeti változóval felülírható), kis statikus kiszolgáló a tároló gyökeréből
const path = require('path'), http = require('http'), fs = require('fs');
const PW = process.env.PLAYWRIGHT || ['playwright-core', 'playwright', '/opt/ha-tools/node_modules/playwright-core'].find((m) => { try { require.resolve(m); return true; } catch (_) { return false; } });
if (!PW) { console.error('Nincs playwright-core: npm i -g playwright-core, vagy PLAYWRIGHT=<útvonal>'); process.exit(2); }
const { chromium } = require(PW);
const GYOKER = path.resolve(__dirname, '../..');
const TIPUS = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
function kiszolgalo() {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const f = path.join(GYOKER, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!f.startsWith(GYOKER) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TIPUS[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
    }).listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}/tests/kartya/proba.html` }));
  });
}
const bongeszo = () => chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-gpu'] });
module.exports = { kiszolgalo, bongeszo, GYOKER };
