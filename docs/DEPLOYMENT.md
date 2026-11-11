# Deploy Santa Maria DRRM on Vercel with Firebase

The Node.js application replaces PHP/MySQL in the hosted runtime. The browser uses Firebase Authentication; the Node API verifies ID tokens, applies roles and barangay restrictions, and accesses Cloud Firestore through the Admin SDK. Firestore and Storage rules reject direct browser access. Legacy PHP, SQL, Python tools, and local uploads remain in the local project for reference and migration, and are excluded from Vercel deployments.

A successful local build is not a deployed or connected database. GitHub, Vercel, and Firebase operations require access to the intended accounts. Account login, verification challenges, and any required plan or billing decision belong to the account owner.

## 1. Prepare Firebase

1. Create or select the intended project in [Firebase Console](https://console.firebase.google.com/).
2. Register a Web app. Copy its web config identifiers to `.env.local`, using `.env.example` as the list of supported keys.
3. Enable the Email/Password sign-in provider with `firebase deploy --only auth --project YOUR_PROJECT_ID`, using the included `firebase.json`, or enable it in Firebase Console. Public registration creates regular User accounts; administrators assign staff and administrator roles separately.
4. Create the default Cloud Firestore database in production mode, choosing the appropriate region before creating it.
5. Obtain server credentials for the intended Firebase project and keep them private. Set `FIREBASE_SERVICE_ACCOUNT_JSON` to the complete service-account JSON, or set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY`. `FIREBASE_PROJECT_ID` must match that project. In Vercel, store these as sensitive environment variables; never place them in web source or commit them to GitHub.
6. Optional: provision Firebase Storage for document/evidence uploads, then set its exact bucket name as `FIREBASE_STORAGE_BUCKET`. Storage availability or its billing requirements depend on the Firebase project. Do not enable a paid plan automatically.
7. Apply `firestore.rules` and the Auth provider configuration using a signed-in Firebase CLI: `firebase deploy --only "firestore,auth" --project YOUR_PROJECT_ID`. If Storage is provisioned, also run `firebase deploy --only storage --project YOUR_PROJECT_ID`. These are server-mediated deny-all client rules; they do not grant the Admin SDK access. The service account's IAM permissions control server access.

`FIREBASE_AUTH_DOMAIN` can use the web app value from Firebase. Add `localhost` and the final Vercel production domain under Authentication's authorized domains as needed for password action links and supported sign-in flows.

## 2. Verify and initialize locally

Use Node.js 22 LTS or another version allowed by `package.json`.

```powershell
Copy-Item .env.example .env.local
# Fill .env.local with the intended project's actual configuration.
npm install
npm run check-config
npm run build
npm test
npm run seed
npm run create-admin -- --email admin@example.com --name "DRRM Administrator"
npm start
```

`check-config` reports missing keys and malformed credentials without printing values. It cannot verify remote permissions or that Firebase services are enabled.

The reference seed creates missing reference records only and preserves existing documents. It creates no default login, passwords, sample incident history, or unverified hotline numbers. The administrator command saves a private password setup link under ignored `.local/`; open that file locally, complete password setup, then remove the invite file when finished. It does not send an email. Do not paste the link into public logs or repository issues. Creating the first administrator requires trusted operator access to the Firebase server credentials.

After startup, open `http://localhost:3000` (or the configured port). Without Firebase configuration the site should show a setup state; authenticated features must remain unavailable.

## 3. Publish to GitHub

Create a private repository unless the owner explicitly wants public source. Review the staged files before pushing. `.gitignore` excludes environment files, service-account files, local invites, uploads, virtual environments, and logs. Keep operational SQL exports and actual resident data out of the repository. The original bundled schema includes legacy sample accounts; these do not create logins in Firebase and must never be used as production credentials.

Commit the Node source, `web/`, `server/`, `scripts/`, lockfile, Firebase rule files, and Vercel configuration. SQL files and `public/data/` are excluded from Git by default. The original snapshots can contain old operational information and workstation paths: they are also excluded from the Vercel deployment and are not a live source for this application.

## 4. Import and deploy on Vercel

1. Sign in to [Vercel](https://vercel.com/) and import the GitHub repository.
2. Use this project's root directory and Node.js runtime. The tracked `vercel.json` selects framework **Other** (`null`), build command `npm run build`, static output `public`, and one Node function at `api/index.js`. Keep those settings. Its ordered `routes` preserve response headers, send `/api` requests to `/api/index.js`, block `/data` with 404, serve `/` as `index.html`, then check existing files before returning 404 for unmatched paths. Hash navigation (`/#/...`) needs no fallback to `index.html` for other paths.
3. Set the same Firebase environment variables in Vercel for Production and for any Preview environment that should access a database. Prefer a separate test project for previews. Store service-account credentials as sensitive variables.
4. Deploy. Confirm the build completes and visit the returned production URL.
5. Add the production host to Firebase Authentication's authorized domains where required. If environment variables change, redeploy so the runtime receives them.

Vercel hosts the Node API and browser assets. Firestore persists records between requests and deployments; local runtime files are not used as a database. No MySQL server or XAMPP is required by this version.

The build refuses Vercel deployment if legacy `public/data/` snapshots are still present in the uploaded checkout. It leaves those files intact during local builds. Keep `.gitignore` and `.vercelignore` exclusions; never force-add that directory. The API function keeps the request's `/api/...` path for Express routing. Static HTML, JavaScript, CSS, images, and downloads are served from `public/` by Vercel's static layer, rather than by the function.

After deployment, verify `/` and `/app.js` return the page and JavaScript, `GET /api/config` returns JSON, and `GET /api/health` returns the application's health response. Confirm `GET /api/not-a-route` produces a JSON API error (401 without authentication), and `/data/realtime_source_status.json`, `/missing-file.js`, and `/missing-page` return 404. These production routing checks require an actual linked Vercel project; a local Node build cannot prove a remote deployment succeeds.

## 5. Verify the production workflows

- Open public pages at a narrow mobile width; verify the menu, readable forms, and horizontal scrolling for wide tables.
- Register a disposable regular User account at `/#/register`, then sign out and sign back in. Verify its profile and public information are available, while staff records, user management, reports, and other privileged APIs remain forbidden.
- Sign in with the new administrator, create a staff user, and deliver its generated setup link privately. Verify the intended role and barangay access.
- Create and edit a non-sensitive test incident, evacuation center, equipment record, and an assessment. Submit and review the assessment using the appropriate accounts.
- Confirm risk analytics show missing-data warnings when records are incomplete and that exports work for authorized users.
- Log out and verify protected records and documents cannot be accessed. Confirm an officer cannot read or modify another barangay's records.
- If Storage is configured, upload a permitted document and verify authorized download. The optional feature must report a clear unavailable state without a bucket.
- Confirm audit entries exist for changes, then remove or archive disposable verification records through the application.

## Legacy data and ML limitations

`scripts/migrate-sql.mjs` is an explicit migration tool, with dry-run behavior by default. Read its help and review the source SQL before applying a migration. It imports only supported tables and does not migrate PHP password hashes or automatically create Firebase user accounts. Links to legacy local uploads require a separate, reviewed file migration; SQL rows alone do not copy files.

Risk scoring is the transparent weighted formula ported from the PHP project. It supports staff review and is not an official forecast. Reference data or incomplete records must not be treated as verified operational conditions.

The existing Python model training, hazard-source polling, camera detector, and local MJPEG stream are long-running external processes. Vercel's request runtime does not run those loops or access a local camera. The API reads the explicitly supplied Firestore document `monitoring/latest`, which is initially absent; the screen reports unavailable or stale data until a trusted external collector supplies verified readings and timestamps. Original `public/data/` files are blocked locally and excluded from Vercel. No live feed is implied by deployment, and local camera URLs must not be presented as remotely available streams.

## Official references

- [Vercel Express deployment](https://vercel.com/docs/frameworks/backend/express)
- [Firebase Admin SDK setup](https://firebase.google.com/docs/admin/setup)
- [Firebase Authentication email/password](https://firebase.google.com/docs/auth/web/password-auth)
- [Firestore security rules](https://firebase.google.com/docs/firestore/security/get-started)

Do not report GitHub upload, Firebase creation, or Vercel deployment as complete until the corresponding remote service confirms it.
