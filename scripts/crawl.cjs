// Carrega em TODOS os botões de todos os ecrãs, nas condições do WebView do Android (sem Web Speech API,
// com o plugin nativo simulado), e confirma que não há erros e que fica sempre uma saída que responde.
// Depois acaba uma série de cada exercício e o desbloqueio com câmara. Uso: node scripts/crawl.cjs [url] [pasta]
const { chromium, devices } = require('playwright');
const fs = require('fs');
const url = process.argv[2] || 'https://localhost:4173/';
const out = process.argv[3] || 'screens';
const part = process.argv[4] || 'tudo'; // botoes | exercicios | desbloqueio | tudo
fs.mkdirSync(out, { recursive: true });
const src = fs.readFileSync(__dirname + '/mock-native.cjs', 'utf8');
const mark = 'await page.addInitScript(';
const init = eval('(' + src.slice(src.indexOf(mark) + mark.length, src.indexOf('  const url = process.argv[2];')).trim().replace(/\);\s*$/, '') + ')');
const SEL = 'button, a[href], summary, input[type=checkbox], .day';

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const problems = [];
  let clicks = 0;
  const fresh0 = async () => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, permissions: ['camera'], serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.errs = [];
    page.on('pageerror', (e) => page.errs.push(e.message));
    await page.addInitScript(init);
    // O "Vai!" só fica 0,9 s no ecrã: um observador apanha-o sempre.
    await page.addInitScript(() => {
      window.__go = 0;
      new MutationObserver(() => {
        const v = document.querySelector('#hint')?.textContent === 'Vai!';
        if (v && !window.__on) window.__go++;
        window.__on = v;
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    return page;
  };
  const fresh = fresh0;
  const started = async (page) => {
    await page.waitForFunction(() => window.__go > (window.__seen ?? 0), null, { timeout: 30000, polling: 100 });
    await page.evaluate(() => (window.__seen = window.__go));
  };
  const visible = () =>
    [...document.querySelectorAll('button, a[href], summary, input[type=checkbox], .day')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.disabled;
    }).length;
  /** Há pelo menos um botão ou link que recebe mesmo o toque. */
  const alive = (page) =>
    page.evaluate(() => {
      window.scrollTo(0, 0);
      return [...document.querySelectorAll('button, a[href], .modal, label, input')].some((e) => {
        const r = e.getBoundingClientRect();
        if (!r.width || r.bottom < 0 || r.top > innerHeight) return false;
        const h = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 2, r.top + r.height / 2));
        return !!h && (e === h || e.contains(h));
      });
    });
  const click = async (page, i, scope) => {
    const els = page.locator(`${scope}:is(${SEL}):visible`);
    if (i >= (await els.count())) return null;
    const el = els.nth(i);
    const label = ((await el.textContent().catch(() => '')) || (await el.getAttribute('aria-label')) || '').trim().slice(0, 40);
    // Desativado, ou por baixo do painel de início da série: não é suposto responder.
    const idle = await el.evaluate((e) => {
      if (e.disabled) return true;
      const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!h && !e.contains(h) && !!h.closest('.panel.open');
    });
    if (idle) return label;
    await el.click({ timeout: 4000 }).catch((e) => problems.push(`não deu para tocar: "${label}" em ${page.url().split('#')[1]} ${e.message.split('\n').slice(0, 12).join(' / ')}`));
    clicks++;
    await page.waitForTimeout(350);
    return label;
  };
  const verify = async (page, where) => {
    if (page.errs.length) problems.push(`${where}: ${page.errs.join(' | ')}`);
    const err = await page.evaluate(() => localStorage.getItem('bombado.err'));
    if (err) problems.push(`${where}: registo ${err}`);
    if (!(await alive(page))) {
      problems.push(`${where}: SEM SAÍDA`);
      await page.screenshot({ path: `${out}/preso-${problems.length}.png` });
    }
  };

  const routes = ['#/', '#/train', '#/train/exercises', '#/train/levels', '#/train/plan', '#/train/pause', '#/food', '#/body', '#/body/tape', '#/body/photos', '#/progress', '#/progress/history', '#/progress/awards', '#/reels', '#/reels/block', '#/reels/rules', '#/sleep', '#/sleep/alarm', '#/sleep/bed', '#/settings', '#/settings/session', '#/settings/reminders', '#/settings/ai', '#/settings/data', '#/settings/help', '#/workout/full', '#/unlock/TikTok', '#/session/full'];
  // Vários ecrãs ao mesmo tempo, para não demorar 10 minutos.
  const pool = async (list, n, job) => {
    const q = [...list];
    await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const x = q.shift(); const open = [];
      const t = Date.now();
      await job(x, open).catch((e) => problems.push(`${x}: teste falhou ${e.message.split('\n')[0]}`));
      // Uma página esquecida continua a usar a câmara e o processador, e faz falhar as seguintes.
      for (const p of open) await p.context().close().catch(() => {});
      if (open.length) console.log(`${x}: ${Math.round((Date.now() - t) / 1000)} s`); } }));
  };
  if (part === 'botoes' || part === 'tudo') await pool(routes, 8, async (r) => {
    // Pose simulada: aqui testam-se botões, e o modelo verdadeiro sem placa gráfica ocupava o processador todo.
    const fresh = async () => { const p = await fresh0(); await p.addInitScript(() => (window.__bombadoPoseMock = { close() {}, detectForVideo: () => ({ landmarks: [] }) })); return p; };
    let page = await fresh();
    await page.goto(url + r);
    await page.waitForTimeout(r.includes('session') ? 4000 : 900);
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    const n = await page.evaluate(visible);
    await verify(page, r);
    await page.context().close();
    for (let i = 0; i < n; i++) {
      page = await fresh();
      await page.goto(url + r);
      await page.waitForTimeout(r.includes('session') ? 3000 : 700);
      await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      const label = await click(page, i, '');
      if (label !== null) {
        await verify(page, `${r} › "${label}"`);
        // Diálogo aberto: experimenta também cada botão lá dentro.
        const m = await page.locator(`.modal :is(${SEL}):visible`).count();
        for (let j = 0; j < m; j++) {
          if (j) {
            await page.context().close();
            page = await fresh();
            await page.goto(url + r);
            await page.waitForTimeout(r.includes('session') ? 3000 : 700);
            await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
            await click(page, i, '');
          }
          const l2 = await click(page, j, '.modal ');
          await verify(page, `${r} › "${label}" › "${l2}"`);
        }
      }
      await page.context().close();
    }
    console.log(`${r}: ${n} botões`);
  });
  const end = async () => {
    console.log(`${clicks} toques\n${problems.length ? [...new Set(problems)].join('\n') : 'sem problemas'}`);
    await browser.close();
    process.exit(problems.length ? 1 : 0);
  };
  if (part === 'botoes') return end();

  // Uma sessão completa de cada exercício, com a câmara ligada e "+1 rep".
  const page0 = await fresh();
  await page0.goto(url + '#/train/exercises');
  await page0.waitForSelector('.ex-go');
  const ids = await page0.$$eval('.ex-go', (a) => a.map((x) => x.getAttribute('href').split('/').pop()));
  await page0.context().close();
  if (part !== 'desbloqueio') await pool(ids, 2, async (id, open) => {
    const page = await fresh();
    open.push(page);
    // Sem o modelo de pose: sem placa gráfica ocupa o processador todo e só se media isso. O desbloqueio, em baixo, usa o verdadeiro.
    await page.addInitScript(() => (window.__bombadoPoseMock = { close() {}, detectForVideo: () => ({ landmarks: [] }) }));
    await page.goto(`${url}#/session/free/${id}`);
    let hold = false;
    for (let set = 0; set < 3; set++) {
      if (!set) await page.click('.panel.open [data-action=ready]', { timeout: 60000 });
      else {
        await page.click('.panel.open [data-action=skipRest]', { timeout: 8000 });
        await page.waitForTimeout(300);
        if (await page.$('.panel.open [data-action=ready]')) await page.click('.panel.open [data-action=ready]');
      }
      await started(page);
      const tap = page.locator('#tap:visible');
      hold = !(await tap.count());
      if (!hold) {
        await tap.click();
        await tap.click();
        const c = await page.textContent('#count');
        if (c !== '2') problems.push(`${id}: +1 rep mostra ${c}`);
      }
      await page.click('#endSet');
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(700);
    const h = await page.evaluate(() => location.hash);
    // Isometria sem ninguém à frente da câmara dá 0 s: não há nada para guardar e volta ao início.
    if (h !== (hold ? '#/' : '#/summary')) problems.push(`${id}: acabou em ${h}`);
    await verify(page, `acabar ${id}`);
    await page.context().close();
  });
  if (part !== 'desbloqueio') console.log(`${ids.length} exercícios acabados${problems.length ? '\n' + problems.join('\n') : ''}`);

  // O caso do Lucas: reels bloqueados, série completa com a câmara, fim automático 4 s depois.
  for (const hang of [false, true]) {
    const page = await fresh();
    await page.goto(url + '#/session/snack/Reels');
    if (hang) await page.evaluate(() => (window.__bombadoBlockerMock.status = () => new Promise(() => {})));
    await page.click('.panel.open [data-action=ready]', { timeout: 60000 });
    await started(page);
    if (!hang) await page.screenshot({ path: `${out}/c1-guia.png` });
    const target = Number((await page.textContent('#target')).replace(/\D/g, ''));
    for (let i = 0; i < target; i++) await page.click('#tap');
    await page.waitForTimeout(6500);
    const h1 = await page.evaluate(() => document.querySelector('.unlock h1')?.textContent);
    console.log(`desbloqueio (${target} reps, nativo ${hang ? 'pendurado' : 'normal'}): ${h1}`);
    if (!h1?.includes('min ganhos')) problems.push('desbloqueio não chegou ao fim');
    await verify(page, 'desbloqueio');
    await page.screenshot({ path: `${out}/c2-desbloqueio.png` });
    await page.click('text=Voltar ao início');
    await page.waitForSelector('.hero', { timeout: 5000 }).catch(() => problems.push('desbloqueio: voltar ao início não funciona'));
    await page.context().close();
  }
  await end();
})();
