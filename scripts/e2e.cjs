// Teste ponta a ponta num telemóvel emulado com câmara falsa.
// Uso: node scripts/e2e.cjs [url] [pasta-de-screenshots]
const { chromium, devices } = require('playwright');

(async () => {
  const url = process.argv[2] || 'https://localhost:4173/';
  const out = process.argv[3] || 'screens';
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const ctx = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

  await page.goto(url);
  await page.waitForSelector('#ob');
  await shot('01-onboarding');
  await page.fill('input[name=name]', 'Lucas');
  await page.fill('input[name=maxPush]', '15');
  await page.fill('input[name=maxPull]', '2');
  await page.fill('input[name=h]', '186');
  await page.fill('input[name=w]', '85');
  await page.fill('input[name=a]', '25');
  await page.click('#ob button');
  await page.waitForSelector('.hero');
  // Visita da primeira vez: 3 cartões.
  await page.waitForSelector('#tourNext');
  await shot('01b-tour');
  for (let i = 0; i < 3; i++) await page.click('#tourNext');
  await page.waitForTimeout(400);
  await shot('02-home');

  if (await page.$('[data-action=sleepSkip]')) await page.click('[data-action=sleepSkip]');
  if (await page.$('[data-action=swap]')) await page.click('[data-action=swap]'); // dia de ginásio: treinar em casa
  await page.click('.hero a[href^="#/workout"]:not([href$=mobility])');
  await page.waitForSelector('.sticky [data-action=go]');
  await shot('03-preview');
  await page.click('.sticky [data-action=go]');
  await page.waitForSelector('[data-action=ready]', { timeout: 60000 });
  await shot('04-intro');
  await page.click('[data-action=ready]');
  await page.waitForTimeout(4500);
  await shot('05-active');
  await page.click('#tap'); // sem nenhuma rep não há nada para guardar
  await page.click('[data-action=endSet]');
  await page.waitForSelector('.rest-time');
  await shot('06-rest');

  // Termina o treino a meio para ver o resumo.
  await page.click('[data-action=quit]');
  await page.click('#saveQuit');
  await page.waitForSelector('.summary');
  await page.waitForTimeout(1500);
  await shot('07-summary');

  // Corpo: foto sem pessoa abre a marcação com linhas por defeito; arrasta uma ponta e guarda.
  await page.goto(url + '#/body/photos');
  await page.waitForSelector('input[data-part=upper]', { state: 'attached' });
  await page.setInputFiles('input[data-part=upper]', require('path').join(__dirname, '../public/icon-512.png'));
  await page.waitForSelector('.marker circle', { timeout: 60000 });
  const c = await page.$('.marker circle >> nth=1');
  const bb = await c.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + 40, bb.y + 10, { steps: 5 });
  await page.mouse.up();
  await shot('11a-marker');
  console.log('leitura', await page.textContent('#mkRead'));
  await page.click('[data-mk=ok]');
  await page.waitForSelector('#result .saved', { timeout: 20000 });
  await page.waitForTimeout(500);
  console.log('photo logs', await page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')).physique.length));
  await shot('11-pt');

  // Aquecimento guiado.
  await page.goto(url + '#/workout/legs');
  await page.click('[data-action=warm]');
  await page.waitForSelector('.warmup');
  await page.waitForTimeout(1200);
  await shot('12-warmup');
  await page.goto(url + '#/');

  // Histórico falso para ver gráficos e o lembrete de cópia de segurança.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('bombado.v1'));
    const kinds = ['push', 'pull', 'legs'];
    for (let i = 0; i < 18; i++) {
      const d = new Date(Date.now() - (50 - i * 2.8) * 864e5);
      const best = 6 + Math.round(i / 2) + (i % 3);
      s.history.push({ date: d.toISOString(), kind: kinds[i % 3], xp: 200, reps: 30 + i * 3, perfect: false, complete: true, bestCombo: 5,
        sets: [{ ex: 'pushup', done: best, target: 10 }, { ex: 'plank', done: 40, target: 30 }] });
    }
    localStorage.setItem('bombado.v1', JSON.stringify(s));
  });
  await page.reload();
  console.log('history', await page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')).history.length));
  for (const [h, n] of [['#/', '02b-home-after'], ['#/progress', '08-progress'], ['#/train', '09-train'], ['#/settings', '10-settings'], ['#/body', '11-body'], ['#/reels/rules', '13-rules'], ['#/train/plan', '14-plan'], ['#/sleep', '15-sleep'], ['#/settings/data', '16-data'], ['#/workout/mobility', '12-mobility']]) {
    await page.goto(url + h);
    await page.waitForTimeout(400);
    await shot(n);
  }
  await browser.close();
  console.log(errors.length ? errors.join('\n') : 'sem erros');
})();
