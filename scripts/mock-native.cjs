const { chromium } = require('playwright');
const out = process.argv[3];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 860 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };
    const st = { service: true, location: true, onWifi: true, ssid: null, locationOn: false, enabled: true, where: 'home', homeSsid: null, tiktok: true, instagram: 'reels', shorts: false,
      unlockUntil: 0, sched: true, freeFrom: 9, freeTo: 18, homeNow: true, connectedAt: Date.now() - 6e5, lastSeen: 'com.instagram.android', lastSeenAt: Date.now() - 6e4,
      lastBlocked: null, lastBlockedAt: 0, igIds: '', emergUntil: 0, emergUsedToday: false, bed: 1410, wake: 450, bedtimeNow: false, extra: 'com.facebook.katana', strict: false, meterMs: 150000, balanceMs: 0 };
    window.__calls = [];
    window.__bombadoBlockerMock = {
      status: async () => ({ ...st }),
      configure: async (c) => { window.__calls.push(['configure', c]); Object.assign(st, c); return { ...st }; },
      setUnlockUntil: async (o) => { window.__calls.push(['setUnlockUntil', o]); if (o.spentMs) st.meterMs = Math.max(0, st.meterMs - o.spentMs); },
      setWidget: async (o) => { window.__calls.push(['setWidget', o]); },
      pending: async () => ({ blocked: null }), openAccessibility: async () => {}, openAppSettings: async () => {}, openApp: async () => {},
      requestLocation: async () => ({ ...st }), addListener: async () => ({}),
    };
    const day = (d) => new Date(Date.now() - d * 864e5).toISOString();
    localStorage.setItem('bombado.v1', JSON.stringify({ v: 1, profile: { name: 'Lucas', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 },
      settings: { sound: true, voice: true, vibrate: true, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 2 }, xp: 900, slots: {}, bests: {}, totals: {},
      history: [{ date: day(1), kind: 'full', xp: 300, reps: 40, sets: [{ ex: 'pushup', done: 10, target: 8, g: 9 }], perfect: false, complete: true, bestCombo: 5, minutes: 40 }],
      checkins: [], achievements: {}, shields: 1, usedShields: [], titles: [], title: null, quests: null, physique: [], weights: [], backupAt: new Date().toISOString(), habits: {},
      bossClaimed: [], screenSpent: 0, screenUntil: null, updatedAt: null, sleep: [], pain: [], food: {}, measures: [], away: null }));
  });
  const url = process.argv[2];
  for (const [h, n] of [['#/', 'm1-home'], ['#/profile', 'm2-profile'], ['#/pt', 'm3-pt'], ['#/profile/block', 'm4-block'], ['#/profile/sleep', 'm5-sleep']]) {
    await page.goto(url + h);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${n}.png`, fullPage: true });
  }
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')));
  console.log('screenSpent', s.screenSpent.toFixed(2), 'calls', JSON.stringify(await page.evaluate(() => window.__calls.map((c) => c[0] + ':' + JSON.stringify(c[1]).slice(0, 80)))));
  // botão Wi-Fi
  await page.goto(url + '#/profile/block'); await page.waitForTimeout(1200);
  await page.reload(); await page.waitForSelector('[data-b=wifi]', { timeout: 8000 }).catch(() => console.log('no wifi btn')); const wifi = await page.$('[data-b=wifi]');
  if (wifi) { await wifi.scrollIntoViewIfNeeded(); await wifi.click(); await page.waitForTimeout(1200); console.log('toast:', await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' / '))); }
  console.log(errors.length ? errors.join('\n') : 'sem erros');
  await browser.close();
})();
