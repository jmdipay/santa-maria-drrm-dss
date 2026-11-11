import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { getServices, getRuntimeStatus } from './firebase.js';
import { modules } from './domain/modules.js';
import { seedCollections } from './domain/seed.js';
import { computePreparednessScore, computeRiskScore } from './domain/scoring.js';
import { ROLES, ADMINS, httpError, assertRole, assertScope, scopeRecords, validateRecord, csvText } from './security.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const referenceCollections = ['barangays', 'assessment_periods', 'hazard_types', 'assessment_categories', 'equipment_categories', 'trainings'];
const snapshotData = snapshot => ({ ...snapshot.data(), id: snapshot.id });
const iso = () => new Date().toISOString();
const pairId = (prefix,barangay,period) => `${prefix}-${createHash('sha256').update(JSON.stringify([String(barangay),String(period)])).digest('hex')}`;
const active = record => !record.deleted_at;
const safeUser = (uid, row) => ({ uid, email: row.email || '', full_name: row.full_name || '', role: row.role,
  barangay_id: row.barangay_id || null, status: row.status || 'Active', contact_number: row.contact_number || '' });
function safeId(value) {
  if (typeof value !== 'string' || !/^[\w-]{1,128}$/.test(value)) throw httpError(400, 'Invalid record ID.');
  return value;
}
async function list(db, collection) {
  const snapshot = await db.collection(collection).limit(5001).get();
  if (snapshot.docs.length > 5000) throw httpError(413, 'Too many records. Archive older records before requesting this view.');
  return snapshot.docs.map(snapshotData).filter(active);
}
async function read(db, collection, id) {
  const snapshot = await db.collection(collection).doc(safeId(id)).get();
  if (!snapshot.exists || snapshot.data().deleted_at) throw httpError(404, 'Record not found.');
  return snapshotData(snapshot);
}
function auditRef(db) { return db.collection('audit_logs').doc(); }
function auditEntry(user, action, collection, id) {
  return { user_id: user.uid, user_name: user.full_name, action, collection, record_id: id, created_at: iso() };
}
async function save(db, user, collection, id, record, action = 'update') {
  const batch = db.batch();
  batch.set(db.collection(collection).doc(id), record, { merge: true });
  batch.set(auditRef(db), auditEntry(user, action, collection, id));
  await batch.commit();
}
async function validateReferences(db, record, schema) {
  for (const [key, field] of Object.entries(schema.fields)) {
    if (field.references && record[key]) await read(db, field.references.collection, String(record[key]));
  }
}
function publicProjection(collection, rows) {
  const fields = {
    barangays: ['id','name','code','latitude','longitude','status'],
    evacuation_centers: ['id','barangay_id','name','address','latitude','longitude','maximum_capacity','usable_capacity','facilities','status'],
    announcements: ['id','title','category','body','is_urgent','publish_date','expiration_date'],
    emergency_contacts: ['id','office_name','category','telephone_number','mobile_number','address','status']
  }[collection];
  return rows.map(row => Object.fromEntries(fields.filter(key => row[key] !== undefined).map(key => [key, row[key]])));
}
async function analytics(db, user) {
  const names = ['barangays','assessment_periods','assessment_submissions','barangay_hazards','barangay_population','incidents','equipment_inventory','evacuation_centers'];
  const values = await Promise.all(names.map(name => list(db, name)));
  const data = Object.fromEntries(names.map((key, i) => [key, values[i]]));
  const periods = data.assessment_periods.sort((a,b) => String(b.start_date).localeCompare(String(a.start_date)));
  const period = periods.find(item => [1,'1',true].includes(item.is_active)) || periods[0];
  const barangays = data.barangays.filter(row => row.status === 'Active' && (user.role !== 'barangay_officer' || String(row.id) === String(user.barangay_id)));
  const rows = barangays.map(barangay => {
    const own = collection => data[collection].filter(row => String(row.barangay_id) === String(barangay.id));
    const submissions = own('assessment_submissions').filter(row => row.status === 'Validated' && String(row.assessment_period_id) === String(period?.id))
      .sort((a,b) => String(b.reviewed_at || b.updated_at).localeCompare(String(a.reviewed_at || a.updated_at)));
    const assessment = submissions[0];
    const population = own('barangay_population').filter(row => String(row.assessment_period_id) === String(period?.id))
      .sort((a,b) => String(b.updated_at || b.id).localeCompare(String(a.updated_at || a.id)))[0];
    const result = computeRiskScore({ hazards: own('barangay_hazards'), population, incidents: own('incidents'),
      equipment: own('equipment_inventory'), evacuationCenters: own('evacuation_centers'), preparednessScore: assessment?.score?.score ?? null });
    return { id: barangay.id, barangay_id: barangay.id, barangay: barangay.name, barangay_name: barangay.name,
      assessment_period_id: period?.id || null, period: period?.name || 'No assessment period',
      ...result, risk_score: result.riskScore, risk_level: result.riskLevel, priority_level: result.priority,
      preparedness_score: assessment?.score?.score ?? null, classification: assessment?.score?.classification || 'Not assessed',
      percentage_score: assessment?.score?.score ?? null, provisional: !result.complete };
  }).sort((a,b) => b.risk_score - a.risk_score);
  return { rows, period: period || null, recommendations: rows.flatMap(row => row.recommendations.map(item => ({ ...item, barangay_id: row.id, barangay: row.barangay }))) };
}

export function createApp({ servicesProvider = getServices, statusProvider = getRuntimeStatus } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'https://*.tile.openstreetmap.org'],
    connectSrc: ["'self'", 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://*.googleapis.com'],
    frameSrc: ['https://www.openstreetmap.org', 'https://*.firebaseapp.com'], objectSrc: ["'none'"],
    upgradeInsecureRequests: process.env.VERCEL ? [] : null
  } }, crossOriginEmbedderPolicy: false }));
  app.use(express.json({ limit: '3mb' }));
  app.use('/api', (_req,res,next) => { res.set('Cache-Control','no-store'); next(); });
  app.get('/api/health', (_req,res) => res.json({ ok: true, service: 'Santa Maria DRRM DSS', configured: statusProvider().configured }));
  app.get('/api/config', (_req,res) => res.json(statusProvider()));
  app.get('/api/public', async (_req,res) => {
    if (!statusProvider().configured) return res.json({ configured: false, source: 'Reference directory only; Firebase setup required',
      barangays: publicProjection('barangays', seedCollections.barangays || []), evacuation_centers: [], announcements: [], emergency_contacts: [] });
    const { db } = await servicesProvider();
    const names = ['barangays','evacuation_centers','announcements','emergency_contacts'];
    const values = await Promise.all(names.map(name => list(db,name)));
    const today = new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});
    const data = Object.fromEntries(names.map((name,i) => [name,values[i]]));
    data.barangays = data.barangays.filter(row => row.status === 'Active');
    data.evacuation_centers = data.evacuation_centers.filter(row => ['Available','Limited'].includes(row.status));
    data.announcements = data.announcements.filter(row => row.visibility === 'Public' && row.status === 'Published' && (!row.publish_date || row.publish_date <= today) && (!row.expiration_date || row.expiration_date >= today));
    data.emergency_contacts = data.emergency_contacts.filter(row => row.status === 'Active');
    res.json({ configured: true, ...Object.fromEntries(names.map(name => [name,publicProjection(name,data[name])])) });
  });

  async function authenticatedIdentity(req) {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw httpError(401, 'Sign in to continue.');
    const services = await servicesProvider();
    let decoded;
    try { decoded = await services.auth.verifyIdToken(token, true); } catch { throw httpError(401,'Your session has expired. Sign in again.'); }
    return { services, decoded };
  }
  app.post('/api/register', async (req,res) => {
    const { services: { db }, decoded } = await authenticatedIdentity(req);
    const input = validateRecord(req.body, { fields: { full_name: { required: true }, barangay_id: {}, contact_number: {} } });
    if (typeof req.body.full_name !== 'string' || input.full_name.length < 2 || input.full_name.length > 100) {
      throw httpError(400, 'Enter your full name using 2 to 100 characters.');
    }
    for (const field of ['barangay_id', 'contact_number']) {
      if (req.body[field] !== undefined && req.body[field] !== null && typeof req.body[field] !== 'string') throw httpError(400, `Invalid field: ${field}`);
    }
    if (input.contact_number?.length > 30) throw httpError(400, 'Use at most 30 characters for your contact number.');
    if (typeof decoded.email !== 'string' || decoded.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decoded.email)) {
      throw httpError(400, 'Register with an email address and password.');
    }
    if (input.barangay_id) {
      const barangay = await read(db, 'barangays', input.barangay_id);
      if (barangay.status !== 'Active') throw httpError(400, 'Select an active barangay.');
    }
    let result, created = false;
    await db.runTransaction(async transaction => {
      const ref = db.collection('users').doc(decoded.uid);
      const snapshot = await transaction.get(ref);
      if (snapshot.exists) {
        const existing = snapshot.data();
        if (existing.deleted_at || existing.status !== 'Active' || !ROLES.includes(existing.role)) throw httpError(403, 'Your account is inactive or has no valid role.');
        if (existing.role === 'barangay_officer' && !existing.barangay_id) throw httpError(403, 'An administrator must assign your barangay.');
        result = safeUser(decoded.uid, { ...existing, email: decoded.email });
        created = false;
        return;
      }
      const timestamp = iso();
      const profile = { uid: decoded.uid, email: decoded.email, full_name: input.full_name, role: 'user',
        barangay_id: input.barangay_id || null, contact_number: input.contact_number || '', status: 'Active',
        created_at: timestamp, updated_at: timestamp };
      result = safeUser(decoded.uid, profile);
      transaction.create(ref, profile);
      transaction.set(auditRef(db), auditEntry(result, 'register', 'users', decoded.uid));
      created = true;
    });
    res.status(created ? 201 : 200).json({ user: result });
  });

  app.use('/api', async (req,_res,next) => {
    try {
      const { services, decoded } = await authenticatedIdentity(req);
      const snapshot = await services.db.collection('users').doc(decoded.uid).get();
      if (!snapshot.exists) throw httpError(403, 'Complete your account registration to continue.', 'REGISTRATION_REQUIRED');
      const profile = snapshot.data();
      if (profile.status !== 'Active' || !ROLES.includes(profile.role)) throw httpError(403, 'Your account is inactive or has no valid role.');
      if (profile.role === 'barangay_officer' && !profile.barangay_id) throw httpError(403, 'An administrator must assign your barangay.');
      req.services = services;
      req.user = safeUser(decoded.uid, { ...profile, email: decoded.email || profile.email });
      next();
    } catch (error) { next(error); }
  });
  app.get('/api/me', (req,res) => res.json({ user: req.user }));
  app.patch('/api/me', async (req,res) => {
    const record = validateRecord(req.body, { fields: { full_name: { required:true }, contact_number:{} } }, {partial:true});
    await save(req.services.db,req.user,'users',req.user.uid,{...record,updated_at:iso()});
    res.json({ user: {...req.user,...record} });
  });
  app.use('/api', (req,_res,next) => {
    if (req.user.role === 'user') return next(httpError(403, 'This area is for authorized staff.', 'STAFF_ACCESS_REQUIRED'));
    next();
  });
  app.get('/api/modules', (req,res) => res.json({ modules: Object.entries(modules)
    .filter(([,schema]) => schema.roles.includes(req.user.role)).map(([key,schema]) => ({...schema,key})) }));
  app.get('/api/references', async (req,res) => {
    const entries = await Promise.all(referenceCollections.map(async collection => {
      const rows = await list(req.services.db,collection);
      return [collection, rows.filter(row => collection !== 'barangays' || req.user.role !== 'barangay_officer' || String(row.id) === String(req.user.barangay_id))
        .filter(row => collection !== 'trainings' || req.user.role !== 'barangay_officer' || String(row.barangay_id) === String(req.user.barangay_id))
        .map(row => ({ id:row.id, name:row.name || row.activity_title || row.id, activity_title:row.activity_title || '' }))];
    }));
    res.json(Object.fromEntries(entries));
  });
  const moduleSchema = (req,write=false) => {
    const schema = Object.hasOwn(modules,req.params.module) ? modules[req.params.module] : null;
    if (!schema || schema.collection === 'documents') throw httpError(404,'Module not found.');
    assertRole(req.user,schema.roles);
    if (write && schema.readOnly) throw httpError(403,'This module is read-only.');
    return schema;
  };
  app.get('/api/records/:module', async (req,res) => {
    const schema = moduleSchema(req);
    res.json({ records: scopeRecords(req.user, await list(req.services.db,schema.collection)) });
  });
  app.post('/api/records/:module', async (req,res) => {
    const schema = moduleSchema(req,true);
    const record = validateRecord(req.body.record,schema);
    if (req.user.role === 'barangay_officer') record.barangay_id = req.user.barangay_id;
    if (req.user.role === 'barangay_officer' && Object.hasOwn(schema.fields,'validation_status')) record.validation_status = 'Pending';
    await validateReferences(req.services.db,record,schema);
    const uniquePopulation = req.params.module === 'population';
    if (uniquePopulation && (await list(req.services.db,schema.collection)).some(row=>String(row.barangay_id) === String(record.barangay_id) && String(row.assessment_period_id) === String(record.assessment_period_id))) {
      throw httpError(409,'A population record already exists for this barangay and period. Edit the existing record.');
    }
    const id = uniquePopulation ? pairId('population',record.barangay_id,record.assessment_period_id) : randomUUID();
    const result = {...record,created_at:iso(),updated_at:iso(),created_by:req.user.uid};
    if (uniquePopulation) {
      const {db} = req.services;
      await db.runTransaction(async transaction=>{
        const ref=db.collection(schema.collection).doc(id), snapshot=await transaction.get(ref);
        if (snapshot.exists) throw httpError(409,'A population record already exists for this barangay and period.');
        transaction.set(ref,result);
        transaction.set(auditRef(db),auditEntry(req.user,'create',schema.collection,id));
      });
    } else await save(req.services.db,req.user,schema.collection,id,result,'create');
    res.status(201).json({record:{...result,id}});
  });
  app.patch('/api/records/:module/:id', async (req,res) => {
    const schema = moduleSchema(req,true), id = safeId(req.params.id);
    const record = validateRecord(req.body.record,schema,{partial:true});
    if (req.user.role === 'barangay_officer') {
      record.barangay_id = req.user.barangay_id;
      if (Object.hasOwn(schema.fields,'validation_status')) record.validation_status = 'Pending';
    }
    await validateReferences(req.services.db,record,schema);
    const result = {...record,updated_at:iso(),updated_by:req.user.uid};
    let updated;
    const {db} = req.services;
    await db.runTransaction(async transaction => {
      const ref = db.collection(schema.collection).doc(id), snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data().deleted_at) throw httpError(404,'Record not found.');
      const existing = snapshot.data(); assertScope(req.user,existing);
      if (req.params.module === 'population' && ['barangay_id','assessment_period_id'].some(key=>Object.hasOwn(record,key) && String(record[key]) !== String(existing[key]))) throw httpError(400,'Population records cannot be moved to a different barangay or assessment period.');
      updated = {...existing,...result,id};
      transaction.set(ref,result,{merge:true});
      transaction.set(auditRef(db),auditEntry(req.user,'update',schema.collection,id));
    });
    res.json({record:updated});
  });
  app.delete('/api/records/:module/:id', async (req,res) => {
    const schema = moduleSchema(req,true), id = safeId(req.params.id);
    assertRole(req.user,ADMINS);
    await read(req.services.db,schema.collection,id);
    await save(req.services.db,req.user,schema.collection,id,{deleted_at:iso()},'archive');
    res.json({ok:true});
  });

  app.get('/api/assessments', async (req,res) => {
    const {db} = req.services;
    const [submissions,questions,categories,periods,barangays] = await Promise.all(['assessment_submissions','assessment_questions','assessment_categories','assessment_periods','barangays'].map(name=>list(db,name)));
    res.json({submissions:scopeRecords(req.user,submissions), questions, categories, periods,
      barangays:barangays.filter(row => req.user.role !== 'barangay_officer' || String(row.id) === String(req.user.barangay_id))});
  });
  async function assessmentPayload(req) {
    const input = req.body, {db} = req.services;
    const barangay_id = req.user.role === 'barangay_officer' ? req.user.barangay_id : safeId(String(input.barangay_id || ''));
    const assessment_period_id = safeId(String(input.assessment_period_id || ''));
    const period = await read(db,'assessment_periods',assessment_period_id);
    if (![1,'1',true].includes(period.is_active)) throw httpError(400,'This assessment period is inactive.');
    await read(db,'barangays',barangay_id);
    if (!['Draft','Submitted'].includes(input.status)) throw httpError(400,'Choose Draft or Submitted.');
    const questions = (await list(db,'assessment_questions')).filter(question => ![0,'0',false].includes(question.is_active));
    if (!input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) throw httpError(400,'Answers are required.');
    const questionIds = new Set(questions.map(q=>q.id));
    if (Object.keys(input.answers).some(id=>!questionIds.has(id))) throw httpError(400,'Unknown assessment question.');
    let score;
    try { score = computePreparednessScore(input.answers,questions); } catch(error) { throw httpError(400,error.message); }
    if (input.status === 'Submitted' && !score.complete) throw httpError(400,'Complete every active question before submitting.');
    const answers = Object.fromEntries(Object.entries(input.answers).filter(([,value]) => value !== '' && value !== null && value !== undefined).map(([id,value])=>[id,Number(value)]));
    const evidence_ids = Array.isArray(input.evidence_ids) ? [...new Set(input.evidence_ids)].slice(0,20) : [];
    for (const id of evidence_ids) { const doc = await read(db,'documents',safeId(id)); assertScope({...req.user,role:'barangay_officer',barangay_id},doc); }
    return {barangay_id,assessment_period_id,status:input.status,answers,evidence_ids,score,
      question_snapshot:questions.map(q=>({id:q.id,indicator:q.indicator,weight:q.weight,max_score:q.max_score,is_active:q.is_active ?? 1})),
      remarks:String(input.remarks || '').slice(0,4000),updated_at:iso()};
  }
  app.post('/api/assessments', async (req,res) => {
    assertRole(req.user,[...ADMINS,'barangay_officer']);
    const record = {...await assessmentPayload(req),created_by:req.user.uid,created_at:iso()};
    const {db}=req.services;
    if ((await list(db,'assessment_submissions')).some(row=>String(row.barangay_id) === String(record.barangay_id) && String(row.assessment_period_id) === String(record.assessment_period_id))) {
      throw httpError(409,'An assessment already exists for this barangay and period. Open it to continue.');
    }
    const id = pairId('assessment',record.barangay_id,record.assessment_period_id);
    await db.runTransaction(async transaction=>{
      const ref=db.collection('assessment_submissions').doc(id), snapshot=await transaction.get(ref);
      if (snapshot.exists) throw httpError(409,'An assessment already exists for this barangay and period.');
      transaction.set(ref,record);
      transaction.set(auditRef(db),auditEntry(req.user,'create','assessment_submissions',id));
    });
    res.status(201).json({submission:{...record,id}});
  });
  app.patch('/api/assessments/:id', async (req,res) => {
    assertRole(req.user,[...ADMINS,'barangay_officer']);
    const id = safeId(req.params.id), record = await assessmentPayload(req), {db} = req.services;
    await db.runTransaction(async transaction => {
      const ref = db.collection('assessment_submissions').doc(id), snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw httpError(404,'Assessment not found.');
      const existing = snapshot.data(); assertScope(req.user,existing);
      if (!['Draft','Rejected'].includes(existing.status)) throw httpError(409,'Only drafts and rejected assessments may be edited.');
      if (String(existing.barangay_id) !== String(record.barangay_id) || String(existing.assessment_period_id) !== String(record.assessment_period_id)) throw httpError(400,'An assessment cannot be moved to another barangay or period.');
      transaction.set(ref,record,{merge:true});
      transaction.set(auditRef(db),auditEntry(req.user,'update','assessment_submissions',id));
    });
    res.json({submission:{...record,id}});
  });
  app.post('/api/assessments/:id/review', async (req,res) => {
    assertRole(req.user,[...ADMINS,'evaluator']);
    const {status,remarks} = req.body, id = safeId(req.params.id), {db} = req.services;
    if (!['Validated','Rejected'].includes(status)) throw httpError(400,'Choose Validated or Rejected.');
    if (status === 'Rejected' && !String(remarks || '').trim()) throw httpError(400,'Provide a reason for rejection.');
    await db.runTransaction(async transaction => {
      const ref = db.collection('assessment_submissions').doc(id), snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw httpError(404,'Assessment not found.');
      const existing = snapshot.data();
      if (existing.status !== 'Submitted') throw httpError(409,'Only submitted assessments may be reviewed.');
      if (existing.created_by === req.user.uid) throw httpError(403,'A different evaluator must review your submission.');
      const score = computePreparednessScore(existing.answers,existing.question_snapshot || []);
      if (status === 'Validated' && !score.complete) throw httpError(400,'This submission is incomplete. Reject it for correction.');
      transaction.set(ref,{status,score,review_remarks:String(remarks || '').slice(0,4000),reviewed_by:req.user.uid,reviewed_at:iso(),updated_at:iso()},{merge:true});
      transaction.set(auditRef(db),auditEntry(req.user,status,'assessment_submissions',id));
      if (existing.created_by) transaction.set(db.collection('notifications').doc(),{user_id:existing.created_by,title:`Assessment ${status.toLowerCase()}`,
        message:String(remarks || 'Your assessment has been reviewed.').slice(0,4000),link:'#/assessments',is_read:false,created_at:iso()});
    });
    res.json({ok:true});
  });
  app.get('/api/analytics', async (req,res) => res.json(await analytics(req.services.db,req.user)));
  app.get('/api/reports', async (req,res) => {
    let records, columns;
    const type = req.query.type || 'risk';
    if (['risk','preparedness'].includes(type)) {
      records = (await analytics(req.services.db,req.user)).rows;
      columns = type === 'risk' ? {barangay:'Barangay',period:'Period',risk_score:'Provisional risk score',risk_level:'Risk level',priority_level:'Priority',provisional:'Incomplete data',missingData:'Missing data'} : {barangay:'Barangay',period:'Period',preparedness_score:'Validated preparedness',classification:'Classification'};
    } else {
      const key = Object.hasOwn({incidents:1,equipment:1,evacuation_centers:1,trainings:1},type) ? type : null;
      const schema = key && Object.hasOwn(modules,key) ? modules[key] : null;
      if (!schema) throw httpError(400,'Unknown report.');
      assertRole(req.user,schema.roles);
      records = scopeRecords(req.user,await list(req.services.db,schema.collection)); columns = schema.columns;
    }
    res.set('Content-Disposition',`attachment; filename="santa-maria-${type}.csv"`).type('text/csv').send(csvText(records,columns));
  });
  app.get('/api/realtime', async (req,res) => {
    const doc = await req.services.db.collection('monitoring').doc('latest').get();
    const data = doc.exists ? doc.data() : {};
    res.json({ alerts:[],sourceStatus:{},cameraStatus:{},predictions:[],...data,
      live:false,sourceNote:'Last uploaded external monitoring snapshot. This is not a live feed or official forecast.' });
  });
  app.post('/api/realtime', async (req,res) => {
    assertRole(req.user,ADMINS);
    const input = req.body;
    if (!Array.isArray(input.alerts) || input.alerts.length > 500) throw httpError(400,'Supply at most 500 alerts.');
    // External jobs upload normalized text only; filesystem paths and camera URLs are never published.
    const alerts = input.alerts.map(row=>({ barangay_id:String(row.barangay_id || '').slice(0,128),barangay:String(row.barangay || '').slice(0,100),
      hazard:String(row.hazard || row.hazard_type || '').slice(0,100),severity:String(row.severity || row.alert_level || '').slice(0,60),
      message:String(row.message || '').slice(0,2000),observed_at:String(row.observed_at || '').slice(0,60) }));
    const observed_at = String(input.generated_at || iso());
    if (!Number.isFinite(Date.parse(observed_at))) throw httpError(400,'Invalid snapshot timestamp.');
    await save(req.services.db,req.user,'monitoring','latest',{alerts,generated_at:observed_at,uploaded_at:iso(),
      sourceStatus:{status:'External upload',generated_at:observed_at},cameraStatus:{status:'External processing required'},predictions:[]});
    res.json({ok:true});
  });

  app.get('/api/documents', async (req,res) => res.json({documents:scopeRecords(req.user,await list(req.services.db,'documents')).map(({storage_path,...row})=>row)}));
  app.post('/api/documents', async (req,res) => {
    const {db,bucket} = req.services;
    if (!bucket) throw httpError(503,'Firebase Storage is not configured.');
    const {name,description,visibility,contentType,data} = req.body;
    const allowed = {'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'};
    if (!allowed[contentType] || typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length%4) throw httpError(400,'Upload a PDF, PNG, or JPEG file.');
    const buffer = Buffer.from(data,'base64');
    if (!buffer.length || buffer.length > 2*1024*1024) throw httpError(400,'Maximum file size is 2 MB.');
    const valid = contentType === 'application/pdf' ? buffer.subarray(0,5).toString() === '%PDF-' : contentType === 'image/png' ? buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
    if (!valid) throw httpError(400,'The file does not match its declared format.');
    const barangay_id = req.user.role === 'barangay_officer' ? req.user.barangay_id : req.body.barangay_id || null;
    if (barangay_id) await read(db,'barangays',String(barangay_id));
    const id = randomUUID(), storage_path = `documents/${id}${allowed[contentType]}`;
    const file = bucket.file(storage_path);
    await file.save(buffer,{resumable:false,metadata:{contentType,cacheControl:'private, no-store'}});
    const document = {name:String(name || 'Document').slice(0,180),description:String(description || '').slice(0,4000),
      visibility:ADMINS.includes(req.user.role) && visibility === 'Public' ? 'Public':'Internal',barangay_id,
      content_type:contentType,size:buffer.length,storage_path,uploaded_by:req.user.uid,created_at:iso()};
    try { await save(db,req.user,'documents',id,document,'upload'); }
    catch(error) { await file.delete().catch(()=>{}); throw error; }
    const {storage_path:_,...response}=document;
    res.status(201).json({document:{...response,id}});
  });
  app.get('/api/documents/:id/download', async (req,res) => {
    const document = await read(req.services.db,'documents',req.params.id); assertScope(req.user,document);
    if (!req.services.bucket) throw httpError(503,'Firebase Storage is not configured.');
    const [url] = await req.services.bucket.file(document.storage_path).getSignedUrl({action:'read',expires:Date.now()+5*60*1000,
      responseDisposition:'attachment'});
    res.json({url});
  });
  app.get('/api/users', async (req,res) => { assertRole(req.user,['super_admin']); res.json({users:(await list(req.services.db,'users')).map(row=>safeUser(row.id,row))}); });
  app.post('/api/users', async (req,res) => {
    assertRole(req.user,['super_admin']);
    const input = validateRecord(req.body,{fields:{email:{required:true},full_name:{required:true},role:{required:true,options:ROLES},barangay_id:{}}});
    if (input.role === 'barangay_officer' && !input.barangay_id) throw httpError(400,'Select a barangay for the officer.');
    if (input.barangay_id) await read(req.services.db,'barangays',input.barangay_id);
    const {auth,db} = req.services;
    const user = await auth.createUser({email:input.email,displayName:input.full_name});
    const profile = {...input,status:'Active',created_at:iso()};
    try { await save(db,req.user,'users',user.uid,profile,'create'); }
    catch(error) { await auth.deleteUser(user.uid).catch(()=>{}); throw error; }
    const setupLink = await auth.generatePasswordResetLink(input.email);
    res.status(201).json({user:safeUser(user.uid,profile),setupLink});
  });
  app.patch('/api/users/:uid', async (req,res) => {
    assertRole(req.user,['super_admin']);
    const uid = safeId(req.params.uid);
    const input = validateRecord(req.body,{fields:{full_name:{},role:{options:ROLES},barangay_id:{},status:{options:['Active','Inactive']}}},{partial:true});
    const old = await read(req.services.db,'users',uid);
    if (uid === req.user.uid && (input.role && input.role !== 'super_admin' || input.status === 'Inactive')) throw httpError(400,'You cannot remove your own administrator access.');
    const merged = {...old,...input};
    if (merged.role === 'barangay_officer' && !merged.barangay_id) throw httpError(400,'Select a barangay for the officer.');
    if (merged.barangay_id) await read(req.services.db,'barangays',String(merged.barangay_id));
    await save(req.services.db,req.user,'users',uid,{...input,updated_at:iso()});
    if (input.status === 'Inactive') await req.services.auth.revokeRefreshTokens(uid);
    res.json({user:safeUser(uid,merged)});
  });
  app.get('/api/notifications', async (req,res) => res.json({notifications:(await list(req.services.db,'notifications')).filter(row=>row.user_id === req.user.uid)}));
  app.patch('/api/notifications/:id', async (req,res) => {
    const row = await read(req.services.db,'notifications',req.params.id);
    if (row.user_id !== req.user.uid) throw httpError(403,'This notification belongs to another user.');
    await save(req.services.db,req.user,'notifications',row.id,{is_read:true}); res.json({ok:true});
  });
  app.get('/api/audit', async (req,res) => { assertRole(req.user,ADMINS); res.json({logs:(await list(req.services.db,'audit_logs')).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))}); });
  app.get('/api/settings', async (req,res) => {
    assertRole(req.user,ADMINS); const row=await req.services.db.collection('system_settings').doc('site').get();
    res.json({settings:row.exists ? row.data():{site_name:'Santa Maria DRRM DSS',office_email:'',office_address:'Santa Maria, Bulacan'}});
  });
  app.patch('/api/settings', async (req,res) => {
    assertRole(req.user,['super_admin']);
    const settings = validateRecord(req.body.settings,{fields:{site_name:{required:true},office_email:{},office_address:{},contact_number:{},footer_text:{}}},{partial:true});
    await save(req.services.db,req.user,'system_settings','site',settings); res.json({settings});
  });
  app.get('/api/backup', async (req,res) => {
    assertRole(req.user,['super_admin']);
    const names = [...new Set([...Object.values(modules).map(schema=>schema.collection),'assessment_submissions','system_settings'])];
    const entries = await Promise.all(names.map(async name=>[name,await list(req.services.db,name)]));
    await save(req.services.db,req.user,'backups',randomUUID(),{created_by:req.user.uid,created_at:iso(),type:'JSON data export'},'export');
    res.set('Content-Disposition',`attachment; filename="santa-maria-backup-${iso().slice(0,10)}.json"`).json({
      format:'santa-maria-drrm-v2',exported_at:iso(),note:'Data export only. Firebase Auth accounts and Storage file contents require separate backups.',collections:Object.fromEntries(entries)});
  });
  app.use('/api', (_req,_res,next) => next(httpError(404,'API endpoint not found.')));
  app.use('/data', (_req,res) => res.status(404).send('Not found'));
  app.use(express.static(path.join(root,'public'),{index:false}));
  app.get('/{*path}', (_req,res) => res.sendFile(path.join(root,'public','index.html')));
  app.use((error,_req,res,_next) => {
    const status = error.status || (error.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error('API error:', error.code || error.name);
    res.status(status).json({error:status < 500 || error.expose || error.code === 'SETUP_REQUIRED' ? error.message : 'The request could not be completed. Check Firebase configuration and server logs.',code:error.code || 'REQUEST_FAILED'});
  });
  return app;
}
export default createApp();
