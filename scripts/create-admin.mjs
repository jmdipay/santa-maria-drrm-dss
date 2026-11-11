import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getServices } from '../server/firebase.js';

for (const filename of ['.env.local', '.env']) {
  if (existsSync(filename)) process.loadEnvFile(filename);
}
const args = process.argv.slice(2);
function argument(flag) {
  const index = args.indexOf(flag);
  return index < 0 ? null : args[index + 1];
}
const email = argument('--email')?.trim();
const fullName = argument('--name')?.trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName) {
  console.error('Usage: npm run create-admin -- --email admin@example.com --name "Administrator Name"');
  console.error('Only an operator with Firebase Admin credentials can run this command.');
  process.exit(1);
}
const { db, auth } = await getServices();
let user;
try {
  user = await auth.getUserByEmail(email);
} catch (error) {
  if (error.code !== 'auth/user-not-found') throw error;
  user = await auth.createUser({ email, displayName: fullName, disabled: false });
}
const previous = await db.collection('users').doc(user.uid).get();
if (user.disabled) throw new Error('This Firebase Auth user is disabled. Review its status before provisioning an administrator.');
if (previous.exists && previous.data().role !== 'super_admin') {
  throw new Error('Existing user has another role. Use the authenticated user-management screen to change that role.');
}
await db.collection('users').doc(user.uid).set({
  uid: user.uid,
  email: user.email,
  full_name: fullName,
  role: 'super_admin',
  barangay_id: null,
  status: 'Active',
  created_at: previous.data()?.created_at || new Date().toISOString(),
  updated_at: new Date().toISOString(),
}, { merge: true });
const setupLink = await auth.generatePasswordResetLink(email);
const output = path.resolve('.local', `admin-invite-${user.uid.replace(/[^a-zA-Z0-9_-]/g, '_')}-${Date.now()}.json`);
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, JSON.stringify({ email, setupLink, generatedAt: new Date().toISOString() }, null, 2), { flag: 'wx', mode: 0o600 });
console.log(`Administrator prepared. Password setup link saved locally: ${output}`);
console.log('Open that private file and complete password setup. Keep the link private; no invitation email was sent.');
