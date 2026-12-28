// Contraste do texto, tamanho dos alvos de toque e nomes dos botões, em todos os ecrãs. Uso: node scripts/a11y.cjs [url]
const { chromium, devices } = require('playwright');
const fs = require('fs'), url = process.argv[2] || 'https://localhost:4173/';
const src = fs.readFileSync(__dirname + '/mock-native.cjs', 'utf8'), mark = 'await page.addInitScript(';
const init = eval('(' + src.slice(src.indexOf(mark) + mark.length, src.indexOf('  const url = process.argv[2];')).trim().replace(/\);\s*$/, '') + ')');
const routes = ['', 'train', 'train/exercises', 'train/ex/pushup', 'train/levels', 'train/plan', 'train/pause', 'food', 'body', 'body/tape', 'body/photos', 'progress', 'progress/history', 'progress/awards', 'search', 'settings/news', 'progress/recap/2026', 'reels', 'reels/block', 'reels/rules', 'sleep', 'sleep/alarm', 'sleep/bed', 'settings', 'settings/session', 'settings/reminders', 'settings/ai', 'settings/data', 'settings/help', 'workout/push', 'workout/legs', 'unlock/TikTok'];
const check = () => {
  document.querySelectorAll('details').forEach((d) => (d.open = true));
  document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* sem fim */ } }); // medir a meio de uma entrada dava falsos avisos
  const rgb = (s) => { const m = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; const v = s.startsWith('color(') ? m.slice(0, 3).map((x) => x * 255) : m.slice(0, 3); return [...v, m[3] ?? 1]; };
  const lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const bgOf = (e) => { const st = []; for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c[3] > 0) st.push(c); if (c[3] === 1) break; } return st.reverse().reduce((b, c) => over(c, b), [28, 30, 34, 1]); };
  const out = new Set(), name = (e) => (e.getAttribute('aria-label') || e.textContent.trim() || e.className?.baseVal || e.className || e.tagName).slice(0, 34);
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    if (!r.width || !r.height || s.visibility === 'hidden' || e.closest('[disabled],.ghost,svg')) continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      let op = 1; for (let x = e; x; x = x.parentElement) op *= Number(getComputedStyle(x).opacity);
      const bg = bgOf(e), fg = rgb(s.color); fg[3] *= op;
      const a = lum(over(fg, bg)), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(s.fontSize), big = px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700);
      if (k < (big ? 3 : 4.5)) out.add(`contraste ${k.toFixed(1)} "${name(e)}" .${e.className}`);
      if (px < 12) out.add(`letra ${px}px "${name(e)}"`);
    }
    if (e.matches('button, a[href], select, input:not([type=checkbox]):not([type=file]), summary, label.toggle, label.btn')) {
      if (r.height < 40 || r.width < 40) if (!(e.matches('a') && s.display === 'inline')) out.add(`toque ${Math.round(r.width)}x${Math.round(r.height)} "${name(e)}"`);
      if (e.matches('button, a') && !e.textContent.trim() && !e.getAttribute('aria-label')) out.add(`sem nome: ${e.outerHTML.slice(0, 60)}`);
      if (e.matches('select, input') && !e.getAttribute('aria-label') && !e.labels?.length) out.add(`campo sem nome: ${e.outerHTML.slice(0, 70)}`);
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) out.add(`passa da largura: ${document.documentElement.scrollWidth}`);
  return [...out];
};
(async () => {
  const b = await chromium.launch(); let n = 0;
  const q = [...routes];
  await Promise.all(Array.from({ length: 5 }, async () => { while (q.length) { const h = q.shift(), c = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 740 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await c.newPage(); await p.addInitScript(init); await p.goto(url + '#/' + h); await p.waitForTimeout(1500); const l = await p.evaluate(check); n += l.length; if (l.length) console.log(`#/${h}\n  ${l.join('\n  ')}`); await c.close(); } }));
  console.log(n ? `${n} pontos a ver` : 'acessibilidade ok'); await b.close(); process.exit(n ? 1 : 0);
})();
