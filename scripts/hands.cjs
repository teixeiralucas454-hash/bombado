// 2.6: treinar sem ir ao telemóvel. Mão no ar começa a série e salta o descanso, a série fecha sozinha quando se pára,
// e o ecrã fica ligado do aquecimento ao fim. Uso: node scripts/hands.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const url = process.argv[2] || 'https://localhost:4173/', out = process.argv[3] || 'screens';
fs.mkdirSync(out, { recursive: true });
const src = fs.readFileSync(__dirname + '/mock-native.cjs', 'utf8'), mark = 'await page.addInitScript(';
const init = eval('(' + src.slice(src.indexOf(mark) + mark.length, src.indexOf('  const url = process.argv[2];')).trim().replace(/\);\s*$/, '') + ')');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), bad = [];
  const ok = (c, m) => { console.log(c ? 'ok   ' : 'FALHA', m); if (!c) bad.push(m); };
  const open = async (h) => {
    const c = await b.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'], serviceWorkers: 'block' }), p = await c.newPage();
    p.on('pageerror', (e) => ok(false, `erro: ${e.message}`));
    await p.addInitScript(init);
    await p.addInitScript(() => {
      window.__on = [];
      window.BombadoScreen = { keepOn: (v) => window.__on.push(v) };
      const s = JSON.parse(localStorage.getItem('bombado.v1'));
      s.history[0].sets = [{ ex: 'squat', done: 30, target: 10, g: 30 }]; // assim a série curta escolhe flexões
      localStorage.setItem('bombado.v1', JSON.stringify(s));
      // pose: 'up' uma mão no ar, 'both' as duas, 'push' em prancha; __push(n) faz n flexões.
      window.__pose = 'down';
      window.__push = (n) => { window.__pose = 'push'; window.__job = { n, t: performance.now() }; };
      window.__bombadoPoseMock = { close() {}, detectForVideo(v, t) {
        const a = v.videoWidth / v.videoHeight, m = window.__pose, lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
        const set = (i, x, y) => (lm[i] = { x, y: y * a, visibility: 0.99 });
        const j = window.__job, q = j ? (t - j.t) / 1700 : 1e9, d = m === 'push' && j && q < j.n ? 0.475 * (1 - Math.cos(2 * Math.PI * q)) : 0;
        const y = 0.3 + 0.25 * d;
        set(11, 0.4, y); set(12, 0.6, y); set(0, 0.5, y - 0.08);
        if (m === 'push') { set(13, 0.33, (y + 0.6) / 2); set(14, 0.67, (y + 0.6) / 2); }
        set(15, 0.38, m === 'both' ? 0.05 : 0.6); set(16, 0.62, m === 'both' || m === 'up' ? 0.05 : 0.6);
        return { landmarks: [lm] };
      } };
    });
    await p.goto(url + h);
    return p;
  };
  const pose = (p, m) => p.evaluate((m) => (window.__pose = m), m);
  await Promise.all([
    (async () => {
      const p = await open('#/session/free/pushup');
      await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
      await pose(p, 'both'); await p.waitForTimeout(1800);
      ok(!!(await p.$('.panel.open [data-action=ready]')), 'as duas mãos no ar não começam nada');
      await pose(p, 'down'); await p.waitForTimeout(300); await pose(p, 'up'); await p.waitForTimeout(550);
      await p.screenshot({ path: `${out}/h1-mao.png` });
      await p.waitForFunction(() => !document.querySelector('.panel.open'), null, { timeout: 4000 }).catch(() => {});
      ok(!(await p.$('.panel.open')), 'mão no ar começa a série');
      ok((await p.evaluate(() => window.__on)).at(-1) === true, 'ecrã ligado durante o treino');
      await pose(p, 'push');
      await p.waitForFunction(() => /calibrar|prancha/.test(document.querySelector('#hint').textContent), null, { timeout: 15000 }); // começa logo, sem esperar pela calibração
      await p.evaluate(() => window.__push(3));
      await p.waitForFunction(() => document.querySelector('#count').textContent === '3', null, { timeout: 15000 }).catch(() => {});
      ok((await p.textContent('#count')) === '3', 'três flexões contadas sem esperar pela calibração');
      const t0 = Date.now();
      await p.waitForFunction(() => /Série fecha em/.test(document.querySelector('#hint').textContent), null, { timeout: 16000 }).catch(() => {});
      await p.screenshot({ path: `${out}/h2-parado.png` });
      const w = Date.now() - t0; ok(w > 9000 && w < 14500, `avisa antes de fechar (${Math.round(w / 1000)} s)`);
      await p.evaluate(() => window.__push(1));
      await p.waitForFunction(() => document.querySelector('#count').textContent === '4', null, { timeout: 6000 }).catch(() => {});
      ok((await p.textContent('#count')) === '4' && !(await p.$('.rest')), 'uma rep a tempo continua a série');
      await p.waitForSelector('.rest', { timeout: 22000 }).catch(() => {});
      const rest = await p.textContent('.rest-time').catch(() => ''); const [m, s] = rest.split(':').map(Number), left = m * 60 + (s || 0);
      const log = (await p.evaluate(() => JSON.parse(localStorage.getItem('bombado.draft')))).logs;
      ok(log.length === 1 && log[0].done === 4, `parado: a série fecha sozinha com ${log[0]?.done} reps`);
      ok(left < 120 - 14 && left > 60, `o tempo parado conta como descanso (${rest})`);
      await p.screenshot({ path: `${out}/h3-descanso.png` });
      await pose(p, 'down'); await p.waitForTimeout(300); await pose(p, 'up');
      await p.waitForFunction(() => !document.querySelector('.panel.open'), null, { timeout: 4000 }).catch(() => {});
      ok(!(await p.$('.panel.open')) && /Série 2/.test(await p.textContent('#setInfo')), 'mão no ar salta o descanso');
      await p.click('[data-action=quit]'); await p.click('#saveQuit'); await p.waitForSelector('.mins-card');
      ok((await p.evaluate(() => window.__on)).at(-1) === false, 'ecrã volta ao normal no fim');
    })(),
    (async () => {
      const p = await open('#/');
      if (await p.$('[data-action=sleepSkip]')) await p.click('[data-action=sleepSkip]'); await p.goto(url + '#/workout/push'); await p.click('.sticky [data-action=warm]'); await p.waitForSelector('.warmup');
      ok((await p.evaluate(() => window.__on)).at(-1) === true, 'ecrã ligado no aquecimento');
      await p.goto(url + '#/food'); await p.waitForTimeout(400);
      ok((await p.evaluate(() => window.__on)).at(-1) === false, 'sair do aquecimento larga o ecrã');
    })(),
  ]);
  await b.close();
  console.log(bad.length ? `${bad.length} falhas` : 'tudo bem');
  process.exit(bad.length ? 1 : 0);
})();
