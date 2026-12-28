// Dois anos de uso, e dados estragados: a app tem de abrir sempre e depressa. Uso: node scripts/scale.cjs [url]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'https://localhost:4173/';
const routes = ['', 'train', 'train/exercises', 'train/ex/pushup', 'train/levels', 'food', 'body', 'body/tape', 'body/photos', 'progress', 'progress/history', 'progress/awards', 'search', 'settings/news', 'progress/recap/2026', 'reels', 'reels/rules', 'sleep', 'sleep/alarm', 'settings', 'settings/data', 'workout/push'];
const big = () => {
  const iso = (d, h = 18) => { const x = new Date(Date.now() - d * 864e5); x.setHours(h, 5, 0, 0); return x.toISOString(); }, day = (d) => iso(d, 12).slice(0, 10);
  const range = (n) => Array.from({ length: n }, (_, i) => n - i), ex = ['pushup', 'squat', 'plank', 'pullup', 'pikepushup', 'chairdip'];
  return { v: 1, profile: { name: 'Lucas', maxPush: 12, maxPull: 2, days: [1, 3, 5], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 },
    settings: { sound: false, voice: false, vibrate: false, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 10, gymMin: 45 }, xp: 90000, slots: {}, bests: { pushup: 40, squat: 60 }, totals: { pushup: 9000 },
    history: range(730).filter((d) => d % 7 < 5).map((d) => ({ date: iso(d), kind: ['push', 'pull', 'legs', 'full'][d % 4], xp: 300, reps: 120, minutes: 38, perfect: d % 3 === 0, complete: true, bestCombo: 12, sets: Array.from({ length: 16 }, (_, i) => ({ ex: ex[(d + i) % 6], done: 8 + (i % 6), target: 10, g: 8, effort: 2 })) })),
    checkins: range(200).map((d) => iso(d * 3)), achievements: {}, shields: 2, usedShields: [], titles: [], title: null, quests: null, physique: [], weights: range(730).map((d) => ({ date: iso(d), kg: 85 + Math.sin(d / 40) })), backupAt: iso(1), habits: {}, bossClaimed: [], screenSpent: 0, ledger: 1, chains: 1, screenUntil: null,
    sleep: range(730).map((d) => ({ date: day(d), h: 7 + (d % 4) / 2, feel: d % 3 })), pain: [], food: Object.fromEntries(range(730).map((d) => [day(d), { snacks: ['ovos', 'iogurte'], meals: [1, 2, null], items: [{ id: 'arroz', n: 2 }], custom: [{ name: 'Frango grelhado', g: 31, kcal: 165 }] }])), scrollDays: Object.fromEntries(range(730).map((d) => [day(d), 40])),
    measures: range(100).map((d) => ({ date: day(d * 7), arm: 36, chest: 100, waist: 84, thigh: 58, shoulders: 120 })), away: null, updatedAt: iso(0) };
};
const cases = {
  'dois anos': () => big(),
  'listas a null': () => ({ ...big(), history: null, weights: null, sleep: null, food: null, measures: null, physique: null, achievements: null, slots: null, pain: null, deleted: null }),
  'tipos trocados': () => ({ ...big(), history: {}, xp: 'x', settings: null, bests: [], habits: 3, checkins: 'a', screenSpent: null, shields: null }),
  'registos partidos': () => { const b = big(); b.history.push(null, {}, { date: 'ontem', kind: 'zzz' }, { date: b.history[0].date, kind: 'push', sets: null }); b.weights.push(null, { date: 'x' }); b.sleep.push(null, {}); b.measures.push(null); b.food['lixo'] = null; return b; },
  'perfil incompleto': () => ({ v: 1, profile: { name: 'Lucas' } }),
  'texto cortado': () => '{"v":1,"profile":{"na',
};
(async () => {
  const b = await chromium.launch(); let bad = 0;
  const jobs = Object.entries(cases);
  await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) {
    const [name, make] = jobs.shift(), d = make(), raw = typeof d === 'string' ? d : JSON.stringify(d);
    const c = await b.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await c.newPage(); let errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load|net::/.test(m.text()) && errs.push(m.text()));
    await p.addInitScript((r) => { if (!localStorage.getItem('t')) { localStorage.setItem('t', '1'); localStorage.setItem('bombado.mig11', '1'); localStorage.setItem('bombado.v1', r); } }, raw);
    const slow = []; await p.goto(url); await p.waitForTimeout(1200);
    if (name === 'dois anos') { const cdp = await c.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
    for (const h of routes) {
      errs = [];
      const ms = await p.evaluate(async (h) => { const t = performance.now(); location.hash = '#/' + h; await new Promise((r) => setTimeout(() => requestAnimationFrame(() => setTimeout(r)), 0)); document.body.offsetHeight; return performance.now() - t; }, h);
      await p.waitForTimeout(name === 'dois anos' ? 500 : 250);
      const len = (await p.evaluate(() => document.querySelector('#app')?.innerText.trim().length ?? 0));
      if (errs.length || len < 40) { bad++; console.log(`FALHA [${name}] #/${h}: ${len} letras; ${errs.slice(0, 2).join(' | ').slice(0, 220)}`); }
      const junk = await p.evaluate(() => (document.querySelector('#app')?.innerText.match(/.{0,20}(NaN|undefined|Invalid Date|null|Infinity).{0,20}/) ?? [])[0]); if (junk) { bad++; console.log(`FALHA [${name}] #/${h}: "${junk}"`); }
      if (name === 'dois anos') slow.push([Math.round(ms), h || 'hoje']);
    }
    if (slow.length) { console.log(`${(raw.length / 1024).toFixed(0)} KB; mais lentos (CPU 4x mais lento):`, slow.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x.join(' ms ')).join(', ')); if (slow[0][0] > 1200) { bad++; console.log('FALHA lento'); } }
    await c.close();
  } }));
  // Sem espaço: gravar falha, mas a app não pode ficar presa, e tem de avisar.
  const c = await b.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((r) => { localStorage.setItem('bombado.mig11', '1'); localStorage.setItem('bombado.v1', r); }, JSON.stringify(big()));
  await p.goto(url + '#/reels/rules'); await p.waitForSelector('#minRate');
  await p.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; });
  await p.fill('#minRate', '9'); await p.click('[data-id=minRate]'); await p.click('text=Confirmar'); await p.waitForTimeout(500);
  const t = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' / '));
  if (errs.length || !/espaço/.test(t)) { bad++; console.log('FALHA sem espaço:', t, errs.join(' | ')); }
  await b.close(); console.log(bad ? `${bad} falhas` : 'uso longo e dados estragados: ok'); process.exit(bad ? 1 : 0);
})();
