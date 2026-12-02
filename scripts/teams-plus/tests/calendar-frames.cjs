'use strict';
// Two-frame browser test for the Teams panel and the embedded Outlook calendar.
// It loads the shipped userscript into real cross-origin frames on the Teams and
// Outlook origins. Network requests are answered locally, so no Microsoft account
// or real meeting is involved.
//
// Run from the repository root (needs Playwright and a Chrome/Chromium binary):
//   node scripts/teams-plus/tests/calendar-frames.cjs
// Optional: PLAYWRIGHT_MODULE=/path/to/playwright CHROME_PATH=/usr/bin/google-chrome
//           TP_SOURCE=scripts/teams-plus/teams-plus-0.3.1.txt (test another copy)
//           TP_GM_DELAY=300 (milliseconds before a stored value reaches the other frame)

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
const pause = ms => new Promise(r => setTimeout(r, ms));

// Tampermonkey keeps a value cache per frame and propagates writes to other frames
// asynchronously. The shim reproduces that, so cross-frame timing bugs show up here.
const gmShim = `(() => {
  const cache = new Map();
  const copy = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
  window.__gmApply = (k, v) => { if (v === undefined) cache.delete(k); else cache.set(k, v); };
  window.GM_getValue = (k, d) => cache.has(k) ? copy(cache.get(k)) : d;
  window.GM_setValue = (k, v) => { cache.set(k, copy(v)); window.__gmWrite(k, copy(v)); };
  window.GM_deleteValue = k => { cache.delete(k); window.__gmWrite(k, undefined); };
  window.GM_listValues = () => Array.from(cache.keys());
  window.GM_notification = () => {};
  window.GM_openInTab = () => ({ close() {} });
})();`;

// Teams wraps its UI in a FluentProvider that defines the theme as CSS variables.
const teamsPage = '<!doctype html><html lang="ar" dir="rtl"><body><div class="fui-FluentProvider" id="app" style="--colorNeutralBackground1:#292929;--colorNeutralBackground2:#242424;--colorNeutralForeground1:#ffffff;--colorNeutralForeground3:#adadad;--colorNeutralStroke2:#525252;--colorBrandForeground1:#7f85f5;--colorBrandBackground:#4f52b2;--borderRadiusXLarge:8px;--borderRadiusMedium:4px;background:#292929">Teams</div></body></html>';
// Outlook day view with two lessons for today. Each event counts its own clicks.
const outlookPage = `<!doctype html><html lang="ar" dir="rtl"><body><div id="cal"></div><script>
  const d = new Date(), month = new Intl.DateTimeFormat('ar', { month: 'long', calendar: 'gregory' }).format(d);
  const tail = d.getDate() + ' ' + month + ' ' + d.getFullYear();
  window.__clicks = {};
  for (const [title, from, to] of [['درس تجريبي أ', '7:00', '7:45'], ['درس تجريبي ب', '8:00', '8:45']]) {
    const b = document.createElement('button');
    b.setAttribute('aria-label', title + '، ' + from + ' ص إلى ' + to + ' ص، ' + tail);
    b.textContent = title; b.onclick = () => { window.__clicks[title] = (window.__clicks[title] || 0) + 1; };
    document.getElementById('cal').append(b);
  }
</script></body></html>`;

async function setup() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--site-per-process'] });
  const context = await browser.newContext({ locale: 'ar-SA' });
  const store = new Map();
  let page;
  await context.exposeBinding('__gmWrite', async ({ frame }, k, v) => {
    if (v === undefined) store.delete(k); else store.set(k, v);
    setTimeout(() => {
      for (const f of page?.frames() || []) if (f !== frame) f.evaluate(([a, b]) => window.__gmApply?.(a, b), [k, v]).catch(() => {});
    }, gmDelay);
  });
  await context.addInitScript(gmShim);
  await context.route('https://teams.microsoft.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: teamsPage }));
  await context.route('https://outlook.office.com/**', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: outlookPage }));
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));

  const inject = async frame => {
    for (const [k, v] of store) await frame.evaluate(([a, b]) => window.__gmApply(a, b), [k, v]);
    await frame.addScriptTag({ content: source });
  };
  const calendarFrame = () => page.frames().find(f => f.url().startsWith('https://outlook.office.com/'));
  const openTeams = async ({ withFrame = true, injectParent = true } = {}) => {
    await page.goto(TEAMS);
    if (injectParent) await inject(page.mainFrame());
    if (withFrame) await addFrame();
  };
  // Teams inserts the hosted calendar; the userscript in it may start before or after the parent.
  const addFrame = async ({ injectAfter = 0, beforeExisting = false } = {}) => {
    const attached = page.waitForEvent('frameattached');
    await page.evaluate(([url, before]) => {
      const f = document.createElement('iframe'); f.name = 'embedded-page-container'; f.src = url;
      f.style.cssText = 'width:900px;height:500px;border:0';
      const old = document.querySelector('iframe[name="embedded-page-container"]');
      if (before && old) old.before(f); else document.body.append(f);
    }, [OUTLOOK, beforeExisting]);
    const frame = await attached; await frame.waitForLoadState('load');
    if (injectAfter >= 0) { await pause(injectAfter); await inject(frame); }
    return frame;
  };
  const removeFrames = () => page.evaluate(() => document.querySelectorAll('iframe[name="embedded-page-container"]').forEach(f => f.remove()));
  const panel = () => page.locator('[data-teams-plus-panel]');
  // The active tab is disabled, so only click the calendar tab when another tab is open.
  const showCalendar = async () => { const tab = panel().locator('nav button', { hasText: 'حصص اليوم' }); if (await tab.isEnabled()) await tab.click(); };
  const state = () => page.evaluate(() => {
    const hosts = document.querySelectorAll('[data-teams-plus-panel]');
    const allRoots = Array.from(document.querySelectorAll('*')).filter(e => e.shadowRoot).map(e => e.shadowRoot);
    const root = hosts[0]?.shadowRoot;
    const sec = root?.querySelector('section');
    return {
      hosts: hosts.length,
      shadowHosts: allRoots.length,
      launchers: allRoots.flatMap(r => Array.from(r.querySelectorAll('header.bar button'))).filter(b => b.textContent.trim() === 'Teams Plus').length,
      expanded: !!sec && !sec.hidden,
      tab: root?.querySelector('nav [aria-current=page]')?.textContent.trim() || '',
      tabs: Array.from(root?.querySelectorAll('nav button') || []).map(b => b.textContent.trim()),
      events: Array.from(root?.querySelectorAll('section button.event') || []).map(b => b.querySelector('strong')?.textContent),
      buttons: Array.from(sec?.querySelectorAll(':scope > button') || []).map(b => b.textContent.trim()),
      status: sec?.querySelector('p[role=status]')?.textContent || '',
      running: document.documentElement.getAttribute('data-teams-plus-running')
    };
  });
  const frameState = frame => frame.evaluate(() => ({
    shadowHosts: Array.from(document.querySelectorAll('*')).filter(e => e.shadowRoot).length,
    clicks: window.__clicks, running: document.documentElement.getAttribute('data-teams-plus-running')
  }));
  const until = async (fn, what, ms = 5000) => {
    const end = Date.now() + ms; let last;
    while (Date.now() < end) { last = await state(); if (fn(last)) return last; await pause(100); }
    assert.fail(what + '\n' + JSON.stringify(last, null, 1));
  };
  return { browser, page, errors, store, openTeams, addFrame, removeFrames, calendarFrame, panel, showCalendar, state, frameState, until, inject };
}

const results = [];
async function scenario(title, body) {
  const t = await setup();
  try { await body(t); assert.deepEqual(t.errors, [], 'page errors'); results.push(['PASS', title]); }
  catch (e) { results.push(['FAIL', title, e.message.split('\n').slice(0, 6).join('\n    ')]); }
  finally { await t.browser.close(); }
}
const single = s => { assert.equal(s.hosts, 1, 'one panel host'); assert.equal(s.launchers, 1, 'one Teams Plus button'); assert.equal(s.shadowHosts, 1, 'no extra overlay'); };
const calendarShown = s => s.tab === 'حصص اليوم' && s.events.length === 2;

(async () => {
  await scenario('فتح التقويم: زر واحد ولوحة واحدة وحصص اليوم تظهر في اللوحة', async t => {
    await t.openTeams();
    const s = await t.until(calendarShown, 'calendar did not reach the panel');
    single(s); assert.equal(s.expanded, true);
    assert.equal((await t.frameState(t.calendarFrame())).shadowHosts, 0, 'Outlook frame draws no UI');
  });

  await scenario('تأخر تحميل إطار Outlook ثلاث ثوانٍ بعد لوحة Teams', async t => {
    await t.openTeams({ withFrame: false });
    single(await t.state());
    await t.addFrame({ injectAfter: 3000 });
    single(await t.until(calendarShown, 'late frame never connected'));
  });

  await scenario('إطار Outlook يبدأ قبل سكربت Teams', async t => {
    await t.openTeams({ withFrame: false, injectParent: false });
    await t.addFrame();
    await pause(500);
    await t.inject(t.page.mainFrame());
    single(await t.until(calendarShown, 'early frame never connected'));
  });

  await scenario('ضغطة واحدة على موعد تنفذ الإجراء مرة واحدة، والنقر المزدوج لا يكرره', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.buttons.includes('عرض خيارات الحصة'), 'detail view missing');
    assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي أ': 1 });
    await t.showCalendar();
    await t.panel().locator('button', { hasText: 'عودة إلى القائمة' }).click();
    await t.until(s => s.events.length === 2, 'list missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي ب' }).dblclick();
    await pause(600);
    assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي أ': 1, 'درس تجريبي ب': 1 });
  });

  await scenario('بعد اختيار حصة تبقى اللوحة على إعداداتها ولا تقفز إلى بطاقة أخرى', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.buttons.includes('عرض خيارات الحصة'), 'detail view missing');
    await pause(gmDelay + 2500); // longer than the panel's 1.8 s refresh
    const s = await t.state();
    assert.equal(s.tab, 'حصص اليوم', 'panel left the calendar tab');
    assert.ok(s.buttons.includes('عرض خيارات الحصة'), 'lesson options disappeared');
    assert.ok(s.tabs.includes('بطاقة الحصة'), 'selected lesson not known to the panel');
  });

  await scenario('الانتقال إلى الاجتماع ثم العودة إلى التقويم ثلاث مرات', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.buttons.includes('عرض خيارات الحصة'), 'detail view missing');
    for (let i = 0; i < 3; i++) {
      await t.removeFrames();
      await t.page.evaluate(() => { const b = document.createElement('button'); b.id = 'hangup-button'; b.textContent = 'مغادرة'; document.body.append(b); });
      let s = await t.until(x => !x.tabs.includes('حصص اليوم'), 'calendar tab stayed after leaving');
      single(s);
      await t.page.evaluate(() => document.getElementById('hangup-button').remove());
      await t.addFrame({ injectAfter: i * 700 });
      s = await t.until(x => x.tabs.includes('حصص اليوم'), 'calendar did not come back (round ' + (i + 1) + ')');
      single(s);
      await t.showCalendar();
      await t.until(x => x.events.length === 2, 'events missing after return');
      await t.panel().locator('button.event', { hasText: 'درس تجريبي ب' }).click();
      await pause(500);
      assert.deepEqual((await t.frameState(t.calendarFrame())).clicks, { 'درس تجريبي ب': 1 }, 'round ' + (i + 1));
    }
  });

  await scenario('إعادة تحميل إطار Outlook في مكانه', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    const frame = t.calendarFrame();
    await frame.goto(OUTLOOK);
    await t.inject(frame);
    const s = await t.until(x => x.tabs.includes('حصص اليوم') && x.events.length === 2 || x.tab !== 'حصص اليوم' && x.tabs.includes('حصص اليوم'), 'calendar did not reconnect after reload');
    single(s);
    await t.showCalendar();
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await pause(500);
    assert.deepEqual((await t.frameState(frame)).clicks, { 'درس تجريبي أ': 1 });
  });

  await scenario('ظهور إطار مضمّن آخر مؤقتًا ثم اختفاؤه لا يفصل التقويم الحالي', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    const frame = t.calendarFrame();
    await t.page.evaluate(() => { const f = document.createElement('iframe'); f.name = 'embedded-page-container'; f.id = 'other'; document.body.prepend(f); });
    await pause(1200);
    await t.page.evaluate(() => document.getElementById('other').remove());
    const s = await t.until(x => x.tabs.includes('حصص اليوم'), 'calendar lost after another embedded frame came and went');
    single(s);
    await t.showCalendar();
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await pause(500);
    assert.deepEqual((await t.frameState(frame)).clicks, { 'درس تجريبي أ': 1 });
  });

  await scenario('زر تقرير الحصة المنتهية يفتح تبويب التقرير في اللوحة نفسها', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    await t.panel().locator('button.event', { hasText: 'درس تجريبي أ' }).click();
    await t.until(s => s.tabs.includes('بطاقة الحصة'), 'lesson not selected');
    await t.calendarFrame().evaluate(() => {
      const key = GM_listValues().find(k => k.startsWith('teams-plus:v1:lesson:') && k.endsWith('درس تجريبي أ'));
      GM_setValue(key, { ...GM_getValue(key), state: 'منتهية' });
    });
    await t.panel().locator('button', { hasText: 'عودة إلى القائمة' }).click();
    await t.panel().locator('button', { hasText: 'تقرير درس تجريبي أ' }).click();
    const s = await t.until(x => x.tab === 'التقرير', 'report tab did not open');
    single(s);
    await pause(gmDelay + 2500);
    assert.equal((await t.state()).tab, 'التقرير', 'panel left the report tab');
  });

  await scenario('اللوحة تأخذ ألوان Teams الحالية وتتبع تغييرها', async t => {
    await t.openTeams({ withFrame: false });
    const read = () => t.page.evaluate(() => { const h = document.querySelector('[data-teams-plus-panel]'), cs = getComputedStyle(h);
      return { surface: cs.getPropertyValue('--surface').trim(), brand: cs.getPropertyValue('--brand').trim(), radius: cs.getPropertyValue('--radius').trim(), bg: getComputedStyle(h.shadowRoot.querySelector('header.bar')).backgroundColor }; });
    let c = await read();
    assert.deepEqual([c.surface, c.brand, c.radius, c.bg], ['#292929', '#7f85f5', '8px', 'rgb(41, 41, 41)']);
    await t.page.evaluate(() => { const a = document.getElementById('app'); a.style.setProperty('--colorNeutralBackground1', '#ffffff'); a.style.setProperty('--colorBrandForeground1', '#5b5fc7'); a.style.background = '#ffffff'; });
    await pause(1800);
    c = await read();
    assert.deepEqual([c.surface, c.brand, c.bg], ['#ffffff', '#5b5fc7', 'rgb(255, 255, 255)']);
  });

  await scenario('تشغيل السكربت مرتين في الصفحة نفسها لا ينشئ لوحة ثانية', async t => {
    await t.openTeams();
    await t.until(calendarShown, 'calendar missing');
    await t.inject(t.page.mainFrame());
    await t.inject(t.calendarFrame());
    await pause(1000);
    single(await t.state());
  });

  for (const [status, title, why] of results) console.log(status + ': ' + title + (why ? '\n    ' + why : ''));
  if (results.some(r => r[0] === 'FAIL')) process.exitCode = 1;
})();
