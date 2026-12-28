// 2.1: continuar um treino interrompido, corrigir a série no descanso, página do exercício e opção de reels nas férias.
// Uso: node scripts/resume.cjs [url] [pasta]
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
    p.on('pageerror', (e) => p.url() !== 'about:blank' && ok(false, `erro: ${e.message}`));
    await p.addInitScript(init);
    await p.addInitScript(() => (window.__bombadoPoseMock = { close() {}, detectForVideo: () => ({ landmarks: [] }) }));
    await p.goto(url + h);
    return p;
  };
  const st = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')));
  const draft = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bombado.draft')));
  const serie = async (p, n) => {
    if (await p.$('.panel.open [data-action=ready]')) await p.click('.panel.open [data-action=ready]');
    await p.waitForFunction(() => !document.querySelector('.panel.open'));
    await p.waitForTimeout(3600);
    for (let i = 0; i < n; i++) await p.click('#tap');
    await p.click('#endSet');
    await p.waitForSelector('.rest');
  };
  const half = async () => {
    const p = await open('#/session/quick');
    await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
    await serie(p, 4);
    return p;
  };
  await Promise.all([
    (async () => {
      const p = await half();
      await p.click('[data-action=fix][data-v="1"]'); await p.click('[data-action=fix][data-v="1"]'); await p.click('[data-action=fix][data-v="-1"]');
      let d = await draft(p); ok((await p.textContent('#fixN')) === '5' && d.logs[0].done === 5 && d.logs[0].m === 5, 'descanso: corrigir a série');
      for (let i = 0; i < 7; i++) await p.click('[data-action=fix][data-v="-1"]');
      d = await draft(p); ok(d.logs[0].done === 0 && d.logs[0].m === 0, 'descanso: não desce de zero');
      for (let i = 0; i < 5; i++) await p.click('[data-action=fix][data-v="1"]');
      const t = async () => { const [m, s] = (await p.textContent('.rest-time')).split(':').map(Number); return s === undefined ? parseInt(m, 10) : m * 60 + s; };
      await p.screenshot({ path: `${out}/r1-descanso.png` });
      const a = await t(); await p.waitForTimeout(3000); const c = await t(); ok(a - c >= 2 && a - c <= 4, `descanso conta pelo relógio (${a} para ${c})`);
      await p.click('[data-action=less]'); const e = await t(); ok(c - e >= 14 && c - e <= 17, 'descanso: menos 15 s');
      await p.goto('about:blank'); await p.goto(url + '#/'); await p.waitForSelector('#rsGo');
      await p.screenshot({ path: `${out}/r2-continuar.png` });
      ok((await st(p)).history.length === 1, 'interrompido: nada fechado antes de responder');
      await p.click('#rsGo'); await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
      ok(/Série 2 de 2/.test(await p.textContent('#setInfo')), `continua na série certa: ${await p.textContent('#setInfo')}`);
      await serie(p, 3); d = await draft(p); ok(d.logs.length === 2 && d.logs[0].done === 5, 'continuar junta às séries que já havia');
      await p.click('[data-action=quit]'); await p.click('#saveQuit'); await p.waitForSelector('.mins-card');
      const s = await st(p); ok(s.history.length === 2 && s.history[1].reps === 8, `guardado uma vez, ${s.history[1]?.reps} reps`);
      ok(!(await p.$('.grade-card')), 'reps à mão não levam nota de técnica');
      await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/r3-fim.png`, fullPage: true });
      await p.click('.list-card a.li'); await p.waitForSelector('.cues'); await p.screenshot({ path: `${out}/r4-exercicio.png`, fullPage: true });
      await p.click('.li[data-action=session]'); ok(!!(await p.$('.modal .set-line a')), 'página do exercício abre o treino');
      await p.context().close();
    })(),
    (async () => {
      const p = await half();
      await p.goto('about:blank'); await p.goto(url + '#/'); await p.waitForSelector('#rsGo');
      await p.click('.modal [data-close]'); await p.waitForTimeout(300);
      let s = await st(p); ok(s.history.length === 2 && s.history[1].reps === 4, 'interrompido: acabar guarda');
      await p.reload(); await p.waitForSelector('.hero'); ok(!(await p.$('#rsGo')) && (await st(p)).history.length === 2, 'interrompido: não volta a perguntar');
      await p.context().close();
    })(),
    (async () => {
      const p = await half();
      await p.goto('about:blank'); await p.goto(url + '#/unlock/TikTok'); await p.waitForSelector('.unlock');
      ok((await st(p)).history.length === 2, 'interrompido: no ecrã de bloqueio os minutos entram logo');
      await p.context().close();
    })(),
    (async () => {
      const p = await open('#/train/pause');
      const day = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      const pick = async (k) => { if (!(await p.$(`[data-k="${k}"]`))) await p.click('[data-month="1"]'); await p.click(`[data-k="${k}"]`); };
      const sent = () => p.evaluate(() => window.__calls.filter((c) => c[1] && c[1].vacationFree !== undefined).pop()?.[1]);
      await pick(day(0)); await pick(day(3)); ok(!!(await p.$('.lockline')), 'férias a começar hoje: mostra a regra das 24 h');
      await p.screenshot({ path: `${out}/r5-ferias.png`, fullPage: true });
      await p.click('[data-action=save]'); await p.waitForSelector('.hero'); await p.waitForTimeout(2200);
      ok((await sent()).vacationFree === true && /Reels livres/.test(await p.textContent('.hero')), 'férias: reels livres por defeito');
      await p.goto(url + '#/train/pause'); await p.click('label:has(#tripBlock)'); await p.click('[data-action=save]'); await p.waitForTimeout(2200);
      ok((await sent()).vacationFree === false && (await st(p)).away.block === true, 'férias: escolher bloquear');
      await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('bombado.v1')); s.settings.blockAt = new Date(Date.now() - 36e5).toISOString(); localStorage.setItem('bombado.v1', JSON.stringify(s)); });
      await p.reload(); await p.goto(url + '#/train/pause'); await p.click('label:has(#tripBlock)');
      ok(await p.isDisabled('[data-action=save]'), 'férias: abrir os reels já hoje respeita as 24 h');
      await p.context().close();
    })(),
    (async () => {
      const p = await open('#/workout/push');
      await p.waitForSelector('#alt'); ok(!(await p.isChecked('#alt')), 'alternar: desligado por defeito');
      await p.click('label:has(#alt)'); ok(/A alternar com/.test(await p.textContent('main')), 'alternar: diz com que exercício');
      await p.screenshot({ path: `${out}/r6-alternar.png`, fullPage: true });
      await p.goto(url + '#/session/push'); await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
      const seen = [];
      for (let i = 0; i < 9; i++) {
        const name = await p.textContent('#exName');
        seen.push(name);
        const tap = await p.isVisible('#tap').catch(() => false);
        if (await p.$('.panel.open [data-action=ready]')) await p.click('.panel.open [data-action=ready]');
        await p.waitForFunction(() => !document.querySelector('.panel.open')); await p.waitForTimeout(3600);
        if (tap || (await p.isVisible('#tap'))) await p.click('#tap');
        await p.click('#endSet'); await p.waitForSelector('.rest');
        if (seen.length > 2 && seen.at(-1) === seen.at(-3) && seen.at(-1) !== seen.at(-2)) break;
        await p.click('[data-action=skipRest]'); await p.waitForTimeout(200);
      }
      await p.screenshot({ path: `${out}/r7-descanso-alternar.png` });
      ok(seen.at(-1) === seen.at(-3) && seen.at(-1) !== seen.at(-2), `alternar: a ordem intercala (${seen.join(', ')})`);
      ok((await draft(p)).alternate === true, 'alternar: o rascunho lembra-se');
      const n = await p.textContent('.next b');
      await p.click('[data-action=skipRest]'); await p.waitForFunction(() => !document.querySelector('.panel.open') || document.querySelector('.panel.open [data-action=ready]')); await p.waitForTimeout(4200);
      await p.click('[data-action=quit]'); await p.click('#skipEx'); await p.waitForTimeout(600);
      const now = await p.textContent('#exName'); ok(now !== n, `alternar: saltar ${n} passa a ${now}`);
      await p.context().close();
    })(),
    (async () => {
      const p = await open('#/session/push');
      await p.waitForSelector('[data-action=change]', { timeout: 60000 }); const was = await p.textContent('#exName'), slots = JSON.stringify((await st(p)).slots);
      await p.screenshot({ path: `${out}/r8-antes.png` }); await p.click('[data-action=change]'); await p.screenshot({ path: `${out}/r9-trocar.png` });
      const to = await p.textContent('.modal [data-ex] span'); await p.click('.modal [data-ex]');
      ok(to !== was && (await p.textContent('#exName')) === to && !(await p.$('.modal')), `trocar: ${was} por ${to}`);
      await serie(p, 3); const d = await draft(p); ok(d.items[0].noProgress === true && d.logs[0].ex === d.items[0].ex, 'trocar: o rascunho lembra-se');
      ok(JSON.stringify((await st(p)).slots) === slots, 'trocar: o nível não muda');
      await p.context().close();
    })(),
    (async () => {
      const p = await open('#/reels/block');
      await p.waitForSelector('.fold'); await p.click('[data-f=pause] summary'); ok(!(await p.isChecked('[data-c=pause]')), 'pausa antes dos reels: desligada por defeito');
      await p.click('label:has([data-c=pause])'); await p.waitForTimeout(400);
      ok(await p.evaluate(() => window.__calls.some((c) => c[1] && c[1].pause === true)), 'pausa: o Android recebe a escolha');
      ok(await p.isVisible('[data-c=pause]'), 'bloqueio: a secção continua aberta depois de mudar');
      await p.context().close();
    })(),
  ]).catch((e) => ok(false, e.message.split('\n').slice(0, 3).join(' ')));
  console.log(bad.length ? `FALHAS:\n${bad.join('\n')}` : 'tudo certo');
  await b.close(); process.exit(bad.length ? 1 : 0);
})();
