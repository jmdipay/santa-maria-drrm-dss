export const ROLES = ['super_admin', 'mdrrmo_admin', 'evaluator', 'barangay_officer', 'user'];
export const ADMINS = ['super_admin', 'mdrrmo_admin'];
export function httpError(status, message, code) {
  return Object.assign(new Error(message), { status, code, expose: true });
}
export function assertRole(user, roles) {
  if (!roles.includes(user.role)) throw httpError(403, 'Your role does not allow this action.');
}
export function assertScope(user, record) {
  if (user.role === 'barangay_officer' && (!user.barangay_id || String(record.barangay_id) !== String(user.barangay_id))) {
    throw httpError(403, 'This record belongs to another barangay.');
  }
}
export function scopeRecords(user, records) {
  return user.role === 'barangay_officer' ? (user.barangay_id ? records.filter(row => String(row.barangay_id) === String(user.barangay_id)) : []) : records;
}
export function validateRecord(input, schema, { partial = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw httpError(400, 'A record object is required.');
  const output = {};
  for (const key of Object.keys(input)) if (!Object.hasOwn(schema.fields, key)) throw httpError(400, `Unknown field: ${key}`);
  for (const [key, field] of Object.entries(schema.fields)) {
    if (!Object.hasOwn(input, key) && partial) continue;
    const raw = input[key];
    if (raw === undefined || raw === null || raw === '') {
      if (field.required) throw httpError(400, `${field.label || key} is required.`);
      if (raw !== undefined) output[key] = null;
      continue;
    }
    if (field.type === 'number') {
      if (!['number','string'].includes(typeof raw) || typeof raw === 'string' && !raw.trim()) throw httpError(400, `Invalid number for ${field.label || key}.`);
      const value = Number(raw);
      const min = field.min ?? (/latitude|longitude/.test(key) ? undefined : 0);
      if (!Number.isFinite(value) || (min !== undefined && value < Number(min)) || (field.max !== undefined && value > Number(field.max))) {
        throw httpError(400, `Invalid number for ${field.label || key}.`);
      }
      if (key === 'latitude' && Math.abs(value) > 90 || key === 'longitude' && Math.abs(value) > 180) throw httpError(400, 'Invalid coordinates.');
      if (field.step !== 'any' && Number(field.step || 1) === 1 && !Number.isInteger(value)) throw httpError(400, `${field.label || key} must be a whole number.`);
      output[key] = value;
    } else {
      if (!['string', 'number', 'boolean'].includes(typeof raw)) throw httpError(400, `Invalid field: ${key}`);
      const value = String(raw).trim();
      if (field.required && !value) throw httpError(400, `${field.label || key} is required.`);
      if (value.length > (field.type === 'textarea' ? 12000 : 500)) throw httpError(400, `${field.label || key} is too long.`);
      if (field.options) {
        const options = Array.isArray(field.options) ? field.options.map(option => String(typeof option === 'object' ? option.value : option)) : Object.keys(field.options);
        if (!options.includes(value)) throw httpError(400, `Invalid option for ${field.label || key}.`);
      }
      if (field.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value)) throw httpError(400, 'Use a valid YYYY-MM-DD date.');
      output[key] = value;
    }
  }
  return output;
}
export function csvText(rows, columns) {
  const escape = value => {
    let text = String(value ?? '');
    if (/^[\s\uFEFF]*[=+@\-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const keys = Array.isArray(columns) ? columns : Object.keys(columns);
  return '\uFEFF' + [keys.map(key => escape(columns[key] || key)).join(','), ...rows.map(row => keys.map(key => escape(row[key])).join(','))].join('\r\n');
}
