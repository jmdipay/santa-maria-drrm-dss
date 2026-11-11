import { existsSync } from 'node:fs';
import { seedCollections } from '../server/domain/seed.js';
import { getServices } from '../server/firebase.js';

for (const filename of ['.env.local', '.env']) {
  if (existsSync(filename)) process.loadEnvFile(filename);
}
const { db } = await getServices();
let created = 0;
let skipped = 0;
for (const [collection, records] of Object.entries(seedCollections)) {
  for (const record of records) {
    const { id, ...data } = record;
    if (!id || String(id).includes('/')) throw new Error(`Invalid seed record ID in ${collection}`);
    try {
      await db.collection(collection).doc(String(id)).create({ ...data, seeded_at: new Date().toISOString() });
      created += 1;
    } catch (error) {
      if (error.code === 6 || error.code === 'already-exists') skipped += 1;
      else throw error;
    }
  }
}
console.log(`Reference seed complete: ${created} records created; ${skipped} existing records preserved.`);
console.log('No default users, passwords, operational incidents, or unverified emergency contacts were created.');
