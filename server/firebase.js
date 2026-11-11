import { initializeApp, getApps, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export function getRuntimeStatus(env = process.env) {
  const firebase = {
    apiKey: env.FIREBASE_API_KEY || '',
    authDomain: env.FIREBASE_AUTH_DOMAIN || (env.FIREBASE_PROJECT_ID ? `${env.FIREBASE_PROJECT_ID}.firebaseapp.com` : ''),
    projectId: env.FIREBASE_PROJECT_ID || '',
    storageBucket: env.FIREBASE_STORAGE_BUCKET || '',
    appId: env.FIREBASE_APP_ID || '',
    messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || ''
  };
  const missing = ['FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY'].filter(key => !env[key]);
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON && !env.GOOGLE_APPLICATION_CREDENTIALS) {
    for (const key of ['FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY']) if (!env[key]) missing.push(key);
  }
  return { configured: missing.length === 0, missing, firebase, storageConfigured: Boolean(env.FIREBASE_STORAGE_BUCKET) };
}

let services;
export function getServices() {
  if (services) return services;
  const status = getRuntimeStatus();
  if (!status.configured) {
    const error = new Error('Firebase is not configured. Complete the deployment environment variables.');
    error.status = 503;
    error.code = 'SETUP_REQUIRED';
    throw error;
  }
  let credential;
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    credential = cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON));
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    credential = applicationDefault();
  } else {
    credential = cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') });
  }
  const app = getApps()[0] || initializeApp({ credential, projectId: process.env.FIREBASE_PROJECT_ID,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined });
  services = { db: getFirestore(app), auth: getAuth(app),
    bucket: process.env.FIREBASE_STORAGE_BUCKET ? getStorage(app).bucket() : null };
  return services;
}
