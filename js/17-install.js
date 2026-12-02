// Strokes · Home-screen install, offline and phone alerts
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   12. INSTALLING – home-screen app on phones, and working offline
   ========================================================= */
let installPrompt = null;
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; bgRender(); });
window.addEventListener('appinstalled', () => { installPrompt = null; bgRender(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
  navigator.serviceWorker.register('/sw.js').catch(e => console.warn('Offline mode unavailable', e));

function signInMethods() {
  const u = cloud.user, lm = cloud.linkMsg ? `<p class="${/added|saved|check |texted/i.test(cloud.linkMsg) ? 'hint' : 'warn'}">${esc(cloud.linkMsg)}</p>` : '';
  const row = (label, val, k, pending) => `<li><div><b>${label}</b><div class="sub">${val ? esc(val) : pending ? 'Waiting for you to confirm ' + esc(pending) : 'Not added'}</div></div>
    ${val ? '<span class="chip good">Linked</span>' : `<button data-act="linkOpen" data-k="${k}">${pending ? 'Change' : 'Add ' + label.toLowerCase()}</button>`}</li>`;
  const form = cloud.link === 'email' ? `<form id="lkEmailForm" class="grid4" style="margin-top:8px"><label class="f">Email<input id="lkEmail" type="email" autocomplete="email" required></label>
      <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Add Email</button></label></form>`
    : cloud.link === 'phone' ? (cloud.linkCodeSent
      ? `<form id="lkCodeForm" class="grid4" style="margin-top:8px"><label class="f">Code from the text<input id="lkCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
          <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Verify</button></label></form>`
      : `<form id="lkPhoneForm" class="grid4" style="margin-top:8px"><label class="f">Mobile number<input id="lkPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(760) 555-1234" required></label>
          <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Text Me a Code</button></label></form>`) : '';
  return `<h3 style="margin-top:14px">Ways to Sign In</h3>
    <ul class="list">${row('Email', u.email, 'email', u.new_email)}${PHONE_SIGNIN || u.phone ? row('Phone', u.phone ? prettyPhone(u.phone) : '', 'phone') : ''}</ul>
    ${form}${lm}
    ${u.email || u.new_email ? `<details style="margin-top:6px"><summary>Set or change password</summary>
      <form id="lkPassForm" class="grid4" style="margin-top:8px"><label class="f">New password<input id="lkPass" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="f">Confirm password<input id="lkPass2" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Save Password</button></label></form></details>` : ''}`;
}
// Text-message sign-in is off until the texting service (Twilio) is upgraded. Flip to true to bring it back.
const PHONE_SIGNIN = false;
const methodSeg = () => !PHONE_SIGNIN ? '' : `<div class="seg seg2" role="group" aria-label="Sign in with" style="margin:0 0 12px;max-width:320px">
  ${[['email', 'Email'], ['phone', 'Phone']].map(([k, l]) => `<button type="button" class="${cloud.method === k ? 'on' : ''}" aria-pressed="${cloud.method === k}" data-act="authMethod" data-m="${k}">${l}</button>`).join('')}</div>`;
/* ---------- Phone alerts (web push) ----------
   Turning alerts on asks the phone for permission, then saves a "push subscription" (an address
   only this phone's browser can receive on) to the push_subs table. The database decides when
   something is due and /api/push delivers it. On iPhone this only works once Strokes is on the home screen. */
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!window.STROKES_CONFIG?.vapidPublicKey;
function pushState() {
  if (!pushOk()) return isIOS() && !isInstalled() ? 'ios' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && store.get('strokes-push') === 'on' ? 'on' : 'off';
}
const vapidBytes = k => { const b = atob((k + '='.repeat((4 - k.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function savePushSub(sub) {
  const j = sub.toJSON();
  const { error } = await cloud.sb.rpc('push_save', { ep: j.endpoint, key: j.keys.p256dh, secret: j.keys.auth });
  if (error) throw error;
}
async function pushOn() {
  if (!cloud.user) { location.hash = '#account'; return; }
  cloud.pushMsg = ''; cloud.pushBusy = true; render();
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { cloud.pushMsg = perm === 'denied' ? 'Alerts are blocked for Strokes. Turn them on in your phone\'s settings for this app, then try again.' : 'Alerts stay off.'; return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes(window.STROKES_CONFIG.vapidPublicKey) });
    await savePushSub(sub);
    store.set('strokes-push', 'on'); cloud.pushMsg = 'Alerts are on for this phone.';
  } catch (e) { console.error(e); cloud.pushMsg = 'Couldn\'t turn on alerts: ' + (e.message || e); }
  finally { cloud.pushBusy = false; render(); }
}
async function pushOff() {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await cloud.sb.from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch (e) { console.error(e); }
  store.set('strokes-push', null); cloud.pushMsg = 'Alerts are off for this phone.'; render();
}
// After signing in (maybe as someone else on this phone), point this phone's alerts at the right account
async function pushResave() {
  if (pushState() !== 'on' || !cloud.user) return;
  try { const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (sub) await savePushSub(sub); else store.set('strokes-push', null); }
  catch (e) { console.error(e); }
}
function alertsCard() {
  if (!cloud.user) return '';
  const st = pushState(), m = cloud.pushMsg && st !== 'blocked' ? `<p class="${/^Couldn|blocked/.test(cloud.pushMsg) ? 'warn' : 'hint'}">${esc(cloud.pushMsg)}</p>` : '';
  const body = st === 'on' ? '<p><span class="ok">✓ On for this phone.</span></p><button class="ghost" data-act="pushOff">Turn Off</button>'
    : st === 'off' ? `<button class="pri" data-act="pushOn" ${cloud.pushBusy ? 'disabled' : ''}>${cloud.pushBusy ? 'Turning on…' : 'Turn on alerts'}</button>`
    : st === 'blocked' ? '<p class="warn">Alerts are blocked for Strokes. Allow notifications for this site or app in your phone\'s settings, then come back here.</p>'
    : st === 'ios' ? '<p>On iPhone, alerts work once Strokes is on your home screen (see Get the app). Open it from there and turn them on here.</p>'
    : '<p>This browser can\'t show alerts. Try Chrome or Safari, or Strokes from your home screen.</p>';
  return `<section class="card" id="alerts"><h2>Phone Alerts</h2>
    <p class="hint" style="margin:0 0 10px">Get a notification 24 hours and 12 hours before a scheduled tee time, when someone joins or can't make your round, for friend requests and when round results are in.</p>
    ${body}${m}</section>`;
}
function viewAccount() {
  const installCard = `<section class="card">
    <h2>Get the App</h2>
    ${isInstalled() ? '<p><span class="ok">✓ Installed.</span> You\'re using Strokes as an app.</p>'
      : installPrompt ? '<p>Add Strokes to your home screen so it opens like an app, full screen, even with weak signal on the course.</p><button class="pri" data-act="install">Install Strokes</button>'
      : isIOS() ? `<p>On iPhone, open this page in <b>Safari</b>, then:</p>
          <ol><li>Tap the <b>Share</b> button (the square with an arrow pointing up).</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Strokes now has its own icon.</li></ol>`
      : `<p>Open your browser's menu (⋮ or ⋯) and choose <b>Install app</b> or <b>Add to Home screen</b>. On iPhone, use Safari's Share button, then <b>Add to Home Screen</b>.</p>`}
  </section>`;
  const msg = (cloud.msg ? `<p class="${/check your email|sent a confirmation|sent a new confirmation|created|updated|signed out|we texted/i.test(cloud.msg) ? 'hint' : 'warn'}">${esc(cloud.msg)}</p>` : '')
    + (cloud.typoFix && !cloud.user ? `<div class="row" style="margin-top:-4px"><button class="pri" data-act="typoUse">Use ${esc(cloud.typoFix)}</button><button class="ghost" data-act="typoKeep">No, ${esc(cloud.email)} Is Right</button></div>` : '')
    + (cloud.pendingEmail && !cloud.user && cloud.mode === 'signin' ? `<div class="resend"><p style="margin:0 0 4px"><b>Can't find it?</b></p>
        <ul class="hint" style="margin:0 0 10px;padding-left:18px"><li>It comes from <b>Strokes</b> with the subject <b>Confirm your Strokes account</b>.</li>
        <li>It can take up to 15 minutes to arrive, especially with Gmail.</li><li>Check <b>Spam</b>, <b>Promotions</b> and <b>Updates</b>. If it's in Spam, mark it "Not spam".</li></ul>
        <div class="row"><button data-act="resendConfirm" ${cloud.resendWait ? 'disabled' : ''}>${cloud.resendWait ? `Sent. Try again in ${cloud.resendWait}s` : 'Resend confirmation email'}</button>
        <button class="linkish" data-act="wrongEmail">Use a Different Email</button></div></div>` : '');
  let acct;
  if (!cloud.sb) acct = `<p>Accounts aren't switched on for this site yet, so everything saves on this device only.</p>
    <p class="hint">Site owner: add your Supabase project URL and anon key to <code>config.js</code>.</p>`;
  else if (cloud.recovery) acct = `<p>Choose a new password.</p>
    <form id="newPassForm" class="grid4"><label class="f">New password<input id="acNew" type="password" autocomplete="new-password" minlength="6" required></label>
    <label class="f">Confirm new password<input id="acNew2" type="password" autocomplete="new-password" minlength="6" required></label>
    <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Save Password</button></label></form>${msg}`;
  else if (cloud.user) acct = `<p>Signed in as <b>${esc(cloud.user.email || prettyPhone(cloud.user.phone))}</b>.</p>
    ${signInMethods()}
    <p class="hint" style="margin-top:0">Your players, rounds, handicap history and saved courses sync to every device where you sign in.</p>
    <div class="row" style="margin-top:12px"><button data-act="syncNow">Sync Now</button><button class="ghost" data-act="signOut">Sign Out</button></div>${msg}
    <div class="danger-zone row"><a href="#privacy">Privacy Policy</a><a href="#terms">Terms</a><button class="linkish danger end" data-act="deleteAccount">Delete My Account</button></div>`;
  else if (PHONE_SIGNIN && cloud.method === 'phone') acct = `${methodSeg()}<p>Sign in or create an account with your phone number. We'll text you a code; there's no password to remember.</p>
    ${cloud.codeSent ? `<form id="codeForm" class="grid4" style="margin-top:8px">
        <label class="f">Code from the text<input id="acCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
        <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Verify</button></label></form>
        <div class="row" style="margin-top:10px"><button class="ghost" data-act="phoneRestart">Use a Different Number</button><button class="ghost" data-act="phoneResend">Send a New Code</button></div>`
      : `<form id="phoneForm" class="grid4" style="margin-top:8px">
        <label class="f">Mobile number<input id="acPhone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(cloud.phone)}" placeholder="(760) 555-1234" required></label>
        <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Text Me a Code</button></label></form>
        <p class="hint">Message and data rates may apply.</p>`}${msg}`;
  else if (cloud.mode === 'signup') acct = `${methodSeg()}<p>Create an account to keep your games, players and handicap history on every device.</p>
    <form id="authForm" class="grid4" style="margin-top:8px">
      <label class="f">First name<input id="acFirst" autocomplete="given-name" maxlength="30" value="${esc(cloud.first || '')}" required></label>
      <label class="f">Last name<input id="acLast" autocomplete="family-name" maxlength="30" value="${esc(cloud.last || '')}" required></label>
      <label class="f">Email<input id="acEmail" type="email" autocomplete="email" value="${esc(cloud.email)}" required></label>
      <label class="f">Password<input id="acPass" type="password" autocomplete="new-password" minlength="6" required></label>
      <label class="f">Confirm password<input id="acPass2" type="password" autocomplete="new-password" minlength="6" required></label>
      <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Create Account</button></label>
    </form>
    <p class="hint">By creating an account you agree to the <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</p>
    <div class="row" style="margin-top:10px"><span class="hint" style="margin:0">Already have an account?</span><button class="ghost" data-act="mode" data-mode="signin">Sign In Instead</button></div>${msg}`;
  else acct = `${methodSeg()}<p>Sign in to keep your games, players and handicap history on every device. Set up a game on your computer, then open Strokes on your phone and it's there.</p>
    <form id="authForm" class="grid4" style="margin-top:8px">
      <label class="f">Email<input id="acEmail" type="email" autocomplete="email" value="${esc(cloud.email)}" required></label>
      <label class="f">Password<input id="acPass" type="password" autocomplete="current-password" minlength="6" required></label>
      <label class="f">&nbsp;<button class="pri" type="submit" ${cloud.busy ? 'disabled' : ''}>Sign In</button></label>
    </form>
    <div class="row" style="margin-top:10px"><button data-act="mode" data-mode="signup">Create Account</button><button class="ghost" data-act="reset">Forgot Password?</button></div>${msg}`;
  const pf = prof(), calc = calcIndex(sortedHistory());
  const pmsg = cloud.pmsg ? `<p class="${/saved/i.test(cloud.pmsg) && !/couldn/i.test(cloud.pmsg) ? 'hint' : 'warn'}">${esc(cloud.pmsg)}</p>` : '';
  const profileCard = `<section class="card" id="profile">
    <h2>Your Profile</h2>
    <p class="hint" style="margin:0 0 10px">This is the one place to change your name, handicap and Venmo. Your player in every round, the Pay tab and your friends all read from here.</p>
    <form id="profileForm" class="grid4">
      ${(([f0, l0]) => `<label class="f">First name<input id="pfFirst" value="${esc(f0)}" maxlength="30" autocomplete="given-name" required></label>
      <label class="f">Last name<input id="pfLast" value="${esc(l0)}" maxlength="30" autocomplete="family-name"${cloud.user ? ' required' : ''}></label>`)(hasFullName(pf) ? [pf.first, pf.last] : splitName(pf.name))}
      ${cloud.user ? `<label class="f">Username<input id="pfUser" value="${esc(pf.username)}" placeholder="e.g. alexn" maxlength="21" autocapitalize="none" autocomplete="off"></label>` : ''}
      <label class="f">Handicap index<input id="pfIdx" value="${pf.index == null ? '' : esc(showIdx(pf.index))}" inputmode="decimal" placeholder="e.g. 12.4"></label>
      <label class="f">Venmo username<input id="pfVenmo" value="${esc(pf.venmo)}" placeholder="@username" autocapitalize="none"></label>
      <label class="f">GHIN number (optional)<input id="pfGhin" value="${esc(pf.ghin)}" inputmode="numeric"></label>
      ${pf.ghin ? `<label class="f">&nbsp;<button type="button" class="ghost" data-act="checkGhin" data-g="${esc(pf.ghin)}">Check on GHIN</button></label>` : ''}
      <label class="f">&nbsp;<button class="pri" type="submit">Save Profile</button></label>
    </form>
    ${ghinNote ? `<p class="hint">${ghinNote}</p>` : ''}
    ${pf.ghinAt ? `<p class="hint">Index updated from GHIN ${esc(ago(pf.ghinAt))}.</p>` : ''}
    ${calc.index != null && calc.index !== pf.index ? `<p class="hint">Your scores on My handicap work out to <b style="color:var(--ink)">${esc(showIdx(calc.index))}</b>. <button class="linkish" data-act="applyIdx">Use That</button></p>` : ''}
    ${cloud.user ? `<label class="chk" style="margin-top:6px"><input type="checkbox" id="shareChk" data-share="1" ${S.shareRounds !== false ? 'checked' : ''}> Share my finished rounds with friends</label>
    <label class="chk"><input type="checkbox" id="findChk" data-findable="1" ${social.profile?.findable !== false ? 'checked' : ''}> Let people find me by searching my name</label>` : ''}
    ${pmsg}
  </section>`;
  if (store.get('strokes-league') && !links.groupName && cloud.sb && !links.leagueAsk) { links.leagueAsk = true;
    cloud.sb.rpc('league_by_code', { code: store.get('strokes-league') }).then(({ data }) => { const g = Array.isArray(data) ? data[0] : data; if (g) { links.groupName = `${g.owner_name || 'A friend'} invited you to the league ${g.name}`; bgRender(); } }); }
  if (store.get('strokes-group') && !links.groupName && cloud.sb && !links.groupAsk) { links.groupAsk = true;
    cloud.sb.rpc('group_by_code', { code: store.get('strokes-group') }).then(({ data }) => { const g = Array.isArray(data) ? data[0] : data; if (g) { links.groupName = `${g.owner_name || 'A friend'} invited you to the group ${g.name}`; bgRender(); } }); }
  const welcome = cloud.sb && !cloud.user && (links.ref || store.get('strokes-join') || store.get('strokes-joinplay') || store.get('strokes-group') || store.get('strokes-league'))
    ? `<div class="invite"><b>${links.ref ? `${esc(links.refName || '@' + links.ref)} invited you to Strokes` : (store.get('strokes-group') || store.get('strokes-league')) && links.groupName ? esc(links.groupName) : 'Almost in'}</b>
        <div class="hint" style="margin:2px 0 0">${[links.ref ? 'Create your account and you\'ll be friends automatically.' : '', store.get('strokes-join') || store.get('strokes-joinplay') ? 'You\'ll be added to the round as soon as you\'re signed in.' : store.get('strokes-group') ? 'Sign in or create a free account and you\'ll join the group.' : ''].filter(Boolean).join(' ')}</div></div>` : '';
  const acctCard = `<section class="card"><h2>Account</h2>${welcome}${acct}${!cloud.user && captchaOn() ? '<div id="cfBox" class="cfbox" aria-label="Security check"></div>' : ''}</section>`;
  return `${cloud.user ? profileCard + alertsCard() + installCard + acctCard : acctCard + profileCard + installCard}${cloud.user && !cloud.recovery ? '<section class="card row"><div><h3>Friends, Feed and Invites</h3><p class="hint" style="margin:2px 0 0">Your profile, friends and their rounds live on the Social tab.</p></div><a class="btn pri end" href="#social">Open Social</a></section>' : ''}`;
}

// Start-up: load the course list (a file next to this page), then saved data, then draw
async function loadCourses() {
  try {
    const res = await fetch('courses.json');
    const data = await res.json();
    COURSES = data.courses || []; COURSE_SOURCE = data.source || '';
  } catch (e) { COURSES = []; }      // page still works; you can type courses in
}
