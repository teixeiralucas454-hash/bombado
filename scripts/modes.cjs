// Faz flexões simuladas pela câmara em cada modo, com o saldo já cheio, e confirma que os minutos entram.
// Testa também o treino interrompido e o despertador. Uso: node scripts/modes.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const url = process.argv[2] || 'https://localhost:4173/';
const out = process.argv[3] || 'screens';
fs.mkdirSync(out, { recursive: true });
const src = fs.readFileSync(__dirname + '/mock-native.cjs', 'utf8');
const mark = 'await page.addInitScript(';
const init = eval('(' + src.slice(src.indexOf(mark) + mark.length, src.indexOf('  const url = process.argv[2];')).trim().replace(/\);\s*$/, '') + ')');

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  let bad = 0;
  const ok = (c, m) => { console.log(`${c ? 'OK   ' : 'FALHA'} ${m}`); if (!c) bad++; };
  const open = async (hash, ring, full) => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'], serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => page.url() !== 'about:blank' && ok(false, `erro na página: ${e.message}`));
    await page.addInitScript(init);
    await page.addInitScript(([ring, full]) => {
      if (ring && !sessionStorage.getItem('mock.rang')) { sessionStorage.setItem('mock.ring', '1'); sessionStorage.setItem('mock.rang', '1'); }
      const s = JSON.parse(localStorage.getItem('bombado.v1'));
      if (!localStorage.getItem('teste')) {
        localStorage.setItem('teste', '1');
        localStorage.setItem('bombado.mig11', '1');
        s.settings.minPerRep = 10; // valor que o Lucas usa: 12 reps enchem as 2 h
        s.history[0].minutes = full ? 500 : 60;
        s.history[0].sets = [{ ex: 'squat', done: 30, target: 10, g: 30 }]; // assim a série curta escolhe flexões
        localStorage.setItem('bombado.v1', JSON.stringify(s));
      }
      window.__push = (n) => (window.__job = { n, t: performance.now() });
      window.__bombadoPoseMock = { close() {}, detectForVideo(v, t) {
        const a = v.videoWidth / v.videoHeight, j = window.__job;
        const p = j ? (t - j.t) / 1700 : 1e9;
        const d = j && p < j.n ? 0.475 * (1 - Math.cos(2 * Math.PI * p)) : 0;
        const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
        const set = (i, x, y) => (lm[i] = { x, y: y * a, visibility: 0.99 });
        const y = 0.3 + 0.25 * d;
        set(11, 0.4, y); set(12, 0.6, y); set(15, 0.38, 0.6); set(16, 0.62, 0.6);
        set(13, 0.33, (y + 0.6) / 2); set(14, 0.67, (y + 0.6) / 2); set(0, 0.5, y - 0.08);
        return { landmarks: [lm] };
      } };
    }, [ring, full]);
    await page.goto(url + hash);
    return page;
  };
  const st = (page) => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('bombado.v1'));
    return { n: s.history.length, min: s.history.at(-1).minutes, reps: s.history.at(-1).reps, spent: s.screenSpent, all: s.history.reduce((a, h) => a + (h.minutes ?? 0), 0) };
  });
  const begin = async (page) => {
    await page.click('.panel.open [data-action=ready]', { timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('#guide')?.innerHTML, null, { timeout: 20000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#guide')?.innerHTML && !document.querySelector('.panel.open'), null, { timeout: 20000 });
    await page.waitForTimeout(300);
  };
  const doReps = async (page, n) => {
    await page.evaluate((n) => window.__push(n), n);
    await page.waitForFunction((n) => Number(document.querySelector('#count').textContent) >= n, n, { timeout: n * 1700 + 8000 }).catch(() => {});
  };

  if (!process.env.SO) for (const [name, hash] of [['treino livre', '#/session/free/pushup'], ['5 minutos', '#/session/snack'], ['desbloqueio', '#/session/snack/TikTok'], ['treino empurrar', '#/session/push']]) {
    const page = await open(hash);
    await begin(page);
    await doReps(page, 3);
    const hud = await page.textContent('#mins');
    if (name === 'treino livre') await page.screenshot({ path: `${out}/n1-hud.png` });
    if (hash.includes('snack')) await page.click('#endSet');
    else { await page.click('[data-action=quit]'); await page.waitForSelector('#saveQuit'); await page.screenshot({ path: `${out}/n2-quit.png` }); await page.click('#saveQuit'); }
    await page.waitForSelector(hash.endsWith('TikTok') ? '.screen.unlock h1' : '.mins-card', { timeout: 8000 });
    await page.waitForTimeout(1600);
    const s = await st(page);
    ok(s.n === 2 && s.reps === 3 && s.min >= 15 && Number(hud) === s.min, `${name}: ${s.reps} reps, ${hud} min no ecrã, ${s.min} min guardados`);
    ok(Math.round(s.all - s.spent) >= 60 + s.min - 3, `${name}: saldo ${Math.round(s.all - s.spent)} min (já tinha 60)`);
    await page.screenshot({ path: `${out}/n3-${name.replace(/ /g, '-')}.png`, fullPage: true });
    await page.context().close();
  }

  // Plano do dia, a partir do botão do ecrã Hoje, com o aquecimento pelo meio. O saldo tem de subir em Hoje e no Android,
  // e ver reels só pode descontar o tempo visto uma vez (na 1.3 descontava a cada volta à app).
  {
    const page = await open('#/');
    const home = async () => { await page.goto(url + '#/'); await page.waitForTimeout(700); return Number((await page.textContent('.row-item:has(#blkState) b')).replace(/\D/g, '')); };
    const before = await home();
    await page.click('[data-action=go]');
    await page.waitForSelector('.warmup.prep');
    await page.click('[data-action=ready]');
    await page.waitForSelector('.warmup:not(.prep)');
    await page.click('[data-action=skipAll]');
    await begin(page);
    await doReps(page, 3);
    await page.click('[data-action=quit]');
    await page.click('#saveQuit');
    await page.waitForSelector('.mins-card', { timeout: 8000 });
    const s = await st(page), after = await home();
    ok(s.min > 0 && after === before + s.min, `plano do dia: ${s.min} min ganhos, saldo em Hoje ${before} -> ${after}`);
    const sent = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'setUnlockUntil').at(-1)[1].balance);
    ok(await sent() === after, `plano do dia: o Android recebeu ${await sent()} min`);
    await page.evaluate(() => { window.__blk.meterMs = 120000; });
    for (let i = 0; i < 6; i++) { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(200); }
    ok(await home() === after - 2, `2 min de reels e 6 voltas à app: saldo ${await home()}`);
    await page.context().close();
  }

  // Saldo cheio: não passa das 2 h, e o treino e o resumo dizem porquê.
  {
    const page = await open('#/session/free/pushup', false, true);
    await begin(page);
    await doReps(page, 2);
    ok(await page.isVisible('#full'), 'saldo cheio: avisa durante a série');
    await page.screenshot({ path: `${out}/n8-cheio-serie.png` });
    await page.click('[data-action=quit]');
    await page.click('#saveQuit');
    await page.waitForSelector('.bankfull', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1600);
    const s = await st(page);
    ok(Math.round(s.all - s.spent) === 120 && !!(await page.$('.bankfull')), `saldo cheio: fica em ${Math.round(s.all - s.spent)} min e o resumo explica`);
    await page.screenshot({ path: `${out}/n8-cheio-resumo.png` });
    await page.context().close();
  }

  // A app fecha a meio da série: ao voltar, as reps contam uma vez.
  let page = await open('#/session/free/pushup');
  await begin(page);
  await doReps(page, 2);
  await page.goto('about:blank');
  await page.goto(url + '#/');
  await page.waitForSelector('.hero');
  await page.waitForTimeout(500);
  let s = await st(page);
  ok(s.n === 2 && s.reps === 2 && s.min > 0, `app fechada a meio: recuperou ${s.reps} reps, ${s.min} min`);
  await page.reload();
  await page.waitForSelector('.hero');
  ok((await st(page)).n === 2, 'recuperar não conta duas vezes');
  await page.context().close();

  // Diálogo de sair aberto durante a contagem 3, 2, 1: continuar não pode deixar a série parada.
  page = await open('#/session/free/pushup');
  await page.click('.panel.open [data-action=ready]', { timeout: 60000 });
  await page.click('[data-action=quit]');
  await page.waitForTimeout(4000);
  await page.click('.modal .btn[data-close]');
  await page.waitForTimeout(6500);
  await doReps(page, 1);
  ok((await page.textContent('#count')) === '1', 'abrir e fechar o diálogo na contagem não prende a série');
  await page.context().close();

  // Despertador: não deixa sair, baixa o som nas flexões, desliga à terceira.
  page = await open('#/', true);
  await page.waitForSelector('.alarm', { timeout: 10000 });
  await page.evaluate(() => (location.hash = '#/train'));
  await page.waitForTimeout(800);
  ok(await page.evaluate(() => location.hash === '#/alarm' && !!document.querySelector('.alarm')), 'alarme: mudar de ecrã volta ao alarme');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/a1-alarme.png` });
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'quiet'), null, { timeout: 15000 });
  await doReps(page, 2);
  await page.screenshot({ path: `${out}/a2-flexoes.png` });
  ok(await page.evaluate(() => !window.__calls.some((c) => c[0] === 'stop')), 'alarme: 2 de 3 flexões não chegam');
  await page.waitForTimeout(11000);
  ok(await page.evaluate(() => document.querySelector('.alarm').classList.contains('loud')), 'alarme: parar 10 s volta a tocar alto');
  await page.evaluate(() => window.__push(1));
  await page.waitForSelector('.home', { timeout: 12000 });
  await page.waitForTimeout(500);
  s = await st(page);
  ok(s.n === 2 && s.reps === 3 && s.min > 0 && (await page.evaluate(() => window.__calls.some((c) => c[0] === 'stop') && !sessionStorage.getItem('mock.ring'))), `alarme: desligou à 3.ª flexão, +${s.min} min`);
  await page.context().close();

  // Emergência: a frase com um erro não desliga; certa, desliga.
  page = await open('#/', true);
  await page.click('[data-action=phrase]', { timeout: 10000 });
  const phrase = await page.textContent('#phr');
  await page.locator('#phrIn').pressSequentially(phrase.slice(0, 40) + 'x', { delay: 2 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/a3-frase.png` });
  await page.locator('#phrIn').pressSequentially(phrase.slice(40), { delay: 2 });
  ok(!!(await page.$('.alarm')), 'frase com erro não desliga');
  await page.fill('#phrIn', '');
  await page.evaluate((p) => { const i = document.querySelector('#phrIn'); i.value = p; i.dispatchEvent(new Event('input')); }, phrase);
  ok((await page.inputValue('#phrIn')) === '' && !!(await page.$('.alarm')), 'frase colada é recusada');
  await page.locator('#phrIn').pressSequentially(phrase, { delay: 2 });
  await page.waitForSelector('.home', { timeout: 8000 });
  ok(await page.evaluate(() => !sessionStorage.getItem('mock.ring')), 'frase certa desliga');
  await page.context().close();

  // Página do despertador e sonecas.
  page = await open('#/profile/alarm');
  await page.waitForSelector('[data-day="1"]');
  await page.click('[data-day="1"]');
  await page.waitForTimeout(200);
  await page.click('[data-step="1"]');
  await page.waitForTimeout(200);
  await page.fill('[data-al=time]', '06:45');
  await page.locator('.toggle:has([data-al=on])').click();
  await page.waitForTimeout(1500);
  const cfg = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'alarm').map((c) => c[1]).reduce((a, b) => Object.assign(a, b), {}));
  ok(cfg.days === '1' && cfg.reps === 4 && cfg.minutes === 405 && cfg.on === true, `definições do alarme: ${JSON.stringify(cfg)}`);
  await page.screenshot({ path: `${out}/a4-definicoes.png`, fullPage: true });
  await page.goto(url + '#/profile/sleep');
  await page.click('[data-action=nap]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/s1-soneca.png` });
  await page.click('[data-nap="30"]');
  await page.click('[data-action=nap]');
  await page.fill('#napMin', '25');
  await page.click('#napOk');
  ok(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('bombado.v1')).naps)[0].join() === '30,25'), 'sonecas guardadas');
  await page.screenshot({ path: `${out}/s2-sono.png`, fullPage: true });
  await page.goto(url + '#/');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/h1-hoje.png`, fullPage: true });
  console.log(bad ? `${bad} falhas` : 'tudo certo');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
