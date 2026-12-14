const express = require('express');
const db = require('../db');
const { asyncHandler } = require('../errors');

const router = express.Router();

// GET /api/stats — indicateurs pour le tableau de bord du frontend.
router.get('/', asyncHandler(async (_req, res) => {
  const { rows } = await db.query(`
    SELECT
      (SELECT COUNT(*)::int FROM categories) AS categories,
      (SELECT COUNT(*)::int FROM products)   AS products,
      (SELECT COUNT(*)::int FROM customers)  AS customers,
      (SELECT COUNT(*)::int FROM orders)     AS orders,
      (SELECT COALESCE(SUM(total), 0)::float FROM orders WHERE status <> 'CANCELLED') AS revenue,
      (SELECT COUNT(*)::int FROM products WHERE stock < 5) AS low_stock
  `);
  res.json(rows[0]);
}));

module.exports = router;
