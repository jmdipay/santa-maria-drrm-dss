import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, updateProfile, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';

const root = document.getElementById('app');
const state = { config: null, auth: null, firebaseUser: null, user: null, authReady: false, authBusy: false, authError: '', needsProfile: false, registrationDraft: {}, identityRequest: 0, public: {}, publicError: '', modules: [], references: {}, view: {}, renderId: 0 };
const roles = { super_admin: 'Super Administrator', mdrrmo_admin: 'MDRRMO Administrator', evaluator: 'Evaluator', barangay_officer: 'Barangay Officer', user: 'User' };
const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const id = value => encodeURIComponent(String(value ?? ''));
const arr = value => Array.isArray(value) ? value : [];
const titleCase = value => String(value || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const number = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-PH', { maximumFractionDigits: 2 }) : '—';
const date = value => {
  if (!value) return '—';
  const candidate = typeof value === 'object' && value._seconds ? new Date(value._seconds * 1000) : new Date(value);
  return Number.isNaN(candidate.getTime()) ? String(value) : candidate.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });
};
const canAdmin = () => ['super_admin', 'mdrrmo_admin'].includes(state.user?.role);
const canReview = () => ['super_admin', 'mdrrmo_admin', 'evaluator'].includes(state.user?.role);
const isOfficer = () => state.user?.role === 'barangay_officer';
const isRegularUser = () => state.user?.role === 'user';
const uid = record => record?.id ?? record?.uid ?? '';
const route = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/').filter(Boolean);
const privateRoutes = new Set(['dashboard', 'manage', 'assessments', 'analytics', 'reports', 'realtime', 'documents', 'users', 'profile', 'notifications', 'audit', 'settings', 'dashboard-map']);

async function api(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  if (state.firebaseUser) headers.Authorization = `Bearer ${await state.firebaseUser.getIdToken()}`;
  const response = await fetch(path, { ...options, headers, body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body });
  if (!response.ok) {
    let message, code;
    try { const error = await response.json(); message = error.error?.message || error.error || error.message; code = error.code; } catch { message = response.statusText; }
    const error = new Error(typeof message === 'string' ? message : `Request failed (${response.status}).`);
    error.status = response.status;
    error.code = code;
    throw error;
  }
  if (options.raw) return response;
  if (response.status === 204) return {};
  return response.json();
}

function toast(message, error = false) {
  const element = document.getElementById('toast');
  element.textContent = message;
  element.className = `visible${error ? ' error' : ''}`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { element.className = ''; }, 6000);
}
function friendlyError(error) {
  const codes = { 'auth/invalid-credential': 'The email or password is incorrect.', 'auth/invalid-email': 'Enter a valid email address.', 'auth/email-already-in-use': 'An account already uses this email. Sign in to access it or finish your registration.', 'auth/weak-password': 'Choose a password with at least 8 characters.', 'auth/password-does-not-meet-requirements': 'Choose a stronger password that meets the requirements shown.', 'auth/too-many-requests': 'Too many attempts. Please wait before trying again.', 'auth/network-request-failed': 'Unable to connect. Check your internet connection and try again.', 'auth/user-disabled': 'This account is disabled. Contact the system administrator.', 'auth/operation-not-allowed': 'Email/password sign-in is not enabled in Firebase yet.' };
  return codes[error?.code] || error?.message || 'Unable to complete this request.';
}
function badge(value) {
  const text = String(value ?? '—');
  const lower = text.toLowerCase();
  const color = /critical|reject|inactive|unavailable|high risk|immediate/.test(lower) ? 'bad' : /pending|submitted|limited|moderate|improvement|draft|high priority/.test(lower) ? 'warn' : /validated|available|active|prepared|low risk|complete|resolved/.test(lower) ? 'good' : 'blue';
  return `<span class="badge ${color}">${e(text)}</span>`;
}
const empty = (heading, detail = '') => `<div class="empty"><strong>${e(heading)}</strong>${e(detail)}</div>`;
const pageTitle = (title, description, actions = '') => `<div class="page-title"><div><h1>${e(title)}</h1><p>${e(description)}</p></div>${actions}</div>`;
const notice = (text, type = '') => `<div class="notice ${type}" role="${type === 'error' ? 'alert' : 'note'}">${e(text)}</div>`;
const loading = () => '<div class="content-loading"><div class="spinner" aria-hidden="true"></div><p role="status">Loading records…</p></div>';
const stat = (label, value) => `<div class="stat"><span>${e(label)}</span><strong>${e(value)}</strong></div>`;
const publicReady = () => state.config?.configured && !state.publicError;
const publicList = key => arr(state.public[key]);

function setupNotice() {
  if (state.config?.configured) return '';
  return `<div class="notice"><strong>Database setup is pending.</strong> Public preparedness guides are available. Operational records and authorized sign-in will become available after Firebase is connected. No demonstration records are shown as live data.${state.config?.missing?.length ? `<p class="small">Missing configuration: ${e(state.config.missing.join(', '))}.</p>` : ''}</div>`;
}
function header(active) {
  const links = [['home', 'Home'], ['about', 'About'], ['municipality', 'Municipality'], ['guides', 'Guides'], ['map', 'Evacuation Map'], ['hotlines', 'Hotlines'], ['advisories', 'Advisories']];
  return `<header class="topbar"><a class="brand" href="#/home" aria-label="Santa Maria DRRM home"><span class="seal">DRRM</span><span><strong>SM-DRRM DSS</strong><small>Santa Maria, Bulacan</small><small>Prepared by PUP Santa Maria, Bulacan Campus</small></span></a><button class="menu-button" data-action="toggle-nav" aria-controls="main-nav" aria-expanded="false" aria-label="Open navigation">☰</button><nav class="topnav" id="main-nav" aria-label="Main navigation">${links.map(([key, label]) => `<a href="#/${key}" class="${active === key ? 'active' : ''}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`).join('')}${state.user ? '<a class="btn" href="#/dashboard">My dashboard</a>' : state.needsProfile ? '<a class="btn" href="#/register">Complete registration</a>' : `<a href="#/register"${active === 'register' ? ' aria-current="page"' : ''}>Register</a><a class="btn" href="#/login">Sign in</a>`}</nav></header>`;
}
function footer() {
  return '<footer class="footer"><div><strong>Santa Maria DRRM Decision Support System</strong><br>Disaster preparedness and risk reduction · Santa Maria, Bulacan</div><div>Prepared by PUP Santa Maria, Bulacan Campus<br>For preparedness planning. Follow authorized emergency advisories.</div></footer>';
}
function sidebar(active, segment) {
  const menu = [['dashboard', 'Overview'], ['assessments', 'Preparedness Assessments'], ['analytics', 'Risk Analytics'], ['realtime', 'Hazard Monitoring'], ['dashboard-map', 'Evacuation Map']];
  const links = items => items.map(([key, label]) => `<a href="#/${key}" class="${active === key ? 'active' : ''}"${active === key ? ' aria-current="page"' : ''}>${e(label)}</a>`).join('');
  if (isRegularUser()) return `<aside class="sidebar" id="dashboard-nav" aria-label="My account navigation"><div class="user-card"><strong>${e(state.user.full_name || state.user.email)}</strong><small>User account</small>${state.user.barangay_id ? `<small>${e(referenceLabel('barangays', state.user.barangay_id))}</small>` : ''}</div><div class="side-label">My account</div>${links([['dashboard', 'My preparedness hub'], ['profile', 'My profile']])}<div class="side-label">Community resources</div>${links([['advisories', 'Public advisories'], ['guides', 'Preparedness guides'], ['map', 'Evacuation map'], ['hotlines', 'Emergency directory']])}<button data-action="logout">Sign out</button></aside>`;
  return `<aside class="sidebar" id="dashboard-nav" aria-label="Dashboard navigation"><div class="user-card"><strong>${e(state.user.full_name || state.user.email)}</strong><small>${e(roles[state.user.role] || state.user.role)}</small>${state.user.barangay_id ? `<small>${e(referenceLabel('barangays', state.user.barangay_id))}</small>` : ''}</div><div class="side-label">Decision support</div>${links(menu)}<div class="side-label">Records & resources</div>${state.modules.map(module => `<a href="#/manage/${id(module.key)}" class="${active === 'manage' && segment === module.key ? 'active' : ''}">${e(module.title)}</a>`).join('')}${links([['documents', 'Documents & Evidence'], ['reports', 'Reports & Export'], ['notifications', 'Notifications']])}${state.user.role === 'super_admin' ? `<div class="side-label">Administration</div>${links([['users', 'Authorized Users'], ['settings', 'System Settings'], ['audit', 'Audit Logs']])}` : ''}<div class="side-label">Account</div>${links([['profile', 'My Profile']])}<button data-action="logout">Sign out</button></aside>`;
}
function renderLayout(content, active = 'home', segment = '') {
  const protectedView = privateRoutes.has(active) && state.user;
  root.innerHTML = `${header(active)}${protectedView ? `<div class="app-shell">${sidebar(active, segment)}<main id="main-content" class="dashboard-content" tabindex="-1"><button class="btn outline mobile-dashboard-button no-print" data-action="toggle-sidebar" aria-expanded="false" aria-controls="dashboard-nav">☰ Dashboard menu</button>${content}</main></div>` : `<main id="main-content" tabindex="-1">${content}</main>`}${footer()}`;
  document.title = `${state.view.title || 'Preparedness & Decision Support'} · Santa Maria DRRM`;
}

function referenceLabel(collection, value, labelField = 'name') {
  if (value === null || value === undefined || value === '') return '—';
  const records = arr(state.references[collection] || state.public[collection]);
  const record = records.find(row => String(uid(row)) === String(value));
  return record?.[labelField] || record?.name || record?.title || record?.full_name || String(value);
}
function moduleField(module, key) { return module?.fields?.[key] || {}; }
function displayValue(value, key, module) {
  const field = moduleField(module, key);
  const ref = field.references || field.reference;
  if (ref && value !== null && value !== '') return e(referenceLabel(typeof ref === 'string' ? ref : ref.collection, value, ref.labelField));
  if (field.type === 'checkbox') return value ? 'Yes' : 'No';
  if (/status|risk_level|priority_level|classification/.test(key)) return badge(value);
  if (value === null || value === undefined || value === '') return '<span class="muted">—</span>';
  if (typeof value === 'object') return e(JSON.stringify(value));
  if (/date$|_at$/.test(key)) return e(date(value));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return e(value);
}
function dataTable(records, columns, { module = null, actions = null, emptyText = 'No records yet.', className = '' } = {}) {
  if (!records.length) return empty(emptyText, 'Records will appear here after authorized staff add them.');
  return `<div class="table-wrap ${className}"><table><thead><tr>${Object.values(columns).map(label => `<th scope="col">${e(label)}</th>`).join('')}${actions ? '<th scope="col">Actions</th>' : ''}</tr></thead><tbody>${records.map(record => `<tr>${Object.keys(columns).map(key => `<td>${displayValue(record[key], key, module)}</td>`).join('')}${actions ? `<td>${actions(record)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
}
function advisoryList(records, full = false) {
  return records.length ? records.map(record => `<article class="advisory">${Number(record.is_urgent) ? '<span class="urgent-dot" aria-label="Urgent advisory"></span>' : ''}<div><div class="actions">${badge(record.category || 'Advisory')}<span class="muted small">${e(date(record.publish_date || record.created_at))}</span></div><h3>${e(record.title)}</h3><p>${e(full ? record.body : String(record.body || '').slice(0, 220))}</p></div></article>`).join('') : empty('No current public advisories.', 'Check official MDRRMO channels for emergency instructions.');
}
function home() {
  const covered = publicReady() ? publicList('barangays').length : '—';
  const centers = publicReady() ? publicList('evacuation_centers').filter(row => ['Available', 'Limited'].includes(row.status)).length : '—';
  const advisoryCount = publicReady() ? publicList('announcements').length : '—';
  return `<section class="hero"><div><span class="eyebrow">Municipality of Santa Maria, Bulacan · MDRRMO</span><h1>Prepared communities.<br>Safer futures.</h1><p>Disaster Preparedness and Risk Reduction Decision Support System. Community safety information, barangay assessments, and transparent risk priorities in one place.</p><div class="actions"><a class="btn gold" href="#/guides">Explore preparedness guides →</a><a class="btn outline" href="#/map">Locate evacuation centers</a></div></div><aside class="hero-panel"><span class="eyebrow">Community preparedness</span><div class="hero-stats"><div class="hero-stat"><strong>${covered}</strong><span>Barangays covered</span></div><div class="hero-stat"><strong>${centers}</strong><span>Available centers</span></div><div class="hero-stat"><strong>${advisoryCount}</strong><span>Public advisories</span></div><div class="hero-stat"><strong>24/7</strong><span>Online preparedness guides</span></div></div><p class="hero-note">${publicReady() ? 'Counts reflect published database records. Confirm availability with the municipal office.' : 'Operational counts become available when the database is connected.'}</p></aside></section><div class="container">${setupNotice()}${state.publicError ? notice(state.publicError, 'error') : ''}<div class="section-title"><div><h2>Know what to do. Know where to go.</h2><p>Practical preparedness resources for every household.</p></div></div><div class="grid four">${[['◈', 'Hazard preparedness', 'Prepare for floods, typhoons, earthquakes, fire, and extreme heat.', 'guides', 'Read the guides'], ['⌖', 'Evacuation centers', 'Find publicly listed facilities and their recorded capacity and status.', 'map', 'Explore the map'], ['☎', 'Emergency directory', 'Find published municipal and barangay emergency contacts.', 'hotlines', 'View the directory'], ['≋', 'Public advisories', 'Read published reminders, community updates, and safety information.', 'advisories', 'Read advisories']].map(([icon, title, description, key, label]) => `<article class="card"><span class="card-icon" aria-hidden="true">${icon}</span><h3>${title}</h3><p>${description}</p><a class="card-link" href="#/${key}">${label} →</a></article>`).join('')}</div><section class="panel spaced"><div class="section-title"><div><h2>Latest advisories</h2><p>Published information from the office.</p></div><a href="#/advisories">View all →</a></div>${advisoryList(publicList('announcements').slice(0, 4))}</section><section class="security-note">This system supports preparedness planning. Risk scores and machine learning outputs require validation and do not replace official warnings or evacuation instructions.</section></div>`;
}

const guides = [
  ['Flood', 'Monitor water level advisories, prepare a go bag, and protect important documents in waterproof bags.', 'Follow evacuation instructions. Never cross strong floodwater. Turn off electricity only when safe to do so.', 'Return only when cleared. Avoid contaminated water and damaged electrical equipment.'],
  ['Typhoon', 'Secure roofs and windows, charge devices, and store drinking water, food, medicines, and a flashlight.', 'Stay indoors away from windows and follow official MDRRMO advisories. Evacuate when instructed.', 'Check for hazards before going outside and report blocked roads or damaged utilities.'],
  ['Earthquake', 'Secure heavy furniture, practice Drop, Cover, and Hold, and identify safe assembly areas.', 'Drop, Cover, and Hold. Stay away from glass and avoid rushing to exits while shaking continues.', 'Evacuate carefully after shaking. Expect aftershocks and check for injuries and hazards.'],
  ['Fire', 'Inspect wiring and LPG equipment, keep exits clear, and know where fire extinguishers are located.', 'Alert others and leave immediately through a safe exit. Call fire responders and do not re-enter.', 'Stay away from damaged structures and seek medical assistance for smoke exposure.'],
  ['Extreme heat', 'Keep drinking water available, avoid strenuous work during peak heat, and check vulnerable household members.', 'Move to a cooler area and watch for heat illness. Seek urgent medical help for severe symptoms.', 'Continue hydration and monitor affected residents.'],
  ['Health emergency', 'Keep hygiene supplies available, know health center contacts, and prepare essential medicines.', 'Follow official health instructions and seek care or isolate as advised by health authorities.', 'Keep assistance records and continue following community health guidance.']
];
function publicPage(key) {
  if (key === 'home') return home();
  if (key === 'about') return `<div class="container">${pageTitle('About the project', 'A resilient strategic disaster management plan for Santa Maria, Bulacan.')}<div class="grid three">${[['Purpose', 'Assess barangay preparedness, organize hazard and resource records, identify gaps, and support municipal planning through transparent analytics.'], ['Proponents', 'Polytechnic University of the Philippines, Santa Maria Bulacan Campus, in support of local disaster preparedness initiatives.'], ['Community', 'The Municipality of Santa Maria and its Municipal Disaster Risk Reduction and Management Office, barangay officials, and residents.']].map(([title, description]) => `<article class="card"><h3>${title}</h3><p>${description}</p></article>`).join('')}</div><section class="panel spaced"><h2>Preparedness, assessment, and action</h2><p>The system brings together barangay profiles, hazard exposure, vulnerable population records, emergency resources, evacuation capacity, incident history, and preparedness assessments.</p><h3>Responsible decision support</h3><p class="muted">Weighted risk priorities help staff identify intervention needs from encoded records. They do not predict the exact time or occurrence of a disaster. Authorized municipal personnel must validate operational data and emergency decisions.</p></section></div>`;
  if (key === 'guides') return `<div class="container">${pageTitle('Preparedness begins at home', 'Basic community safety guidance. Follow official MDRRMO instructions during an emergency.', '<button class="btn outline" data-action="download-checklist">Download go-bag checklist</button>')}<div class="grid three">${guides.map(([title, before, during, after]) => `<article class="card guide"><span class="guide-tag">Preparedness guide</span><h2>${e(title)}</h2>${[['Before', before], ['During', during], ['After', after]].map(([label, text], i) => `<details${i === 0 ? ' open' : ''}><summary>${label}</summary><p>${e(text)}</p></details>`).join('')}</article>`).join('')}</div></div>`;
  if (key === 'municipality') return `<div class="container">${pageTitle('Santa Maria, Bulacan', 'Barangay coverage for preparedness assessment and risk monitoring.')}${setupNotice()}<div class="grid two"><section class="panel"><h2>Municipal assessment coverage</h2><p>The system supports barangay preparedness, hazard and vulnerable population records, evacuation capacity, emergency resources, incident history, and intervention priorities.</p><p class="muted">Barangay reference information and operational values must be validated by the authorized municipal office.</p></section><section class="panel"><h2>MDRRMO coordination</h2><p>Authorized staff can post advisories, evaluate submissions, generate reports, and coordinate preparedness activities.</p><a href="#/hotlines">View the emergency directory →</a></section></div><section class="panel spaced"><h2>Barangay directory</h2>${dataTable(publicList('barangays'), { name: 'Barangay', code: 'Code', address: 'Location reference' }, { emptyText: 'Barangay directory is not available yet.' })}</section></div>`;
  if (key === 'advisories') return `<div class="container">${pageTitle('Public advisories', 'Published preparedness reminders and community updates.')}${setupNotice()}<section class="panel">${advisoryList(publicList('announcements'), true)}</section></div>`;
  if (key === 'hotlines') return `<div class="container">${pageTitle('Emergency contact directory', 'Use the published contact details below. Confirm numbers with the relevant office.')}${setupNotice()}${publicList('emergency_contacts').length ? `<div class="grid three">${publicList('emergency_contacts').map(row => `<article class="card">${badge(row.category || 'Emergency contact')}<h3 class="spaced">${e(row.office_name || row.name)}</h3><p>${e(row.address)}</p>${[row.telephone_number, row.mobile_number].filter(Boolean).map(phone => `<p><a href="tel:${e(String(phone).replace(/[^+\d]/g, ''))}">${e(phone)}</a></p>`).join('')}${row.contact_person ? `<p class="small">Contact: ${e(row.contact_person)}</p>` : ''}</article>`).join('')}</div>` : empty('No verified public numbers have been posted.', 'Check official municipal channels for current contact details.')}</div>`;
  if (key === 'map') return mapPage(false);
  return `<div class="container">${empty('Page not found.')}<p class="spaced"><a href="#/home">Return home</a></p></div>`;
}

function mapPage(protectedView = false) {
  const centers = arr(state.view.centers || state.public.evacuation_centers);
  const withCoordinates = centers.filter(row => Number.isFinite(Number(row.latitude)) && Number.isFinite(Number(row.longitude)) && row.latitude !== null && row.longitude !== null && row.latitude !== '' && row.longitude !== '' && Math.abs(Number(row.latitude)) <= 90 && Math.abs(Number(row.longitude)) <= 180);
  const selected = withCoordinates.find(row => String(uid(row)) === String(state.view.selectedCenter)) || withCoordinates[0];
  const lat = selected ? Number(selected.latitude) : 14.819;
  const lon = selected ? Number(selected.longitude) : 120.96;
  const bbox = [lon - .045, lat - .035, lon + .045, lat + .035].join(',');
  const source = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik${selected ? `&marker=${lat}%2C${lon}` : ''}`;
  const body = `${pageTitle('Evacuation center map', 'Explore publicly listed centers. Contact the municipal office before traveling during an emergency.')}${!protectedView ? setupNotice() : ''}${notice('Map markers show recorded locations, not a live evacuation instruction. Center capacity and status require office confirmation.', 'info')}<div class="map-layout"><div><iframe class="map-frame" title="OpenStreetMap evacuation center map" src="${source}" loading="lazy" referrerpolicy="no-referrer"></iframe><p class="small muted">Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>. Select a center to display its location.</p></div><section aria-label="Evacuation center directory"><h2>Center directory</h2><div class="map-directory">${centers.length ? centers.map(row => `<button class="map-center" data-action="select-center" data-id="${e(uid(row))}" aria-pressed="${String(uid(selected)) === String(uid(row))}"><strong>${e(row.name)}</strong><small>${e(row.address || referenceLabel('barangays', row.barangay_id))}</small><small>Usable capacity: ${e(number(row.usable_capacity))} · ${e(row.status || 'Not specified')}</small>${row.latitude == null || row.longitude == null ? '<small>No recorded coordinates</small>' : ''}</button>`).join('') : empty('No centers are listed yet.', 'Authorized staff must add and verify facilities first.')}</div></section></div>`;
  return protectedView ? body : `<div class="container">${body}</div>`;
}

function loginPage(recovery = false) {
  return `<div class="login-wrap"><section class="panel"><span class="seal" aria-hidden="true">DRRM</span><span class="guide-tag">User and staff accounts</span><h1>${recovery ? 'Reset your password' : 'Welcome back.'}</h1><p class="muted">${recovery ? 'Use the email address associated with your account.' : 'Sign in to your Santa Maria DRRM account.'}</p>${setupNotice()}${state.authError ? notice(state.authError, 'error') : ''}${state.user ? `<div class="auth-state"><p>You are signed in as ${e(state.user.full_name || state.user.email)}.</p><a class="btn" href="#/dashboard">Open my dashboard</a></div>` : state.needsProfile && !recovery ? `<div class="auth-state"><p>Finish the profile for ${e(state.firebaseUser.email)} to continue.</p><a class="btn" href="#/register">Complete registration</a><button class="btn outline" data-action="logout">Use another account</button></div>` : `<form data-form="${recovery ? 'recovery' : 'login'}"><div class="field"><label for="login-email">Email address</label><input id="login-email" name="email" type="email" autocomplete="username" required maxlength="254" placeholder="you@example.com"></div>${recovery ? '' : '<div class="field"><label for="login-password">Password</label><input id="login-password" name="password" type="password" autocomplete="current-password" required></div>'}<button class="btn"${!state.auth || !state.authReady ? ' disabled' : ''}>${recovery ? 'Send reset email' : 'Sign in securely'}</button><div class="form-message" aria-live="polite"></div></form>`}<p class="small"><a href="#/${recovery ? 'login' : 'recovery'}">${recovery ? 'Back to sign in' : 'Forgot your password?'}</a></p>${!state.user && !recovery ? '<p class="small">New here? <a href="#/register">Create a user account</a></p>' : ''}<p class="security-note">Community members can register a user account. Administrators manage staff roles and access.</p></section></div>`;
}

function registerPage() {
  if (state.user) return `<div class="login-wrap"><section class="panel"><h1>Your account is ready.</h1><p>You are signed in as ${e(state.user.full_name || state.user.email)}.</p><a class="btn" href="#/dashboard">Open my dashboard</a></section></div>`;
  if (state.firebaseUser && !state.needsProfile && state.authError) return `<div class="login-wrap"><section class="panel"><h1>Account access</h1>${notice(state.authError, 'error')}<button class="btn" data-action="logout">Sign out and use another account</button></section></div>`;
  const completing = Boolean(state.firebaseUser);
  const draft = state.registrationDraft;
  const barangays = publicList('barangays').filter(row => !row.status || row.status === 'Active');
  return `<div class="login-wrap register-wrap"><section class="panel"><span class="seal" aria-hidden="true">DRRM</span><span class="guide-tag">Community account</span><h1>${completing ? 'Complete your registration' : 'Create your account'}</h1><p class="muted">Keep your profile and community preparedness resources in one place.</p>${setupNotice()}${state.authError ? notice(state.authError, 'error') : ''}${completing ? notice('Your sign-in account is ready. Complete the profile below to finish registration.', 'info') : ''}<form data-form="register"><div class="field"><label for="register-name">Full name *</label><input id="register-name" name="full_name" autocomplete="name" required minlength="2" maxlength="100" value="${e(draft.full_name || state.firebaseUser?.displayName || '')}"></div><div class="field"><label for="register-email">Email address *</label><input id="register-email" name="email" type="email" autocomplete="email" required maxlength="254" value="${e(state.firebaseUser?.email || draft.email || '')}"${completing ? ' readonly' : ''}></div>${completing ? '' : '<div class="form-grid"><div class="field"><label for="register-password">Password *</label><input id="register-password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" aria-describedby="password-hint"><span class="hint" id="password-hint">Use at least 8 characters.</span></div><div class="field"><label for="register-confirm">Confirm password *</label><input id="register-confirm" name="confirm_password" type="password" autocomplete="new-password" required minlength="8" maxlength="128"></div></div>'}<div class="form-grid"><div class="field"><label for="register-barangay">Barangay <span class="muted">(optional)</span></label><select id="register-barangay" name="barangay_id"><option value="">Select your barangay</option>${barangays.map(row => `<option value="${e(uid(row))}"${String(draft.barangay_id || '') === String(uid(row)) ? ' selected' : ''}>${e(row.name)}</option>`).join('')}</select></div><div class="field"><label for="register-contact">Contact number <span class="muted">(optional)</span></label><input id="register-contact" name="contact_number" type="tel" autocomplete="tel" maxlength="30" value="${e(draft.contact_number || '')}"></div></div><button class="btn"${!state.auth || !state.authReady ? ' disabled' : ''}>${completing ? 'Complete registration' : 'Create user account'}</button><div class="form-message" aria-live="polite"></div></form><p class="small">${completing ? '<button class="link" data-action="logout">Sign out and use another account</button>' : 'Already have an account? <a href="#/login">Sign in</a>'}</p><p class="security-note">Your user account gives you community preparedness information and access to your own profile. Staff access is assigned by an administrator.</p></section></div>`;
}

function protectedGate() {
  if (!state.authReady) return loading();
  return `<div class="container">${pageTitle(state.needsProfile ? 'Finish your registration' : 'Sign in to continue', state.needsProfile ? 'Complete your profile to open your account.' : 'Use your user or staff account.')}${setupNotice()}${state.authError ? notice(state.authError, 'error') : ''}<div class="actions"><a class="btn" href="#/${state.needsProfile ? 'register' : 'login'}">${state.needsProfile ? 'Complete registration' : 'Go to sign in'}</a>${state.firebaseUser ? '<button class="btn outline" data-action="logout">Sign out</button>' : '<a class="btn outline" href="#/register">Create an account</a>'}</div></div>`;
}

async function loadIdentity() {
  const request = ++state.identityRequest;
  const currentUid = state.firebaseUser?.uid;
  if (!currentUid) { state.user = null; state.modules = []; state.references = {}; state.needsProfile = false; return; }
  let me;
  try { me = await api('/api/me'); }
  catch (error) {
    if (request !== state.identityRequest || currentUid !== state.firebaseUser?.uid) return;
    if (error.code === 'REGISTRATION_REQUIRED') { state.user = null; state.modules = []; state.references = { barangays: publicList('barangays') }; state.needsProfile = true; return; }
    throw error;
  }
  if (request !== state.identityRequest || currentUid !== state.firebaseUser?.uid) return;
  const user = me.user || me;
  state.needsProfile = false;
  if (user.role === 'user') { state.user = user; state.modules = []; state.references = { barangays: publicList('barangays') }; return; }
  const [modulesResult, referencesResult] = await Promise.all([api('/api/modules'), api('/api/references')]);
  if (request !== state.identityRequest || currentUid !== state.firebaseUser?.uid) return;
  state.user = user;
  state.modules = (Array.isArray(modulesResult.modules) ? modulesResult.modules : Object.entries(modulesResult.modules || {}).map(([key, value]) => ({ key, ...value }))).filter(module => module.collection !== 'documents' && module.key !== 'documents').filter(module => !module.roles?.length || module.roles.includes(user.role));
  state.references = referencesResult.references || referencesResult;
}

function inputField(key, field = {}, value = '') {
  const name = `field-${key}`;
  const label = field.label || titleCase(key);
  const required = field.required ? ' required' : '';
  const disabled = field.disabled || field.barangay_limited && isOfficer() ? ' disabled' : '';
  const current = field.barangay_limited && isOfficer() ? state.user.barangay_id : value;
  let input;
  if (field.type === 'textarea') input = `<textarea id="${e(name)}" name="${e(key)}"${required}>${e(current)}</textarea>`;
  else if (field.type === 'checkbox') return `<label class="check-field"><input type="checkbox" name="${e(key)}"${current && current !== '0' ? ' checked' : ''}>${e(label)}</label>`;
  else if (field.references || field.reference || ['select', 'select_query'].includes(field.type)) {
    let choices = [];
    if (field.references || field.reference) {
      const source = field.references || field.reference;
      const ref = typeof source === 'string' ? { collection: source } : source;
      choices = arr(state.references[ref.collection]).map(record => [String(uid(record)), record[ref.labelField || 'name'] || record.title || record.full_name || uid(record)]);
    } else if (Array.isArray(field.options)) choices = field.options.map(option => typeof option === 'object' ? [option.value, option.label] : [option, option]);
    else choices = Object.entries(field.options || {});
    input = `<select id="${e(name)}" name="${e(key)}"${required}${disabled}><option value="">Select ${e(label.toLowerCase())}</option>${choices.map(([optionValue, optionLabel]) => `<option value="${e(optionValue)}"${String(current) === String(optionValue) ? ' selected' : ''}>${e(optionLabel)}</option>`).join('')}</select>`;
  } else {
    const type = ['number', 'date', 'email', 'tel', 'url', 'datetime-local', 'password'].includes(field.type) ? field.type : 'text';
    const inputValue = type === 'date' && current ? String(current).slice(0, 10) : current ?? '';
    input = `<input id="${e(name)}" name="${e(key)}" type="${type}" value="${e(inputValue)}"${required}${disabled}${field.min !== undefined ? ` min="${e(field.min)}"` : ''}${field.max !== undefined ? ` max="${e(field.max)}"` : ''}${type === 'number' ? ` step="${e(field.step ?? 1)}"` : ''}${field.maxLength ? ` maxlength="${e(field.maxLength)}"` : ''}>`;
  }
  return `<div class="field${field.type === 'textarea' ? ' wide' : ''}"><label for="${e(name)}">${e(label)}${field.required ? ' *' : ''}</label>${input}${field.hint ? `<span class="hint">${e(field.hint)}</span>` : ''}</div>`;
}
function recordForm(module, record = {}) {
  return `<section class="panel editor"><div class="editor-head"><h2>${uid(record) ? 'Edit record' : 'Add record'}</h2><button class="btn outline small" data-action="close-editor">Cancel</button></div><form data-form="record" data-module="${e(module.key)}" data-id="${e(uid(record))}"><div class="form-grid">${Object.entries(module.fields || {}).map(([key, field]) => inputField(key, field, record[key] ?? field.default ?? '')).join('')}</div><div class="actions"><button class="btn">Save record</button><button class="btn outline" type="button" data-action="close-editor">Cancel</button></div><div class="form-message" aria-live="polite"></div></form></section>`;
}
function recordsView() {
  const module = state.view.module;
  const records = state.view.records || [];
  const search = (state.view.search || '').toLowerCase();
  const visible = search ? records.filter(record => Object.values(record).some(value => String(value).toLowerCase().includes(search))) : records;
  return `${pageTitle(module.title, 'Maintain validated information for preparedness planning.', module.readOnly ? '' : '<button class="btn" data-action="add-record">+ Add record</button>')}${state.view.editor && !module.readOnly ? recordForm(module, state.view.editor === 'new' ? {} : state.view.editor) : ''}<div class="toolbar"><label class="visually-hidden" for="record-search">Search records</label><input class="input" id="record-search" type="search" placeholder="Search records…" value="${e(state.view.search || '')}" data-filter="records"><span class="result-count" id="record-count">${visible.length} record${visible.length === 1 ? '' : 's'}</span></div><div id="records-table">${recordsTable(visible)}</div>`;
}
function recordsTable(records) {
  const module = state.view.module;
  return dataTable(records, module.columns || Object.fromEntries(Object.entries(module.fields).slice(0, 6).map(([key, field]) => [key, field.label || titleCase(key)])), { module, actions: module.readOnly ? null : record => `<div class="actions"><button class="btn outline small" data-action="edit-record" data-id="${e(uid(record))}">Edit</button><button class="btn outline small" data-action="delete-record" data-id="${e(uid(record))}">Delete</button></div>` });
}

function analyticsRows(data) {
  return arr(data.rows).map(row => ({ ...row, barangay: row.barangay || row.barangay_name || referenceLabel('barangays', row.barangay_id), preparedness_score: row.preparedness_score ?? row.percentage_score ?? row.preparednessScore, risk_score: row.risk_score ?? row.riskScore, risk_level: row.risk_level ?? row.riskLevel, priority_level: row.priority_level ?? row.priority }));
}
function riskTable(rows) {
  return dataTable(rows.map(row => ({ ...row, data_quality: row.provisional ? `Provisional: ${arr(row.missingData).join('; ') || 'Incomplete supporting records'}` : 'Complete recorded inputs' })), { barangay: 'Barangay', preparedness_score: 'Preparedness %', risk_score: 'Risk %', risk_level: 'Risk level', priority_level: 'Intervention priority', data_quality: 'Data quality' }, { emptyText: 'No validated assessment results yet.' });
}
function dashboard(data) {
  const rows = analyticsRows(data);
  const submissions = arr(data.submissions);
  const stats = data.stats || {};
  const cards = [['Barangays covered', stats.barangays ?? (isOfficer() ? 1 : arr(state.references.barangays).length)], ['Validated assessments', stats.validated_assessments ?? submissions.filter(row => row.status === 'Validated').length], ['Pending validation', stats.pending_assessments ?? submissions.filter(row => ['Submitted', 'For Validation'].includes(row.status)).length], ['Critical risk results', stats.critical_risk ?? rows.filter(row => row.risk_level === 'Critical Risk').length]];
  return `${pageTitle('Preparedness monitoring', 'Assessment, resource readiness, and intervention priorities.', '<a class="btn" href="#/assessments">Open assessments →</a>')}<div class="stat-grid">${cards.map(([label, value]) => stat(label, number(value))).join('')}</div><section class="panel"><div class="section-title"><div><h2>Risk priority results</h2><p>Validated assessments and recorded local conditions.</p></div><a href="#/analytics">View analytics →</a></div>${riskTable(rows.slice(0, 10))}</section><div class="grid two spaced"><section class="panel"><h2>Next actions</h2><p class="muted">Keep hazard, population, resource, and incident records current before evaluating barangay preparedness.</p><div class="actions"><a href="#/assessments" class="btn outline">Assessment workflow</a><a href="#/reports" class="btn outline">Export reports</a></div></section><section class="panel"><h2>Decision support reminder</h2><p class="muted">Scores organize preparedness priorities from encoded records. Authorized MDRRMO staff must validate the results and issue official emergency instructions.</p></section></div>`;
}

function userDashboard() {
  const barangay = state.user.barangay_id ? referenceLabel('barangays', state.user.barangay_id) : 'Not selected';
  return `${pageTitle('My preparedness hub', `Welcome, ${state.user.full_name || 'community member'}.`, '<a class="btn outline" href="#/profile">My profile</a>')}${state.publicError ? notice(state.publicError, 'error') : ''}<section class="panel account-summary"><div><span class="guide-tag">My community account</span><h2>${e(state.user.full_name || state.user.email)}</h2><p class="muted">${e(state.user.email)}</p></div><dl class="definition"><dt>Account role</dt><dd>User</dd><dt>Barangay</dt><dd>${e(barangay)}</dd></dl></section><div class="grid three spaced">${[['guides', 'Preparedness guides', 'Plan your household supplies and learn what to do before, during, and after an emergency.'], ['map', 'Evacuation map', 'Find published evacuation centers and confirm current availability with the office.'], ['hotlines', 'Emergency directory', 'Keep published municipal and barangay emergency contacts within reach.']].map(([key, title, detail]) => `<article class="card"><h2>${e(title)}</h2><p>${e(detail)}</p><a class="card-link" href="#/${key}">Open ${e(title.toLowerCase())}</a></article>`).join('')}</div><section class="panel spaced"><div class="section-title"><div><h2>Public advisories</h2><p>Published community updates and preparedness reminders.</p></div><a href="#/advisories">View all advisories</a></div>${advisoryList(publicList('announcements').slice(0, 4))}</section>`;
}
function analyticsPage(data) {
  const rows = analyticsRows(data);
  return `${pageTitle('Risk analytics', 'Transparent priority scoring from validated assessments and local records.', '<button class="btn outline no-print" data-action="print">Print analytics</button>')}${notice('Risk scores are decision support indicators. Missing or incomplete data reduces confidence; these results are not disaster forecasts.', 'info')}<div class="grid two"><section class="panel"><h2>Preparedness by barangay</h2>${rows.length ? `<div class="score-list">${rows.map(row => `<div><div class="score-top"><span>${e(row.barangay)}</span><strong>${e(number(row.preparedness_score))}%</strong></div><div class="progress-track"><span style="width:${Math.min(100, Math.max(0, Number(row.preparedness_score) || 0))}%"></span></div></div>`).join('')}</div>` : empty('No preparedness results yet.')}</section><section class="panel"><h2>How priorities are calculated</h2><dl class="definition"><dt>Hazard exposure</dt><dd>30%</dd><dt>Vulnerable population</dt><dd>25%</dd><dt>Incident history</dt><dd>20%</dd><dt>Preparedness gap</dt><dd>15%</dd><dt>Capacity gap</dt><dd>10%</dd></dl><p class="security-note">Scores use the original project’s transparent weighted formula. Review the underlying data before prioritizing resources.</p></section></div><section class="panel spaced"><h2>Barangay ranking</h2>${riskTable(rows)}</section><section class="panel spaced"><h2>Recommended interventions</h2>${arr(data.recommendations).length ? arr(data.recommendations).map(row => `<article class="advisory"><div>${badge(row.priority || row.risk_level || 'Planning')}<h3>${e(row.category || row.title || 'Recommendation')} · ${e(row.barangay || referenceLabel('barangays', row.barangay_id))}</h3><p>${e(row.recommendation_text || row.text || row.description)}</p></div></article>`).join('') : empty('No recommendations generated yet.', 'Validate an assessment and complete supporting records first.')}</section>`;
}

function assessmentRows(data) {
  return arr(data.submissions).map(row => ({ ...row, barangay: row.barangay || referenceLabel('barangays', row.barangay_id), period: row.period || referenceLabel('assessment_periods', row.assessment_period_id), score: row.percentage_score ?? row.preparedness_score ?? (typeof row.score === 'object' ? row.score?.score : row.score) }));
}
function assessmentsPage(data, assessmentId) {
  const submissions = assessmentRows(data);
  if (assessmentId && assessmentId !== 'new') {
    const submission = submissions.find(row => String(uid(row)) === assessmentId);
    if (!submission) return empty('Assessment not found.', 'Your role may not have access to this record.');
    return assessmentEditor(data, submission);
  }
  if (assessmentId === 'new') return assessmentEditor(data, {});
  return `${pageTitle('Preparedness assessments', 'Draft, submit, and evaluate barangay preparedness assessments.', state.user.role !== 'evaluator' ? '<a class="btn" href="#/assessments/new">+ New assessment</a>' : '')}${dataTable(submissions, { barangay: 'Barangay', period: 'Assessment period', status: 'Status', score: 'Preparedness %', updated_at: 'Last updated' }, { actions: row => `<a class="btn outline small" href="#/assessments/${id(uid(row))}">${canReview() && ['Submitted', 'For Validation'].includes(row.status) ? 'Review' : 'Open'}</a>`, emptyText: 'No assessment submissions yet.' })}`;
}
function assessmentEditor(data, submission) {
  const editable = state.user.role !== 'evaluator' && (!uid(submission) || ['Draft', 'Rejected'].includes(submission.status));
  const currentQuestions = arr(data.questions).filter(row => ![false, 0, '0'].includes(row.is_active));
  const useSnapshot = !editable && arr(submission.question_snapshot).length;
  const questions = useSnapshot ? submission.question_snapshot.map(question => ({ ...currentQuestions.find(current => String(uid(current)) === String(uid(question))), ...question })) : currentQuestions;
  const categories = useSnapshot ? [] : arr(data.categories);
  const answers = Array.isArray(submission.answers) ? Object.fromEntries(submission.answers.map(answer => [answer.question_id, answer.response_value])) : submission.answers || {};
  const periods = arr(data.periods).length ? data.periods : arr(state.references.assessment_periods);
  const barangays = arr(data.barangays).length ? data.barangays : arr(state.references.barangays);
  const groups = categories.length ? categories : [{ id: 'all', name: 'Preparedness indicators', description: '' }];
  return `${pageTitle(uid(submission) ? 'Preparedness assessment' : 'New preparedness assessment', uid(submission) ? `${submission.barangay} · ${submission.period} · ${submission.status}` : 'Complete the questionnaire and save a draft or submit it for validation.', '<a class="btn outline" href="#/assessments">← All assessments</a>')}${uid(submission) ? `<div class="actions spaced">${badge(submission.status)}${submission.score !== undefined ? `<strong>Preparedness: ${e(number(submission.score))}%</strong>` : ''}</div>` : ''}${submission.review_remarks ? notice(`Evaluator remarks: ${submission.review_remarks}`, submission.status === 'Rejected' ? 'error' : 'info') : ''}<form data-form="assessment" data-id="${e(uid(submission))}"><fieldset${editable ? '' : ' disabled'} style="border:0;padding:0;margin:0"><section class="panel spaced"><div class="form-grid"><div class="field"><label for="assessment-barangay">Barangay *</label><select id="assessment-barangay" name="barangay_id" required${isOfficer() ? ' disabled' : ''}><option value="">Select barangay</option>${barangays.filter(row => !isOfficer() || String(uid(row)) === String(state.user.barangay_id)).map(row => `<option value="${e(uid(row))}"${String(submission.barangay_id || state.user.barangay_id || '') === String(uid(row)) ? ' selected' : ''}>${e(row.name)}</option>`).join('')}</select></div><div class="field"><label for="assessment-period">Assessment period *</label><select id="assessment-period" name="assessment_period_id" required><option value="">Select assessment period</option>${periods.map(row => `<option value="${e(uid(row))}"${String(submission.assessment_period_id || '') === String(uid(row)) ? ' selected' : ''}>${e(row.name)}</option>`).join('')}</select></div></div></section>${questions.length ? groups.map(category => {
      const categoryQuestions = questions.filter(question => category.id === 'all' || String(question.category_id) === String(uid(category)));
      if (!categoryQuestions.length) return '';
      return `<section class="panel spaced"><h2>${e(category.name)}</h2><p class="muted small">${e(category.description)}</p>${categoryQuestions.map(question => `<div class="question"><p id="question-${e(uid(question))}">${e(question.indicator || question.question_text)} <small>Weight: ${e(question.weight)}</small></p>${question.guidance ? `<p class="muted small">${e(question.guidance)}</p>` : ''}<div class="radio-scale" role="radiogroup" aria-labelledby="question-${e(uid(question))}">${Array.from({ length: Math.min(11, Number(question.max_score || 4) + 1) }, (_, value) => `<label><input type="radio" name="answer_${e(uid(question))}" value="${value}"${Number(answers[uid(question)]?.response_value ?? answers[uid(question)] ?? -1) === value ? ' checked' : ''}>${value} ${['Not available', 'Initial', 'Partial', 'Operational', 'Fully implemented'][value] || ''}</label>`).join('')}</div></div>`).join('')}</section>`;
    }).join('') : `<section class="panel spaced">${empty('No active assessment questions yet.', 'An administrator must configure assessment questions before submission.')}</section>`}<section class="panel spaced"><div class="field"><label for="assessment-remarks">Remarks / evidence references</label><textarea id="assessment-remarks" name="remarks" placeholder="Describe supporting records or reference documents from the repository.">${e(submission.remarks)}</textarea></div><p class="small muted">Upload supporting files through <a href="#/documents">Documents & Evidence</a> and include their titles or record IDs here.</p></section>${editable ? `<div class="actions spaced"><button class="btn outline" name="action" value="Draft"${questions.length ? '' : ' disabled'}>Save draft</button><button class="btn" name="action" value="Submitted"${questions.length ? '' : ' disabled'}>Submit for validation</button></div>` : ''}</fieldset><div class="form-message" aria-live="polite"></div></form>${canReview() && submission.created_by !== state.user.uid && uid(submission) && ['Submitted', 'For Validation'].includes(submission.status) ? `<section class="panel spaced"><h2>Evaluator review</h2><form data-form="review" data-id="${e(uid(submission))}"><div class="field"><label for="review-remarks">Review remarks</label><textarea id="review-remarks" name="remarks" required placeholder="Summarize the validation findings or corrections needed."></textarea></div><div class="actions"><button class="btn" name="status" value="Validated">Validate assessment</button><button class="btn outline" name="status" value="Rejected">Return for correction</button></div><div class="form-message" aria-live="polite"></div></form></section>` : ''}`;
}

function reportsPage() {
  const reports = [['preparedness', 'Preparedness summary', 'Assessment scores, classifications, and validation results.'], ['risk', 'Risk priorities', 'Weighted risk scores and intervention priorities.'], ['equipment', 'Emergency equipment', 'Usable quantities, requirements, and resource gaps.'], ['evacuation_centers', 'Evacuation capacity', 'Recorded facilities, capacity, and availability.'], ['incidents', 'Incident history', 'Recorded hazard events, affected families, and severity.'], ['trainings', 'Trainings and drills', 'Community exercises and preparedness activities.']];
  return `${pageTitle('Reports & export', 'Download spreadsheet-ready CSV files for authorized records.')}<div class="grid three">${reports.map(([key, title, description]) => `<article class="card report-card"><h2>${title}</h2><p>${description}</p><div class="actions"><button class="btn" data-action="export-report" data-type="${key}">Export CSV ↓</button><button class="btn outline" data-action="preview-report" data-type="${key}">View report</button></div></article>`).join('')}</div>${state.view.report ? `<section class="panel spaced"><div class="section-title"><h2>${e(titleCase(state.view.reportType))} report</h2><button class="btn outline no-print" data-action="print">Print</button></div>${csvPreview(state.view.report)}</section>` : ''}`;
}
function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let index = 0; index < text.length; index++) {
    const c = text[index];
    if (c === '"') { if (quoted && text[index + 1] === '"') { cell += '"'; index++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[index + 1] === '\n') index++; row.push(cell); if (row.some(value => value !== '')) rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function csvPreview(text) {
  const [headers, ...rows] = parseCSV(text.replace(/^\uFEFF/, ''));
  if (!headers?.length || !rows.length) return empty('No records for this report.');
  return `<div class="table-wrap"><table><thead><tr>${headers.map(header => `<th scope="col">${e(titleCase(header))}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${headers.map((_, index) => `<td>${e(row[index])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function realtimePage(data) {
  const source = data.sourceStatus || {};
  const alerts = arr(data.alerts?.alerts || data.alerts);
  const predictions = arr(data.predictions?.predictions || data.predictions);
  const camera = data.cameraStatus || {};
  return `${pageTitle('Hazard monitoring snapshots', 'View the latest available detector outputs and source status.', '<button class="btn outline" data-action="refresh">Refresh snapshot</button>')}${notice('These are imported snapshots from the external Python pipeline. This Vercel application does not run a camera feed, background detector, or live hazard monitoring process. Validate the timestamps and source before use.', 'info')}<div class="grid two"><section class="panel"><h2>Source status</h2><dl class="definition"><dt>Last source update</dt><dd>${e(date(source.updated_at || source.generated_at || data.alerts?.generated_at))}</dd><dt>Source status</dt><dd>${e(source.status || 'No verified live source connected')}</dd></dl>${Object.keys(source).length ? `<details class="spaced"><summary>View source metadata</summary><pre class="data-pre">${e(JSON.stringify(source, null, 2))}</pre></details>` : ''}</section><section class="panel"><h2>Camera pipeline</h2><p class="muted">${e(camera.status || camera.message || 'No active camera connection is configured for this deployment.')}</p><p class="small muted">A local camera server must be operated separately and securely. A snapshot does not confirm an active livestream.</p></section></div><section class="panel spaced"><h2>Detector alerts</h2>${alerts.length ? dataTable(alerts.map(row => ({ ...row, location: row.barangay || row.location || row.barangay_name, type: row.hazard || row.hazard_type || row.alert_type || row.type, status: row.severity || row.risk_level || row.alert_level || row.status, observed_at: row.observed_at || row.timestamp, message: row.message || row.recommendation })), { location: 'Location', type: 'Hazard signal', status: 'Level', observed_at: 'Observation time', message: 'Detail' }) : empty('No detector alerts are available.', 'No alert in this view is not a guarantee of safety. Follow official monitoring agencies.')}</section><section class="panel spaced"><h2>Imported model predictions</h2>${predictions.length ? dataTable(predictions.map(row => ({ ...row, barangay: row.barangay || row.barangay_name || referenceLabel('barangays', row.barangay_id), prediction: row.predicted_priority || row.prediction || row.predicted_risk_level || row.priority_level, confidence: row.confidence ?? row.prediction_confidence })), { barangay: 'Barangay', prediction: 'Model output', confidence: 'Reported confidence' }) : empty('No model predictions imported.')}</section>`;
}
function documentsPage(data) {
  const documents = arr(data.documents || data.records);
  return `${pageTitle('Documents & evidence', 'Store preparedness plans, incident reports, training records, and assessment evidence.')}<div class="grid two"><section class="panel"><h2>Upload a document</h2><form data-form="document"><div class="field"><label for="doc-name">Document title *</label><input id="doc-name" name="name" required maxlength="180"></div><div class="field"><label for="doc-description">Description / assessment reference</label><textarea id="doc-description" name="description"></textarea></div>${inputField('barangay_id', { label: 'Barangay assignment', reference: { collection: 'barangays' }, barangay_limited: true }, state.user.barangay_id || '')}<div class="field"><label for="doc-visibility">Visibility</label><select id="doc-visibility" name="visibility"><option>Internal</option>${canAdmin() ? '<option>Public</option>' : ''}</select><span class="hint">Public files may be shared. Do not upload confidential resident information as public.</span></div><div class="field"><label for="doc-file">PDF, JPG, or PNG · maximum 2 MB *</label><input id="doc-file" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required></div><button class="btn">Upload document</button><div class="form-message" aria-live="polite"></div></form></section><section class="panel"><h2>Evidence guidance</h2><p class="muted">Use descriptive titles and reference the assessment or barangay. Files are stored by the configured Firebase storage service and retrieved through authorized access.</p><p class="muted">For an assessment, include its supporting document titles or record IDs in the remarks field.</p><p class="security-note">Document uploads require Firebase storage configuration. The application reports an error if storage is unavailable; a selected file is never treated as uploaded until the server confirms it.</p></section></div><section class="panel spaced"><h2>Document repository</h2>${dataTable(documents.map(row => ({ ...row, name: row.name || row.title, visibility: row.visibility || row.confidentiality, barangay: row.barangay || referenceLabel('barangays', row.barangay_id), record_id: uid(row) })), { name: 'Title', record_id: 'Record ID', barangay: 'Barangay', visibility: 'Visibility', created_at: 'Uploaded' }, { actions: row => `<button class="btn outline small" data-action="download-document" data-id="${e(uid(row))}">Open file</button>`, emptyText: 'No documents uploaded yet.' })}</section>`;
}
function usersPage(data) {
  const users = arr(data.users);
  const editing = state.view.userEditor;
  return `${pageTitle('Authorized users', 'Create authorized accounts and assign roles and barangay access.', '<button class="btn" data-action="add-user">+ Add authorized user</button>')}${state.view.setupLink ? `<div class="notice success"><strong>User account created.</strong><p>Share this one-time password setup link securely with the account owner. No email was sent by this application.</p><p class="setup-link">${e(state.view.setupLink)}</p><button class="btn outline small" data-action="copy-setup-link">Copy setup link</button></div>` : ''}${editing ? `<section class="panel editor"><div class="editor-head"><h2>${editing === 'new' ? 'Add authorized user' : 'Edit authorized user'}</h2><button class="btn outline small" data-action="close-user">Cancel</button></div><form data-form="user" data-id="${e(editing === 'new' ? '' : uid(editing))}"><div class="form-grid">${inputField('full_name', { label: 'Full name', required: true }, editing.full_name || '')}${inputField('email', { label: 'Email address', type: 'email', required: true, disabled: editing !== 'new' }, editing.email || '')}${inputField('role', { label: 'Access role', type: 'select', required: true, options: roles }, editing.role || '')}${inputField('barangay_id', { label: 'Barangay assignment', reference: { collection: 'barangays' } }, editing.barangay_id || '')}${editing !== 'new' ? inputField('status', { label: 'Account status', type: 'select', options: { Active: 'Active', Inactive: 'Inactive' } }, editing.status || 'Active') : ''}</div><button class="btn">${editing === 'new' ? 'Create account' : 'Save account'}</button><div class="form-message" aria-live="polite"></div></form></section>` : ''}${dataTable(users.map(row => ({ ...row, role_label: roles[row.role] || row.role, barangay: row.barangay || referenceLabel('barangays', row.barangay_id) })), { full_name: 'Name', email: 'Email', role_label: 'Role', barangay: 'Barangay', status: 'Status' }, { actions: row => `<button class="btn outline small" data-action="edit-user" data-id="${e(uid(row))}">Edit</button>` })}`;
}
function profilePage() {
  return `${pageTitle('My profile', 'Update your contact details and manage account access.')}<div class="grid two"><section class="panel"><h2>Contact details</h2><form data-form="profile">${inputField('full_name', { label: 'Full name', required: true }, state.user.full_name)}${inputField('contact_number', { label: 'Contact number', type: 'tel' }, state.user.contact_number)}<div class="field"><label for="profile-email">Email address</label><input id="profile-email" type="email" value="${e(state.user.email || state.firebaseUser.email)}" disabled><span class="hint">Contact the administrator to change your sign-in email or access role.</span></div><button class="btn">Save profile</button><div class="form-message" aria-live="polite"></div></form></section><section class="panel"><h2>Account access</h2><dl class="definition"><dt>Role</dt><dd>${e(roles[state.user.role] || state.user.role)}</dd><dt>Barangay</dt><dd>${e(referenceLabel('barangays', state.user.barangay_id))}</dd></dl><div class="subtle-rule"></div><h3>Password recovery</h3><p class="muted small">Request a Firebase password reset email for your current sign-in address.</p><button class="btn outline" data-action="reset-own-password">Send password reset email</button><div class="subtle-rule"></div><button class="btn outline" data-action="logout">Sign out of this session</button></section></div>`;
}
function notificationsPage(data) {
  const records = arr(data.notifications || data.records);
  return `${pageTitle('Notifications', 'Assessment updates and messages for your account.')}<section class="panel">${records.length ? records.map(row => `<article class="notification${row.is_read ? '' : ' unread'}"><div class="screen-title-row"><div><h3>${e(row.title)}</h3><p>${e(row.message)}</p><small class="muted">${e(date(row.created_at))}</small></div>${row.is_read ? badge('Read') : `<button class="btn outline small" data-action="read-notification" data-id="${e(uid(row))}">Mark as read</button>`}</div></article>`).join('') : empty('You have no notifications.')}</section>`;
}
function settingsPage(data) {
  const settings = Array.isArray(data.settings) ? Object.fromEntries(data.settings.map(row => [row.setting_key || uid(row), row.setting_value])) : data.settings || data;
  return `${pageTitle('System settings', 'Office details and public reporting preferences.')}<section class="panel"><h2>Website and report information</h2><form data-form="settings"><div class="form-grid">${Object.entries({ site_name: 'Website name', office_email: 'MDRRMO email', contact_number: 'MDRRMO contact number', office_address: 'Office address', footer_text: 'Report footer' }).map(([key, label]) => inputField(key, { label, type: key.includes('address') || key.includes('footer') ? 'textarea' : key.includes('email') ? 'email' : 'text' }, settings[key] || '')).join('')}</div><button class="btn">Save settings</button><div class="form-message" aria-live="polite"></div></form></section><section class="panel spaced"><h2>Database backup</h2><p class="muted">Use Firestore export or your Google Cloud backup tools for database backups. Spreadsheet reports contain selected records and are not a complete database backup.</p><a href="https://console.firebase.google.com/" target="_blank" rel="noopener noreferrer" class="btn outline">Open Firebase Console ↗</a> <button class="btn outline" data-action="backup">Download JSON backup</button></section>`;
}

async function render() {
  const renderId = ++state.renderId;
  const [active, segment] = route();
  const sameView = state.view.active === active && state.view.segment === segment;
  if (!sameView) state.view = { active, segment, title: titleCase(active) };
  if (privateRoutes.has(active) && !state.user) { renderLayout(protectedGate(), active, segment); return; }
  if (!privateRoutes.has(active)) {
    state.view.title = active === 'home' ? 'Preparedness & Decision Support' : titleCase(active);
    renderLayout(active === 'register' ? registerPage() : active === 'login' || active === 'recovery' ? loginPage(active === 'recovery') : publicPage(active), active, segment);
    return;
  }
  if (isRegularUser()) {
    if (active === 'dashboard') { state.view.title = 'My preparedness hub'; renderLayout(userDashboard(), active, segment); }
    else if (active === 'profile') renderLayout(profilePage(), active, segment);
    else renderLayout(`${pageTitle('Page unavailable', 'Your account gives you community preparedness resources and your own profile.')}<a class="btn" href="#/dashboard">Open my preparedness hub</a>`, active, segment);
    return;
  }
  renderLayout(loading(), active, segment);
  try {
    let content;
    if (active === 'manage') {
      const module = state.modules.find(item => item.key === segment);
      if (!module) throw new Error('This module is not available for your access role.');
      const data = await api(`/api/records/${id(segment)}`);
      state.view.module = module; state.view.records = arr(data.records); state.view.title = module.title;
      content = recordsView();
    } else if (active === 'dashboard' || active === 'analytics') {
      const [data, assessmentData] = await Promise.all([api('/api/analytics'), active === 'dashboard' ? api('/api/assessments') : Promise.resolve({})]);
      state.view.data = data;
      content = active === 'dashboard' ? dashboard({ ...data, submissions: assessmentData.submissions }) : analyticsPage(data);
    } else if (active === 'assessments') {
      const data = await api('/api/assessments'); state.view.data = data;
      content = assessmentsPage(data, segment);
    } else if (active === 'reports') content = reportsPage();
    else if (active === 'realtime') { const data = await api('/api/realtime'); state.view.data = data; content = realtimePage(data); }
    else if (active === 'documents') { const data = await api('/api/documents'); state.view.data = data; content = documentsPage(data); }
    else if (active === 'users') { if (state.user.role !== 'super_admin') throw new Error('Only a super administrator can manage authorized users.'); const data = await api('/api/users'); state.view.data = data; content = usersPage(data); }
    else if (active === 'profile') content = profilePage();
    else if (active === 'notifications') { const data = await api('/api/notifications'); state.view.data = data; content = notificationsPage(data); }
    else if (active === 'audit') { const data = await api('/api/audit'); content = `${pageTitle('Audit logs', 'Recorded system changes and administrative actions.')}${dataTable(arr(data.logs || data.audit_logs || data.records), { created_at: 'Time', user_name: 'Account', action: 'Action', collection: 'Collection', record_id: 'Record ID' })}`; }
    else if (active === 'settings') { const data = await api('/api/settings'); state.view.data = data; content = settingsPage(data); }
    else if (active === 'dashboard-map') { const data = await api('/api/records/evacuation_centers'); state.view.centers = arr(data.records); content = mapPage(true); }
    else content = empty('Page not found.');
    if (renderId !== state.renderId) return;
    renderLayout(content, active, segment);
  } catch (error) {
    if (renderId !== state.renderId) return;
    renderLayout(`${pageTitle('Unable to load this page', 'The request did not complete. Your existing records have not changed.')}${notice(friendlyError(error), 'error')}<button class="btn outline" data-action="refresh">Try again</button>`, active, segment);
  }
}

function redraw() {
  const [active, segment] = route();
  const renderers = { manage: recordsView, users: () => usersPage(state.view.data), reports: reportsPage, map: () => mapPage(false), 'dashboard-map': () => mapPage(true) };
  if (renderers[active]) renderLayout(renderers[active](), active, segment);
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function reportData(type) { const response = await api(`/api/reports?type=${id(type)}`, { raw: true }); return response.text(); }
async function refreshPublic() {
  try { state.public = await api('/api/public'); state.publicError = ''; }
  catch (error) { state.publicError = friendlyError(error); }
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const recordId = button.dataset.id;
  try {
    if (action === 'toggle-nav') { const nav = document.getElementById('main-nav'); const open = nav.classList.toggle('open'); button.setAttribute('aria-expanded', String(open)); return; }
    if (action === 'toggle-sidebar') { const side = document.getElementById('dashboard-nav'); const open = side.classList.toggle('open'); button.setAttribute('aria-expanded', String(open)); return; }
    if (action === 'logout') { await signOut(state.auth); state.user = null; state.modules = []; state.references = {}; state.needsProfile = false; state.registrationDraft = {}; location.hash = '#/login'; return; }
    if (action === 'add-record') { state.view.editor = 'new'; redraw(); document.querySelector('.editor input,.editor select')?.focus(); return; }
    if (action === 'edit-record') { state.view.editor = state.view.records.find(row => String(uid(row)) === recordId); redraw(); document.querySelector('.editor input,.editor select')?.focus(); return; }
    if (action === 'close-editor') { state.view.editor = null; redraw(); return; }
    if (action === 'delete-record') {
      if (!window.confirm('Delete this record? This action changes the shared database.')) return;
      button.disabled = true; await api(`/api/records/${id(state.view.module.key)}/${id(recordId)}`, { method: 'DELETE' });
      toast('Record deleted.'); await loadIdentity(); await refreshPublic(); await render(); return;
    }
    if (action === 'add-user') { state.view.userEditor = 'new'; redraw(); return; }
    if (action === 'edit-user') { state.view.userEditor = arr(state.view.data.users).find(row => String(uid(row)) === recordId); redraw(); return; }
    if (action === 'close-user') { state.view.userEditor = null; redraw(); return; }
    if (action === 'copy-setup-link') { await navigator.clipboard.writeText(state.view.setupLink); toast('Password setup link copied. Share it securely.'); return; }
    if (action === 'skip') { event.preventDefault(); document.getElementById('main-content')?.focus(); return; }
    if (action === 'refresh') { if (!state.config) await boot(); else await render(); return; }
    if (action === 'print') { window.print(); return; }
    if (action === 'backup') { button.disabled = true; const response = await api('/api/backup', { raw: true }); downloadBlob(await response.blob(), `Santa_Maria_Backup_${new Date().toISOString().slice(0, 10)}.json`); toast('JSON backup downloaded. Store it securely.'); return; }
    if (action === 'select-center') { state.view.selectedCenter = recordId; redraw(); return; }
    if (action === 'download-checklist') {
      downloadBlob(new Blob(['COMMUNITY GO-BAG CHECKLIST\nSanta Maria DRRM Preparedness\n\nDrinking water and ready-to-eat food\nPersonal medicines and first aid supplies\nFlashlight and spare batteries\nCharged phone, power bank, and emergency contacts\nCopies of identification and important documents in a waterproof bag\nWhistle, face masks, hygiene supplies, and extra clothes\nCash and essential supplies for infants, older adults, and persons with disabilities\n\nReview household needs regularly and follow official evacuation instructions.\n'], { type: 'text/plain;charset=utf-8' }), 'Santa_Maria_Go_Bag_Checklist.txt'); return;
    }
    if (action === 'export-report' || action === 'preview-report') {
      button.disabled = true; const text = await reportData(button.dataset.type);
      if (action === 'export-report') downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), `Santa_Maria_${button.dataset.type}_${new Date().toISOString().slice(0, 10)}.csv`);
      else { state.view.report = text; state.view.reportType = button.dataset.type; redraw(); }
      return;
    }
    if (action === 'download-document') {
      button.disabled = true; const data = await api(`/api/documents/${id(recordId)}/download`);
      const url = new URL(data.url, location.origin);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('The server returned an invalid download link.');
      const anchor = document.createElement('a'); anchor.href = url.href; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; document.body.append(anchor); anchor.click(); anchor.remove(); return;
    }
    if (action === 'read-notification') { button.disabled = true; await api(`/api/notifications/${id(recordId)}`, { method: 'PATCH', body: { is_read: true } }); await render(); return; }
    if (action === 'reset-own-password') { button.disabled = true; await sendPasswordResetEmail(state.auth, state.firebaseUser.email); toast('Password reset email requested. Check your inbox.'); return; }
  } catch (error) { toast(friendlyError(error), true); }
  finally { if (button.isConnected) button.disabled = false; }
});

document.addEventListener('input', event => {
  if (event.target.dataset.filter !== 'records') return;
  state.view.search = event.target.value;
  const search = event.target.value.toLowerCase();
  const visible = state.view.records.filter(record => Object.values(record).some(value => String(value).toLowerCase().includes(search)));
  document.getElementById('records-table').innerHTML = recordsTable(visible);
  document.getElementById('record-count').textContent = `${visible.length} record${visible.length === 1 ? '' : 's'}`;
});

function formRecord(form, fields) {
  const data = new FormData(form); const record = {};
  for (const [key, field] of Object.entries(fields)) {
    if (field.barangay_limited && isOfficer()) record[key] = state.user.barangay_id;
    else if (field.type === 'checkbox') record[key] = data.has(key);
    else if (field.type === 'number') record[key] = data.get(key) === '' ? null : Number(data.get(key));
    else record[key] = String(data.get(key) ?? '').trim();
  }
  return record;
}
function showFormMessage(form, text, type = 'error') {
  const element = form.querySelector('.form-message');
  if (element) element.innerHTML = `<div class="notice ${type} inline-error" role="${type === 'error' ? 'alert' : 'status'}">${e(text)}</div>`;
}
function readFileBase64(file) {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Unable to read this file.')); reader.readAsDataURL(file); });
}
document.addEventListener('submit', async event => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  const submitter = event.submitter;
  const buttons = [...form.querySelectorAll('button[type=submit],button:not([type])')];
  buttons.forEach(button => { button.disabled = true; });
  const message = form.querySelector('.form-message'); if (message) message.innerHTML = '';
  const data = new FormData(form);
  const values = Object.fromEntries(data.entries());
  let managesAuth = false;
  try {
    const kind = form.dataset.form;
    if (['login', 'register'].includes(kind) && state.authBusy) throw new Error('An account request is still running. Please wait.');
    if (kind === 'login') {
      if (!state.auth) throw new Error('Firebase sign-in has not been configured.');
      managesAuth = true;
      state.authBusy = true;
      const credential = await signInWithEmailAndPassword(state.auth, values.email.trim(), values.password);
      state.firebaseUser = credential.user;
      await loadIdentity(); state.authReady = true; state.authError = ''; location.hash = state.needsProfile ? '#/register' : '#/dashboard'; return;
    }
    if (kind === 'register') {
      if (!state.auth || !state.authReady) throw new Error('Account registration is not ready. Please wait and try again.');
      const full_name = values.full_name.trim();
      if (full_name.length < 2 || full_name.length > 100) throw new Error('Enter a full name between 2 and 100 characters.');
      state.registrationDraft = { full_name, email: values.email.trim(), barangay_id: values.barangay_id || '', contact_number: String(values.contact_number || '').trim() };
      if (!state.firebaseUser) {
        if (String(values.password || '').length < 8) throw new Error('Choose a password with at least 8 characters.');
        if (values.password !== values.confirm_password) throw new Error('The passwords do not match.');
      }
      managesAuth = true;
      state.authBusy = true;
      state.authError = '';
      if (!state.firebaseUser) {
        const credential = await createUserWithEmailAndPassword(state.auth, values.email.trim(), values.password);
        state.firebaseUser = credential.user;
        state.needsProfile = true;
      }
      await updateProfile(state.firebaseUser, { displayName: full_name });
      await api('/api/register', { method: 'POST', body: { full_name, barangay_id: values.barangay_id || null, contact_number: String(values.contact_number || '').trim() } });
      await loadIdentity();
      state.authReady = true;
      state.authError = '';
      state.registrationDraft = {};
      toast('Your user account is ready.');
      location.hash = '#/dashboard';
      return;
    }
    if (kind === 'recovery') {
      await sendPasswordResetEmail(state.auth, values.email.trim());
      showFormMessage(form, 'If this email belongs to an authorized account, check its inbox for password reset instructions.', 'success'); return;
    }
    if (kind === 'record') {
      const record = formRecord(form, state.view.module.fields || {});
      await api(`/api/records/${id(form.dataset.module)}${form.dataset.id ? `/${id(form.dataset.id)}` : ''}`, { method: form.dataset.id ? 'PATCH' : 'POST', body: { record } });
      state.view.editor = null; toast('Record saved.'); await loadIdentity(); await refreshPublic(); await render(); return;
    }
    if (kind === 'assessment') {
      const status = submitter?.value || 'Draft'; const answers = {};
      const questions = arr(state.view.data.questions).filter(question => question.is_active !== false && question.is_active !== 0);
      for (const question of questions) {
        const value = data.get(`answer_${uid(question)}`);
        if (value !== null) answers[uid(question)] = Number(value);
      }
      if (status === 'Submitted' && Object.keys(answers).length !== questions.length) throw new Error('Answer every active indicator before submitting for validation. You can save an incomplete draft.');
      const payload = { barangay_id: isOfficer() ? state.user.barangay_id : values.barangay_id, assessment_period_id: values.assessment_period_id, answers, remarks: values.remarks || '', status };
      const result = await api(`/api/assessments${form.dataset.id ? `/${id(form.dataset.id)}` : ''}`, { method: form.dataset.id ? 'PATCH' : 'POST', body: payload });
      toast(status === 'Submitted' ? 'Assessment submitted for validation.' : 'Assessment draft saved.');
      const newId = form.dataset.id || result.submission?.id || result.assessment?.id || result.id;
      if (newId && route()[1] !== String(newId)) location.hash = `#/assessments/${id(newId)}`; else await render(); return;
    }
    if (kind === 'review') {
      await api(`/api/assessments/${id(form.dataset.id)}/review`, { method: 'POST', body: { status: submitter?.value || 'Rejected', remarks: values.remarks } });
      toast(submitter?.value === 'Validated' ? 'Assessment validated.' : 'Assessment returned for correction.'); await render(); return;
    }
    if (kind === 'document') {
      const file = data.get('file');
      if (!(file instanceof File) || !file.size) throw new Error('Select a document to upload.');
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a file smaller than 2 MB.');
      const contentTypes = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
      const extension = file.name.split('.').pop().toLowerCase();
      if (!contentTypes[extension]) throw new Error('Only PDF, JPG, and PNG files are supported.');
      await api('/api/documents', { method: 'POST', body: { name: values.name.trim(), description: values.description.trim(), visibility: values.visibility, barangay_id: isOfficer() ? state.user.barangay_id : values.barangay_id || null, filename: file.name, contentType: contentTypes[extension], data: await readFileBase64(file) } });
      toast('Document uploaded.'); await render(); return;
    }
    if (kind === 'user') {
      const payload = { ...(!form.dataset.id ? { email: values.email.trim() } : {}), full_name: values.full_name.trim(), role: values.role, barangay_id: values.barangay_id || null, ...(values.status ? { status: values.status } : {}) };
      if (payload.role === 'barangay_officer' && !payload.barangay_id) throw new Error('A barangay officer must have a barangay assignment.');
      const result = await api(`/api/users${form.dataset.id ? `/${id(form.dataset.id)}` : ''}`, { method: form.dataset.id ? 'PATCH' : 'POST', body: payload });
      state.view.setupLink = result.setupLink || result.setup_link || ''; state.view.userEditor = null; toast('Authorized account saved.'); await render(); return;
    }
    if (kind === 'profile') { await api('/api/me', { method: 'PATCH', body: { full_name: values.full_name.trim(), contact_number: values.contact_number.trim() } }); await loadIdentity(); toast('Profile updated.'); await render(); return; }
    if (kind === 'settings') { await api('/api/settings', { method: 'PATCH', body: { settings: values } }); toast('Settings saved.'); await refreshPublic(); await render(); }
  } catch (error) {
    if (managesAuth) state.authError = friendlyError(error);
    if (form.dataset.form === 'register' && state.firebaseUser && state.needsProfile) { state.authError = friendlyError(error); state.authReady = true; await render(); }
    else showFormMessage(form, friendlyError(error));
  }
  finally { if (managesAuth) state.authBusy = false; buttons.forEach(button => { if (button.isConnected) button.disabled = false; }); }
});

window.addEventListener('hashchange', () => { render(); window.scrollTo({ top: 0, behavior: 'instant' }); });

async function boot() {
  try {
    state.config = await api('/api/config');
    await refreshPublic();
    if (state.config.firebase?.apiKey && state.config.firebase?.projectId) {
      state.auth = getAuth(initializeApp(state.config.firebase));
      onAuthStateChanged(state.auth, async user => {
        state.firebaseUser = user;
        if (state.authBusy) { state.authReady = true; return; }
        state.user = null;
        state.modules = [];
        state.references = {};
        state.authReady = false;
        state.needsProfile = false;
        state.authError = '';
        try { await loadIdentity(); }
        catch (error) { state.user = null; state.modules = []; state.authError = friendlyError(error); }
        state.authReady = true;
        if (state.needsProfile && (privateRoutes.has(route()[0]) || route()[0] === 'login')) location.hash = '#/register';
        await render();
      });
    } else state.authReady = true;
    await render();
  } catch (error) {
    state.authReady = true;
    root.innerHTML = `${header('home')}<main class="container" id="main-content">${pageTitle('Santa Maria DRRM', 'The application could not load its configuration.')}${notice(friendlyError(error), 'error')}<button class="btn outline" data-action="refresh">Try again</button></main>${footer()}`;
  }
}
boot();
