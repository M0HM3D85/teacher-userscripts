import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('scripts/madrasati-smart-attendance/madrasati-smart-attendance.user.js', 'utf8');
const start = source.indexOf('    function cleanStudentNameCandidate(');
const end = source.indexOf('    function rawStudentStatus(', start);
assert.ok(start > 0 && end > start);
const code = source.slice(start, end) + '\n globalThis.detect = detectContext;';

function fixture({ count = 35, missingName = -1, duplicate = false, update = false, legacy = false } = {}) {
  const form = { id: update ? 'UpdateAttendStudents' : 'SaveAttendStudents', action: '/SchoolSchedule/AttendStudents/SaveAttendStudents' };
  const table = { tBodies: [{}] };
  const parent = {};
  const ids = [], rows = [];
  for (let i = 0; i < count; i++) {
    const id = { name: 'List[' + i + '].StudentId', value: String(duplicate ? 1 : 1000 + i) };
    ids.push(id);
    const row = {
      dataset: {}, classList: { add() {} }, parentElement: parent,
      getAttribute: () => '',
      innerText: i === missingName ? '' : 'طالب تجريبي',
      closest: sel => sel === 'form' ? form : sel === 'table' ? table : null,
      getClientRects: () => [{}],
    };
    row.querySelector = sel => sel.includes('AttendStatusId') ? { name: 'List[' + i + '].AttendStatusId' }
      : sel.includes('StudentId') ? id : sel.includes('Attend[') ? { name: 'Attend[' + i + ']' } : null;
    row.querySelectorAll = () => i === missingName ? [] : [
      { innerText: 'طالب تجريبي', closest: () => null },
      { innerText: 'حاضر غائب بعذر', closest: () => null },
    ];
    rows.push(row);
  }
  form.querySelector = sel => sel === '.btnSendAttend' && legacy ? {} : null;
  form.querySelectorAll = sel => sel.includes('StudentName') ? [] : sel.includes('StudentId') ? ids : sel.includes('tr.attend-row') ? rows : [];
  const document = {
    querySelector: sel => sel === '#' + form.id ? form : null,
    querySelectorAll: sel => sel === 'form' ? [form] : [],
    contains: () => true
  };
  const context = vm.createContext({
    document,
    q: (sel, root = document) => root.querySelector(sel),
    qa: (sel, root = document) => [...root.querySelectorAll(sel)],
    escapeAttr: s => s, normalizeArabic: s => s,
    makeStudentFromIndexedNameInput: () => { throw Error('Unexpected indexed name'); }
  });
  vm.runInContext(code, context);
  return context.detect();
}
const result = fixture();
assert.equal(result.mode, 'batch-create');
assert.equal(result.students.length, 35);
assert.equal(result.students[0].name, 'طالب تجريبي');
assert.equal(result.students[34].studentId, '1034');
assert.equal(result.students[0].layout, 'batch-create-visible-name');
assert.equal(fixture({ missingName: 12 }), null);
assert.equal(fixture({ duplicate: true }), null);
assert.equal(fixture({ legacy: true }), null);
assert.equal(fixture({ count: 0 }), null);
assert.equal(fixture({ update: true }).mode, 'batch-update');
console.log('PASS: visible-name attendance detection, complete 35-row roster, rejection cases and update compatibility.');
