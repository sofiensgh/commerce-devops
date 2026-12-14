const express = require('express');
const db = require('../db');
const { asyncHandler, parseId, HttpError } = require('../errors');
const { validate, buildUpdate } = require('../validation');

const router = express.Router();

const schema = {
  name: { type: 'string', required: true, maxLength: 150 },
  sku: { type: 'string', required: true, maxLength: 50, pattern: /^[A-Za-z0-9_-]+$/ },
  description: { type: 'string', maxLength: 2000 },
  price: { type: 'number', required: true, min: 0, max: 99999999 },
  stock: { type: 'integer', required: true, min: 0 },
  category_id: { type: 'integer', min: 1 },
};

const SELECT = `
  SELECT p.*, p.price::float AS price, c.name AS category_name
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id`;

// GET /api/products?search=clavier&category_id=1
router.get('/', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length})`);
  }
  if (req.query.category_id) {
    params.push(parseId(req.query.category_id));
    where.push(`p.category_id = $${params.length}`);
  }
  const sql = `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY p.name`;
  const { rows } = await db.query(sql, params);
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rows } = await db.query(`${SELECT} WHERE p.id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, 'Produit introuvable');
  res.json(rows[0]);
}));

router.post('/', asyncHandler(async (req, res) => {
  const d = validate(req.body, schema);
  const { rows } = await db.query(
    `INSERT INTO products (name, sku, description, price, stock, category_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [d.name, d.sku, d.description ?? null, d.price, d.stock, d.category_id ?? null]
  );
  const created = await db.query(`${SELECT} WHERE p.id = $1`, [rows[0].id]);
  res.status(201).json(created.rows[0]);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const data = validate(req.body, schema, { partial: true });
  if (!Object.keys(data).length) throw new HttpError(400, 'Aucun champ à mettre à jour');
  const { set, values, next } = buildUpdate(data);
  const { rowCount } = await db.query(
    `UPDATE products SET ${set}, updated_at = NOW() WHERE id = $${next}`,
    [...values, id]
  );
  if (!rowCount) throw new HttpError(404, 'Produit introuvable');
  const updated = await db.query(`${SELECT} WHERE p.id = $1`, [id]);
  res.json(updated.rows[0]);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rowCount } = await db.query('DELETE FROM products WHERE id = $1', [id]);
  if (!rowCount) throw new HttpError(404, 'Produit introuvable');
  res.status(204).end();
}));

module.exports = router;
