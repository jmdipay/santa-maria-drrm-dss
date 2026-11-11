import { existsSync, readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';

for (const filename of ['.env.local', '.env']) {
  if (existsSync(filename)) process.loadEnvFile(filename);
}

const required = ['FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY'];
const missing = required.filter((key) => !process.env[key]?.trim());
const invalid = [];
let serviceAccount;
const sourceLabel = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ? 'FIREBASE_SERVICE_ACCOUNT_JSON' : 'GOOGLE_APPLICATION_CREDENTIALS';
if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8');
    serviceAccount = JSON.parse(raw);
    for (const [field, label] of [['project_id', 'project_id'], ['client_email', 'client_email'], ['private_key', 'private_key']]) {
      if (!serviceAccount[field]) invalid.push(`${sourceLabel}.${label}`);
    }
    if (serviceAccount.project_id && process.env.FIREBASE_PROJECT_ID && serviceAccount.project_id !== process.env.FIREBASE_PROJECT_ID) {
      invalid.push(`${sourceLabel}.project_id does not match FIREBASE_PROJECT_ID`);
    }
  } catch {
    invalid.push(`${sourceLabel} (must provide readable valid service-account JSON)`);
  }
} else {
  for (const key of ['FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
}
const key = serviceAccount?.private_key || process.env.FIREBASE_PRIVATE_KEY;
if (key) {
  try { createPrivateKey(key.replace(/\\n/g, '\n')); }
  catch { invalid.push(`${serviceAccount ? `${sourceLabel}.private_key` : 'FIREBASE_PRIVATE_KEY'} (must be a valid PEM private key)`); }
}

if (missing.length || invalid.length) {
  if (missing.length) console.error(`Missing variables: ${missing.join(', ')}`);
  if (invalid.length) console.error(`Invalid configuration: ${invalid.join(', ')}`);
  console.error('See .env.example and docs/DEPLOYMENT.md. No variable values were printed.');
  process.exitCode = 1;
} else {
  console.log('Required Firebase environment variables are present and the private key parses.');
  console.log('This check does not verify remote project permissions, enabled Auth providers, database existence, or connectivity.');
  if (!process.env.FIREBASE_STORAGE_BUCKET) console.log('FIREBASE_STORAGE_BUCKET is unset; document uploads will remain unavailable.');
}
