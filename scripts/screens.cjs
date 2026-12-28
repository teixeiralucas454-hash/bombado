// Registos (criar, corrigir, apagar, anular), férias, IA com respostas simuladas e fotografia de todos os ecrãs.
// Uso: node scripts/screens.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const url = process.argv[2] || 'https://localhost:4173/', out = process.argv[3] || 'screens';
fs.mkdirSync(out, { recursive: true });
const src = fs.readFileSync(path.join(__dirname, 'mock-native.cjs'), 'utf8');
const key = (n = 0) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const iso = (n) => key(n) + 'T10:00:00.000Z';
const seed = (full) => ({
  v: 1, profile: { name: 'Lucas', maxPush: 12, maxPull: 2, days: [1, 2, 3, 4, 5], gymDays: [], dumbbells: false, weightKg: 85, heightCm: 186, age: 25 },
  settings: { sound: false, voice: false, vibrate: false, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 2, tour: true }, xp: full ? 2400 : 0, slots: {}, bests: full ? { pushup: 18, pullup: 4, plank: 60 } : {}, totals: full ? { pushup: 120, squat: 90 } : {},
  history: full ? [...Array(10)].map((_, i) => ({ date: iso(i * 3 - 29), kind: ['push', 'pull', 'legs'][i % 3], xp: 200, reps: 30 + i, minutes: 12, perfect: false, complete: true, bestCombo: 5, sets: [{ ex: 'pushup', done: 9 + i, target: 10, e: 1 }, { ex: 'plank', done: 40, target: 30 }] })) : [],
  checkins: full ? [key(-4)] : [], achievements: {}, shields: 1, usedShields: [], titles: [], title: null, quests: null, physique: [],
  weights: full ? [...Array(12)].map((_, i) => ({ date: key(i * 4 - 46), kg: 84 + i * 0.1 })) : [], backupAt: null, habits: {}, bossClaimed: [], screenSpent: 0, ledger: 1, screenUntil: null, updatedAt: null,
  sleep: full ? [...Array(12)].map((_, i) => ({ date: key(i - 12), h: 6 + (i % 4) * 0.5, feel: i % 3 })) : [], pain: [], naps: {}, scrollDays: full ? { [key(-1)]: 22, [key(-2)]: 41, [key(0)]: 8 } : {},
  food: full ? { [key(-1)]: { snacks: [], meals: [1], items: [{ id: 'skyr', n: 2 }, { id: 'ovos', n: 1 }] } } : {}, measures: full ? [{ date: key(-30), shoulders: 116, waist: 88, chest: 100, arm: 33, thigh: 56 }, { date: key(-14), shoulders: 118, waist: 86, chest: 101, arm: 33.5, thigh: 57 }] : [], away: null,
});
(async () => {
  const b = await chromium.launch(), bad = [];
  const ok = (c, m) => { console.log(c ? 'ok   ' : 'FALHA', m); if (!c) bad.push(m); };
  const open = async (full = true, native = false, size) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'], ...(size ? { viewport: size } : {}), ignoreHTTPSErrors: true, serviceWorkers: 'block' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => ok(false, `erro em ${p.url()}: ${e.message}`));
    if (native) { const m = src.match(/addInitScript\(\(\) => \{([\s\S]*?)\n  \}\);/); await p.addInitScript(m[1]); }
    await p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('bombado.v1', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, seed(full));
    return p;
  };
  const st = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1')));
  const go = async (p, h) => { await p.goto(url + h); await p.waitForTimeout(350); };
  const undo = (p) => p.click('.toast.undo button');

  let p = await open();
  // ---- comida: à mão, corrigir, apagar, anular, outro dia, repetir ontem
  await go(p, '#/food');
  await p.click('[data-action=copy]');
  ok((await st(p)).food[key()].items.length === 2, 'comida: repetir ontem');
  await undo(p);
  ok(!(await st(p)).food[key()]?.items?.length, 'comida: anular a cópia');
  await p.click('[data-action=list]'); await p.fill('#fq', 'bola de berlim xyz'); await p.click('[data-other]');
  await p.fill('.edit [name=g]', '12'); await p.fill('.edit [name=kcal]', '300'); await p.click('.edit .btn.primary');
  ok((await p.textContent('.protein .big')).trim() === '12 g', 'comida: alimento à mão');
  await p.click('[data-action=custom]'); await p.fill('.edit [name=g]', '20'); await p.click('.edit .btn.primary');
  ok((await p.textContent('.protein .big')).trim() === '20 g', 'comida: corrigir');
  await p.click('[data-action=custom]'); await p.click('#shDel');
  ok(!(await st(p)).food[key()].custom.length, 'comida: apagar');
  await undo(p);
  ok((await st(p)).food[key()].custom.length === 1, 'comida: anular');
  await p.click('.day-nav a'); await p.waitForTimeout(200);
  ok((await p.textContent('.day-nav b')) === 'Ontem', 'comida: dia anterior');
  // ---- código de barras: câmara simulada com um código a sério, produto que falta, sem rede, número à mão
  await go(p, '#/food');
  await p.evaluate(() => {
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], inv = (t) => [...t].map((b) => 1 - b).join('');
    const code = '5601049132995', par = 'LGGLLG', d = [...code].map(Number); // 5 à esquerda: LGGLLG
    const bits = '101' + d.slice(1, 7).map((x, i) => (par[i] === 'L' ? L[x] : [...inv(L[x])].reverse().join(''))).join('') + '01010' + d.slice(7).map((x) => inv(L[x])).join('') + '101';
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
    const draw = () => { g.fillStyle = '#ddd'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#111'; [...bits].forEach((b, i) => b === '1' && g.fillRect(355 + i * 6, 220, 6, 280)); };
    draw(); setInterval(draw, 100);
    navigator.mediaDevices.getUserMedia = async (q) => { window.__cam = q.video.facingMode; return (window.__stream = c.captureStream(15)); };
  });
  const asked = []; let off = { status: 200, body: { product: { product_name: 'Leite Meio-Gordo', brands: 'Mimosa', serving_quantity: 250, serving_quantity_unit: 'ml', nutriments: { proteins_100g: 3.3, 'energy-kcal_100g': 48 } } } };
  await p.route('https://world.openfoodfacts.org/**', (r) => { asked.push(r.request().url()); return off ? r.fulfill({ status: off.status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(off.body) }) : r.abort(); });
  const g0 = parseInt(await p.textContent('.protein .big'));
  await p.click('[data-action=scan]'); await p.waitForTimeout(150); await p.screenshot({ path: `${out}/x-codigo.png` });
  await p.waitForSelector('.scan-v', { timeout: 15000 });
  ok(asked.length === 1 && asked[0].includes('/5601049132995?'), 'código: lido pela câmara'); ok((await p.evaluate(() => window.__cam)) === 'environment', 'código: câmara de trás');
  ok(await p.evaluate(() => window.__stream.getTracks().every((t) => t.readyState === 'ended')), 'código: a câmara desliga-se depois de ler');
  await p.fill('.edit [name=n]', '500'); ok(/^17 g/.test(await p.textContent('.scan-v')), 'código: os valores seguem a quantidade'); await p.screenshot({ path: `${out}/x-codigo-valores.png` });
  await p.click('.edit .btn.primary'); ok(parseInt(await p.textContent('.protein .big')) === g0 + 17, 'código: entra no dia');
  await p.click('[data-action=list]'); await p.click('[data-own]'); await p.click('.modal [data-close]');
  ok(parseInt(await p.textContent('.protein .big')) === g0 + 34 && !!(await p.$('[data-action=own]')), 'comida: o que já leu fica a um toque');
  off = { status: 404, body: { status: 0 } };
  await p.click('[data-action=scan]'); await p.waitForSelector('#scHand', { timeout: 15000 }); await p.click('#scHand'); ok(!!(await p.$('.edit [name=kcal]')), 'código: o que falta escreve-se à mão'); await p.click('.modal [data-close]');
  off = null; await p.click('[data-action=scan]'); await p.waitForSelector('#scAgain', { timeout: 15000 }); ok(/internet/.test(await p.textContent('#sc')), 'código: sem rede diz porquê'); await p.click('.modal [data-close]');
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('sem câmara')); });
  await p.click('[data-action=scan]'); await p.waitForFunction(() => /não abriu/.test(document.querySelector('#scMsg')?.textContent ?? ''));
  await p.fill('.scan-f input', '5601049132996'); await p.click('.scan-f .btn'); ok(/não está certo/.test(await p.textContent('#scMsg')), 'código: número errado é avisado'); await p.click('.modal [data-close]');
  // ---- peso e fita
  await go(p, '#/body');
  await p.click('.btn[data-action=weigh]'); await p.fill('.edit [name=kg]', '86.4'); await p.click('.edit .btn.primary');
  ok((await st(p)).profile.weightKg === 86.4, 'peso: registar');
  await p.click('.li[data-action=weigh]'); await p.click('#shDel');
  let s = await st(p); ok(s.weights.length === 12 && s.deleted[`w:${key()}`], 'peso: apagar'); await undo(p);
  s = await st(p); ok(s.weights.length === 13 && !s.deleted?.[`w:${key()}`], 'peso: anular');
  await go(p, '#/body/tape');
  await p.click('.li[data-action=measure]'); await p.fill('.edit [name=waist]', '85'); await p.click('.edit .btn.primary');
  s = await st(p); ok(s.measures.length === 2 && s.measures[1].waist === 85, 'fita: corrigir uma medição');
  // ---- sono
  await go(p, '#/sleep');
  await p.click('.h-row [data-action=night]'); await p.fill('.edit [name=h]', '7.5'); await p.click('.edit [data-pick=feel][data-v="2"]'); await p.click('.edit .btn.primary');
  s = await st(p); ok(s.sleep.some((x) => x.date === key(-1) && x.h === 7.5 && x.feel === 2), 'sono: corrigir ontem com meias horas');
  // ---- histórico
  await go(p, '#/progress/history');
  const n0 = s.history.length, xp0 = s.xp;
  while (!(await p.$('[data-action=session]'))) await p.click('[data-month="-1"]');
  await p.click('[data-action=session]'); await p.screenshot({ path: `${out}/x-treino.png` }); await p.click('#sDel');
  s = await st(p); ok(s.history.length === n0 - 1 && s.xp === xp0 - 200, 'treino: apagar tira o XP'); await undo(p);
  s = await st(p); ok(s.history.length === n0 && s.xp === xp0, 'treino: anular');
  // ---- férias marcadas para a frente, e desmarcar
  await go(p, '#/train/pause');
  for (const k of [key(3), key(12)]) { if (!(await p.$(`[data-k="${k}"]`))) await p.click('[data-month="1"]'); await p.click(`[data-k="${k}"]`); }
  await p.screenshot({ path: `${out}/x-ferias.png`, fullPage: true });
  await p.click('[data-action=save]'); await p.waitForSelector('.hero');
  s = await st(p); ok(s.away.from === key(3) && s.away.until === key(12) && s.usedShields.filter((d) => d > key()).length === 10, 'férias: datas guardadas');
  ok(!/Férias/.test(await p.textContent('.hero')), 'férias: ainda não começaram, o Hoje é normal');
  await go(p, '#/train/pause'); await p.click('[data-action=end]');
  s = await st(p); ok(!s.away && !s.usedShields.some((d) => d > key()), 'férias: desmarcar');
  // ---- IA simulada
  const sent = []; let reply = () => ({ status: 200, body: {} });
  await p.route('https://generativelanguage.googleapis.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    sent.push({ m: r.request().method(), u: r.request().url(), k: r.request().headers()['x-goog-api-key'], body: r.request().postData() });
    const a = reply(); return r.fulfill({ status: a.status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(a.body) });
  });
  const text = (o) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } });
  const img = path.join(__dirname, '../public/icon-512.png');
  await go(p, '#/food'); await p.click('[data-action=photo]');
  ok(!!(await p.$('.modal a[href="#/settings/ai"]')), 'IA: sem chave explica e leva às definições');
  await go(p, '#/settings/ai'); reply = () => ({ status: 400, body: { error: { message: 'API key not valid.' } } });
  await p.fill('#aiKey', 'AQ.chave-falsa-0123456789'); await p.click('#keyForm button'); await p.waitForSelector('#keyForm button:enabled');
  ok(!(await p.evaluate(() => localStorage.getItem('bombado.gemini'))), 'IA: chave errada não se guarda');
  reply = () => ({ status: 200, body: { name: 'm' } }); await p.click('#keyForm button'); await p.waitForSelector('[data-action=keyDel]');
  ok(!JSON.stringify(await st(p)).includes('chave-falsa'), 'IA: a chave fica fora dos dados');
  await p.screenshot({ path: `${out}/x-ia-ligada.png`, fullPage: true });
  await go(p, '#/food'); await p.click('[data-action=photo]'); reply = () => text({ items: [{ name: 'Arroz de pato', grams: 250, protein_g: 22, kcal: 480 }, { name: 'Salada', grams: 60, protein_g: 1, kcal: 15 }] });
  await p.locator('.modal input[type=file]').first().setInputFiles(img); await p.waitForSelector('.ph-row', { timeout: 15000 });
  await p.screenshot({ path: `${out}/x-foto-comida.png` });
  await p.locator('.ph-x').nth(1).click(); await p.fill('.ph-g', '25'); await p.click('#phOk');
  s = await st(p); ok(s.food[key()].custom.some((c) => c.g === 25 && c.name.startsWith('Arroz')) && !s.food[key()].custom.some((c) => c.name.startsWith('Salada')), 'IA: foto da comida corrigida e guardada');
  await go(p, '#/body/photos'); const before = sent.length;
  await p.locator('input[data-part=upper]').first().setInputFiles(img); await p.waitForSelector('[data-opt=ai]', { timeout: 15000 });
  ok(sent.length === before, 'IA: nada sai antes do aviso'); await p.screenshot({ path: `${out}/x-aviso.png` });
  await p.click('.modal [data-close]'); await p.waitForTimeout(300);
  ok(sent.length === before && !(await st(p)).physique.length, 'IA: cancelar não envia nem guarda');
  await p.locator('input[data-part=upper]').first().setInputFiles(img); await p.click('[data-opt=keep]'); await p.waitForSelector('.shot');
  ok(sent.length === before && (await st(p)).physique.length === 1, 'IA: guardar só a foto não envia');
  reply = () => text({ usable: true, problem: '', shoulders: 5, chest: 6, arm: 4, abs: 5, weak: 'arm', summary: 'Peito já se nota. Faltam braços para equilibrar.', tips: ['Faz chin-ups devagar.', 'Junta flexões diamante.'] });
  await p.locator('input[data-part=upper]').first().setInputFiles(img); await p.click('[data-opt=ai]'); await p.waitForSelector('.mrow', { timeout: 15000 });
  s = await st(p); ok(s.physique.length === 1 && s.physique[0].ai.scores.arm === 4 && s.physique[0].focus.length > 0, 'IA: avaliação guardada e liga ao plano');
  await p.screenshot({ path: `${out}/x-corpo-ia.png`, fullPage: true });
  reply = () => ({ status: 429, body: { error: { message: 'quota' } } });
  await p.locator('input[data-part=upper]').first().setInputFiles(img); await p.click('[data-opt=ai]'); await p.waitForSelector('#byHand', { timeout: 15000 });
  ok((await st(p)).physique[0].ai.scores.arm === 4, 'IA: sem limite, oferece as linhas e não perde a avaliação anterior');
  ok(sent.every((r) => !r.u.includes('chave')), 'IA: a chave nunca vai no endereço');
  // ---- botão voltar e endereços antigos
  await go(p, '#/settings'); await p.click('a[href="#/settings/help"]'); await p.waitForTimeout(150); await p.click('.back'); await p.waitForTimeout(150);
  ok((await p.evaluate(() => location.hash)) === '#/settings', 'voltar sobe um nível');
  for (const [a, z] of [['profile/block', 'reels/block'], ['pt', 'body'], ['profile', 'settings'], ['profile/sleep', 'sleep']]) { await go(p, `#/${a}`); const h = await p.evaluate(() => location.hash); ok(h === `#/${z}`, `endereço antigo ${a}: ${h}`); }
  await p.context().close();

  // ---- fotografar tudo, com e sem dados, e procurar o que sai do ecrã
  const routes = ['', 'train', 'train/exercises', 'train/ex/pushup', 'train/ex/plank', 'train/levels', 'train/plan', 'train/pause', 'food', 'body', 'body/tape', 'body/photos', 'progress', 'progress/history', 'progress/awards', 'search', 'settings/news', 'progress/recap/2026', 'reels', 'reels/block', 'reels/rules', 'sleep', 'sleep/alarm', 'sleep/bed', 'settings', 'settings/session', 'settings/reminders', 'settings/ai', 'settings/data', 'settings/help'];
  await Promise.all([[true, null, 'c'], [false, null, 'v'], [true, { width: 340, height: 700 }, 'p']].map(async ([full, size, tag]) => {
    const q = await open(full, true, size ?? undefined);
    for (const r of routes) {
      await go(q, `#/${r}`); await q.waitForTimeout(500);
      const wide = await q.evaluate(() => { const w = innerWidth; const l = [...document.querySelectorAll('#app *')].filter((e) => { if (e.closest('.tabs, svg, .path')) return false; const b = e.getBoundingClientRect(); return b.width && (b.right > w + 1 || b.left < -1); }); return l.slice(0, 2).map((e) => e.className || e.tagName); });
      if (wide.length) ok(false, `${tag} ${r || 'hoje'}: sai do ecrã ${wide}`);
      const small = await q.evaluate(() => [...document.querySelectorAll('#app button, #app a.btn, #app a.row-item, #app .tabs a')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height < 40; }).slice(0, 3).map((e) => e.className + ' ' + e.textContent.trim().slice(0, 20)));
      if (small.length && tag === 'c') console.log('     pequeno', r || 'hoje', small);
      await q.screenshot({ path: `${out}/${tag}-${(r || 'hoje').replace(/\//g, '-')}.png`, fullPage: true });
    }
    await q.context().close();
  }));
  console.log(bad.length ? `FALHAS:\n${bad.join('\n')}` : 'ecrãs ok');
  await b.close(); process.exit(bad.length ? 1 : 0);
})();
