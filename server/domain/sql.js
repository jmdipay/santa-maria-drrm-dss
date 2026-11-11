// Parse INSERT ... VALUES literals from a MySQL dump without executing SQL.
// This intentionally rejects expressions other than NULL, NOW(), CURRENT_TIMESTAMP,
// and CURDATE(); arbitrary SQL must never be evaluated during migration.
function statements(sql) {
  const output = [];
  let value = '', quote = false, comment = '';
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], next = sql[i + 1];
    if (comment === 'line') { if (c === '\n') { comment = ''; value += '\n'; } continue; }
    if (comment === 'block') { if (c === '*' && next === '/') { comment = ''; i++; } continue; }
    if (quote) {
      value += c;
      if (c === '\\') { value += next ?? ''; i++; }
      else if (c === "'" && next === "'") { value += next; i++; }
      else if (c === "'") quote = false;
      continue;
    }
    if ((c === '-' && next === '-' && /\s/.test(sql[i + 2] ?? ' ')) || c === '#') { comment = 'line'; if (c === '-') i++; continue; }
    if (c === '/' && next === '*') { comment = 'block'; i++; continue; }
    if (c === "'") quote = true;
    if (c === ';') { output.push(value.trim()); value = ''; } else value += c;
  }
  if (quote || comment === 'block') throw new Error('Unterminated SQL string or comment.');
  if (value.trim()) output.push(value.trim());
  return output;
}

function literal(raw, now) {
  const text = raw.trim();
  if (/^NULL$/i.test(text)) return null;
  if (/^(NOW\(\)|CURRENT_TIMESTAMP(?:\(\))?)$/i.test(text)) return now.toISOString();
  if (/^CURDATE\(\)$/i.test(text)) return now.toISOString().slice(0, 10);
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    const number = Number(text);
    if (Number.isSafeInteger(number) || (!Number.isInteger(number) && Number.isFinite(number))) return number;
    return text;
  }
  if (text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'").replace(/\\([0bnrtZ'"\\])/g, (_, c) => ({0: '\0', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a'}[c] ?? c));
  }
  throw new Error(`Unsupported SQL value expression: ${text.slice(0, 50)}`);
}

export function parseSqlInserts(sql, { tables, now = new Date() } = {}) {
  const allow = tables ? new Set(tables) : null;
  const collections = {};
  for (const statement of statements(sql)) {
    const match = statement.match(/^INSERT\s+INTO\s+`?(\w+)`?\s*\(([^)]+)\)\s*VALUES\s*([\s\S]+)$/i);
    if (!match || (allow && !allow.has(match[1]))) continue;
    const table = match[1], columns = match[2].split(',').map(x => x.trim().replace(/`/g, ''));
    const values = match[3];
    const rows = collections[table] ??= [];
    let depth = 0, quote = false, part = '', fields = [];
    const finish = () => { fields.push(literal(part, now)); part = ''; };
    for (let i = 0; i < values.length; i++) {
      const c = values[i], next = values[i + 1];
      if (quote) {
        part += c;
        if (c === '\\') { part += next ?? ''; i++; }
        else if (c === "'" && next === "'") { part += next; i++; }
        else if (c === "'") quote = false;
        continue;
      }
      if (c === "'") { quote = true; part += c; continue; }
      if (c === '(') { depth++; if (depth > 1) part += c; continue; }
      if (c === ')') {
        depth--;
        if (depth === 0) {
          finish();
          if (fields.length !== columns.length) throw new Error(`Column/value mismatch in ${table}.`);
          const record = Object.fromEntries(columns.map((name, n) => [name, fields[n]]));
          record.id = String(record.id ?? rows.length + 1);
          for (const [key, value] of Object.entries(record)) if (key.endsWith('_id') && value !== null) record[key] = String(value);
          rows.push(record); fields = [];
        } else if (depth > 0) part += c;
        else throw new Error(`Unbalanced VALUES in ${table}.`);
        continue;
      }
      if (depth === 1 && c === ',') { finish(); continue; }
      if (depth > 0) part += c;
      else if (c !== ',' && !/\s/.test(c)) throw new Error(`Unexpected VALUES token in ${table}.`);
    }
    if (depth !== 0 || quote) throw new Error(`Unterminated VALUES in ${table}.`);
  }
  return collections;
}
