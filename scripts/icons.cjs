// Gera os ícones (web e Android) e o ecrã de abertura a partir de public/icon.svg, nos tamanhos que já existem.
// Uso: node scripts/icons.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), res = path.join(root, 'android/app/src/main/res');
const svg = fs.readFileSync(path.join(root, 'public/icon.svg'), 'utf8');
const size = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const shot = async (file, w, h, body) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<html><body style="margin:0;display:grid;place-items:center;height:100vh">${body}</body></html>`);
    await p.screenshot({ path: file, omitBackground: true });
  };
  const at = (n, s = svg) => s.replace('<svg', `<svg width="${n}" height="${n}"`);
  for (const n of [192, 512]) await shot(path.join(root, `public/icon-${n}.png`), n, n, at(n));
  for (const d of fs.readdirSync(res)) {
    for (const f of ['ic_launcher.png', 'ic_launcher_round.png', 'splash.png']) {
      const file = path.join(res, d, f);
      if (!fs.existsSync(file)) continue;
      const [w, h] = size(file);
      if (f === 'splash.png') await shot(file, w, h, `<style>body{background:#1c1e22}</style>${at(Math.round(Math.min(w, h) * 0.34))}`);
      else await shot(file, w, h, at(w, f.includes('round') ? svg.replace('rx="112"', 'rx="256"') : svg));
    }
  }
  await b.close();
})();
