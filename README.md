# Santa Maria DRRM Decision Support System

Node.js 22 + Firebase Authentication + Cloud Firestore, prepared for Vercel.
Responsive public portal and staff dashboard for Santa Maria, Bulacan, with
barangay records, preparedness assessments, independent evaluator review,
weighted risk analytics, resource management, maps, documents, audit logs, and CSV reports.

## Run locally

```powershell
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. Without Firebase configuration, public information
is available and the application shows its setup status. Operational features
require the actual Firebase project. There are no default production passwords.

## Accounts

Visitors can create a regular **User** account at `/#/register` with their name,
email address, and password. They can view public preparedness information and
manage their own profile. Registration never grants staff or administrator access.

The existing administrator manages accounts under **Authorized Users** and can
assign staff roles when needed. Administrators retain the operational dashboard,
records, assessments, and reporting tools.

## Connect Firebase and deploy

Follow [the deployment guide](docs/DEPLOYMENT.md) for Firebase project creation,
Email/Password authentication, Firestore rules, optional Storage, GitHub import,
Vercel environment variables, and production checks.

1. Copy `.env.example` to `.env.local` and fill the intended project's values.
2. Run `npm run check-config`, then `npm run seed`.
3. Run `npm run create-admin -- --email YOUR_EMAIL --name "DRRM Administrator"`.
   The password setup link is saved privately under `.local/`; no email is sent.
4. Push the reviewed source to a private GitHub repository and import it in Vercel.
   Keep the included `vercel.json`, root directory, and Other framework setting.
5. Set the real Firebase variables in Vercel and deploy.

The frontend builds to `public/`; `api/index.js` exports the Node API. Firestore
persists records. Filesystem writes and MySQL are not part of the hosted runtime.

## Source and migration

- `web/`: responsive browser application.
- `server/`: authenticated API, role and barangay permissions, scoring, reference schemas.
- `scripts/`: build, configuration validation, reference seeding, administrator setup, SQL migration.
- `tests/`: domain, security, and API verification.
- `firestore.rules` / `storage.rules`: direct client access denied; the Node API mediates access.
- Original PHP/MySQL/Python sources remain locally for reference. PHP files, SQL exports,
  local uploads, Python environments, logs, secrets, and old monitoring snapshots are excluded
  from Vercel deployment. Legacy PHP, SQL exports, model/data artifacts, and old monitoring
  snapshots are excluded from Git by default; original files remain on this computer.

SQL migration defaults to a dry run. It does not migrate PHP passwords or create
Firebase users. Review `npm run migrate -- --help` before importing data.

Risk scores are decision support indicators. Missing data is flagged; scores are
not official forecasts. Python training, source polling, and camera processing
remain external services. The monitoring screen uses explicitly uploaded snapshots
in Firestore and never presents bundled old files as a live feed.

Account access is required to create remote resources. A successful local build
does not mean GitHub upload, Firebase creation, or Vercel deployment has completed.
