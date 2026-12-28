// Fotos do físico: escondidas por defeito, olho mostra e esconde, substituir e apagar. Uso: node scripts/photos.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'https://localhost:4173/';
const out = process.argv[3] || 'screens';
const day = new Date().toISOString();
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const fails = [];
  const ok = (c, m) => { console.log(c ? 'ok   ' : 'FALHA', m); if (!c) fails.push(m); };
  page.on('pageerror', (e) => fails.push('pageerror ' + e.message));
  await page.goto(url);
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => { for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage[k]); if (v && v.physique) return { k, v }; } catch {} } return null; });
  // Preenche o ecrã inicial para haver estado guardado
  for (const [n, v] of Object.entries({ name: 'Teste', maxPush: '15', maxPull: '2', h: '186', w: '85', a: '25' })) await page.fill(`input[name=${n}]`, v);
  await page.click('#ob button');
  await page.waitForSelector('.hero');
  const s = await st();
  ok(!!s, 'há estado guardado');
  // Imagem sem corpo: a app oferece a marcação à mão; aqui semeia-se a avaliação diretamente
  await page.evaluate(({ k, day }) => {
    const v = JSON.parse(localStorage[k]);
    v.physique = [{ date: day, vtaper: 1.4, arm: 0.3, thigh: 0.5, shoulderTilt: 1, hipTilt: 1, photoId: 'pA', photoIdLower: 'pB' }];
    localStorage[k] = JSON.stringify(v);
  }, { k: s.k, day });
  await page.goto(url + '#/body/photos');
  await page.reload();
  await page.waitForSelector('.shot');
  ok((await page.locator('.shot').count()) === 2, 'duas fotos na galeria');
  ok((await page.locator('.veil img').count()) === 0, 'escondidas por defeito');
  await page.screenshot({ path: `${out}/fotos-escondidas.png`, fullPage: true });
  // Semeia as imagens com o próprio módulo de armazenamento
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 400;
    const g = c.getContext('2d'); g.fillStyle = '#467'; g.fillRect(0, 0, 300, 400);
    const db = await new Promise((r, j) => { const q = indexedDB.open('bombado-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('photos'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
    const store = 'photos';
    await new Promise((r, j) => { const t = db.transaction(store, 'readwrite'); const o = t.objectStore(store); for (const id of ['pA', 'pB']) o.keyPath ? o.put({ [o.keyPath]: id, data: c.toDataURL() }) : o.put(c.toDataURL(), id); t.oncomplete = r; t.onerror = () => j(t.error); });
    db.close();
  }).catch((e) => fails.push('semear: ' + e.message));
  const eye = page.locator('.shot .veil-eye').first();
  await eye.click(); await page.waitForTimeout(300);
  ok((await page.locator('.shot .veil.shown img').count()) === 1, 'o olho mostra só essa');
  await page.screenshot({ path: `${out}/fotos-visivel.png`, fullPage: true });
  await eye.click();
  ok((await page.locator('.veil img').count()) === 0, 'o olho volta a esconder');
  await page.locator('[data-action=delPhoto]').first().click();
  await page.click('[data-close]');
  ok((await page.locator('.shot').count()) === 2, 'cancelar não apaga');
  await page.locator('[data-action=delPhoto]').first().click();
  await page.click('[data-opt=yes]'); await page.waitForTimeout(500);
  ok((await page.locator('.shot').count()) === 1, 'apagar tira a foto');
  const v = (await st()).v;
  ok(v.physique[0].photoId === '' && v.physique[0].vtaper === null && v.physique[0].thigh === 0.5, 'saem só as medidas dessa foto');
  ok(v.photosDeleted?.includes('pA'), 'a nuvem não a traz de volta');
  await page.reload(); await page.waitForTimeout(800);
  ok((await page.locator('.shot').count()) === 1, 'continua apagada depois de reabrir');
  // Substituir: a nova entra na mesma avaliação e a antiga sai do telemóvel
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action=swapPhoto][data-id=pB]')]);
  await pick.setFiles(require('path').join(__dirname, '../public/icon-512.png'));
  await page.waitForSelector('.marker circle', { timeout: 60000 }).then(() => page.click('[data-mk=ok]')).catch(() => fails.push('marcação não abriu'));
  await page.waitForFunction(() => { const v = JSON.parse(localStorage.getItem('bombado.v1')); return v.physique[0].photoIdLower !== 'pB'; }, null, { timeout: 40000 }).catch(() => {});
  const v2 = (await st()).v;
  ok(v2.physique.length === 1 && v2.physique[0].photoIdLower && v2.physique[0].photoIdLower !== 'pB', 'substituir troca a foto na mesma avaliação');
  const left = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open('bombado-photos', 1); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').getAllKeys(); g.onsuccess = () => r(g.result); }; }));
  ok(left.length === 1 && !left.includes('pB') && !left.includes('pA'), 'as antigas saíram do telemóvel: ' + left);
  await page.screenshot({ path: `${out}/fotos-substituida.png`, fullPage: true });
  // Tirar com temporizador, com a anterior por cima, e repetir
  await page.click('details.help summary'); await page.click('[data-action=shoot][data-part=lower]');
  await page.waitForSelector('[data-s=go]'); ok(!(await page.$('.shoot .ghost')), 'temporizador: a foto anterior só aparece se ele pedir');
  await page.click('[data-s=ghost]'); await page.waitForSelector('.shoot .ghost'); await page.click('[data-s=wait][data-n="5"]');
  await page.screenshot({ path: `${out}/fotos-camara.png` });
  await page.click('[data-s=go]'); await page.waitForTimeout(1200); await page.click('[data-s=stop]'); await page.click('[data-s=go]');
  await page.waitForSelector('[data-s=use]', { timeout: 9000 }); await page.screenshot({ path: `${out}/fotos-tirada.png` });
  await page.click('[data-s=again]'); ok(!(await page.$('.taken')), 'temporizador: tirar outra'); await page.click('[data-s=go]');
  await page.click('[data-s=use]', { timeout: 9000 }); ok(!(await page.$('.shoot')), 'temporizador: usar fecha a câmara');
  await page.waitForSelector('.marker circle', { timeout: 60000 }).then(() => page.click('[data-mk=ok]')).catch(() => fails.push('temporizador: marcação não abriu'));
  await page.waitForFunction((old) => JSON.parse(localStorage.getItem('bombado.v1')).physique.some((l) => l.photoIdLower && l.photoIdLower !== old), v2.physique[0].photoIdLower, { timeout: 40000 }).catch(() => fails.push('temporizador: não guardou'));
  await page.waitForTimeout(500); await page.click('details.help summary'); await page.click('[data-action=shoot][data-part=upper]'); await page.waitForSelector('[data-s=go]');
  ok(!(await page.$('[data-s=ghost]')), 'temporizador: sem foto anterior não a oferece'); await page.click('[data-s=close]'); ok(!(await page.$('.shoot')), 'temporizador: fechar');
  // Vídeo: duas fotos de meses diferentes
  await page.evaluate(async () => {
    const v = JSON.parse(localStorage.getItem('bombado.v1')), one = (date, photoId) => ({ date, vtaper: null, arm: null, thigh: null, shoulderTilt: 0, hipTilt: 0, focus: [], photoId });
    v.physique = [one('2026-10-10T10:00:00Z', 'v1'), one('2026-11-10T10:00:00Z', 'v2')];
    localStorage.setItem('bombado.v1', JSON.stringify(v));
    const db = await new Promise((r) => { const q = indexedDB.open('bombado-photos', 1); q.onsuccess = () => r(q.result); });
    await new Promise((r) => { const t = db.transaction('photos', 'readwrite'); for (const [id, cor] of [['v1', '#a55'], ['v2', '#5a5']]) { const c = document.createElement('canvas'); c.width = 300; c.height = 400; const g = c.getContext('2d'); g.fillStyle = cor; g.fillRect(0, 0, 300, 400); t.objectStore('photos').put(c.toDataURL('image/jpeg'), id); } t.oncomplete = r; });
    db.close();
  });
  await page.reload(); await page.click('[data-action=video]');
  await page.waitForSelector('.bodyvid', { timeout: 30000 }).catch(() => {});
  const vid = await page.evaluate(async () => { const e = document.querySelector('.bodyvid'); if (!e) return null; const b = await (await fetch(e.src)).blob(); await e.play().catch(() => {}); return { size: b.size, type: b.type, w: e.videoWidth, h: e.videoHeight }; });
  ok(vid && vid.size > 5000 && vid.w === 720 && vid.h === 1280, 'vídeo das fotos: ' + JSON.stringify(vid));
  await page.waitForTimeout(700); await page.screenshot({ path: `${out}/fotos-video.png` });
  await page.click('.modal [data-close]'); ok(!(await page.$('.modal')), 'vídeo: fecha');
  await page.click('[data-action=video]'); await page.click('.modal [data-close]'); await page.waitForTimeout(500);
  ok(!(await page.$('.modal')), 'vídeo: cancelar a meio não deixa nada preso');
  console.log(fails.length ? 'FALHAS:\n' + fails.join('\n') : 'fotos ok');
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
