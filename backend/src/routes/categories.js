const express = require('express');
const db = require('../db');
const { asyncHandler, parseId, HttpError } = require('../errors');
const { validate, buildUpdate } = require('../validation');

const router = express.Router();

const schema = {
  name: { type: 'string', required: true, maxLength: 100 },
  description: { type: 'string', maxLength: 2000 },
};

// GET /api/categories — liste avec le nombre de produits par catégorie
router.get('/', asyncHandler(async (_req, res) => {
  const { rows } = await db.query(
    `SELECT c.*, COUNT(p.id)::int AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.name`
  );
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rows } = await db.query('SELECT * FROM categories WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Catégorie introuvable');
  res.json(rows[0]);
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = validate(req.body, schema);
  const { rows } = await db.query(
    'INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING *',
    [data.name, data.description ?? null]
  );
  res.status(201).json(rows[0]);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const data = validate(req.body, schema, { partial: true });
  if (!Object.keys(data).length) throw new HttpError(400, 'Aucun champ à mettre à jour');
  const { set, values, next } = buildUpdate(data);
  const { rows } = await db.query(
    `UPDATE categories SET ${set}, updated_at = NOW() WHERE id = $${next} RETURNING *`,
    [...values, id]
  );
  if (!rows[0]) throw new HttpError(404, 'Catégorie introuvable');
  res.json(rows[0]);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rowCount } = await db.query('DELETE FROM categories WHERE id = $1', [id]);
  if (!rowCount) throw new HttpError(404, 'Catégorie introuvable');
  res.status(204).end();
}));

module.exports = router;
