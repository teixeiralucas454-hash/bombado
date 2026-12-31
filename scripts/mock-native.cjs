const { chromium } = require('playwright');
const out = process.argv[3];
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 860 }, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => {
    // O WebView do Android não tem a Web Speech API.
    delete window.speechSynthesis; delete window.SpeechSynthesisUtterance;
    // O @capacitor/core substitui window.Capacitor ao carregar: o falso fica fixo.
    const cap = { Plugins: {} };
    const fixed = { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: () => new Proxy({}, { get: (_, k) => async (o) => (k === 'schedule' && window.__calls.push(['notify', o]), { remove() {}, voices: [], current: null, notifications: [], display: 'granted' }) }) };
    for (const [k, v] of Object.entries(fixed)) Object.defineProperty(cap, k, { get: () => v, set: () => {}, enumerable: true });
    Object.defineProperty(window, 'Capacitor', { get: () => cap, set: () => {}, configurable: false });
    const st = { service: true, location: true, onWifi: true, ssid: null, locationOn: false, enabled: true, where: 'home', homeSsid: null, tiktok: true, instagram: 'reels', shorts: false, web: false,
      unlockUntil: 0, sched: true, freeFrom: 9, freeTo: 18, homeNow: true, connectedAt: Date.now() - 6e5, lastSeen: 'com.instagram.android', lastSeenAt: Date.now() - 6e4,
      lastBlocked: null, lastBlockedAt: 0, igIds: '', emergUntil: 0, emergUsedToday: false, emergencyLeft: true, restricted: false, bed: 1410, wake: 450, bedtimeNow: false, extra: 'com.facebook.katana', strict: false, meterMs: 150000, balanceMs: 0, testPhase: true, testUntil: 0, running: true, battery: false, log: '21/12 10:00:01 serviço ligado\n21/12 10:02:11 TikTok: bloqueado, sem saldo', awayDays: '1,2,3,4,5' };
    window.__calls = [];
    window.__blk = st;
    window.__bombadoBlockerMock = {
      status: async () => ({ ...st }),
      configure: async (c) => { window.__calls.push(['configure', c]); Object.assign(st, c); return { ...st }; },
      setUnlockUntil: async (o) => { window.__calls.push(['setUnlockUntil', o]); if (o.balance !== undefined) st.balanceMs = o.balance * 60000; },
      takeMeter: async () => { const ms = st.meterMs; st.meterMs = 0; return { ms }; },
      emergency: async () => { if (st.emergencyLeft) { st.emergUntil = Date.now() + 3e5; st.emergencyLeft = false; st.emergUsedToday = true; } return { ...st }; },
      focus: async ({ minutes }) => { if (minutes || st.focusFix) { if (minutes) st.testUntil = 0; st.focusUntil = minutes ? Date.now() + minutes * 60000 : 0; st.focusFix = !!minutes; } return { ...st }; },
      testUnlock: async ({ minutes }) => { st.testUntil = minutes ? Date.now() + minutes * 60000 : 0; return { ...st }; },
      setWidget: async (o) => { window.__calls.push(['setWidget', o]); },
      pending: async () => ({ blocked: null }), openAccessibility: async () => {}, openAppSettings: async () => {}, openLocation: async () => { window.__calls.push(['openLocation', {}]); Object.assign(window.__blk, { locationOn: true }); }, openApp: () => new Promise(() => {}), requestBattery: async () => { window.__calls.push(['requestBattery', {}]); }, pinWidget: async () => ({ ok: true }),
      requestLocation: async () => ({ ...st }), addListener: async () => ({}),
    };
    window.__bombadoMusicMock = { status: async () => ({ installed: true }), start: async () => { window.__calls.push(['music', {}]); }, key: async (o) => { window.__calls.push(['musicKey', o]); } };
    // Despertador simulado: guarda se está a tocar entre recargas da página.
    const al = { alarms: '[{"id":1,"on":false,"minutes":450,"days":"","reps":3}]', on: false, sound: 'sirene', ramp: false, check: false, snoozes: 1, snoozeLeft: 1, reps: 3, next: 0, test: false, notifications: true, exact: true, fullScreen: false };
    const ring = () => sessionStorage.getItem('mock.ring') === '1';
    window.__bombadoAlarmMock = {
      status: async () => ({ ...al, ringing: ring() }),
      configure: async (c) => { window.__calls.push(['alarm', c]); Object.assign(al, c); al.on = JSON.parse(al.alarms).some((x) => x.on); al.next = al.on ? Date.now() + 8 * 36e5 : 0; return { ...al, ringing: ring() }; },
      quiet: async (o) => { window.__calls.push(['quiet', o]); }, stop: async () => { window.__calls.push(['stop', {}]); sessionStorage.removeItem('mock.ring'); },
      snooze: async () => { window.__calls.push(['snooze', {}]); sessionStorage.removeItem('mock.ring'); return { ok: true }; },
      test: async (o) => { window.__calls.push(['alarmTest', o]); },
      nap: async ({ minutes }) => { al.napFrom = minutes ? Date.now() : 0; al.napAt = minutes ? Date.now() + minutes * 60000 : 0; window.__al = al; return { ...al, ringing: ring() }; }, openSettings: async () => {}, addListener: async () => ({}),
    };
    if (localStorage.getItem('bombado.v1')) return; // recarregar a página não apaga o que se fez
    const day = (d) => new Date(Date.now() - d * 864e5).toISOString();
    localStorage.setItem('bombado.v1', JSON.stringify({ v: 1, profile: { name: 'Lucas', maxPush: 12, maxPull: 2, days: [6, 0], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 },
      settings: { sound: true, voice: true, vibrate: true, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 2 }, xp: 900, slots: {}, bests: {}, totals: {},
      history: [{ date: day(1), kind: 'full', xp: 300, reps: 40, sets: [{ ex: 'pushup', done: 10, target: 8, g: 9 }], perfect: false, complete: true, bestCombo: 5, minutes: 40 }],
      checkins: [], achievements: {}, shields: 1, usedShields: [], titles: [], title: null, quests: null, physique: [], weights: [], backupAt: new Date().toISOString(), habits: {},
      bossClaimed: [], screenSpent: 0, ledger: 1, screenUntil: null, updatedAt: null, sleep: [], pain: [], food: {}, measures: [], away: null }));
  });
  const url = process.argv[2];
  const openAll = () => page.evaluate(() => document.querySelectorAll('.fold').forEach((d) => (d.open = true)));
  for (const [h, n] of [['#/', 'm1-home'], ['#/settings', 'm2-settings'], ['#/body', 'm3-body'], ['#/reels/block', 'm4-block'], ['#/sleep/bed', 'm5-bed']]) {
    await page.goto(url + h);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${n}.png`, fullPage: true });
  }
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')));
  console.log('screenSpent', s.screenSpent.toFixed(2), 'calls', JSON.stringify(await page.evaluate(() => window.__calls.map((c) => c[0] + ':' + JSON.stringify(c[1]).slice(0, 80)))));
  // Os 2,5 min vistos descontam-se uma vez só, por muito que se mexa na app.
  if (Math.abs(s.screenSpent - 2.5) > 0.01) console.log('FALHA desconto repetido', s.screenSpent);
  await page.goto(url + '#/reels/block'); await page.waitForSelector('[data-test="30"]'); await page.click('[data-test="30"]');
  await page.waitForSelector('[data-test="0"]', { timeout: 3000 }).catch(() => console.log('FALHA desbloqueio de teste'));
  // Modo foco: liga, vê-se no estado e no ecrã de desbloqueio, e cancela-se.
  await page.goto(url + '#/reels'); await page.waitForSelector('[data-focus="60"]'); await page.screenshot({ path: `${out}/m6-reels.png`, fullPage: true });
  await page.click('[data-focus="60"]'); await page.waitForSelector('[data-focus="0"]', { timeout: 3000 }).catch(() => console.log('FALHA modo foco'));
  await page.screenshot({ path: `${out}/m7-foco.png` });
  await page.goto(url + '#/unlock/TikTok'); await page.waitForTimeout(500);
  if (!/Modo foco até/.test(await page.textContent('.unlock')) || await page.$('.spend-grid')) console.log('FALHA desbloqueio em modo foco');
  await page.goto(url + '#/reels'); await page.waitForSelector('[data-focus="0"]'); await page.click('[data-focus="0"]');
  await page.waitForSelector('[data-focus="60"]', { timeout: 3000 }).catch(() => console.log('FALHA cancelar foco'));
  // Soneca com despertador: marca, acorda antes e fica registada.
  await page.goto(url + '#/sleep'); await page.waitForSelector('[data-nap-go="20"]'); await page.click('[data-nap-go="20"]'); await page.waitForSelector('[data-nap-end]');
  await page.screenshot({ path: `${out}/m8-soneca.png`, fullPage: true });
  await page.evaluate(() => { window.__al.napFrom -= 12 * 60000; window.__al.napAt -= 12 * 60000; }); await page.click('[data-nap-end]'); await page.waitForTimeout(400);
  if (JSON.stringify(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('bombado.v1')).naps ?? {}))) !== '[[12]]') console.log('FALHA soneca', await page.evaluate(() => localStorage.getItem('bombado.v1')).then((s) => JSON.stringify(JSON.parse(s).naps)));
  // E a que toca até ao fim: um toque pára o som e regista-a.
  await page.waitForSelector('[data-nap-go="20"]'); await page.click('[data-nap-go="20"]'); await page.waitForSelector('[data-nap-end]');
  await page.evaluate(() => { const a = window.__al; a.napFrom -= 1201e3; a.napAt -= 1201e3; a.nap = a.test = true; sessionStorage.setItem('mock.ring', '1'); location.hash = '#/alarm'; });
  await page.waitForSelector('[data-action=endTest]'); await page.screenshot({ path: `${out}/m9-soneca-toca.png` }); await page.click('[data-action=endTest]'); await page.waitForTimeout(600);
  await page.evaluate(() => { window.__al.nap = window.__al.test = false; });
  if (!/#\/sleep$/.test(page.url()) || JSON.stringify(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('bombado.v1')).naps ?? {}))) !== '[[12,20]]') console.log('FALHA soneca até ao fim', page.url());
  // Lembrete de treino: liga, marca só dias futuros (hoje não, se já treinou) e desliga.
  await page.goto(url + '#/settings/reminders'); await page.waitForSelector('[data-set=remind]');
  const train = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'notify' && c[1].notifications[0].id === 100).map((c) => c[1].notifications.length).pop() ?? 0);
  if (await page.isChecked('[data-set=remind]') || await train()) console.log('FALHA lembrete ligado sem ele pedir');
  await page.click('.toggle:has([data-set=remind])'); await page.waitForTimeout(2200);
  if ((await train()) < 5) console.log('FALHA lembretes', await train());
  await page.click('.toggle:has([data-set=remind])'); await page.waitForTimeout(300);
  if (await page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')).settings.remind) !== false) console.log('FALHA desligar lembrete');
  // botão Wi-Fi
  await page.goto(url + '#/reels/block'); await page.waitForTimeout(1200);
  await page.reload(); await page.waitForSelector('.fold'); await openAll(); await page.waitForSelector('[data-b=wifi]', { timeout: 8000 }).catch(() => console.log('no wifi btn')); const wifi = await page.$('[data-b=wifi]');
  if (wifi) { await wifi.scrollIntoViewIfNeeded(); await wifi.click(); await page.waitForTimeout(1200); console.log('toast:', await page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' / '))); }
  // Três redes de casa: junta-as uma a uma, a quarta já não tem botão, e tirar uma volta a dar lugar.
  for (const n of ['Casa Sala', 'Casa Quarto', 'Casa <5G>']) {
    await page.evaluate((n) => { Object.assign(window.__blk, { ssid: n, locationOn: true }); }, n);
    await page.click('[data-b=wifi]'); await page.waitForTimeout(350);
  }
  const nets = () => page.evaluate(() => [document.querySelectorAll('.home-net').length, !!document.querySelector('[data-b=wifi]'), window.__blk.homeSsid]);
  const three = await nets();
  if (three[0] !== 3 || three[1] || three[2] !== 'Casa Sala\nCasa Quarto\nCasa <5G>') console.log('FALHA 3 redes', JSON.stringify(three));
  await page.screenshot({ path: `${out}/m4b-redes.png`, fullPage: true });
  await page.click('[data-home="1"]'); await page.waitForTimeout(350);
  const two = await nets();
  if (two[0] !== 2 || !two[1]) console.log('FALHA tirar rede', JSON.stringify(two));
  // Emergência de 5 min: uma vez por dia, fora da fase de testes.
  await page.evaluate(() => { Object.assign(window.__blk, { testPhase: false }); }); await page.goto(url + '#/'); await page.waitForSelector('.home'); await page.goto(url + '#/reels/block'); await page.waitForSelector('[data-b=emergency]').catch(() => console.log('FALHA sem emergência diária')); await page.click('[data-b=emergency]'); await page.waitForTimeout(350);
  if (await page.$('[data-b=emergency]')) console.log('FALHA a emergência repete-se');
  // Acessos em falta: aparecem no topo do Hoje e somem quando se resolvem.
  await page.goto(url + '#/'); await page.waitForSelector('.home'); await page.evaluate(() => { Object.assign(window.__blk, { service: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(500);
  console.log('avisos no Hoje:', await page.evaluate(() => [...document.querySelectorAll('.health p')].map((p) => p.textContent).join(' | ')));
  await page.screenshot({ path: `${out}/m1b-avisos.png`, fullPage: true });
  await page.evaluate(() => { Object.assign(window.__blk, { service: true, battery: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(500);
  if (await page.$('.health')) console.log('FALHA o aviso não desaparece', await page.textContent('.health'));
  // Localização desligada: o botão abre logo o ecrã do Android, e o aviso some ao voltar.
  await page.evaluate(() => { Object.assign(window.__blk, { where: 'home', homeSsid: 'Casa', location: true, locationOn: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForSelector('.health [data-fix]'); await page.click('.health [data-fix]'); await page.waitForTimeout(500);
  if (await page.$('.health') || !(await page.evaluate(() => window.__calls.some((c) => c[0] === 'openLocation')))) console.log('FALHA aviso da localização');
  await page.evaluate(() => { Object.assign(window.__blk, { locationOn: false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForSelector('.health [data-hide]'); await page.click('.health [data-hide]'); await page.waitForTimeout(500);
  if (await page.$('.health')) console.log('FALHA esconder o aviso');
  await page.evaluate(() => { Object.assign(window.__blk, { locationOn: true }); });
  await page.evaluate(() => { Object.assign(window.__blk, { battery: false }); });
  await page.goto(url + '#/reels/block'); await page.waitForSelector('.fold'); await openAll(); await page.waitForSelector('[data-away="6"]');
  // Dias fora de casa: tocar no sábado liga-o.
  const sat = await page.$('[data-away="6"]');
  if (sat) { await sat.click(); await page.waitForTimeout(400); console.log('awayDays', await page.evaluate(() => JSON.stringify(window.__calls.filter((c) => c[1] && c[1].awayDays).map((c) => c[1].awayDays)))); }
  else console.log('FALHA sem chips de dias');
  console.log('aviso bateria', !!(await page.$('[data-b=battery]')));
  // Mini-série a partir do bloqueio, à mão (sem câmara), com o openApp nativo pendurado: o ecrã não pode ficar preso.
  await page.goto(url + '#/session/snack/TikTok');
  await page.waitForSelector('#manualGo', { timeout: 30000 });
  await page.click('#manualGo');
  await page.waitForSelector('.panel.open [data-action=ready]');
  await page.click('.panel.open [data-action=ready]');
  await page.waitForSelector('#tap:not([hidden])');
  await page.waitForTimeout(4200);
  for (let i = 0; i < 12; i++) { await page.click('#tap'); await page.waitForTimeout(120); }
  await page.click('#endSet');
  await page.waitForSelector('.unlock h1', { timeout: 8000 }).catch(() => console.log('FALHA ecrã preso depois da mini-série'));
  console.log('depois da mini-série:', await page.evaluate(() => document.querySelector('.unlock h1')?.textContent), '| setUnlockUntil', await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setUnlockUntil').length));
  await page.screenshot({ path: `${out}/m6-after-snack.png` });
  console.log(errors.length ? errors.join('\n') : 'sem erros');
  await browser.close();
})();
