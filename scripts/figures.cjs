// Fotografa todos os bonecos em três momentos do movimento. Uso: node scripts/figures.cjs [url] [pasta]
const { chromium } = require('playwright');
(async () => {
  const url = process.argv[2] || 'https://localhost:4173/', out = process.argv[3] || 'screens';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1100, height: 900 }, ignoreHTTPSErrors: true });
  await p.addInitScript(() => localStorage.getItem('bombado.v1') || localStorage.setItem('bombado.v1', JSON.stringify({ v: 1, profile: { name: 'L', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [] }, settings: {}, history: [] })));
  await p.goto(url + '#/train/exercises');
  await p.waitForSelector('details.ex');
  await p.evaluate(() => {
    const cells = [...document.querySelectorAll('details.ex')].map((d) => {
      const svg = [...d.querySelectorAll('.figure')].find((s) => !s.classList.contains('tiny')).outerHTML;
      return `<div style="background:#151920;border-radius:8px;padding:4px"><small>${d.querySelector('span').firstChild.textContent}</small><div style="display:flex">${[0, 0.3, 0.57].map((t) => `<div data-t="${t}" style="flex:1">${svg}</div>`).join('')}</div></div>`;
    });
    document.body.innerHTML = `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:6px">${cells.join('')}</div>`;
    for (const c of document.querySelectorAll('[data-t]')) {
      const s = c.querySelector('svg');
      s.style.height = '86px';
      s.pauseAnimations();
      const a = s.querySelector('animate');
      s.setCurrentTime(Number(c.dataset.t) * (a ? parseFloat(a.getAttribute('dur')) : 1));
    }
  });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/figuras.png`, fullPage: true });
  await b.close();
})();
