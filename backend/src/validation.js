const { HttpError } = require('./errors');

// Validation volontairement simple et sans dépendance (on pourrait utiliser zod/joi).
// `schema` : { champ: { type, required, min, max, maxLength, pattern, enum } }
// `partial` : true pour un PATCH/PUT partiel (aucun champ obligatoire).
function validate(body, schema, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Le corps de la requête doit être un objet JSON');
  }
  const errors = [];
  const data = {};

  for (const [field, rules] of Object.entries(schema)) {
    let value = body[field];
    const missing = value === undefined || value === null || value === '';

    if (missing) {
      if (rules.required && !partial) errors.push(`${field} est obligatoire`);
      else if (value !== undefined && !rules.required) data[field] = null;
      continue;
    }

    if (rules.type === 'string') {
      if (typeof value !== 'string') { errors.push(`${field} doit être une chaîne`); continue; }
      value = value.trim();
      if (rules.maxLength && value.length > rules.maxLength) errors.push(`${field} : ${rules.maxLength} caractères max`);
      if (rules.pattern && !rules.pattern.test(value)) errors.push(`${field} a un format invalide`);
      if (rules.enum && !rules.enum.includes(value)) errors.push(`${field} doit valoir : ${rules.enum.join(', ')}`);
    }

    if (rules.type === 'number' || rules.type === 'integer') {
      value = Number(value);
      if (Number.isNaN(value)) { errors.push(`${field} doit être un nombre`); continue; }
      if (rules.type === 'integer' && !Number.isInteger(value)) errors.push(`${field} doit être un entier`);
      if (rules.min !== undefined && value < rules.min) errors.push(`${field} doit être >= ${rules.min}`);
      if (rules.max !== undefined && value > rules.max) errors.push(`${field} doit être <= ${rules.max}`);
    }

    data[field] = value;
  }

  if (errors.length) throw new HttpError(400, 'Données invalides', errors);
  return data;
}

// Construit dynamiquement "col1 = $1, col2 = $2" pour un UPDATE partiel.
function buildUpdate(data, startIndex = 1) {
  const keys = Object.keys(data);
  const set = keys.map((k, i) => `${k} = $${i + startIndex}`).join(', ');
  return { set, values: keys.map((k) => data[k]), next: keys.length + startIndex };
}

module.exports = { validate, buildUpdate };
