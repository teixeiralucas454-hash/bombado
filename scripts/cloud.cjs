// Conta e cópias com a nuvem simulada: juntar, repor uma cópia, apagar tudo, abrir sem rede; e sonecas de outros dias.
// Uso: node scripts/cloud.cjs [url]
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'https://localhost:4173/', SB = 'sb-jgsteezztwmldoputxpz-auth-token';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const user = { id: 'u1', email: 'teste@bombado.app', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const exp = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp, role: 'authenticated' })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
const work = (d, xp = 100) => ({ date: `${d}T10:00:00.000Z`, kind: 'push', xp, reps: 9, minutes: 5, perfect: false, complete: true, bestCombo: 3, sets: [{ ex: 'pushup', done: 9, target: 9 }] });
const data = (at, days, xp) => ({ v: 1, profile: { name: 'Teste', maxPush: 12, maxPull: 2, days: [1, 3], gymDays: [], dumbbells: false, weightKg: 85 }, settings: { sound: false, voice: false, vibrate: false, model: 'lite', restSec: 90, warmup: true, remindHour: 19, minPerRep: 2, tour: true }, xp, slots: {}, bests: {}, totals: {}, history: days.map((d) => work(d)), checkins: [], achievements: {}, shields: 0, usedShields: [], titles: [], title: null, quests: null, physique: [], weights: [], backupAt: null, habits: {}, bossClaimed: [], screenSpent: 0, ledger: 1, chains: 1, screenUntil: null, sleep: [], pain: [], food: {}, measures: [], away: null, updatedAt: at });
(async () => {
  const b = await chromium.launch(), bad = [];
  const ok = (c, m) => { console.log(c ? 'ok   ' : 'FALHA', m); if (!c) bad.push(m); };
  const open = async (local, remote) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'], ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await ctx.newPage();
    const cloud = { data: remote, up: true, puts: 0 };
    p.on('pageerror', (e) => ok(false, `erro: ${e.message}`));
    await ctx.route('https://jgsteezztwmldoputxpz.supabase.co/**', (r) => {
      const q = r.request(), m = q.method();
      if (!cloud.up) return r.abort();
      if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: H });
      if (q.url().includes('/rest/v1/progress')) {
        if (m === 'POST') { cloud.data = JSON.parse(q.postData()).data; cloud.puts++; return r.fulfill({ status: 201, headers: H, body: '' }); }
        return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify(cloud.data ? [{ data: cloud.data }] : []) });
      }
      return r.fulfill({ status: 200, headers: H, contentType: 'application/json', body: JSON.stringify(user) });
    });
    await p.addInitScript(([k, s, d]) => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); localStorage.setItem(k, s); if (d) localStorage.setItem('bombado.v1', d); }, [SB, JSON.stringify(session), local && JSON.stringify(local)]);
    return { p, cloud, st: () => p.evaluate(() => JSON.parse(localStorage.getItem('bombado.v1') ?? 'null')) };
  };
  const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

  const joins = async () => {
    const { p, cloud, st } = await open(data('2026-12-10T00:00:00Z', ['2026-12-01'], 100), data('2026-12-12T00:00:00Z', ['2026-12-02'], 200));
    await p.goto(url);
    ok(await until(async () => (await st()).history.length === 2 && cloud.data.history.length === 2), 'nuvem: junta os treinos dos dois lados');
    // Repor uma cópia com menos treinos: fica a cópia, aqui e na nuvem.
    await p.goto(`${url}#/settings/data`);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-action=import]')]);
    await fc.setFiles({ name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data('2026-11-01T00:00:00Z', ['2026-10-30'], 50))) });
    const n = cloud.puts; await p.click('.modal .btn.danger, .modal .btn.primary');
    ok(await until(() => cloud.puts > n), 'cópia: enviada à nuvem'); await p.waitForTimeout(500);
    ok((await st()).history.length === 1 && cloud.data.history[0].date.startsWith('2026-10-30') && cloud.data.history.length === 1, 'cópia: a nuvem não traz de volta o que se quis desfazer');
    ok(await until(async () => !(await p.evaluate(() => localStorage.getItem('bombado.force')))), 'cópia: depois volta a juntar normalmente');
    // Apagar tudo.
    await p.evaluate(() => localStorage.setItem('bombado.gemini', 'x')); await p.goto(`${url}#/settings/data`); await p.click('[data-action=reset]');
    ok(/nuvem fica lá/.test(await p.textContent('.modal')), 'apagar: explica o que fica na nuvem');
    const was = cloud.puts; await p.click('.modal .btn.danger'); await p.waitForTimeout(4500);
    const left = await p.evaluate(() => Object.keys(localStorage));
    ok(!(await st())?.profile && !left.some((k) => k.startsWith('sb-') || k === 'bombado.gemini'), `apagar: não volta sozinho (${left})`);
    ok(cloud.puts === was && cloud.data.history.length === 1, 'apagar: a nuvem não é estragada');
    await p.context().close();
  };
  const offline = async () => {
    const { p, cloud, st } = await open(data('2026-12-12T00:00:00Z', ['2026-12-02'], 200), data('2026-12-10T00:00:00Z', ['2026-12-01'], 100));
    cloud.up = false; await p.goto(`${url}#/settings/data`);
    await p.waitForFunction(() => /conta|Entras/i.test(document.querySelector('#account')?.textContent ?? '')); await p.waitForTimeout(1500);
    ok(!(await p.$('#account #pass')), 'sem rede: não pede para criar conta outra vez');
    cloud.up = true; await p.evaluate(() => window.dispatchEvent(new Event('online')));
    ok(await until(async () => cloud.data.history.length === 2 && (await st()).history.length === 2), 'sem rede: sincroniza sozinha quando a rede volta');
    // Sonecas de um dia que já passou.
    const y = await p.evaluate(() => { const d = new Date(Date.now() - 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
    await p.goto(`${url}#/sleep`); await p.click('.h-row [data-action=night]'); await p.click('[data-nadd]'); await p.click('[data-nap="20"]');
    ok((await st()).naps?.[y]?.[0] === 20, 'soneca: juntar a ontem');
    await p.click(`.li[data-k="${y}"]`); await p.click('[data-nd="0"]'); ok(!(await st()).naps[y].length, 'soneca: apagar a de ontem');
    await p.click('.toast.undo button'); ok((await st()).naps[y].length === 1, 'soneca: anular');
    await p.context().close();
  };
  await Promise.all([joins(), offline()]);
  console.log(bad.length ? `FALHAS:\n${bad.join('\n')}` : 'conta ok');
  await b.close(); process.exit(bad.length ? 1 : 0);
})();
