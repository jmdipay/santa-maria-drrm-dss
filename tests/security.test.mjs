import test from 'node:test';
import assert from 'node:assert/strict';
import {ROLES, ADMINS, assertRole, assertScope, scopeRecords, validateRecord, csvText} from '../server/security.js';

const officer = {role: 'barangay_officer', barangay_id: '1'};
const schema = {fields: {
  name: {label: 'Name', type: 'text', required: true},
  count: {label: 'Count', type: 'number', min: 0, max: 100, step: 1},
  date: {label: 'Date', type: 'date'},
  status: {type: 'select', options: [{value: '1', label: 'Active'}, {value: '0', label: 'Archived'}]},
}};
const rejected = fn => assert.throws(fn, error => error.status === 400);

test('regular accounts are valid users but are never administrator roles', () => {
  assert.ok(ROLES.includes('user'));
  assert.equal(ADMINS.includes('user'), false);
  assert.throws(() => assertRole({role: 'user'}, ADMINS), error => error.status === 403);
  assert.throws(() => assertRole({role: 'user'}, ['barangay_officer', 'evaluator']), error => error.status === 403);
});

test('roles and barangay scope reject cross-barangay access', () => {
  assert.doesNotThrow(() => assertRole(officer, ['barangay_officer']));
  assert.throws(() => assertRole(officer, ['super_admin']), error => error.status === 403);
  assert.doesNotThrow(() => assertScope(officer, {barangay_id: 1}));
  assert.throws(() => assertScope(officer, {barangay_id: '2'}), error => error.status === 403);
  assert.throws(() => assertScope(officer, {}), error => error.status === 403);
  assert.deepEqual(scopeRecords(officer, [{id: 'a', barangay_id: 1}, {id: 'b', barangay_id: '2'}, {id: 'c'}]).map(row => row.id), ['a']);
});

test('officer without barangay assignment never receives unscoped records', () => {
  const unassigned = {role: 'barangay_officer'};
  assert.deepEqual(scopeRecords(unassigned, [{id: 'no-barangay'}, {id: 'assigned', barangay_id: '1'}]), []);
  assert.throws(() => assertScope(unassigned, {}), error => error.status === 403);
});

test('record validation rejects unknown fields and blank required text', () => {
  rejected(() => validateRecord({name: 'Valid', role: 'super_admin'}, schema));
  rejected(() => validateRecord({name: '  \n\t  '}, schema));
  assert.deepEqual(validateRecord({name: '  Santa Maria  ', status: 1}, schema), {name: 'Santa Maria', status: '1'});
  assert.deepEqual(validateRecord({count: 3}, schema, {partial: true}), {count: 3});
  rejected(() => validateRecord({name: ''}, schema, {partial: true}));
});

test('numeric validation accepts numbers and numeric input strings only', () => {
  for (const value of [true, false, [], [4], {}, ' ', Infinity, NaN, -1, 101, 1.5]) rejected(() => validateRecord({name: 'Valid', count: value}, schema));
  assert.equal(validateRecord({name: 'Valid', count: '25'}, schema).count, 25);
  assert.equal(validateRecord({name: 'Valid', count: 0}, schema).count, 0);
  assert.equal(validateRecord({weight: '1.25'}, {fields: {weight: {type: 'number', min: 0.01, max: 100, step: 0.01}}}).weight, 1.25);
});

test('date validation checks actual calendar days and leap years', () => {
  for (const date of ['2026-02-30', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '0000-00-00', '2026-1-01']) rejected(() => validateRecord({name: 'Valid', date}, schema));
  assert.equal(validateRecord({name: 'Valid', date: '2024-02-29'}, schema).date, '2024-02-29');
});

test('CSV export neutralizes direct and whitespace-prefixed spreadsheet formulas', () => {
  for (const value of ['=1+1', '+SUM(1,2)', '@SUM(1,2)', '-1+2', '\t=1+1', '\r=1+1', ' =1+1', '\n=1+1', ' \t@SUM(1,2)']) {
    const csv = csvText([{value}], {value: 'Value'});
    const data = csv.slice(csv.indexOf('\r\n') + 2);
    assert.ok(data.startsWith('"\''), `Unprotected CSV value: ${JSON.stringify(value)}`);
  }
  assert.equal(csvText([{value: 'ordinary, "quoted" text'}], {value: 'Value'}), '\uFEFF"Value"\r\n"ordinary, ""quoted"" text"');
});
