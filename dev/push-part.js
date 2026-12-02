
// ---------- Notifications push (iPhone/iPad : appli ouverte depuis l'écran d'accueil, iOS 16.4 ou plus) ----------
// L'abonnement de l'appareil est rangé dans Firestore (pushSubs/{joueur}/subs) par sync.js. Le service du VPS
// envoie une notification pour chaque nouvelle destinée à ce joueur, et une de bienvenue à l'activation.
// Si les notifications étaient actives sur cet appareil et ont disparu sans qu'on les coupe (iOS le fait parfois),
// l'appli tente de les rétablir seule à l'ouverture ; si elle n'y arrive pas, un bandeau en haut de l'accueil le signale.
const pushView = { st: null, busy: false, msg: '' };
const PUSH_FLAG = 'rp-push-on';
const pushFlag = v => { try { if (v === undefined) return localStorage.getItem(PUSH_FLAG) === '1'; v ? localStorage.setItem(PUSH_FLAG, '1') : localStorage.removeItem(PUSH_FLAG); } catch { return false; } };
let pushHealAt = 0;
const refreshPush = async (heal) => {
  if (heal && window.RP_SYNC?.pushHeal && Date.now() - pushHealAt > 60e3) { pushHealAt = Date.now(); try { await RP_SYNC.pushHeal(); } catch {} }
  try { pushView.st = window.RP_SYNC?.pushState ? await RP_SYNC.pushState() : 'unsupported'; } catch { pushView.st = 'unsupported'; }
  if (pushView.st === 'on') pushFlag(true);
  if (current === 'home') go('home');
};
const pushLost = () => pushView.st === 'off' && pushFlag();
// Bandeau en haut de l'accueil quand les notifications se sont coupées toutes seules.
new MutationObserver(() => {
  const v = document.getElementById('view'); if (!v || current !== 'home' || !pushLost() || document.getElementById('push-lost')) return;
  const h = v.querySelector('header'); if (!h) return;
  h.insertAdjacentHTML('afterend', `<p class="push-lost" id="push-lost">${icon('bell')}<span>Les notifications se sont coupées sur cet appareil (cela arrive parfois tout seul sur iPhone).</span><button type="button" class="btn" id="push-on">Les réactiver</button></p>`);
}).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPush(true); });
window.RP_PUSH = {
  refresh: refreshPush,
  html: () => {
    const st = pushView.st; if (!st) return '';
    const body = {
      unsupported: `<p class="reserved">Notifications : sur iPhone ou iPad, ouvre S9 Interact' depuis son icône sur l'écran d'accueil (iOS 16.4 ou plus) pour pouvoir les activer.</p>`,
      denied: `<p class="reserved">Notifications refusées sur cet appareil. Pour les réactiver : Réglages › Notifications › S9 Interact'.</p>`,
      off: `<button type="button" class="btn" id="push-on" ${pushView.busy ? 'disabled' : ''}>${icon('bell')}${pushView.busy ? 'Activation…' : 'Activer les notifications sur cet appareil'}</button>`,
      on: `<p class="reserved">${icon('bell')} Notifications activées sur cet appareil ✓ <button type="button" class="link ico-btn" id="push-off" title="Désactiver" aria-label="Désactiver les notifications">${icon('minus')}</button></p>`,
    }[st];
    return `<div class="push-set" style="margin-top:1rem">${body}${pushView.msg ? `<p class="reserved">${esc(pushView.msg)}</p>` : ''}</div>`;
  },
};
document.addEventListener('click', async e => {
  const on = e.target.closest('#push-on'), off = e.target.closest('#push-off'); if (!on && !off) return;
  pushView.busy = true; pushView.msg = '';
  try {
    // iOS n'accepte la demande d'autorisation que pendant le geste : on l'appelle tout de suite, sans rien afficher avant.
    if (on) { await RP_SYNC.enablePush(); pushView.msg = 'C\'est fait : une notification de bienvenue va arriver d\'ici quelques secondes.'; }
    else { await RP_SYNC.disablePush(); pushFlag(false); }
  } catch (err) { console.error(err); pushView.msg = 'Impossible d\'activer les notifications : ' + (err.message || err); }
  pushView.busy = false; refreshPush();
});
