// Notifications coupées toutes seules (iPhone) : à l'ouverture, l'abonnement est recréé sans rien demander si possible (sans
// nouvelle notification de bienvenue) ; sinon un bandeau en haut de l'accueil propose de les réactiver. Abonnement toujours là :
// réenregistré dans la base (si le service l'avait supprimé). Désactivation volontaire : pas de bandeau.
// Usage : python3 -m http.server 8765 (à la racine du dépôt), puis node dev/tests/notif-repare.js [largeur]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const MOCK = path.join(__dirname, 'mockfb'), W = +(process.argv[2] || 420);
const EMAIL = process.env.TEST_EMAIL || 'eden@test.fr', SEED = process.env.TEST_SEED ? JSON.parse(process.env.TEST_SEED) : { 'access/eden@test.fr': { player: 'eden', role: 'joueur' } };
let fails = 0; const ok = (c, l) => { console.log((c ? '  ok  ' : '  ÉCHEC ') + l); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  // Appareil simulé : autorisation donnée ; abonnement présent ou non ; recréation silencieuse possible ou refusée (geste exigé).
  const run = async (label, { sub, silent, flag, gone }) => {
    const ctx = await b.newContext({ viewport: { width: W, height: 900 } });
    await ctx.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ body: fs.readFileSync(path.join(MOCK, r.request().url().split('/').pop())), contentType: 'application/javascript' }));
    await ctx.route('**fonts.g**', r => r.fulfill({ body: '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(([sub, silent, flag, email, seed]) => {
      window.MOCK_EMAIL = email;
      localStorage.setItem('mockdb', JSON.stringify(seed));
      if (flag) localStorage.setItem('rp-push-on', '1');
      const mk = e => ({ endpoint: e, toJSON: () => ({ endpoint: e, keys: { p256dh: 'k', auth: 'a' } }), unsubscribe: async () => true });
      window.__sub = sub ? mk('https://push.example/ancien') : null; window.__gesture = false;
      const pm = { getSubscription: async () => window.__sub,
        subscribe: async () => { if (!silent && !window.__gesture) throw new Error('geste requis'); return (window.__sub = mk('https://push.example/nouveau')); } };
      const reg = { pushManager: pm };
      Object.defineProperty(navigator, 'serviceWorker', { value: { register: async () => reg, ready: Promise.resolve(reg), addEventListener() {} } });
      window.PushManager = function () {};
      window.Notification = { permission: 'granted', requestPermission: async () => { window.__gesture = true; return 'granted'; } };
    }, [sub, silent, flag, EMAIL, SEED]);
    await p.goto('http://localhost:8765/'); await p.waitForTimeout(500); if (await p.isVisible('#login-btn')) await p.click('#login-btn'); await p.waitForTimeout(2500);
    const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('mockdb') || '{}'));
    const subs = async () => Object.entries(await db()).filter(([k]) => k.startsWith('pushSubs/') && k.includes('/subs/')).map(([, v]) => v);
    console.log(label);
    return { p, ctx, db, subs };
  };

  let t = await run('Abonnement disparu, recréé sans rien demander', { sub: false, silent: true, flag: true });
  let S = await t.subs();
  ok(S.length === 1 && S[0].endpoint === 'https://push.example/nouveau' && S[0].welcomedAt, 'abonnement recréé et enregistré (sans bienvenue)');
  ok(await t.p.locator('#push-lost').count() === 0 && (await t.p.textContent('.push-set')).includes('Notifications activées'), 'pas de bandeau, notifications affichées comme actives');
  await t.ctx.close();

  t = await run('Abonnement disparu, iOS exige un geste', { sub: false, silent: false, flag: true });
  ok(await t.p.locator('#push-lost').count() === 1 && (await t.p.textContent('#push-lost')).includes('se sont coupées'), 'bandeau en haut de l\'accueil');
  ok(await t.p.evaluate(() => { const h = document.querySelector('#view header'); return h.nextElementSibling?.id === 'push-lost'; }), 'juste sous le titre');
  ok(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'pas de débordement horizontal');
  await t.p.click('#push-lost #push-on'); await t.p.waitForTimeout(1200);
  S = await t.subs();
  ok(S.length === 1 && S[0].endpoint === 'https://push.example/nouveau' && !S[0].welcomedAt, 'réactivées d\'un geste (avec bienvenue)');
  ok(await t.p.locator('#push-lost').count() === 0, 'bandeau parti');
  await t.ctx.close();

  t = await run('Abonnement toujours là, effacé côté service', { sub: true, silent: true, flag: true });
  S = await t.subs();
  ok(S.length === 1 && S[0].endpoint === 'https://push.example/ancien' && S[0].seenAt && !S[0].welcomedAt, 'réenregistré dans la base');
  await t.ctx.close();

  t = await run('Jamais activées sur cet appareil', { sub: false, silent: false, flag: false });
  ok(await t.p.locator('#push-lost').count() === 0 && await t.p.locator('.push-set #push-on').count() === 1, 'pas de bandeau, simple bouton d\'activation en bas');
  await t.ctx.close();
  console.log('erreurs :', errs.length ? errs : 'aucune'); if (errs.length || fails) process.exitCode = 1;
  await b.close();
})();
