'use strict';
// Class detection from invitees or meeting attendees, with invented names only.
// Run: node scripts/teams-plus/tests/class-detection.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(process.env.TP_SOURCE || path.join(__dirname, '..', 'teams-plus.user.js'), 'utf8');
const bootstrap = '  if(onTeams&&window.top!==window.self)return;';
const storage = new Map();
const sandbox = {
  TextEncoder, TextDecoder, Blob, URL, Response, DecompressionStream, crypto,
  location: new URL('https://teams.microsoft.com/v2/'), matchMedia: () => ({ matches: false }), confirm: () => true,
  GM_getValue: (k, d) => storage.has(k) ? structuredClone(storage.get(k)) : d,
  GM_setValue: (k, v) => storage.set(k, structuredClone(v)), GM_listValues: () => [...storage.keys()], GM_deleteValue: k => storage.delete(k)
};
vm.runInNewContext(source.slice(0, source.indexOf(bootstrap)) +
  'globalThis.api={save,calendarLesson,classEvidence,suggestClass,detectClass,sameName};})();', sandbox);
const A = sandbox.api;

// Three classes of 20 with roster-style four-part names; families repeat across classes.
const first = ['أحمد','خالد','سعود','فيصل','ريان','عبدالرحمن','تركي','نايف','ماجد','يزيد','بندر','عمر','حمزة','زياد','وليد','طلال','مشعل','أنس','بسام','ثامر'];
const family = ['آل سالم','العتيبي','الغامدي','بن ناصر','القرني','الحربي','آل مفرح','الشهري','الزهراني','العمري'];
const groups = ['الصف أ','الصف ب','الصف ج'];
const students = [];
groups.forEach((group, g) => first.forEach((f, i) => students.push({
  name: `${f} ${first[(i + g + 3) % 20]} ${first[(i + 2 * g + 7) % 20]} ${family[(i + g) % 10]}`,
  email: `s${g}${i}@school.example.invalid`, group
})));
A.save('students', students);
let n = 0;
const lesson = title => A.calendarLesson({ title: title || 'درس ' + (++n), start: 480 + n, end: 520 + n });
const short = p => { const t = p.name.split(' '); return t[0] + ' ' + t.slice(3).join(' ').replace(/^ال/, ''); }; // "أحمد غامدي", "زياد آل سالم"
const inClass = g => students.filter(p => p.group === groups[g]);

assert.ok(A.sameName('عبدالرحمن آل مفرح', 'عبد الرحمن خالد سعود آل مفرح'), 'عبد + الرحمن and آل');
assert.ok(A.sameName('ريان الشهري', 'ريان أحمد خالد شهري'), 'ال prefix');
assert.ok(!A.sameName('ريان الشهري', 'ريان أحمد خالد الغامدي'), 'different family');
assert.ok(!A.sameName('ريان', 'ريان أحمد خالد الغامدي'), 'first name alone');

// Invitee list of a whole class, display names short: assigned without asking.
let s = lesson(); A.detectClass(s, { names: inClass(1).map(short) }, true);
assert.equal(s.group, groups[1]); assert.equal(s.students.length, 20);

// A few attendees: suggestion only.
s = lesson(); A.detectClass(s, { names: inClass(2).slice(0, 4).map(p => p.name) }, true);
assert.ok(!s.group); assert.equal(s.classHint.group, groups[2]);

// Two emails from one class: assigned.
s = lesson(); A.detectClass(s, { emails: inClass(0).slice(0, 2).map(p => p.email.toUpperCase()) }, true);
assert.equal(s.group, groups[0]);

// Mixed classes: no decision.
s = lesson(); A.detectClass(s, { names: [...inClass(0).slice(0, 4), ...inClass(1).slice(0, 4)].map(p => p.name) }, true);
assert.ok(!s.group); assert.ok(!s.classHint);

// Class name in the title: suggestion only.
s = lesson('مراجعة ' + groups[2]); A.detectClass(s, {}, true);
assert.ok(!s.group); assert.equal(s.classHint.group, groups[2]);

// A remembered choice is not overwritten.
s = lesson(); s.group = groups[0]; A.detectClass(s, { names: inClass(1).map(short) }, true);
assert.equal(s.group, groups[0]);

console.log('PASS: class detection from invitee names, attendees, emails, mixed classes and title');
