#!/usr/bin/env node
import {readFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseSqlInserts} from '../server/domain/sql.js';
import {seedCollections} from '../server/domain/seed.js';
import {moduleByCollection} from '../server/domain/modules.js';

const referenceTables = Object.keys(seedCollections);
const operationalTables = Object.keys(moduleByCollection).filter(name => !referenceTables.includes(name) && name !== 'documents');
const allowedTables = new Set([...referenceTables, ...operationalTables]);

export function prepareMigration(sql, {tables = referenceTables, includeOperational = false} = {}) {
  for (const table of tables) {
    if (!allowedTables.has(table)) throw new Error(`Table ${table} cannot be imported. Users, credentials, audit logs, legacy assessment workflows, documents, and settings are excluded.`);
    if (!includeOperational && !referenceTables.includes(table)) throw new Error(`Table ${table} requires --include-operational; the supplied project dump contains demonstration operations.`);
  }
  const source = parseSqlInserts(sql, {tables});
  const result = {};
  for (const table of tables) {
    const module = moduleByCollection[table];
    result[table] = (source[table] ?? []).map(record => {
      // The schema allowlist drops obsolete user IDs, passwords, and unknown columns.
      const fields = module ? new Set(Object.keys(module.fields)) : new Set(Object.keys(seedCollections[table]?.[0] ?? {}));
      return Object.fromEntries(Object.entries(record).filter(([key]) => key === 'id' || fields.has(key)));
    });
  }
  return result;
}

async function getDatabase(projectId) {
  const {initializeApp, cert, applicationDefault} = await import('firebase-admin/app');
  const {getFirestore} = await import('firebase-admin/firestore');
  let account;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) account = {project_id: projectId, client_email: process.env.FIREBASE_CLIENT_EMAIL, private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')};
  if (account?.project_id && account.project_id !== projectId) throw new Error('Service-account project does not match --confirm-project.');
  const app = initializeApp({projectId, credential: account ? cert(account) : applicationDefault()});
  return getFirestore(app);
}

async function main() {
  const {values} = parseArgs({options: {
    file: {type: 'string', default: fileURLToPath(new URL('../database/santa_maria_drrm.sql', import.meta.url))},
    tables: {type: 'string'}, 'include-operational': {type: 'boolean', default: false},
    apply: {type: 'boolean', default: false}, 'confirm-project': {type: 'string'}, help: {type: 'boolean'},
  }});
  if (values.help) {
    console.log('Dry run: node --env-file=.env.local scripts/migrate-sql.mjs --file database/export.sql');
    console.log('Apply: add --apply --confirm-project YOUR_FIREBASE_PROJECT_ID');
    console.log('Operational tables: add --include-operational --tables barangays,incidents,...');
    console.log('Imports create missing records only; existing records are preserved. Recreate users through Firebase Auth. Upload documents separately. Legacy assessment workflows require a reviewed conversion.');
    return;
  }
  const tables = values.tables ? values.tables.split(',').map(item => item.trim()).filter(Boolean) : referenceTables;
  const records = prepareMigration(await readFile(resolve(values.file), 'utf8'), {tables, includeOperational: values['include-operational']});
  console.log(JSON.stringify({mode: values.apply ? 'apply' : 'dry-run', collections: Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, rows.length]))}, null, 2));
  if (!values.apply) { console.log('No database writes performed.'); return; }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId || values['confirm-project'] !== projectId) throw new Error('--apply requires --confirm-project matching FIREBASE_PROJECT_ID.');
  const db = await getDatabase(projectId);
  let created = 0, skipped = 0;
  for (const [collection, rows] of Object.entries(records)) {
    for (let offset = 0; offset < rows.length; offset += 200) {
      const chunk = rows.slice(offset, offset + 200);
      if (!chunk.length) continue;
      const refs = chunk.map(row => db.collection(collection).doc(String(row.id)));
      const existing = await db.getAll(...refs);
      const batch = db.batch();
      let pending = 0;
      for (let index = 0; index < chunk.length; index++) {
        if (existing[index].exists) { skipped++; continue; }
        const {id, ...data} = chunk[index];
        batch.create(refs[index], {...data, migrated_at: new Date().toISOString(), migrated_from: 'mysql'});
        created++; pending++;
      }
      if (pending) await batch.commit();
    }
  }
  console.log(JSON.stringify({projectId, created, skippedExisting: skipped}));
}

if (typeof process !== 'undefined' && process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`Migration stopped: ${error.message}`); process.exitCode = 1; });
}
