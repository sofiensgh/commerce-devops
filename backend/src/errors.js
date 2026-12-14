// Erreur métier avec code HTTP associé.
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Enveloppe un handler async pour transmettre les erreurs à Express.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function parseId(value) {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0 || String(id) !== String(value)) {
    throw new HttpError(400, 'Identifiant invalide');
  }
  return id;
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route introuvable : ${req.method} ${req.originalUrl}` });
}

// Traduit les erreurs PostgreSQL courantes en réponses HTTP lisibles.
function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalide' });
  }
  switch (err.code) {
    case '23505': // unique_violation
      return res.status(409).json({ error: 'Valeur déjà existante', details: err.detail });
    case '23503': // foreign_key_violation
      return res.status(409).json({ error: 'Ressource liée à d\'autres données', details: err.detail });
    case '23514': // check_violation
      return res.status(400).json({ error: 'Contrainte de validation non respectée', details: err.detail });
    case '22P02': // invalid_text_representation
      return res.status(400).json({ error: 'Format de donnée invalide' });
    default:
      console.error('[api] erreur non gérée :', err);
      return res.status(500).json({ error: 'Erreur interne du serveur' });
  }
}

module.exports = { HttpError, asyncHandler, parseId, notFoundHandler, errorHandler };
