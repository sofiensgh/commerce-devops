const express = require('express');
const db = require('../db');
const { asyncHandler, parseId, HttpError } = require('../errors');
const { validate, buildUpdate } = require('../validation');

const router = express.Router();

const schema = {
  first_name: { type: 'string', required: true, maxLength: 100 },
  last_name: { type: 'string', required: true, maxLength: 100 },
  email: { type: 'string', required: true, maxLength: 200, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  phone: { type: 'string', maxLength: 30 },
  address: { type: 'string', maxLength: 500 },
};

router.get('/', asyncHandler(async (req, res) => {
  const params = [];
  let where = '';
  if (req.query.search) {
    params.push(`%${req.query.search}%`);
    where = 'WHERE first_name ILIKE $1 OR last_name ILIKE $1 OR email ILIKE $1';
  }
  const { rows } = await db.query(
    `SELECT c.*,
            (SELECT COUNT(*)::int FROM orders o WHERE o.customer_id = c.id) AS order_count
       FROM customers c ${where}
      ORDER BY last_name, first_name`,
    params
  );
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rows } = await db.query('SELECT * FROM customers WHERE id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'Client introuvable');
  res.json(rows[0]);
}));

router.post('/', asyncHandler(async (req, res) => {
  const d = validate(req.body, schema);
  const { rows } = await db.query(
    `INSERT INTO customers (first_name, last_name, email, phone, address)
     VALUES ($1, $2, LOWER($3), $4, $5) RETURNING *`,
    [d.first_name, d.last_name, d.email, d.phone ?? null, d.address ?? null]
  );
  res.status(201).json(rows[0]);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const data = validate(req.body, schema, { partial: true });
  if (data.email) data.email = data.email.toLowerCase();
  if (!Object.keys(data).length) throw new HttpError(400, 'Aucun champ à mettre à jour');
  const { set, values, next } = buildUpdate(data);
  const { rows } = await db.query(
    `UPDATE customers SET ${set}, updated_at = NOW() WHERE id = $${next} RETURNING *`,
    [...values, id]
  );
  if (!rows[0]) throw new HttpError(404, 'Client introuvable');
  res.json(rows[0]);
}));

// La FK orders.customer_id est en ON DELETE RESTRICT : un client ayant des
// commandes ne peut pas être supprimé (l'API renvoie 409).
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { rowCount } = await db.query('DELETE FROM customers WHERE id = $1', [id]);
  if (!rowCount) throw new HttpError(404, 'Client introuvable');
  res.status(204).end();
}));

module.exports = router;
