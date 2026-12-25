// Testa os botões do treino: saltar todos os exercícios, sair sem guardar, guardar e sair, treino livre.
// Uso: node scripts/buttons.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
(async () => {
  const url = process.argv[2] || 'https://localhost:4173/';
  const out = process.argv[3] || 'screens';
  require('fs').mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'] });
  const page = await ctx.newPage();
  // O WebView do Android não tem a Web Speech API.
  await page.addInitScript(() => { delete window.speechSynthesis; delete window.SpeechSynthesisUtterance; });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  const ok = (c, m) => console.log(`${c ? 'OK ' : 'FALHA'} ${m}`) || (c || errors.push(m));
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('bombado.tour', '1');
  });
  await page.goto(url);
  await page.waitForSelector('#ob');
  await page.fill('input[name=name]', 'Lucas');
  await page.fill('input[name=maxPush]', '15');
  await page.fill('input[name=maxPull]', '2');
  await page.fill('input[name=h]', '186');
  await page.fill('input[name=w]', '85');
  await page.fill('input[name=a]', '25');
  await page.click('#ob button');
  await page.waitForSelector('.hero');
  await page.waitForSelector('#tourNext');
  for (let i = 0; i < 3; i++) await page.click('#tourNext');
  const hist = () => page.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1') || '{}').history?.length ?? 0);

  // 1. Saltar todos os exercícios até ao fim.
  await page.goto(url + '#/session/full');
  await page.waitForSelector('[data-action=skip]', { timeout: 60000 });
  let n = 0;
  while (n < 20 && (await page.$('.panel.open [data-action=skip]'))) {
    await page.click('.panel.open [data-action=skip]');
    n++;
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(800);
  ok(!(await page.evaluate(() => location.hash)).startsWith('#/session'), `saltar ${n} exercícios acaba o treino (${await page.evaluate(() => location.hash)})`);
  await page.screenshot({ path: `${out}/b1-after-skip.png` });

  // 2. Sair sem guardar.
  const h0 = await hist();
  await page.goto(url + '#/session/push');
  await page.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
  await page.click('[data-action=quit]');
  await page.waitForSelector('#quit');
  await page.click('#quit');
  await page.waitForTimeout(600);
  ok((await page.evaluate(() => location.hash)) === '#/' && !(await page.$('.modal')), 'sair sem guardar volta ao início');
  ok((await hist()) === h0, 'sair sem guardar não grava');
  ok(!!(await page.$('.hero')), 'início desenhado depois de sair');

  // 3. Continuar a treinar fecha o diálogo.
  await page.goto(url + '#/session/push');
  await page.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
  await page.click('[data-action=quit]');
  await page.click('.modal [data-close]');
  ok(!(await page.$('.modal')) && (await page.evaluate(() => location.hash)) === '#/session/push', 'continuar a treinar fica no treino');
  // Saltar a meio (depois do 4.º exercício) e depois sair.
  for (let i = 0; i < 4; i++) {
    await page.click('.panel.open [data-action=skip]');
    await page.waitForTimeout(250);
  }
  const still = await page.$('.panel.open [data-action=skip]');
  const tag = still ? await page.textContent('.panel.open .tag') : 'acabou';
  ok(true, `depois de 4 saltos: ${tag}`);
  await page.click('[data-action=quit]').catch(() => {});
  if (await page.$('#quit')) await page.click('#quit');
  await page.waitForTimeout(500);

  // 4. Treino livre a partir da lista de exercícios.
  await page.goto(url + '#/train/exercises');
  await page.waitForSelector('.ex-go');
  await page.click('.ex-go >> nth=2');
  await page.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
  ok((await page.textContent('#exName')).length > 0, `treino livre abre: ${await page.textContent('#exName')}`);
  await page.screenshot({ path: `${out}/b4-free.png` });
  await page.click('.panel.open [data-action=ready]');
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `${out}/b5-free-active.png` });
  await page.click('[data-action=quit]');
  await page.click('#quit');
  await page.waitForTimeout(500);
  ok((await page.evaluate(() => location.hash)) === '#/', 'sair do treino livre');

  console.log(errors.length ? errors.join('\n') : 'sem erros');
  await browser.close();
})();
