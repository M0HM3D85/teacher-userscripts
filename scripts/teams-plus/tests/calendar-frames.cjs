'use strict';
// Browser test for the Teams Plus shell, the embedded Outlook calendar, the meeting options tab and
// direct join. The shipped userscript runs in real cross-origin frames on the Teams and Outlook
// origins; every request is answered locally with small stand-in pages that copy the structure seen
// on the school tenant (December 2026). No Microsoft account or real meeting is involved.
//
// Run from the repository root (needs Playwright and a Chrome/Chromium binary):
//   node scripts/teams-plus/tests/calendar-frames.cjs
// Optional: PLAYWRIGHT_MODULE=/path/to/playwright CHROME_PATH=/usr/bin/google-chrome
//           TP_SOURCE=scripts/teams-plus/teams-plus-0.3.3.txt (test another copy)
//           TP_GM_DELAY=300 (milliseconds before a stored value reaches other pages)
//           TP_ONLY=text (run scenarios whose title contains text)

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function loadPlaywright() {
  for (const id of [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core', '/opt/npm-tools/node_modules/playwright'].filter(Boolean)) {
    try { return require(id); } catch {}
  }
  console.log('SKIP: Playwright is not installed (set PLAYWRIGHT_MODULE).');
  process.exit(0);
}
const { chromium } = loadPlaywright();
const source = fs.readFileSync(process.env.TP_SOURCE || path.join(__dirname, '..', 'teams-plus.user.js'), 'utf8');
const gmDelay = Number(process.env.TP_GM_DELAY ?? 300);
const TEAMS = 'https://teams.microsoft.com/v2/';
const OUTLOOK = 'https://outlook.office.com/hosted/calendar/view/day';
const JOIN = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_TEST%40thread.v2/0?context=test';
const OPTIONS = 'https://teams.microsoft.com/meetingOptions/?organizerId=o&tenantId=t&threadId=th&messageId=0&language=ar-SA';
const pause = ms => new Promise(r => setTimeout(r, ms));
const html = body => '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"></head><body style="margin:0">' + body + '</body></html>';

// Tampermonkey keeps a value cache per page and propagates writes asynchronously.
const gmShim = `(() => {
  const cache = new Map();
  const copy = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
  window.__gmApply = (k, v) => { if (v === undefined || v === null) cache.delete(k); else cache.set(k, v); };
  window.GM_getValue = (k, d) => cache.has(k) ? copy(cache.get(k)) : d;
  window.GM_setValue = (k, v) => { if (v === null || v === undefined) cache.delete(k); else cache.set(k, copy(v)); window.__gmWrite(k, copy(v)); };
  window.GM_deleteValue = k => { cache.delete(k); window.__gmWrite(k, undefined); };
  window.GM_listValues = () => Array.from(cache.keys());
  window.GM_notification = () => {};
  // Tampermonkey runs the script with its own window object, not the page's: DOM methods still work,
  // but passing it where the browser expects a real Window (MouseEvent view) throws, as seen live.
  window.__tpSandbox = new Proxy(window, { get(t, k, proxy) { const v = Reflect.get(t, k); if (v === t) return proxy; return typeof v === 'function' && !/^[A-Z]/.test(String(k)) ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
  window.GM_openInTab = url => { const id = Math.random().toString(36).slice(2); window.__gmOpen(id, url); return { close() { window.__gmClose(id); } }; };
})();`;

const tokens = '--colorNeutralBackground1:#292929;--colorNeutralBackground2:#242424;--colorNeutralForeground1:#ffffff;--colorNeutralForeground3:#adadad;--colorNeutralStroke2:#525252;--colorBrandForeground1:#7f85f5;--colorBrandBackground:#4f52b2;--borderRadiusXLarge:8px;--borderRadiusMedium:4px';
const appBar = `<div data-tid="app-bar-wrapper" style="position:fixed;right:0;top:48px;width:68px;bottom:0"><div role="navigation" aria-label="التطبيقات">
  <div><button aria-pressed="true" aria-label="الفرق"><svg width="20" height="20"></svg><span>الفرق</span></button></div>
  <div><button aria-pressed="false" aria-label="التقويم"><svg width="20" height="20"></svg><span>التقويم</span></button></div></div></div>`;
// Teams: app bar, main area; ?prejoin=1 shows the pre-join screen; joining shows the meeting.
const teamsPage = html(`<div class="fui-FluentProvider" id="app" style="${tokens};background:#292929;position:fixed;inset:0">${appBar}
<div data-tid="app-layout-area--main" id="mainArea" style="position:fixed;left:0;top:48px;right:68px;bottom:0"></div></div>
<script>
const area = document.getElementById('mainArea');
function meeting() {
  area.innerHTML = '<div role="toolbar" style="height:52px"><button id="chat-button" aria-label="دردشة"><svg width="20" height="20" class="regular"></svg><svg width="20" height="20" class="filled" style="display:none"></svg><span>دردشة</span></button><button id="roster-button" aria-label="أشخاص">أشخاص</button><button id="organizer-control-button" aria-label="عناصر التحكم">تحكم</button><div role="group"><button id="hangup-button" aria-label="مغادرة">مغادرة</button><button id="hangup-button-more-options" aria-label="المزيد من الخيارات" aria-haspopup="menu">⌄</button></div></div><div id="stage" style="height:400px">stage</div>';
  document.getElementById('hangup-button-more-options').onclick = () => {
    const m = document.createElement('div'); m.setAttribute('role', 'menu'); m.innerHTML = '<div role="menuitem" id="end-meeting" data-tid="hangup-end-meeting-btn">إنهاء الاجتماع</div>'; document.body.append(m);
    m.querySelector('#end-meeting').onclick = () => { m.remove(); const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.innerHTML = 'هل تريد إنهاء هذا الاجتماع؟<button>إلغاء</button><button id="confirm-end">إنهاء</button>'; document.body.append(d);
      d.querySelector('#confirm-end').onclick = () => { d.remove(); window.__ended = true; document.getElementById('roster')?.remove(); area.innerHTML = 'انتهى الاجتماع'; }; };
  };
  document.getElementById('roster-button').onclick = () => {
    if (document.getElementById('roster')) return;
    const r = document.createElement('div'); r.id = 'roster'; r.setAttribute('role', 'complementary'); r.setAttribute('aria-label', 'المشاركون');
    r.style.cssText = 'position:fixed;left:8px;top:108px;width:360px;height:420px;background:#333';
    r.innerHTML = '<div role="tree" aria-label="الحضور" data-tid="calling-roster-attendees">' +
      '<div role="treeitem" aria-level="1" aria-expanded="true"><span aria-label="في هذا الاجتماع، إجمالي الحضور 2">في هذا الاجتماع (2)</span></div>' +
      '<div role="treeitem" aria-level="2" id="calling-roster-item-8:orgid:00000000-0000-0000-0000-000000000001"><div><span aria-label="المعلم التجريبي, المنظِم, مكتوم">المعلم التجريبي</span></div></div>' +
      '<div role="treeitem" aria-level="2" id="row-student"><div data-tid="participantsInCall-طالب أول"><span aria-label="طالب أول الشهري, يد مرفوعة, الموضع 1, مكتوم">طالب أول الشهري</span><a href="mailto:s1@example.invalid">s1</a><span id="calling-roster-item-8:orgid:00000000-0000-0000-0000-000000000002"></span></div></div>' +
      (new URLSearchParams(location.search).get('lobby') ? '<div role="treeitem" aria-level="1" aria-expanded="true"><span aria-label="الانتظار في ساحة الانتظار، 2">الانتظار في ساحة الانتظار (2)</span></div>' +
        ['طالب ثان القحطاني', 'زائر غريب'].map(n => '<div role="treeitem" aria-level="2" class="lobby"><div data-tid="participantsInLobby-' + n + '"><span aria-label="' + n + '">' + n + '</span><button aria-label="السماح بدخول المشاركين في ساحة الانتظار">✓</button><button aria-label="رفض مشارك في ساحة الانتظار">✗</button></div></div>').join('') : '') +
      '</div>';
    document.body.append(r);
    r.addEventListener('click', () => { window.__rowClicks = (window.__rowClicks || 0) + 1; });
    // Lobby buttons as observed live: admit moves the row to the attendees.
    r.querySelectorAll('.lobby').forEach(row => {
      row.querySelector('[aria-label^="السماح"]').onclick = e => { e.stopPropagation(); window.__admitted = (window.__admitted || []).concat(row.textContent.replace(/[✓✗]/g, '')); row.remove(); };
      row.querySelector('[aria-label^="رفض"]').onclick = e => { e.stopPropagation(); window.__denied = (window.__denied || []).concat(row.textContent.replace(/[✓✗]/g, '')); row.remove(); };
    });
    // Per-student context menu as observed live (opened by a contextmenu event, no "more" button until hover).
    document.getElementById('row-student').addEventListener('contextmenu', e => {
      e.preventDefault(); document.querySelectorAll('.tp-test-menu').forEach(m => m.remove());
      const m = document.createElement('div'); m.className = 'tp-test-menu'; m.setAttribute('role', 'menu');
      m.innerHTML = ['كتم صوت المشارك', 'تعطيل الميكروفون', 'تعطيل الكاميرا', 'خفض يد', 'تثبيت لي'].map(x => '<div role="menuitem">' + x + '</div>').join('');
      document.body.append(m);
      m.querySelectorAll('[role=menuitem]').forEach(i => i.onclick = () => { window.__menu = (window.__menu || []).concat(i.textContent); m.remove();
        if (i.textContent === 'خفض يد') { const sp = document.querySelector('#row-student [aria-label]'); sp.setAttribute('aria-label', 'طالب أول الشهري, مكتوم'); } });
    });
  };
}
window.__bubble = (who, text) => { const b = document.createElement('div'); b.setAttribute('data-tid', 'chat-bubble-message'); b.innerHTML = '<span>' + who + '</span><span>' + text + '</span>'; document.body.append(b); setTimeout(() => b.remove(), 2500); };
if (new URLSearchParams(location.search).get('direct')) meeting();
if (new URLSearchParams(location.search).get('prejoin')) {
  area.innerHTML = '<div id="prejoin"><input type="checkbox" role="switch" data-tid="toggle-video" checked><input type="checkbox" role="switch" data-tid="toggle-mute"><button id="prejoin-join-button" data-tid="prejoin-join-button">الانضمام الآن</button></div>';
  document.getElementById('prejoin-join-button').onclick = () => {
    window.__joinedWith = { video: document.querySelector('[data-tid=toggle-video]').checked, mic: document.querySelector('[data-tid=toggle-mute]').checked };
    sessionStorage.setItem('joinedWith', JSON.stringify(window.__joinedWith)); meeting();
  };
}
</script>`);
const launcherPage = html(`<button data-tid="joinOnWeb" onclick="location.href='https://teams.microsoft.com/v2/?'+(sessionStorage.getItem('noPrejoin')?'direct=1':'prejoin=1')">الانضمام إلى اجتماع من هذا المستعرض</button><button data-tid="joinInApp">فتح التطبيق</button>`);
// Outlook day view; an event click opens a peek card, "عرض الحدث" opens the event with links.
const outlookPage = html(`<div class="fui-FluentProvider" style="${tokens}"><div id="cal"></div></div><script>
  const d = new Date(), month = new Intl.DateTimeFormat('ar', { month: 'long', calendar: 'gregory' }).format(d);
  const tail = d.getDate() + ' ' + month + ' ' + d.getFullYear();
  window.__clicks = {};
  const at = m => { const x = new Date(d.getTime() + m * 60000); let h = x.getHours(); const p = h < 12 ? 'ص' : 'م'; h = h % 12 || 12; return [h + ':' + String(x.getMinutes()).padStart(2, '0'), p]; };
  const [a1, ap] = at(3), [a2, aq] = at(48), [b1, bp] = at(60), [b2, bq] = at(105);
  for (const [title, from, to, fp, tp] of [['درس تجريبي أ', a1, a2, ap, aq], ['درس تجريبي ب', b1, b2, bp, bq]]) {
    const b = document.createElement('button');
    b.setAttribute('aria-label', title + '، ' + from + ' ' + fp + ' إلى ' + to + ' ' + tp + '، ' + tail);
    b.textContent = title;
    b.onclick = () => {
      window.__clicks[title] = (window.__clicks[title] || 0) + 1;
      document.getElementById('peek')?.remove();
      const p = document.createElement('div'); p.id = 'peek'; p.setAttribute('data-app-section', 'CalendarItemPeek');
      const dd = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getFullYear()).slice(2);
      p.innerHTML = '<div>' + title + '</div><div>الأربعاء ' + dd + ' ' + from + ' ' + (fp === 'ص' ? 'صباحاً' : 'مساءً') + ' - ' + to + ' ' + (tp === 'ص' ? 'صباحاً' : 'مساءً') + '</div><button aria-label="عرض الحدث">عرض الحدث</button><button>انضمام</button>';
      p.querySelector('[aria-label="عرض الحدث"]').onclick = () => {
        document.getElementById('event')?.remove();
        const e = document.createElement('form'); e.id = 'event';
        e.innerHTML = '<span class="fui-Tag"><span class="fui-Tag__primaryText">طالب أول الشهري</span></span><span class="fui-Tag"><span class="fui-Tag__primaryText">طالب ثان القحطاني</span></span><span class="fui-Tag"><span class="fui-Tag__primaryText">طالب ثالث الغامدي</span></span>' +
          '<a href="${JOIN}">انضم</a> <a href="${OPTIONS}">خيارات الاجتماع</a>';
        document.body.append(e);
      };
      document.body.append(p);
    };
    document.getElementById('cal').append(b);
    const more = document.createElement('div'); more.setAttribute('role', 'button'); more.className = 'more-item'; more.setAttribute('aria-label', from + ' ' + title + ' 45 دقيقة'); more.textContent = 'قائمة: ' + title; more.onclick = b.onclick; document.getElementById('cal').append(more);
  }
</script>`);
// Meeting options: the real page now routes on the hash, so any #marker shows an error.
const optionsPage = html(`<div id="o"></div><script>
  const o = document.getElementById('o');
  if (location.hash) o.innerHTML = '<h1>حدث خطأ ما</h1>';
  else o.innerHTML = '<button role="combobox" data-tid="AutoAdmittedUsers">الأشخاص في مؤسستي</button><button role="combobox" data-tid="AllowMeetingChat">تشغيل</button>' +
    '<input type="checkbox" role="switch" data-tid="AttendeeRestrictions_DisableAudio" checked><input type="checkbox" role="switch" data-tid="AttendanceReportEnabled" checked><button disabled>حفظ</button>';
</script>`);

async function setup() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--site-per-process'] });
  const context = await browser.newContext({ locale: 'ar-SA', viewport: { width: 1280, height: 800 } });
  const store = new Map([['teams-plus:v1:students', [
    { name: 'طالب أول محمد سعيد الشهري', email: 's1@example.invalid', group: 'الصف أ' },
    { name: 'طالب ثان علي ناصر القحطاني', email: 's2@example.invalid', group: 'الصف أ' },
    { name: 'طالب ثالث فهد خالد الغامدي', email: 's3@example.invalid', group: 'الصف أ' },
    { name: 'طالب رابع سالم عمر الحربي', email: 's4@example.invalid', group: 'الصف ب' }]]]);
  const tabs = new Map(), errors = [];
  const allFrames = () => context.pages().flatMap(p => p.frames());
  const inject = async frame => {
    for (const [k, v] of store) await frame.evaluate(([a, b]) => window.__gmApply(a, b), [k, v]);
    await frame.addScriptTag({ content: '(function (window) {\n' + source + '\n}).call(window.__tpSandbox, window.__tpSandbox);' });
  };
  await context.exposeBinding('__gmWrite', async ({ frame }, k, v) => {
    if (v === undefined || v === null) store.delete(k); else store.set(k, v);
    setTimeout(() => { for (const f of allFrames()) if (f !== frame) f.evaluate(([a, b]) => window.__gmApply?.(a, b), [k, v]).catch(() => {}); }, gmDelay);
  });
  await context.exposeBinding('__gmOpen', async (_, id, url) => {
    const p = await context.newPage(); tabs.set(id, p); watch(p);
    await p.goto(url); await inject(p.mainFrame());
  });
  await context.exposeBinding('__gmClose', async (_, id) => { await tabs.get(id)?.close().catch(() => {}); tabs.delete(id); });
  await context.addInitScript(gmShim);
  const fulfil = body => r => r.fulfill({ contentType: 'text/html; charset=utf-8', body });
  await context.route('https://teams.microsoft.com/**', r => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/dl/launcher/')) return fulfil(launcherPage)(r);
    if (u.pathname.startsWith('/meetingOptions')) return fulfil(optionsPage)(r);
    return fulfil(teamsPage)(r);
  });
  await context.route('https://outlook.office.com/**', fulfil(outlookPage));
  const page = await context.newPage();
  function watch(p) {
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => { errors.push('native dialog: ' + d.message().slice(0, 60)); d.dismiss().catch(() => {}); });
    // Every Teams document gets the userscript once it has loaded (as Tampermonkey would).
    p.on('load', () => { if (p.__auto) inject(p.mainFrame()).catch(() => {}); });
  }
  watch(page);

  const calendarFrame = () => page.frames().find(f => f.url().startsWith('https://outlook.office.com/'));
  const openTeams = async ({ withFrame = true, injectParent = true } = {}) => {
    await page.goto(TEAMS);
    if (injectParent) await inject(page.mainFrame());
    if (withFrame) await addFrame();
  };
  const addFrame = async ({ injectAfter = 0 } = {}) => {
    const attached = page.waitForEvent('frameattached');
    await page.evaluate(url => { const f = document.createElement('iframe'); f.name = 'embedded-page-container'; f.src = url; f.style.cssText = 'width:700px;height:500px;border:0'; document.getElementById('mainArea').append(f); }, OUTLOOK);
    const frame = await attached; await frame.waitForLoadState('load');
    if (injectAfter >= 0) { await pause(injectAfter); await inject(frame); }
    return frame;
  };
  const removeFrames = () => page.evaluate(() => document.querySelectorAll('iframe[name="embedded-page-container"]').forEach(f => f.remove()));
  const panel = () => page.locator('[data-teams-plus-panel]');
  const openPanel = async () => { if ((await state()).dock === 'closed') await page.locator('[data-tp-app] button').click(); };
  const showCalendar = async () => { await openPanel(); const tab = panel().locator('nav button', { hasText: 'حصص اليوم' }); if (await tab.isEnabled()) await tab.click(); };
  const state = () => page.evaluate(() => {
    const hosts = document.querySelectorAll('[data-teams-plus-panel]'), host = hosts[0], root = host?.shadowRoot, sec = root?.querySelector('section');
    const roots = Array.from(document.querySelectorAll('*')).filter(e => e.shadowRoot && !e.closest('[data-tp-chip]') && !e.hasAttribute('data-tp-chip'));
    const r = host?.getBoundingClientRect();
    return {
      hosts: hosts.length, shadowHosts: roots.length, appItems: document.querySelectorAll('[data-tp-app]').length, ubar: document.querySelectorAll('[data-tp-ubar]').length,
      dock: host?.dataset.dock || 'closed', rect: r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      tab: root?.querySelector('nav [aria-current=page]')?.textContent.trim() || '',
      tabs: Array.from(root?.querySelectorAll('nav button') || []).map(b => b.textContent.trim()),
      events: Array.from(root?.querySelectorAll('section button.event') || []).map(b => b.querySelector('strong')?.textContent),
      buttons: Array.from(sec?.querySelectorAll('button') || []).map(b => (b.getAttribute('aria-label') || b.textContent).trim()),
      rows: Array.from(root?.querySelectorAll('.st,.card') || []).map(r => r.textContent.trim()),
      status: sec?.querySelector('p[role=status]')?.textContent || '', dialogs: root?.querySelectorAll('dialog[open]').length || 0,
      running: document.documentElement.getAttribute('data-teams-plus-running')
    };
  });
  const frameState = frame => frame.evaluate(() => ({ clicks: window.__clicks, peek: !!document.querySelector('[data-tp-peek]'),
    peekButtons: Array.from(document.querySelector('[data-tp-peek]')?.shadowRoot?.querySelectorAll('button') || []).map(b => b.textContent.trim()) }));
  const until = async (fn, what, ms = 6000) => {
    const end = Date.now() + ms; let last;
    while (Date.now() < end) { last = await state(); if (fn(last)) return last; await pause(120); }
    assert.fail(what + '\n' + JSON.stringify(last, null, 1).slice(0, 1200));
  };
  return { browser, context, page, errors, store, tabs, openTeams, addFrame, removeFrames, calendarFrame, panel, openPanel, showCalendar, state, frameState, until, inject };
}

const results = [];
async function scenario(title, body) {
  if (process.env.TP_ONLY && !title.includes(process.env.TP_ONLY)) return;
  const t = await setup();
  try { await body(t); assert.deepEqual(t.errors, [], 'page errors'); results.push(['PASS', title]); }
  catch (e) { results.push(['FAIL', title, e.message.split('\n').slice(0, 8).join('\n    ') + (t.errors.length ? '\n    page errors: ' + t.errors.slice(0, 3).join(' / ') : '')]); }
  finally { await t.browser.close(); }
}
const single = s => { assert.equal(s.hosts, 1, 'one panel host'); assert.equal(s.appItems, 1, 'one Teams Plus item in the app bar'); assert.ok(s.shadowHosts <= 2, 'panel and toast only'); };
const calendarShown = s => s.tab === 'حصص اليوم' && s.events.length === 2;

(async () => {
  await scenario('بطاقات 36 طالبًا تظهر كلها دون شريط تمرير، وقائمة إجراءات الطالب تعمل', async t => {
    const many = Array.from({ length: 36 }, (_, i) => ({ name: 'طالب رقم ' + (i + 1) + ' محمد علي القحطاني', email: 'm' + i + '@example.invalid', group: 'فصل كبير' }));
    t.store.set('teams-plus:v1:students', many);
    for (const size of [[1280, 800], [1024, 640]]) {
      await t.page.setViewportSize({ width: size[0], height: size[1] });
      await t.openTeams({ withFrame: false }); await t.openPanel();
      const saved = t.panel().locator('nav button', { hasText: 'الحصص المحفوظة' }); if (await saved.isEnabled()) await saved.click();
      await t.panel().locator('button', { hasText: 'فتح حصة يدوية' }).click();
      await t.panel().locator('dialog input').fill('حصة كبيرة ' + size[0]); await t.panel().locator('dialog button', { hasText: 'تأكيد' }).click();
      await t.panel().locator('button', { hasText: 'تحديد الفصل' }).first().click();
      await t.panel().locator('dialog .choices button', { hasText: 'فصل كبير' }).click();
      await t.until(x => x.dialogs === 0, 'class chooser stayed open');
      await t.panel().locator('nav button', { hasText: 'الفصل' }).click();
      const fit = await t.page.waitForFunction(() => { const r = document.querySelector('[data-teams-plus-panel]').shadowRoot, sec = r.querySelector('section'), cards = r.querySelectorAll('.cards .card');
        if (cards.length !== 36) return false; const box = sec.getBoundingClientRect(); const last = cards[35].getBoundingClientRect();
        return { overflow: sec.scrollHeight - sec.clientHeight, inside: last.bottom <= box.bottom + 1, cols: getComputedStyle(r.querySelector('.cards')).gridTemplateColumns.split(' ').length }; }, null, { timeout: 5000 }).then(h => h.jsonValue());
      assert.ok(fit.inside && fit.overflow <= 1, 'all 36 cards fit at ' + size.join('x') + ': ' + JSON.stringify(fit));
      if (size[0] === 1280) {
        const plus = () => t.panel().locator('.cards .card', { hasText: 'طالب رقم 7 ' }).locator('button[aria-label^="تسجيل مشاركة"]');
        const before = await plus().boundingBox();
        await plus().click();
        await t.until(x => x.rows.some(r => r.includes('طالب رقم 7 ') && r.includes('+1')), 'participation badge missing');
        const after = await plus().boundingBox();
        assert.deepEqual([Math.round(after.x), Math.round(after.y)], [Math.round(before.x), Math.round(before.y)], '+ stays in place after the first participation');
        await plus().click();
        await t.until(x => x.rows.some(r => r.includes('طالب رقم 7 ') && r.includes('+2')), 'second quick press cancelled instead of adding');
        await t.panel().locator('.cards .card', { hasText: 'طالب رقم 7 ' }).locator('button[aria-label^="تراجع"]').click();
        await t.until(x => x.rows.some(r => r.includes('طالب رقم 7 ') && r.includes('+1')), 'undo button failed');
        await t.panel().locator('.cards .card', { hasText: 'طالب رقم 7 ' }).locator('button.who').click();
        await t.until(x => x.dialogs === 1, 'student menu did not open');
        const items = await t.panel().locator('dialog .choices button').allTextContents();
        assert.deepEqual(items, ['تسجيل مشاركة', 'تراجع عن آخر مشاركة', 'تسجيل حضور يدوي']);
        await t.panel().locator('dialog .choices button', { hasText: 'تراجع' }).click();
        await t.until(x => x.dialogs === 0 && !x.rows.some(r => r.includes('طالب رقم 7 ') && r.includes('+1')), 'undo from the menu failed');
      }
    }
  });

  await scenario('مدمج في Teams: عنصر واحد في الشريط الجانبي، ولا لوحة عائمة، وتفتح فوق مساحة العمل', async t => {
    await t.openTeams();
    let s = await t.until(x => x.appItems === 1, 'app bar item missing');
    single(s); assert.equal(s.dock, 'closed', 'nothing floats before the teacher asks');
    await t.openPanel();
    s = await t.until(x => x.dock === 'page', 'panel did not open');
    const main = await t.page.evaluate(() => { const r = document.getElementById('mainArea').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });
    assert.deepEqual(s.rect, [main[0] + 8, main[1] + 8, main[2] - 16, main[3] - 16], 'docked over the main area');
    assert.equal(await t.page.locator('[data-tp-app] button').getAttribute('aria-pressed'), 'true');
    await t.page.locator('[data-tid="app-bar-wrapper"] button[aria-label="التقويم"]').first().click();
    await t.until(x => x.dock === 'closed', 'other app did not close the panel');
  });

  await scenario('حصص اليوم تصل إلى اللوحة من إطار Outlook', async t => {
    await t.openTeams(); await t.showCalendar();
    single(await t.until(calendarShown, 'calendar did not reach the panel'));
  });

  await scenario('تأخر تحميل إطار Outlook ثلاث ثوانٍ', async t => {
    await t.openTeams({ withFrame: false }); await t.addFrame({ injectAfter: 3000 }); await t.showCalendar();
    single(await t.until(calendarShown, 'late frame never connected'));
  });

  await scenario('إطار Outlook يبدأ قبل سكربت Teams', async t => {
    await t.openTeams({ withFrame: false, injectParent: false }); await t.addFrame(); await pause(500);
    await t.inject(t.page.mainFrame()); await t.showCalendar();
    single(await t.until(calendarShown, 'early frame never connected'));
  });

  await scenario('ضغطة واحدة على موعد تنفذ مرة واحدة، والنقر المزدوج لا يكرره', async t => {
    await t.openTeams(); await t.showCalendar(); await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.buttons.includes('عرض خيارات الحصة'), 'detail view missing');
    assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي أ': 1 });
    await t.panel().locator('button', { hasText: 'عودة إلى القائمة' }).click();
    await t.until(s => s.events.length === 2, 'list missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي ب' }).dblclick(); await pause(600);
    assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي أ': 1, 'درس تجريبي ب': 1 });
  });

  await scenario('بعد اختيار حصة تبقى اللوحة على إعداداتها', async t => {
    await t.openTeams(); await t.showCalendar(); await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.buttons.includes('عرض خيارات الحصة'), 'detail view missing');
    await pause(gmDelay + 2500);
    const s = await t.state();
    assert.equal(s.tab, 'حصص اليوم'); assert.ok(s.buttons.includes('عرض خيارات الحصة')); assert.ok(s.tabs.includes('بطاقة الحصة'));
  });

  await scenario('قراءة إعدادات الحصة تفتح صفحة الخيارات وتعرض القيم (إصلاح «حدث خطأ ما»)', async t => {
    await t.openTeams(); await t.showCalendar(); await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.panel().locator('button', { hasText: 'عرض خيارات الحصة' }).click();
    const s = await t.until(x => x.buttons.some(b => b.startsWith('دردشة الاجتماع · تشغيل')), 'options were not read', 15000);
    assert.ok(s.buttons.some(b => b.startsWith('تقرير الحضور · مسموح')));
    const optionTab = [...t.tabs.values()][0];
    assert.equal(new URL(optionTab.url()).hash, '', 'options page opened without a hash marker');
  });

  await scenario('بطاقة الموعد في التقويم تعرض أزرار Teams Plus', async t => {
    await t.openTeams();
    const f = t.calendarFrame(); await pause(800);
    await f.locator('#cal button', { hasText: 'درس تجريبي ب' }).click();
    await f.waitForFunction(() => !!document.querySelector('[data-tp-peek]'), null, { timeout: 4000 });
    assert.deepEqual((await t.frameState(f)).peekButtons, ['انضمام مباشر', 'إعدادات الحصة', 'الفصل والتقرير']);
    await f.locator('[data-tp-peek] button', { hasText: 'الفصل والتقرير' }).click();
    const s = await t.until(x => x.dock !== 'closed' && ['بطاقة الحصة','الحصة'].includes(x.tab), 'lesson did not open in the panel');
    single(s);
  });

  await scenario('بطاقة الموعد المفتوحة من قائمة «+4» تعرض أزرار Teams Plus', async t => {
    await t.openTeams();
    const f = t.calendarFrame(); await pause(800);
    await f.locator('.more-item', { hasText: 'درس تجريبي ب' }).click();
    await f.waitForFunction(() => !!document.querySelector('[data-tp-peek]'), null, { timeout: 4000 });
    assert.deepEqual((await t.frameState(f)).peekButtons, ['انضمام مباشر', 'إعدادات الحصة', 'الفصل والتقرير']);
    await f.locator('[data-tp-peek] button', { hasText: 'الفصل والتقرير' }).click();
    const s = await t.until(x => x.dock !== 'closed', 'lesson did not open');
    assert.ok(await t.page.evaluate(() => /درس تجريبي ب/.test(document.querySelector('[data-teams-plus-panel]').shadowRoot.querySelector('section').textContent)));
  });

  await scenario('الانضمام المباشر من بطاقة الموعد يبقى في المتصفح ويبدأ الرصد ويعرض أدوات الطالب', async t => {
    t.page.__auto = true;
    await t.openTeams();
    const f = t.calendarFrame(); await pause(800);
    await f.locator('#cal button', { hasText: 'درس تجريبي أ' }).click();
    await f.waitForFunction(() => !!document.querySelector('[data-tp-peek]'), null, { timeout: 4000 });
    await f.locator('[data-tp-peek] button', { hasText: 'انضمام مباشر' }).click();
    await t.page.waitForURL(/prejoin=1/, { timeout: 15000 });
    await t.page.waitForFunction(() => !!document.getElementById('hangup-button'), null, { timeout: 15000 });
    assert.deepEqual(JSON.parse(await t.page.evaluate(() => sessionStorage.getItem('joinedWith'))), { video: false, mic: true }, 'camera off, microphone on');
    let s = await t.until(x => x.dock === 'page' && x.tab === 'الفصل' && x.rows.some(r => r.includes('طالب أول')), 'class panel did not open after joining', 15000);
    assert.equal(s.ubar, 1, 'one class button in the meeting toolbar');
    assert.equal(s.dialogs, 0, 'no confirmation for a lesson the teacher joined');
    // Participation from Teams' own people list, without opening a student page.
    await t.page.waitForFunction(() => !!document.querySelector('#row-student [data-tp-chip]'), null, { timeout: 5000 });
    await t.page.locator('[data-tp-ubar]').click();                     // close the class panel, Teams' list shows
    await t.until(x => x.dock === 'closed', 'toolbar button did not close the panel');
    await t.page.locator('#row-student [data-tp-chip] button').click();
    await t.page.locator('[data-tp-ubar]').click();                     // reopen it
    await t.until(x => x.dock === 'page', 'toolbar button did not reopen the panel');
    s = await t.until(x => x.rows.some(r => r.includes('طالب أول') && r.includes('+1')), 'participation not counted');
    assert.equal(await t.page.evaluate(() => window.__rowClicks || 0), 0, 'the click did not reach the Teams row');
    assert.equal(s.tab, 'الفصل', 'stayed on the class list');
    // The same from the panel row, then undo.
    await t.panel().locator('.cards .card', { hasText: 'طالب أول' }).locator('button[aria-label^="تسجيل مشاركة"]').click();
    await t.until(x => x.rows.some(r => r.includes('طالب أول') && r.includes('+2')), 'second participation missing');
    await t.panel().locator('.cards .card', { hasText: 'طالب أول' }).locator('button[aria-label^="تراجع"]').click();
    s = await t.until(x => x.rows.some(r => r.includes('طالب أول') && r.includes('+1')), 'undo did not apply');
    assert.ok(s.rows.some(r => r.includes('طالب ثان') && r.includes('لم يدخل')), 'absent students are listed: '+JSON.stringify(s.rows));
    assert.ok(s.rows.some(r => r.includes('طالب أول محمد سعيد الشهري')), 'roster name shown (class detected from invitees)');
    assert.ok(s.buttons.some(b => b.startsWith('خفض يد طالب أول')), 'hand queue offers lower hand');
  });

  await scenario('ساحة انتظار ذكية، أوامر الطالب من البطاقة، تنبيه الدردشة المغلقة، وفحص السلامة', async t => {
    t.page.__auto = true;
    await t.openTeams();
    const f = t.calendarFrame(); await pause(800);
    await f.locator('#cal button', { hasText: 'درس تجريبي أ' }).click();
    await f.waitForFunction(() => !!document.querySelector('[data-tp-peek]'), null, { timeout: 4000 });
    await f.locator('[data-tp-peek] button', { hasText: 'انضمام مباشر' }).click();
    await t.page.waitForFunction(() => !!document.getElementById('hangup-button'), null, { timeout: 15000 });
    await t.until(x => x.dock === 'page' && x.rows.some(r => r.includes('طالب أول')), 'class panel did not open', 15000);
    // Reopen the people list with a lobby (the stand-in builds it on demand).
    await t.page.evaluate(() => { document.getElementById('roster').remove(); history.replaceState(null, '', location.pathname + '?direct=1&lobby=1'); document.getElementById('roster-button').click(); });
    let s = await t.until(x => x.rows.some(r => r.includes('طالب ثان القحطاني')), 'lobby rows missing');
    assert.ok(s.rows.some(r => r.includes('طالب ثان القحطاني') && r.includes('يطابق اسم: طالب ثان علي ناصر القحطاني')), 'lobby name matched to the roster: ' + JSON.stringify(s.rows));
    assert.ok(s.rows.some(r => r.includes('زائر غريب') && r.includes('ليس في كشف الفصل')), 'stranger flagged');
    await t.panel().locator('button', { hasText: 'قبول طلاب الفصل · 1' }).click();
    await t.panel().locator('dialog.ask button', { hasText: 'تأكيد' }).click();
    await t.page.waitForFunction(() => (window.__admitted || []).length === 1, null, { timeout: 4000 });
    assert.deepEqual(await t.page.evaluate(() => window.__admitted), ['طالب ثان القحطاني'], 'only the roster match was admitted');
    await pause(1500);
    await t.panel().locator('button[aria-label="رفض زائر غريب"]').click();
    await t.panel().locator('dialog.ask button', { hasText: 'تأكيد' }).click();
    await t.page.waitForFunction(() => (window.__denied || []).length === 1, null, { timeout: 4000 });
    // Lower hand from the card goes through the student's context menu (failed under Tampermonkey before 0.5.1).
    await t.panel().locator('.cards .card', { hasText: 'طالب أول' }).locator('button[aria-label^="خفض يد"]').click();
    await t.page.waitForFunction(() => (window.__menu || []).includes('خفض يد'), null, { timeout: 4000 });
    // A chat bubble while the chat pane is closed, re-rendered once: one alert.
    await t.page.evaluate(() => { window.__bubble('طالب أول الشهري', 'سؤال'); setTimeout(() => window.__bubble('طالب أول الشهري', 'سؤال'), 600); });
    await pause(1600);
    const bar = await t.page.evaluate(() => document.querySelector('[data-teams-plus-panel]').shadowRoot.querySelector('header').textContent);
    assert.match(bar, /رسائل 1(?!\d)/, 'one message counted: ' + bar);
    const toast = await t.page.evaluate(() => document.querySelector('[data-teams-plus-toast]').shadowRoot.querySelector('aside').textContent);
    assert.match(toast, /رسالة جديدة · طالب أول/, 'toast shown: ' + toast);
    // Health check from the controls page.
    await t.panel().locator('nav button', { hasText: 'التحكم' }).click();
    await t.panel().locator('button', { hasText: 'فحص سلامة السكربت' }).click();
    const report = await t.page.waitForFunction(() => document.querySelector('[data-teams-plus-panel]').shadowRoot.querySelector('dialog.ask[open]')?.innerText, null, { timeout: 4000 }).then(h => h.jsonValue());
    assert.match(report, /✓ قائمة المشاركين/); assert.match(report, /✓ قائمة إنهاء الاجتماع/); assert.match(report, /✓ أدوات المنظم/);
  });

  await scenario('تنبيه قبل الحصة ← انضمام مباشر ← إنهاء الحصة بضغطة ← التقرير', async t => {
    t.page.__auto = true;
    await t.openTeams();
    const card = () => t.page.evaluate(() => { const c = document.querySelector('[data-teams-plus-toast]')?.shadowRoot?.querySelector('[data-card="remind"]'); return c ? c.textContent : ''; });
    const deadline = Date.now() + 30000; let text = '';
    while (Date.now() < deadline && !(text = await card())) await pause(500);
    assert.ok(/درس تجريبي أ/.test(text) && /تبدأ بعد/.test(text), 'reminder card: ' + text);
    await t.page.evaluate(() => [...document.querySelector('[data-teams-plus-toast]').shadowRoot.querySelectorAll('[data-card="remind"] button')].find(b => b.textContent === 'انضمام مباشر').click());
    await t.page.waitForFunction(() => !!document.getElementById('hangup-button'), null, { timeout: 25000 });
    let s = await t.until(x => x.dock === 'page' && x.tab === 'الفصل', 'class did not open after joining from the reminder', 15000);
    assert.ok(s.buttons.includes('إنهاء الحصة'), 'end-of-lesson button on the class page');
    await t.panel().locator('button', { hasText: 'إنهاء الحصة' }).first().click();
    await t.until(x => x.dialogs === 1, 'confirmation missing');
    await t.panel().locator('dialog button', { hasText: 'إنهاء الحصة' }).click();
    await t.page.waitForFunction(() => window.__ended === true, null, { timeout: 8000 });
    s = await t.until(x => x.dock === 'page' && x.tab === 'التقرير', 'report did not open after the lesson ended', 8000);
    const state = await t.page.evaluate(() => { const k = GM_listValues().find(k => k.startsWith('teams-plus:v1:lesson:') && k.endsWith('درس تجريبي أ')); return GM_getValue(k).state; });
    assert.equal(state, 'منتهية');
  });

  await scenario('الانضمام المباشر حين يدخل Teams الاجتماع دون شاشة ما قبل الانضمام، وإغلاق اللوحة عند المغادرة', async t => {
    t.page.__auto = true;
    await t.page.goto('https://teams.microsoft.com/dl/launcher/x'); await t.page.evaluate(() => sessionStorage.setItem('noPrejoin', '1'));
    await t.openTeams();
    const f = t.calendarFrame(); await pause(800);
    await f.locator('#cal button', { hasText: 'درس تجريبي أ' }).click();
    await f.waitForFunction(() => !!document.querySelector('[data-tp-peek]'), null, { timeout: 4000 });
    await f.locator('[data-tp-peek] button', { hasText: 'انضمام مباشر' }).click();
    await t.page.waitForURL(/direct=1/, { timeout: 15000 });
    let s = await t.until(x => x.dock === 'page' && x.tab === 'الفصل', 'class panel did not open after a join without pre-join', 15000);
    assert.equal(await t.page.evaluate(() => [...document.querySelectorAll('[data-tp-ubar] svg')].filter(v => v.getClientRects().length && v.querySelector('path')).length), 1, 'visible Teams Plus icon in the toolbar button');
    await t.page.evaluate(() => document.getElementById('hangup-button').remove());
    s = await t.until(x => x.dock === 'closed', 'panel stayed open after the meeting ended');
  });

  await scenario('اختيار الفصل بأزرار تعرض عدد المطابقات', async t => {
    await t.openTeams({ withFrame: false }); await t.openPanel();
    await t.panel().locator('button', { hasText: 'فتح حصة يدوية' }).click();
    await t.panel().locator('dialog input').fill('حصة بلا فصل'); await t.panel().locator('dialog button', { hasText: 'تأكيد' }).click();
    await t.until(x => x.tabs.includes('بطاقة الحصة'), 'manual lesson missing');
    await t.panel().locator('button', { hasText: 'تحديد الفصل' }).first().click();
    await t.until(x => x.dialogs === 1, 'class chooser did not open');
    const choices = await t.panel().locator('dialog .choices button').allTextContents();
    assert.deepEqual(choices.map(c => c.split(' · ')[0]), ['الصف أ', 'الصف ب']);
    await t.panel().locator('dialog .choices button', { hasText: 'الصف ب' }).click();
    await t.until(x => x.dialogs === 1 || x.buttons.length, 'no follow-up');
    const s = await t.state();
    assert.ok(await t.page.evaluate(() => [...document.querySelector('[data-teams-plus-panel]').shadowRoot.querySelectorAll('section *')].some(e => /الصف ب · 1 طالب/.test(e.textContent))), 'lesson card shows the chosen class');
  });

  await scenario('الانتقال إلى الاجتماع ثم العودة إلى التقويم ثلاث مرات', async t => {
    await t.openTeams(); await t.showCalendar(); await t.until(calendarShown, 'calendar missing');
    for (let i = 0; i < 3; i++) {
      await t.removeFrames();
      await t.page.evaluate(() => { const b = document.createElement('button'); b.id = 'hangup-button'; b.textContent = 'مغادرة'; document.body.append(b); });
      single(await t.until(x => !x.tabs.includes('حصص اليوم'), 'calendar tab stayed after leaving'));
      await t.page.evaluate(() => document.getElementById('hangup-button').remove());
      await t.addFrame({ injectAfter: i * 700 });
      single(await t.until(x => x.tabs.includes('حصص اليوم'), 'calendar did not come back (round ' + (i + 1) + ')'));
      await t.showCalendar(); await t.until(x => x.events.length === 2, 'events missing after return');
      await t.panel().locator('button.event', { hasText: 'درس تجريبي ب' }).click(); await pause(500);
      assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي ب': 1 }, 'round ' + (i + 1));
    }
  });

  await scenario('إعادة تحميل إطار Outlook وظهور إطار مضمّن آخر مؤقتًا', async t => {
    await t.openTeams(); await t.showCalendar(); await t.until(calendarShown, 'calendar missing');
    const frame = t.calendarFrame(); await frame.goto(OUTLOOK); await t.inject(frame);
    await t.until(x => x.tabs.includes('حصص اليوم'), 'calendar did not reconnect after reload');
    await t.page.evaluate(() => { const f = document.createElement('iframe'); f.name = 'embedded-page-container'; f.id = 'other'; document.getElementById('mainArea').prepend(f); });
    await pause(1200); await t.page.evaluate(() => document.getElementById('other').remove());
    await t.until(x => x.tabs.includes('حصص اليوم'), 'calendar lost after another embedded frame');
    await t.showCalendar(); await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click(); await pause(500);
    assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي أ': 1 });
  });

  await scenario('الحوارات داخل اللوحة بدل نوافذ المتصفح', async t => {
    await t.openTeams({ withFrame: false }); await t.openPanel();
    await t.panel().locator('nav button', { hasText: 'الحصص المحفوظة' }).click().catch(() => {});
    await t.panel().locator('button', { hasText: 'فتح حصة يدوية' }).click();
    let s = await t.until(x => x.dialogs === 1, 'in-panel dialog did not open');
    await t.panel().locator('dialog input').fill('حصة يدوية');
    await t.panel().locator('dialog button', { hasText: 'تأكيد' }).click();
    s = await t.until(x => x.tabs.includes('بطاقة الحصة') && x.dialogs === 0, 'manual lesson not created');
    assert.equal(s.dock, 'page');
  });

  await scenario('اللوحة تأخذ ألوان Teams الحالية وتتبع تغييرها', async t => {
    await t.openTeams({ withFrame: false }); await t.openPanel();
    const read = () => t.page.evaluate(() => { const h = document.querySelector('[data-teams-plus-panel]'), cs = getComputedStyle(h);
      return { surface: cs.getPropertyValue('--surface').trim(), brand: cs.getPropertyValue('--brand').trim(), bg: getComputedStyle(h.shadowRoot.querySelector('section')).backgroundColor }; });
    let c = await read(); assert.deepEqual([c.surface, c.brand, c.bg], ['#292929', '#7f85f5', 'rgb(41, 41, 41)']);
    await t.page.evaluate(() => { const a = document.getElementById('app'); a.style.setProperty('--colorNeutralBackground1', '#ffffff'); a.style.setProperty('--colorBrandForeground1', '#5b5fc7'); a.style.background = '#fff'; });
    await pause(1800); c = await read(); assert.deepEqual([c.surface, c.brand, c.bg], ['#ffffff', '#5b5fc7', 'rgb(255, 255, 255)']);
  });

  await scenario('بطاقة «نسخة جديدة» حين يكون على GitHub إصدار أحدث', async t => {
    await t.page.goto(TEAMS);
    await t.page.evaluate(() => { window.GM_info = { script: { version: '0.5.0' } }; window.GM_xmlhttpRequest = o => setTimeout(() => o.onload({ responseText: '// @version      0.5.9\n' }), 20); window.__opened = []; window.GM_openInTab = u => { window.__opened.push(u); return { close() {} }; }; });
    await t.inject(t.page.mainFrame());
    await t.page.waitForFunction(() => !!document.querySelector('[data-teams-plus-toast]')?.shadowRoot?.querySelector('[data-card="update"]'), null, { timeout: 15000 });
    const text = await t.page.evaluate(() => document.querySelector('[data-teams-plus-toast]').shadowRoot.querySelector('[data-card="update"]').textContent);
    assert.ok(/0\.5\.9/.test(text) && /0\.5\.0/.test(text), text);
    await t.page.evaluate(() => [...document.querySelector('[data-teams-plus-toast]').shadowRoot.querySelectorAll('[data-card="update"] button')].find(b => b.textContent === 'تحديث الآن').click());
    assert.ok((await t.page.evaluate(() => window.__opened[0])).includes('/feature/teams-plus-calendar-v010/scripts/teams-plus/teams-plus.user.js'));
  });

  await scenario('تشغيل السكربت مرتين لا ينشئ عنصرًا أو لوحة ثانية', async t => {
    await t.openTeams(); await t.until(x => x.appItems === 1, 'app item missing');
    await t.inject(t.page.mainFrame()); await t.inject(t.calendarFrame()); await pause(1500);
    single(await t.state());
  });

  for (const [status, title, why] of results) console.log(status + ': ' + title + (why ? '\n    ' + why : ''));
  if (results.some(r => r[0] === 'FAIL')) process.exitCode = 1;
})();
