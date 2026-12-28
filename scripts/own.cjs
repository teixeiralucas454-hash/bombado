// Montar um treino, acertá-lo, fazê-lo, o desafio de 1 minuto até ao recorde, e as refeições guardadas. Uso: node scripts/own.cjs [url] [pasta]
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
      const s = JSON.parse(localStorage.getItem('bombado.v1'));
      if (!s.seeded) { s.seeded = 1; s.settings.warmup = false; s.settings.restSec = 30; s.history.push({ date: new Date(Date.now() - 2 * 864e5).toISOString(), kind: 'snack', xp: 5, reps: 5, sets: [{ ex: 'pushup', done: 5, target: 1, g: 5, c: true }], perfect: false, complete: false, bestCombo: 1, minutes: 5 }); localStorage.setItem('bombado.v1', JSON.stringify(s)); }
      // Em prancha, a fazer flexões sem parar (1,7 s cada) depois de __go.
      window.__bombadoPoseMock = { close() {}, detectForVideo(v, t) {
        const a = v.videoWidth / v.videoHeight, lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.05 }));
        const set = (i, x, y) => (lm[i] = { x, y: y * a, visibility: 0.99 });
        const q = window.__go ? (t - window.__go) / 1700 : 0, d = window.__go && q < (window.__n ?? 1e9) ? 0.475 * (1 - Math.cos(2 * Math.PI * q)) : 0;
        const y = 0.3 + 0.25 * d;
        set(11, 0.4, y); set(12, 0.6, y); set(0, 0.5, y - 0.08); set(13, 0.33, (y + 0.6) / 2); set(14, 0.67, (y + 0.6) / 2); set(15, 0.38, 0.6); set(16, 0.62, 0.6);
        return { landmarks: [lm] };
      } };
    });
    await p.goto(url + h);
    return p;
  };
  const st = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')));
  await Promise.all([
    (async () => {
      const p = await open('#/train');
      await p.waitForSelector('.starts.four'); await p.screenshot({ path: `${out}/o1-treino.png`, fullPage: true });
      await p.click('a[href="#/train/own/new"]'); await p.waitForSelector('.own-pick');
      for (const x of ['pushup', 'squat', 'plank']) await p.click(`[data-ex=${x}]`);
      await p.screenshot({ path: `${out}/o2-escolher.png` });
      await p.click('#ownOk'); await p.waitForSelector('.own-ex');
      ok((await p.$$('.own-ex')).length === 3, 'treino criado com três exercícios');
      await p.click('[data-action=target][data-i="1"][data-d="1"]'); await p.click('[data-action=sets][data-i="0"][data-d="-1"]'); await p.click('[data-action=up][data-i="1"]');
      await p.fill('#ownName', 'Peito <b>rápido</b>'); await p.press('#ownName', 'Enter'); await p.locator('#ownName').blur(); await p.waitForTimeout(200);
      await p.screenshot({ path: `${out}/o3-editar.png`, fullPage: true });
      let r = (await st(p)).routines[0];
      ok(r.items.map((i) => `${i.ex}${i.sets}`).join() === 'squat3,pushup2,plank3' && r.items[0].target > 0 && r.name === 'Peito <b>rápido</b>', 'séries, reps, ordem e nome gravados');
      await p.click('[data-action=drop][data-i="2"]'); await p.waitForTimeout(100); await p.click('.toast.undo button'); await p.waitForTimeout(100);
      ok((await st(p)).routines[0].items.length === 3, 'tirar um exercício e anular');
      await p.click('[data-action=go]'); await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
      ok(/Exercício 1 de 3/.test(await p.textContent('.intro .tag')), 'começa com os exercícios escolhidos');
      await p.click('[data-action=skip]'); await p.waitForTimeout(200); await p.click('[data-action=ready]');
      await p.waitForFunction(() => !document.querySelector('.panel.open'), null, { timeout: 8000 });
      await p.waitForTimeout(6000); await p.evaluate(() => { window.__n = 3; window.__go = performance.now(); });
      await p.waitForFunction(() => document.querySelector('#count').textContent === '3', null, { timeout: 15000 });
      await p.click('[data-action=quit]'); await p.click('#saveQuit'); await p.waitForSelector('.summary');
      ok((await p.textContent('.summary')).includes('Peito <b>rápido</b>'), 'o resumo tem o nome do treino');
      const h = (await st(p)).history.at(-1);
      ok(h.kind === 'custom' && h.minutes > 0, `guardado com ${h.minutes} min`);
      await p.goto(url + `#/train/own/${r.id}`); await p.click('[data-action=del]'); await p.waitForSelector('.toast.undo');
      ok(!(await st(p)).routines.length, 'apagar o treino'); await p.click('.toast.undo button'); await p.waitForTimeout(200);
      ok(!!(await p.$(`a[href="#/train/own/${r.id}"]`)), 'e anular');
    })(),
    (async () => {
      const p = await open('#/train');
      await p.click('[data-action=challenge]'); await p.waitForSelector('[data-opt=pushup]'); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/o4-desafio.png` });
      ok(/recorde 5/.test(await p.textContent('[data-opt=pushup]')), 'a lista mostra o recorde');
      await p.click('[data-opt=pushup]'); await p.waitForSelector('.panel.open [data-action=ready]', { timeout: 60000 });
      await p.screenshot({ path: `${out}/o5-intro.png` }); await p.click('[data-action=ready]');
      await p.waitForFunction(() => /^0:5/.test(document.querySelector('#target').textContent), null, { timeout: 20000 });
      const t0 = Date.now(); await p.evaluate(() => { window.__n = 7; window.__go = performance.now(); });
      await p.waitForFunction(() => Number(document.querySelector('#count').textContent) >= 4, null, { timeout: 15000 });
      await p.screenshot({ path: `${out}/o6-a-meio.png` });
      ok(/à frente|ritmo/.test(await p.textContent('#ghost')), `ritmo contra o recorde: ${await p.textContent('#ghost')}`);
      await p.waitForSelector('.summary', { timeout: 70000 });
      ok(Date.now() - t0 > 48000, 'não fecha antes do minuto, mesmo parado');
      await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/o7-resumo.png` });
      const txt = await p.textContent('.summary'), h = (await st(p)).history.at(-1);
      ok(/Novo recorde/.test(txt) && /O recorde era 5/.test(txt), 'resumo com o novo recorde');
      ok(h.sets[0].c && h.sets[0].done === 7 && h.minutes > 0, `guardado: ${h.sets[0].done} reps, ${h.minutes} min`);
    })(),
    (async () => {
      const p = await open('#/'); // procurar, novidades e retrospetiva
      ok(!!(await p.$('.news')), 'novidades: aparece no Hoje'); await p.click('[data-action=newsOff]'); ok(!(await p.$('.news')), 'novidades: esconde-se');
      await p.click('a[href="#/search"]'); await p.waitForSelector('#q'); await p.screenshot({ path: `${out}/o12-procurar.png`, fullPage: true });
      for (const [q, want] of [['sesta', 'Soneca'], ['flexoes', 'Flexões'], ['wifi', 'Wi-Fi de casa'], ['cafe', null], ['calorias', 'Registar comida'], ['apagar tudo', 'Conta, cópias e apagar tudo'], ['agachamento', 'Agachamento']]) {
        await p.fill('#q', q); const t = await p.textContent('#found'); ok(want ? t.includes(want) : /Não encontrei/.test(t), `procurar "${q}"`);
      }
      await p.fill('#q', 'peso'); await p.screenshot({ path: `${out}/o13-encontrado.png` }); await p.click('#found a[href="#/body"]'); await p.waitForTimeout(500); ok(p.url().endsWith('#/body'), 'procurar leva ao sítio');
      await p.goto(url + '#/progress'); await p.waitForSelector('a[href^="#/progress/recap/"]'); await p.click('a[href^="#/progress/recap/2"]'); await p.waitForSelector('.recap'); await p.waitForTimeout(300);
      let n = 0; await p.screenshot({ path: `${out}/o14-r0.png` });
      while (n < 12 && !(await p.$('.rc-end'))) { await p.click('[data-action=next]'); n++; await p.waitForTimeout(900); await p.screenshot({ path: `${out}/o14-r${n}.png` }); }
      ok(n >= 2 && !!(await p.$('.rc-end')), `retrospetiva: ${n + 1} ecrãs`);
      await p.evaluate(() => { const f = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (...a) { window.__img = this.toDataURL(); return f.apply(this, a); }; });
      await p.click('[data-action=share]'); const img = await p.waitForFunction(() => window.__img, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => ''); if (img) fs.writeFileSync(`${out}/o15-partilha.png`, Buffer.from(img.split(',')[1], 'base64')); ok(!!img, 'retrospetiva: imagem');
      await p.click('[data-action=again]'); await p.click('[data-action=next]'); await p.click('[data-action=prev]'); ok(/retrospetiva/.test(await p.textContent('.recap')), 'retrospetiva: volta atrás');
      await p.click('[data-action=close]'); await p.waitForTimeout(400); ok(p.url().endsWith('#/progress'), 'retrospetiva: fecha');
      await p.goto(url + '#/progress/recap/2019-13'); await p.waitForTimeout(400); ok(p.url().endsWith('#/progress'), 'retrospetiva: endereço errado não prende');
    })(),
    (async () => {
      const p = await open('#/progress/awards');
      await p.click('[data-action=month]'); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/o10-30dias.png` });
      await p.click('[data-g=push][data-n="20"]'); await p.waitForTimeout(200);
      ok(/0 de 600/.test(await p.textContent('.screen')) && /Hoje faltam 20/.test(await p.textContent('.screen')), 'desafio de 30 dias começado');
      await p.locator('[data-action=monthOff]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${out}/o11-progresso.png` });
      await p.click('[data-action=monthOff]'); await p.waitForTimeout(100); ok(!(await st(p)).month, 'desistir'); await p.click('.toast.undo button'); await p.waitForTimeout(100); ok((await st(p)).month?.n === 600, 'e anular');
    })(),
    (async () => {
      const p = await open('#/food'), today = async () => Object.values((await st(p)).food).at(-1);
      for (const x of ['skyr', 'ovos']) { await p.click(`[data-action=add][data-id=${x}]`); await p.waitForTimeout(80); }
      ok(/Faltam \d+ g\. (Chega com|Começa por)/.test(await p.textContent('.gap')), `sugestão: ${await p.textContent('.gap')}`);
      await p.click('[data-action=saveDish]'); await p.fill('#dn', 'Lanche'); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/o8-guardar.png` }); await p.click('#dOk');
      await p.waitForSelector('.dishes'); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/o9-refeicoes.png` });
      await p.click('[data-action=dish]'); await p.waitForTimeout(100);
      ok((await today()).items.every((i) => i.n === 2), 'juntar a refeição com um toque');
      await p.click('.toast.undo button'); await p.waitForTimeout(100);
      ok((await today()).items.every((i) => i.n === 1), 'e anular');
      await p.click('[data-action=dishEdit]'); await p.waitForSelector('.modal, dialog, .sheet'); await p.getByRole('button', { name: /Apagar/ }).click(); await p.waitForTimeout(200);
      ok(!(await st(p)).dishes.length, 'apagar a refeição');
    })(),
  ]);
  await b.close();
  if (bad.length) process.exit(1);
})();
