const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const dir = process.argv[2];
  const svg = fs.readFileSync(dir + '/public/icon.svg', 'utf8');
  const b = await chromium.launch();
  for (const s of [192, 512]) {
    const p = await b.newPage({ viewport: { width: s, height: s } });
    await p.setContent(`<html><body style="margin:0">${svg.replace('<svg', `<svg width="${s}" height="${s}"`)}</body></html>`);
    await p.screenshot({ path: `${dir}/public/icon-${s}.png`, omitBackground: true });
  }
  await b.close();
})();
