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
  // Despertador: espera que a câmara o veja e acerte a posição de partida.
  const inPosition = async (page) => {
    await page.waitForFunction(() => document.querySelector('#hint')?.textContent, null, { timeout: 30000 });
    await page.waitForTimeout(4000);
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
    const home = async () => { await page.goto(url + '#/'); await page.waitForTimeout(700); return Number((await page.textContent('#bal')).replace(/\D/g, '')); };
    const before = await home();
    if (await page.$('[data-action=sleepSkip]')) await page.click('[data-action=sleepSkip]');
    await page.click('.hero a[href^="#/workout/"]:not([href$=mobility])');
    await page.click('.sticky [data-action=warm]');
    await page.waitForSelector('.warmup.prep');
    await page.click('[data-action=ready]');
    await page.waitForSelector('.warmup:not(.prep)');
    await page.click('[data-action=skipAll]');
    // Só há flexões simuladas: nos dias que começam pela barra, salta até lá.
    await page.waitForSelector('.panel.open h2', { timeout: 60000 });
    for (let i = 0; i < 3 && !/Flexões/.test(await page.textContent('.panel.open')); i++) {
      await page.click('[data-action=quit]');
      await page.click('#skipEx');
      await page.waitForTimeout(500);
      await page.click('.panel.open [data-action=skipRest]', { timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(500);
    }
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
  ok(await page.evaluate(() => !window.__calls.some((c) => c[0] === 'quiet')), 'alarme: toca alto até se carregar em começar');
  await page.click('[data-action=begin]');
  ok(await page.evaluate(() => window.__calls.some((c) => c[0] === 'quiet' && c[1].ms > 70000)), 'alarme: carregar em começar cala logo, com tempo para as flexões');
  await inPosition(page);
  await doReps(page, 2);
  await page.screenshot({ path: `${out}/a2-flexoes.png` });
  ok(await page.evaluate(() => !window.__calls.some((c) => c[0] === 'stop')), 'alarme: 2 de 3 flexões não chegam');
  await page.waitForTimeout(12000);
  ok(await page.evaluate(() => !document.querySelector('.alarm').classList.contains('loud')), 'alarme: não volta a tocar a meio do tempo');
  ok(await page.waitForSelector('.alarm.loud', { timeout: 80000 }).then(() => true, () => false), 'alarme: sem acabar as flexões volta a tocar alto');
  await page.evaluate(() => window.__push(1));
  await page.waitForSelector('.home', { timeout: 12000 });
  await page.waitForTimeout(500);
  s = await st(page);
  ok(s.n === 2 && s.reps === 3 && s.min > 0 && (await page.evaluate(() => window.__calls.some((c) => c[0] === 'stop') && !sessionStorage.getItem('mock.ring'))), `alarme: desligou à 3.ª flexão, +${s.min} min`);
  await page.context().close();

  // O Android não responde ao plugin: o caminho direto cala na mesma. Se nem esse, fica um botão para insistir.
  for (const mode of ['direto', 'preso']) {
    page = await open('#/', true);
    await page.waitForSelector('.alarm', { timeout: 10000 });
    await page.evaluate((mode) => {
      window.__bombadoAlarmMock.stop = () => new Promise(() => {});
      window.__stuck = mode === 'preso';
      window.BombadoAlarm = { quiet() {}, ringing: () => !!sessionStorage.getItem('mock.ring'), stop() { if (!window.__stuck) sessionStorage.removeItem('mock.ring'); } };
    }, mode);
    await page.click('[data-action=begin]');
    await inPosition(page);
    await doReps(page, 3);
    if (mode === 'preso') {
      await page.waitForSelector('.ring.stuck', { timeout: 15000 });
      ok(true, 'alarme: se o som não pára, mostra um botão para insistir');
      await page.evaluate(() => (window.__stuck = false));
      await page.click('.ring.stuck .btn');
    }
    await page.waitForSelector('.home', { timeout: 12000 });
    ok(await page.evaluate(() => !sessionStorage.getItem('mock.ring')), `alarme: plugin sem resposta (${mode}), calou`);
    await page.context().close();
  }

  // Adiar, e abrir a frase e voltar às flexões: a câmara tem de voltar a contar.
  page = await open('#/', true);
  await page.click('[data-action=snooze]', { timeout: 10000 });
  await page.waitForSelector('.home', { timeout: 8000 });
  ok(await page.evaluate(() => window.__calls.some((c) => c[0] === 'snooze')), 'alarme: adiar 5 min');
  await page.context().close();
  page = await open('#/', true);
  await page.click('[data-action=begin]', { timeout: 10000 });
  await inPosition(page);
  await page.click('[data-action=phrase]');
  await page.waitForTimeout(500);
  await page.click('.modal .btn[data-close]');
  await page.waitForTimeout(3500);
  await doReps(page, 3);
  await page.waitForSelector('.home', { timeout: 12000 }).catch(() => {});
  ok(!!(await page.$('.home')), 'alarme: desistir da frase e acabar as flexões desliga');
  await page.context().close();

  // Sem ter começado: "Afinal faço as flexões" passa logo à câmara, calado.
  page = await open('#/', true);
  await page.click('[data-action=phrase]', { timeout: 10000 });
  await page.click('.modal .btn[data-close]');
  await page.waitForTimeout(700);
  ok(await page.evaluate(() => !document.querySelector('#ring') && !document.querySelector('.alarm').classList.contains('loud')), 'alarme: trocar a frase pelas flexões começa logo e calado');
  await page.context().close();

  // Emergência: a frase com um erro não desliga; certa, desliga (mesmo sem acentos nem maiúsculas).
  page = await open('#/', true);
  await page.click('[data-action=phrase]', { timeout: 10000 });
  await page.waitForTimeout(700);
  ok(await page.evaluate(() => window.__calls.some((c) => c[0] === 'quiet' && c[1].ms > 85000) && !document.querySelector('.alarm').classList.contains('loud')), 'abrir a frase cala logo, sem escrever nada');
  await page.screenshot({ path: `${out}/a3-frase-aberta.png` });
  const phrase = await page.textContent('#phr');
  await page.locator('#phrIn').pressSequentially(phrase.slice(0, 40) + 'x', { delay: 2 });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'quiet').length > 5 && !document.querySelector('.alarm').classList.contains('loud')), 'escrever a frase cala o som');
  await page.screenshot({ path: `${out}/a3-frase.png` });
  await page.locator('#phrIn').pressSequentially(phrase.slice(40), { delay: 2 });
  ok(!!(await page.$('.alarm')), 'frase com erro não desliga');
  await page.fill('#phrIn', '');
  await page.evaluate((p) => { const i = document.querySelector('#phrIn'); i.value = p; i.dispatchEvent(new Event('input')); }, phrase);
  ok((await page.inputValue('#phrIn')) === '' && !!(await page.$('.alarm')), 'frase colada é recusada');
  await page.locator('#phrIn').pressSequentially(phrase.normalize('NFD').replace(/[\u0300-\u036f,.]/g, '').toUpperCase(), { delay: 2 });
  await page.waitForSelector('.home', { timeout: 8000 });
  ok(await page.evaluate(() => !sessionStorage.getItem('mock.ring')), 'frase certa desliga');
  await page.context().close();

  // Página do despertador e sonecas.
  page = await open('#/sleep/alarm');
  await page.click('[data-new]');
  await page.click('.modal [data-day="1"]'); // novo vem com dias úteis: tira a segunda
  await page.click('.modal [data-step="1"]');
  await page.fill('#alTime', '06:45');
  await page.screenshot({ path: `${out}/a5-novo.png` });
  await page.click('#alSave');
  await page.waitForFunction(() => document.querySelectorAll('.alarm-row').length === 2, null, { timeout: 8000 });
  await page.click('[data-sound=sino]');
  await page.locator('.toggle:has([data-opt=check])').click();
  await page.waitForTimeout(400);
  const cfg = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'alarm').map((c) => c[1]).reduce((a, b) => Object.assign(a, b), {}));
  const al = JSON.parse(cfg.alarms).find((x) => x.minutes === 405);
  ok(al && al.days === '2,3,4,5' && al.reps === 4 && al.on && cfg.sound === 'sino' && cfg.check === true, `definições do alarme: ${JSON.stringify(cfg)}`);
  await page.screenshot({ path: `${out}/a4-definicoes.png`, fullPage: true });
  await page.goto(url + '#/sleep');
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
  await page.context().close();

  // 1.6: comida, fita, férias com duração à escolha, treino opcional e esforço.
  page = await open('#/food');
  await page.click('[data-action=list]');
  await page.fill('#fq', 'bacalhau');
  await page.click('[data-n="2"]');
  await page.click('[data-f=bacalhau]');
  await page.screenshot({ path: `${out}/c1-comida.png` });
  await page.click('.modal .btn[data-close]');
  ok((await page.textContent('.protein .big')).trim() === '68 g', `comida: 2 postas de bacalhau = ${await page.textContent('.protein .big')}`);
  await page.goto(url + '#/body/tape');
  await page.click('[data-action=measure]');
  for (const [k, v] of [['shoulders', 118], ['chest', 100], ['arm', 33], ['waist', 86], ['thigh', 57]]) await page.fill(`.edit [name=${k}]`, String(v));
  await page.click('.edit .btn.primary');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('bombado.v1')).measures.at(-1); return m.shoulders === 118 && m.thigh === 57; }), 'medidas com ombros e coxa guardadas');
  await page.screenshot({ path: `${out}/c2-corpo.png`, fullPage: true });
  await page.goto(url + '#/train/pause');
  const span = await page.evaluate(() => [0, 8].map((n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }));
  for (const k of span) { if (!(await page.$(`[data-k="${k}"]`))) await page.click('[data-month="1"]'); await page.click(`[data-k="${k}"]`); }
  await page.screenshot({ path: `${out}/f1-ferias.png` });
  await page.click('[data-action=save]');
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('bombado.v1')).away; return a.why === 'ferias' && Math.round((Date.parse(a.until) - Date.parse(a.from)) / 864e5) === 8; }), 'férias com datas do calendário');
  await page.goto(url + '#/');
  await page.reload();
  await page.waitForSelector('.hero');
  await page.waitForTimeout(2500);
  ok(await page.evaluate(() => window.__calls.some((c) => c[1] && c[1].vacation && c[1].vacationFrom && c[1].vacationFree === true)), 'férias chegam ao Android com os reels livres');
  await page.screenshot({ path: `${out}/f2-hoje.png`, fullPage: true });
  await page.click('.hero a[href^="#/workout/"]'); await page.click('.sticky [data-action=warm]');
  await page.waitForSelector('.warmup', { timeout: 5000 });
  ok(true, 'férias: treino opcional abre');
  await page.context().close();
  page = await open('#/session/push');
  await begin(page);
  await doReps(page, 2);
  await page.click('#endSet');
  await page.click('.effort [data-v="2"]', { timeout: 8000 });
  await page.screenshot({ path: `${out}/e1-esforco.png` });
  ok(await page.evaluate(() => document.querySelector('.effort .on')?.dataset.v === '2'), 'esforço marcado no descanso');
  await page.context().close();
  console.log(bad ? `${bad} falhas` : 'tudo certo');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
