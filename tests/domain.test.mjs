import test from 'node:test';
import assert from 'node:assert/strict';
import {computePreparednessScore, computeRiskScore, preparednessClassification, riskClassification} from '../server/domain/scoring.js';
import {seedCollections} from '../server/domain/seed.js';
import {modules} from '../server/domain/modules.js';
import {parseSqlInserts} from '../server/domain/sql.js';
import {prepareMigration} from '../scripts/migrate-sql.mjs';

test('classification boundaries preserve PHP behavior', () => {
  assert.equal(preparednessClassification(90), 'Highly Prepared');
  assert.equal(preparednessClassification(89.99), 'Prepared');
  assert.equal(preparednessClassification(75), 'Prepared');
  assert.equal(preparednessClassification(60), 'Moderately Prepared');
  assert.equal(preparednessClassification(40), 'Needs Improvement');
  assert.equal(preparednessClassification(39.99), 'Critically Unprepared');
  for (const [score, label] of [[75, 'Critical Risk'], [50, 'High Risk'], [25, 'Moderate Risk'], [24.99, 'Low Risk']]) assert.equal(riskClassification(score), label);
});

test('assessment weights and incomplete denominator prevent inflated scores', () => {
  const questions = [{id: '1', max_score: 4, weight: 1.5, is_active: 1}, {id: '2', max_score: 4, weight: 1, is_active: 1}];
  const result = computePreparednessScore([{question_id: '1', response_value: 4}], questions);
  assert.equal(result.score, 60);
  assert.equal(result.complete, false);
  assert.deepEqual(result.missingData, ['2']);
  assert.equal(computePreparednessScore({1: 4, 2: 2}, questions).score, 80);
  assert.throws(() => computePreparednessScore({1: 5}, questions), RangeError);
  for (const value of [true, [4], {}, ' ']) assert.throws(() => computePreparednessScore({1: value}, questions), RangeError);
  assert.equal(computePreparednessScore([], []).complete, false);
});

test('weighted risk formula and valid incident window preserve expected result', () => {
  const result = computeRiskScore({
    hazards: [{severity_score: 4, likelihood_score: 4, validation_status: 'Validated'}, {severity_score: 5, likelihood_score: 5, validation_status: 'Pending'}],
    population: {population_total: 5000, families_at_risk: 120, senior_citizens: 340, pwd_count: 85, children_count: 820, pregnant_women: 55, bedridden_residents: 14},
    incidents: [{incident_date: '2025-08-12', severity_score: 3}, {incident_date: '2010-01-01', severity_score: 5}, {incident_date: '2099-01-01', severity_score: 5}],
    equipment: [{usable_quantity: 26, required_quantity: 56}],
    evacuationCenters: [{usable_capacity: 260, status: 'Available'}], preparednessScore: 80, now: new Date('2026-11-11T00:00:00Z'),
  });
  assert.equal(result.hazardScore, 64);
  assert.equal(result.vulnerabilityScore, 19.61);
  assert.equal(result.historicalScore, 44);
  assert.equal(result.capacityDeficiency, 50.48);
  assert.equal(result.riskScore, 40.95);
  assert.equal(result.complete, true);
});

test('empty risk data remains explicitly provisional', () => {
  const result = computeRiskScore();
  assert.equal(result.complete, false);
  assert.ok(result.missingData.includes('population'));
  assert.ok(result.missingData.includes('validated_assessment'));
  assert.equal(result.recommendations[0].category, 'Data validation');
});

test('SQL parser handles string delimiters and rejects executable expressions', () => {
  const records = parseSqlInserts("-- safe\nINSERT INTO incidents (id,incident_title,barangay_id) VALUES (1,'A; comma, and ''quote''',2),(2,'Back\\'slash',NULL);", {tables: ['incidents']});
  assert.equal(records.incidents[0].incident_title, "A; comma, and 'quote'");
  assert.equal(records.incidents[0].barangay_id, '2');
  assert.equal(records.incidents[1].incident_title, "Back'slash");
  assert.throws(() => parseSqlInserts('INSERT INTO incidents (id) VALUES (SLEEP(1));'), /Unsupported/);
});

test('seed and migration exclude credentials and demonstration operations', () => {
  assert.equal(seedCollections.barangays.length, 24);
  assert.equal(seedCollections.assessment_questions.length, 24);
  assert.ok(!('users' in seedCollections));
  assert.ok(!('incidents' in seedCollections));
  const sql = `
    INSERT INTO barangays (id,name,status,password) VALUES (1,'Fixture Barangay','Active','excluded-value');
    INSERT INTO assessment_questions (id,question_text,max_score,weight) VALUES (1,'Fixture question',4,1);
    INSERT INTO users (id,email,password) VALUES (1,'fixture@example.test','excluded-value');
    INSERT INTO incidents (id,incident_title,barangay_id) VALUES (1,'Fixture incident one',1),(2,'Fixture incident two',1);
  `;
  const data = prepareMigration(sql);
  assert.equal(data.barangays.length, 1);
  assert.equal(data.assessment_questions.length, 1);
  assert.equal(data.barangays[0].password, undefined);
  assert.equal(data.users, undefined);
  assert.throws(() => prepareMigration(sql, {tables: ['users']}), /cannot be imported/);
  assert.throws(() => prepareMigration(sql, {tables: ['incidents']}), /include-operational/);
  const operational = prepareMigration(sql, {tables: ['incidents'], includeOperational: true});
  assert.equal(operational.incidents.length, 2);
});

test('management schema contains no executable SQL and all references resolve', () => {
  const collections = new Set(Object.values(modules).map(module => module.collection));
  for (const module of Object.values(modules)) {
    assert.ok(module.key && module.roles.length);
    assert.ok(!module.list_sql);
    for (const field of Object.values(module.fields)) {
      assert.ok(!field.query);
      if (field.references) assert.ok(collections.has(field.references.collection), field.references.collection);
    }
  }
});
