import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp} from '../server/app.js';
import {seedCollections} from '../server/domain/seed.js';

const clone = value => structuredClone(value);

// Test-only Firestore double. Reads and writes use copies, and transaction writes
// become visible only after the callback succeeds, matching the API contract.
class MemoryFirestore {
  constructor(collections) {
    this.data = new Map(Object.entries(collections).map(([name, rows]) => [name, new Map(rows.map(({id, ...row}) => [String(id), clone(row)]))]));
    this.beforeTransaction = null;
  }
  rows(name) {
    if (!this.data.has(name)) this.data.set(name, new Map());
    return this.data.get(name);
  }
  snapshot(name, id) {
    const value = this.rows(name).get(id);
    return {id, exists: value !== undefined, data: () => value === undefined ? undefined : clone(value)};
  }
  collection(name) {
    const db = this;
    const query = maximum => ({
      limit: count => query(count),
      get: async () => ({docs: [...db.rows(name).keys()].slice(0, maximum).map(id => db.snapshot(name, id))}),
      doc: (id = randomUUID()) => ({collection: name, id, get: async () => db.snapshot(name, id)}),
    });
    return query(Infinity);
  }
  apply(writes) {
    for (const {ref, create} of writes) {
      if (create && this.rows(ref.collection).has(ref.id)) throw Object.assign(new Error('Document already exists.'), {code: 6});
    }
    for (const {ref, row, options} of writes) {
      const old = this.rows(ref.collection).get(ref.id);
      this.rows(ref.collection).set(ref.id, options?.merge ? {...old, ...clone(row)} : clone(row));
    }
  }
  batch() {
    const writes = [];
    return {set: (ref, row, options) => writes.push({ref, row: clone(row), options}), create: (ref, row) => writes.push({ref, row: clone(row), create: true}), commit: async () => this.apply(writes)};
  }
  async runTransaction(callback) {
    if (this.beforeTransaction) { const hook = this.beforeTransaction; this.beforeTransaction = null; hook(); }
    const writes = [];
    const result = await callback({get: async ref => this.snapshot(ref.collection, ref.id), set: (ref, row, options) => writes.push({ref, row: clone(row), options}), create: (ref, row) => writes.push({ref, row: clone(row), create: true})});
    this.apply(writes);
    return result;
  }
}

async function fixture(t) {
  const records = clone(seedCollections);
  records.users = [
    {id: 'officer', role: 'barangay_officer', barangay_id: '1', status: 'Active', full_name: 'Test Officer'},
    {id: 'admin', role: 'super_admin', status: 'Active', full_name: 'Test Administrator'},
    {id: 'evaluator', role: 'evaluator', status: 'Active', full_name: 'Test Evaluator'},
    {id: 'inactive', role: 'evaluator', status: 'Inactive'},
    {id: 'unknownrole', role: 'owner', status: 'Active'},
    {id: 'regular', email: 'regular@example.test', role: 'user', barangay_id: '1', status: 'Active', full_name: 'Regular User'},
    {id: 'inactive-regular', role: 'user', status: 'Inactive', full_name: 'Inactive User'},
  ];
  records.incidents = [
    {id: 'incident-1', barangay_id: '1', incident_title: 'First barangay record', hazard_type_id: '1', status: 'Verified'},
    {id: 'incident-2', barangay_id: '2', incident_title: 'Second barangay record', hazard_type_id: '1', status: 'Verified'},
  ];
  const db = new MemoryFirestore(records);
  const verifiedTokens = [];
  const auth = {verifyIdToken: async (token, checkRevoked) => {
    verifiedTokens.push({token, checkRevoked});
    if (token === 'expired') throw new Error('Expired test token');
    if (token === 'registration-token') return {uid: 'new-user', email: 'new-user@example.test', role: 'super_admin'};
    if (token === 'no-email') return {uid: 'email-less-user'};
    return {uid: token, email: `${token}@example.test`};
  }};
  const app = createApp({servicesProvider: async () => ({db, auth, bucket: null}), statusProvider: () => ({configured: true, firebase: {projectId: 'test-only'}})});
  const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const request = async (url, {token = 'officer', method = 'GET', body} = {}) => {
    const headers = {Connection: 'close'};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(origin + url, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return {status: response.status, data, headers: response.headers};
  };
  return {db, request, verifiedTokens};
}

test('HTTP registration binds a regular profile to verified Firebase identity and ignores privileged claims', async t => {
  const {request, db, verifiedTokens} = await fixture(t);
  const response = await request('/api/register', {
    token: 'registration-token', method: 'POST',
    body: {full_name: '  Newly Registered User  ', barangay_id: '1', contact_number: '  09123456789  '},
  });
  assert.equal(response.status, 201, JSON.stringify(response.data));
  assert.equal(response.data.user.uid, 'new-user');
  assert.equal(response.data.user.email, 'new-user@example.test');
  assert.equal(response.data.user.role, 'user');
  assert.equal(response.data.user.status, 'Active');
  const profile = db.rows('users').get('new-user');
  assert.equal(profile.full_name, 'Newly Registered User');
  assert.equal(profile.contact_number, '09123456789');
  assert.equal(profile.barangay_id, '1');
  assert.equal(profile.email, 'new-user@example.test');
  assert.equal(profile.role, 'user');
  assert.equal(profile.password, undefined);
  assert.equal(db.rows('users').has('registration-token'), false);
  assert.deepEqual(verifiedTokens[0], {token: 'registration-token', checkRevoked: true});
  assert.equal((await request('/api/me', {token: 'registration-token'})).data.user.role, 'user');
  assert.ok(db.rows('audit_logs').size > 0);
});

test('HTTP registration requires an authenticated email identity and rejects privilege fields without creating profiles', async t => {
  const {request, db} = await fixture(t);
  const initialCount = db.rows('users').size;
  for (const token of [null, 'expired']) {
    const response = await request('/api/register', {token, method: 'POST', body: {full_name: 'New User'}});
    assert.equal(response.status, 401, JSON.stringify(response.data));
  }
  const noEmail = await request('/api/register', {token: 'no-email', method: 'POST', body: {full_name: 'New User'}});
  assert.equal(noEmail.status, 400, JSON.stringify(noEmail.data));
  for (const [field, value] of Object.entries({role: 'super_admin', status: 'Active', uid: 'admin', email: 'admin@example.test', password: 'unused-test-password'})) {
    const response = await request('/api/register', {token: 'registration-token', method: 'POST', body: {full_name: 'New User', [field]: value}});
    assert.equal(response.status, 400, `${field}: ${JSON.stringify(response.data)}`);
  }
  assert.equal(db.rows('users').size, initialCount);
  assert.equal(db.rows('users').has('new-user'), false);
  assert.equal(db.rows('users').has('email-less-user'), false);
});

test('HTTP registration validates profile fields and accepts only active barangays', async t => {
  const {request, db} = await fixture(t);
  db.rows('barangays').set('inactive-barangay', {name: 'Inactive barangay', status: 'Inactive'});
  for (const body of [
    {}, {full_name: ' '}, {full_name: 'A'}, {full_name: 'A'.repeat(101)},
    {full_name: 'New User', contact_number: '1'.repeat(31)},
    {full_name: 'New User', contact_number: {}},
    {full_name: 'New User', barangay_id: 'inactive-barangay'},
  ]) {
    const response = await request('/api/register', {token: 'registration-token', method: 'POST', body});
    assert.equal(response.status, 400, JSON.stringify(response.data));
  }
  const missingBarangay = await request('/api/register', {token: 'registration-token', method: 'POST', body: {full_name: 'New User', barangay_id: 'no-such-barangay'}});
  assert.equal(missingBarangay.status, 404, JSON.stringify(missingBarangay.data));
  assert.equal(db.rows('users').has('new-user'), false);
  const optionalBarangay = await request('/api/register', {token: 'registration-token', method: 'POST', body: {full_name: 'New User'}});
  assert.equal(optionalBarangay.status, 201, JSON.stringify(optionalBarangay.data));
  assert.equal(optionalBarangay.data.user.barangay_id, null);
});

test('HTTP repeated registration preserves existing profile and administrator privileges without reactivating blocked users', async t => {
  const {request, db} = await fixture(t);
  const before = clone(db.rows('users').get('admin'));
  const existing = await request('/api/register', {token: 'admin', method: 'POST', body: {full_name: 'Replacement name', barangay_id: '2'}});
  assert.equal(existing.status, 200, JSON.stringify(existing.data));
  assert.equal(existing.data.user.role, 'super_admin');
  assert.deepEqual(db.rows('users').get('admin'), before);
  const body = {full_name: 'First registration', barangay_id: '1'};
  assert.equal((await request('/api/register', {token: 'registration-token', method: 'POST', body})).status, 201);
  const registered = clone(db.rows('users').get('new-user'));
  const retried = await request('/api/register', {token: 'registration-token', method: 'POST', body: {full_name: 'Retry name', barangay_id: '2'}});
  assert.equal(retried.status, 200, JSON.stringify(retried.data));
  assert.deepEqual(db.rows('users').get('new-user'), registered);
  for (const token of ['inactive', 'inactive-regular', 'unknownrole']) {
    const previous = clone(db.rows('users').get(token));
    const response = await request('/api/register', {token, method: 'POST', body: {full_name: 'Attempted reactivation'}});
    assert.equal(response.status, 403, JSON.stringify(response.data));
    assert.deepEqual(db.rows('users').get(token), previous);
  }
});

test('HTTP regular users can update their own contact profile but cannot read or change staff records', async t => {
  const {request, db} = await fixture(t);
  const token = 'regular';
  assert.equal((await request('/api/me', {token})).data.user.role, 'user');
  const updated = await request('/api/me', {token, method: 'PATCH', body: {full_name: 'Updated User', contact_number: '09123456789'}});
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal(db.rows('users').get(token).full_name, 'Updated User');
  for (const [field, value] of Object.entries({role: 'super_admin', email: 'admin@example.test', status: 'Inactive', barangay_id: '2', uid: 'admin'})) {
    const response = await request('/api/me', {token, method: 'PATCH', body: {[field]: value}});
    assert.equal(response.status, 400, `${field}: ${JSON.stringify(response.data)}`);
  }
  for (const path of ['/api/modules', '/api/references', '/api/records/incidents', '/api/assessments', '/api/analytics', '/api/users', '/api/documents', '/api/reports?type=evacuation_centers', '/api/notifications']) {
    const response = await request(path, {token});
    assert.equal(response.status, 403, `${path}: ${JSON.stringify(response.data)}`);
    assert.equal(response.data.code, 'STAFF_ACCESS_REQUIRED');
  }
  for (const [path, method, body] of [
    ['/api/users', 'POST', {email: 'created@example.test', full_name: 'Unauthorized Admin', role: 'super_admin'}],
    ['/api/users/officer', 'PATCH', {role: 'super_admin'}],
    ['/api/records/incidents', 'POST', {record: {incident_title: 'Unauthorized incident'}}],
    ['/api/records/incidents/incident-1', 'PATCH', {record: {incident_title: 'Unauthorized edit'}}],
  ]) {
    const response = await request(path, {token, method, body});
    assert.equal(response.status, 403, `${path}: ${JSON.stringify(response.data)}`);
  }
  assert.equal(db.rows('users').get('regular').role, 'user');
  assert.equal(db.rows('users').get('officer').role, 'barangay_officer');
  assert.equal(db.rows('incidents').size, 2);
  assert.equal(db.rows('incidents').get('incident-1').incident_title, 'First barangay record');
  assert.equal((await request('/api/public', {token})).status, 200);
  assert.equal((await request('/api/config', {token})).status, 200);
});

test('HTTP auth rejects missing, expired, inactive, missing-profile, and unknown-role identities', async t => {
  const {request} = await fixture(t);
  for (const [token, expected] of [[null, 401], ['expired', 401], ['inactive', 403], ['missing-user', 403], ['unknownrole', 403]]) {
    const response = await request('/api/me', {token});
    assert.equal(response.status, expected, `${token}: ${JSON.stringify(response.data)}`);
    if (token === 'missing-user') assert.equal(response.data.code, 'REGISTRATION_REQUIRED');
  }
  assert.equal((await request('/api/me')).data.user.barangay_id, '1');
});

test('HTTP officer records are scoped, forced to assigned barangay, and reject unauthorized fields', async t => {
  const {request, db} = await fixture(t);
  const listed = await request('/api/records/incidents');
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.data.records.map(row => row.id), ['incident-1']);
  const created = await request('/api/records/incidents', {method: 'POST', body: {record: {barangay_id: '2', hazard_type_id: '1', incident_title: 'Officer-created record', status: 'Recorded'}}});
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.record.barangay_id, '1');
  assert.equal(db.rows('incidents').get(created.data.record.id).barangay_id, '1');
  const forbidden = await request('/api/records/incidents/incident-2', {method: 'PATCH', body: {record: {incident_title: 'Cross-scope attempt'}}});
  assert.equal(forbidden.status, 403);
  assert.equal(db.rows('incidents').get('incident-2').incident_title, 'Second barangay record');
  assert.equal((await request('/api/records/constructor')).status, 404);
  assert.equal((await request('/api/records/toString')).status, 404);
  assert.equal((await request('/api/records/incidents', {method: 'POST', body: {record: {incident_title: 'Invalid', role: 'super_admin'}}})).status, 400);
  assert.ok(db.rows('audit_logs').size > 0);
});

test('HTTP officer cannot self-validate hazards, including records created without validation status', async t => {
  const {request, db} = await fixture(t);
  const created = await request('/api/records/hazards', {method: 'POST', body: {record: {barangay_id: '1', hazard_type_id: '1', location_description: 'Test area', severity_score: 4, likelihood_score: 4}}});
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.record.validation_status, 'Pending');
  const patched = await request(`/api/records/hazards/${created.data.record.id}`, {method: 'PATCH', body: {record: {validation_status: 'Validated', severity_score: 5}}});
  assert.equal(patched.status, 200, JSON.stringify(patched.data));
  assert.equal(patched.data.record.validation_status, 'Pending');
  assert.equal(db.rows('barangay_hazards').get(created.data.record.id).validation_status, 'Pending');
});

test('HTTP updates recheck barangay scope inside the write transaction', async t => {
  const {request, db} = await fixture(t);
  db.beforeTransaction = () => db.rows('incidents').set('incident-1', {...db.rows('incidents').get('incident-1'), barangay_id: '2'});
  const result = await request('/api/records/incidents/incident-1', {method: 'PATCH', body: {record: {incident_title: 'Stale-scope edit'}}});
  assert.equal(result.status, 403, JSON.stringify(result.data));
  assert.equal(db.rows('incidents').get('incident-1').barangay_id, '2');
  assert.equal(db.rows('incidents').get('incident-1').incident_title, 'First barangay record');
});

test('HTTP assessment submission validates completeness, locks submitted records, and requires independent review', async t => {
  const {request, db} = await fixture(t);
  const base = {barangay_id: '2', assessment_period_id: '1', status: 'Submitted'};
  assert.equal((await request('/api/assessments', {method: 'POST', body: {...base, answers: {'1': 4}}})).status, 400);
  assert.equal(db.rows('assessment_submissions').size, 0);
  const answers = Object.fromEntries(seedCollections.assessment_questions.map(question => [question.id, question.max_score]));
  const body = {...base, answers};
  const created = await request('/api/assessments', {method: 'POST', body});
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const submission = created.data.submission;
  assert.equal(submission.status, 'Submitted');
  assert.equal(submission.barangay_id, '1');
  assert.equal(submission.score.score, 100);
  assert.equal((await request(`/api/assessments/${submission.id}`, {method: 'PATCH', body})).status, 409);
  assert.equal((await request(`/api/assessments/${submission.id}/review`, {method: 'POST', body: {status: 'Validated'}})).status, 403);
  const reviewed = await request(`/api/assessments/${submission.id}/review`, {token: 'evaluator', method: 'POST', body: {status: 'Validated'}});
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.data));
  const stored = db.rows('assessment_submissions').get(submission.id);
  assert.equal(stored.status, 'Validated');
  assert.equal(stored.reviewed_by, 'evaluator');
  assert.equal(stored.score.score, 100);
  assert.equal((await request(`/api/assessments/${submission.id}/review`, {token: 'evaluator', method: 'POST', body: {status: 'Rejected', remarks: 'Already reviewed'}})).status, 409);
  const own = await request('/api/assessments', {token: 'admin', method: 'POST', body});
  assert.equal(own.status, 201, JSON.stringify(own.data));
  assert.equal((await request(`/api/assessments/${own.data.submission.id}/review`, {token: 'admin', method: 'POST', body: {status: 'Validated'}})).status, 403);
});

test('HTTP assessment evidence cannot reference another barangay document', async t => {
  const {request, db} = await fixture(t);
  db.rows('documents').set('other-evidence', {barangay_id: '2', name: 'Other barangay evidence'});
  const response = await request('/api/assessments', {method: 'POST', body: {barangay_id: '1', assessment_period_id: '1', status: 'Draft', answers: {}, evidence_ids: ['other-evidence']}});
  assert.equal(response.status, 403);
  assert.equal(db.rows('assessment_submissions').size, 0);
});

test('HTTP assessment keeps one record per barangay and period and protects validated records', async t => {
  const {request, db} = await fixture(t);
  db.rows('assessment_periods').set('second-period', {name: 'Second active period', is_active: 1, start_date: '2027-01-01', end_date: '2027-12-31'});
  db.rows('assessment_periods').set('inactive-period', {name: 'Closed period', is_active: 0, start_date: '2025-01-01', end_date: '2025-12-31'});
  const answers = Object.fromEntries(seedCollections.assessment_questions.map(question => [question.id, question.max_score]));
  const body = {barangay_id: '1', assessment_period_id: '1', status: 'Submitted', answers};
  const inactive = await request('/api/assessments', {method: 'POST', body: {...body, assessment_period_id: 'inactive-period'}});
  assert.equal(inactive.status, 400, JSON.stringify(inactive.data));
  assert.equal(db.rows('assessment_submissions').size, 0);
  const first = await request('/api/assessments', {method: 'POST', body});
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const id = first.data.submission.id;
  for (const token of ['officer', 'admin']) {
    const duplicate = await request('/api/assessments', {token, method: 'POST', body});
    assert.equal(duplicate.status, 409, JSON.stringify(duplicate.data));
  }
  assert.equal(db.rows('assessment_submissions').size, 1);
  assert.equal((await request(`/api/assessments/${id}/review`, {token: 'evaluator', method: 'POST', body: {status: 'Validated'}})).status, 200);
  const moved = await request(`/api/assessments/${id}`, {method: 'PATCH', body: {...body, assessment_period_id: 'second-period'}});
  assert.equal(moved.status, 409, JSON.stringify(moved.data));
  const duplicateValidated = await request('/api/assessments', {method: 'POST', body});
  assert.equal(duplicateValidated.status, 409, JSON.stringify(duplicateValidated.data));
  const stored = db.rows('assessment_submissions').get(id);
  assert.equal(stored.assessment_period_id, '1');
  assert.equal(stored.status, 'Validated');
  assert.equal(stored.score.score, 100);
  assert.equal(db.rows('assessment_submissions').size, 1);
});

test('HTTP population keeps one record per barangay and assessment period', async t => {
  const {request, db} = await fixture(t);
  const record = {barangay_id: '1', assessment_period_id: '1', population_total: 1000, households: 250};
  const first = await request('/api/records/population', {method: 'POST', body: {record}});
  assert.equal(first.status, 201, JSON.stringify(first.data));
  const second = await request('/api/records/population', {method: 'POST', body: {record: {...record, population_total: 2000}}});
  assert.equal(second.status, 409, JSON.stringify(second.data));
  assert.equal(db.rows('barangay_population').size, 1);
  assert.equal(db.rows('barangay_population').get(first.data.record.id).population_total, 1000);
  db.rows('assessment_periods').set('second-period', {name: 'Another period', is_active: 1});
  const moved = await request(`/api/records/population/${first.data.record.id}`, {method: 'PATCH', body: {record: {assessment_period_id: 'second-period'}}});
  assert.equal(moved.status, 400, JSON.stringify(moved.data));
  assert.equal(db.rows('barangay_population').get(first.data.record.id).assessment_period_id, '1');
  // Older SQL imports retain their original IDs and must also reserve the pair.
  db.rows('barangay_population').set('legacy-2', {...record, barangay_id: '2', population_total: 500});
  const legacyDuplicate = await request('/api/records/population', {token: 'admin', method: 'POST', body: {record: {...record, barangay_id: '2'}}});
  assert.equal(legacyDuplicate.status, 409, JSON.stringify(legacyDuplicate.data));
  assert.equal(db.rows('barangay_population').size, 2);
});

test('HTTP public projection filters internal/future/expired advisories and private contact fields', async t => {
  const {request, db} = await fixture(t);
  const advisory = {title: 'Public advisory', body: 'Public body', visibility: 'Public', status: 'Published', publish_date: '2020-01-01'};
  db.rows('announcements').set('public-advisory', advisory);
  db.rows('announcements').set('future', {...advisory, title: 'Future advisory', publish_date: '2999-01-01'});
  db.rows('announcements').set('internal', {...advisory, title: 'Internal advisory', visibility: 'Internal'});
  db.rows('announcements').set('draft', {...advisory, title: 'Draft advisory', status: 'Draft'});
  db.rows('announcements').set('expired', {...advisory, title: 'Expired advisory', expiration_date: '2001-01-01'});
  db.rows('emergency_contacts').set('active', {office_name: 'Public test office', telephone_number: '12345', status: 'Active', contact_person: 'Private contact name', internal_note: 'private metadata'});
  db.rows('emergency_contacts').set('inactive', {office_name: 'Inactive office', status: 'Inactive'});
  db.rows('evacuation_centers').set('available', {name: 'Public facility', barangay_id: '1', status: 'Available', contact_person: 'Private facility contact', contact_number: 'private number'});
  const response = await request('/api/public', {token: null});
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.deepEqual(response.data.announcements.map(row => row.id), ['public-advisory']);
  assert.deepEqual(response.data.emergency_contacts.map(row => row.id), ['active']);
  assert.equal(response.data.emergency_contacts[0].telephone_number, '12345');
  assert.equal(response.data.emergency_contacts[0].contact_person, undefined);
  assert.equal(response.data.emergency_contacts[0].internal_note, undefined);
  assert.equal(response.data.evacuation_centers[0].contact_person, undefined);
  assert.equal(response.data.evacuation_centers[0].contact_number, undefined);
});

test('HTTP document uploads fail clearly when private Storage is unconfigured', async t => {
  const {request} = await fixture(t);
  const result = await request('/api/documents', {method: 'POST', body: {}});
  assert.equal(result.status, 503, JSON.stringify(result.data));
  assert.match(result.data.error, /Storage|configuration|configured/i);
});

test('HTTP evacuation report resolves the actual module schema', async t => {
  const {request} = await fixture(t);
  const response = await request('/api/reports?type=evacuation_centers');
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.match(response.headers.get('content-type'), /text\/csv/);
});
