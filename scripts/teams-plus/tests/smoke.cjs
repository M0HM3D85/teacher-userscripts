'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'teams-plus.user.js'), 'utf8');
const bootstrap = '  if(onTeams&&window.top!==window.self)return;';
assert.equal(source.split(bootstrap).length, 2, 'Update the test harness if the UI bootstrap moved');

// Run the shipped algorithms with in-memory Tampermonkey storage, without opening Teams.
const storage = new Map();
const sandbox = {
  TextEncoder, TextDecoder, Blob, URL, Response, DecompressionStream, crypto,
  location: new URL('https://teams.microsoft.com/v2/'),
  matchMedia: () => ({ matches: false }),
  GM_getValue: (key, fallback) => storage.has(key) ? structuredClone(storage.get(key)) : fallback,
  GM_setValue: (key, value) => storage.set(key, structuredClone(value)),
  GM_listValues: () => Array.from(storage.keys()),
  DOMParser: class { constructor() { throw Error('Native DOMParser disabled for this test'); } }
};
vm.runInNewContext(source.slice(0, source.indexOf(bootstrap)) +
  'globalThis.testApi = { workbook, readWorkbook, mapRoster, spanSummary, calendarLesson, save, log, makeReport }; })();', sandbox);
const api = sandbox.testApi;

async function run() {
  const email = 'student@example.invalid';
  const rows = [['Display name', 'School account'], ['طالب تجريبي', email]];
  const book = api.workbook({ Students: rows });
  const [sheet] = await api.readWorkbook(await book.arrayBuffer());
  assert.equal(sheet.sheetName, 'Students');
  const fields = { name: 0, email: 1, group: -1 };
  const roster = api.mapRoster(sheet, 0, fields, 'الفصل أ');
  assert.equal(roster.students.length, 1);
  assert.equal(roster.students[0].email, email);
  assert.equal(roster.students[0].group, 'الفصل أ');
  const conflict = api.mapRoster([...sheet, ['اسم مختلف', email]], 0, fields, 'الفصل أ');
  assert.equal(conflict.conflict, 1);

  const lesson = api.calendarLesson({ title: 'درس تجريبي', start: 540, end: 585 });
  lesson.students = roster.students;
  const periods = [[0, 60000], [120000, 180000]];
  api.save('official:' + lesson.id, periods.map(([a,b]) => ({
    who: email, a: lesson.start+a, b: lesson.start+b, source: 'تقرير Teams'
  })));
  assert.equal(api.spanSummary([[0,10],[5,20],[25,30]]), 25);
  const first = api.log(lesson, 'مشاركة', email);
  api.log(lesson, 'تصحيح مشاركة', email, first.eid);
  api.log(lesson, 'مشاركة', email);
  const report = api.makeReport(lesson);
  const [head, student, ...extra] = report['كشف الطلاب'];
  assert.equal(extra.length, 0);
  assert.equal(student[head.indexOf('مدة الحضور المكتملة بالدقائق')], 2);
  assert.equal(student[head.indexOf('مرات العودة')], 1);
  assert.equal(student[head.indexOf('المشاركات المعتمدة')], 1);
  const exported = await api.readWorkbook(await api.workbook(report).arrayBuffer());
  assert.equal(exported.length, 5);
  console.log('PASS: XLSX import, custom columns, conflicting identity, attendance periods, participation correction and XLSX export');

  // Local tracking: a short gap (chat pane hid the roster) keeps one period; a long gap does not;
  // ending the lesson from Teams Plus closes the open period at that moment.
  const local = api.calendarLesson({ title: 'درس محلي', start: 600, end: 645 });
  local.students = roster.students;
  const t0 = local.start, min = 60000, other = 'other@example.invalid';
  api.log(local, 'دخول مرصود', email, '', 'قائمة Teams', t0);
  api.log(local, 'دخول مرصود', other, '', 'قائمة Teams', t0);
  api.log(local, 'فجوة رصد', '', 'آخر قراءة كاملة', 'لوحة المعلم', t0 + 5 * min);
  api.log(local, 'دخول مرصود', email, '', 'قائمة Teams', t0 + 6 * min);
  api.log(local, 'خروج مرصود', email, '', 'قائمة Teams', t0 + 10 * min);
  api.log(local, 'دخول مرصود', email, '', 'قائمة Teams', t0 + 11 * min);
  api.log(local, 'فجوة رصد', '', 'نهاية الحصة', 'لوحة المعلم', t0 + 20 * min);
  const times = api.makeReport(local)['فترات الحضور'].slice(1);
  if (process.env.TP_DEBUG) console.log(JSON.stringify(times));
  const mine = times.filter(r => r[0] === 'طالب تجريبي'), theirs = times.filter(r => r[0] === other);
  assert.equal(mine.length, 2, 'short gap should not split the first period');
  assert.match(mine[0][3], /فجوة قصيرة/);
  assert.match(mine[1][3], /نهاية الحصة/);
  assert.ok(mine[1][2], 'ending the lesson closes the open period');
  assert.equal(theirs.length, 1);
  assert.match(theirs[0][3], /غير مكتملة/, 'an account not seen after the gap stays incomplete');
  console.log('PASS: short monitoring gap keeps a period whole, lesson end closes open periods');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
