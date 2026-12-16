const express = require('express');
const db = require('../db');
const { asyncHandler, parseId, HttpError } = require('../errors');
const { validate } = require('../validation');
const { ordersCreatedTotal, orderRevenueTotal } = require('../metrics');

const router = express.Router();

const STATUSES = ['PENDING', 'PAID', 'SHIPPED', 'CANCELLED'];

const LIST_SQL = `
  SELECT o.id, o.customer_id, o.status, o.total::float AS total, o.created_at, o.updated_at,
         c.first_name || ' ' || c.last_name AS customer_name,
         (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items i WHERE i.order_id = o.id) AS item_count
    FROM orders o
    JOIN customers c ON c.id = o.customer_id`;

async function loadOrder(executor, id) {
  const { rows } = await executor.query(`${LIST_SQL} WHERE o.id = $1`, [id]);
  if (!rows[0]) return null;
  const items = await executor.query(
    `SELECT i.id, i.product_id, p.name AS product_name, p.sku, i.quantity,
            i.unit_price::float AS unit_price,
            (i.quantity * i.unit_price)::float AS line_total
       FROM order_items i
       JOIN products p ON p.id = i.product_id
      WHERE i.order_id = $1
      ORDER BY i.id`,
    [id]
  );
  return { ...rows[0], items: items.rows };
}

// Remet en stock les quantités d'une commande (annulation / suppression).
async function restock(client, orderId) {
  await client.query(
    `UPDATE products p SET stock = p.stock + i.quantity, updated_at = NOW()
       FROM order_items i
      WHERE i.order_id = $1 AND i.product_id = p.id`,
    [orderId]
  );
}

// Valide { customer_id, items: [{ product_id, quantity }] } et fusionne les doublons.
function validateOrderBody(body) {
  const { customer_id } = validate(body, { customer_id: { type: 'integer', required: true, min: 1 } });
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError(400, 'Données invalides', ['items doit contenir au moins une ligne']);
  }
  const merged = new Map();
  body.items.forEach((raw, idx) => {
    let item;
    try {
      item = validate(raw, {
        product_id: { type: 'integer', required: true, min: 1 },
        quantity: { type: 'integer', required: true, min: 1, max: 10000 },
      });
    } catch (err) {
      throw new HttpError(400, 'Données invalides', (err.details || []).map((d) => `items[${idx}].${d}`));
    }
    merged.set(item.product_id, (merged.get(item.product_id) || 0) + item.quantity);
  });
  return { customer_id, items: [...merged].map(([product_id, quantity]) => ({ product_id, quantity })) };
}

router.get('/', asyncHandler(async (req, res) => {
  const params = [];
  const where = [];
  if (req.query.status) {
    if (!STATUSES.includes(req.query.status)) throw new HttpError(400, 'Statut invalide');
    params.push(req.query.status);
    where.push(`o.status = $${params.length}`);
  }
  if (req.query.customer_id) {
    params.push(parseId(req.query.customer_id));
    where.push(`o.customer_id = $${params.length}`);
  }
  const { rows } = await db.query(
    `${LIST_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY o.created_at DESC, o.id DESC`,
    params
  );
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const order = await loadOrder(db, parseId(req.params.id));
  if (!order) throw new HttpError(404, 'Commande introuvable');
  res.json(order);
}));

// Création d'une commande = une transaction :
//   1. verrouille les produits (SELECT ... FOR UPDATE) pour éviter la survente
//   2. vérifie le stock, 3. décrémente le stock, 4. insère commande + lignes.
router.post('/', asyncHandler(async (req, res) => {
  const { customer_id, items } = validateOrderBody(req.body);

  const order = await db.withTransaction(async (client) => {
    const customer = await client.query('SELECT id FROM customers WHERE id = $1', [customer_id]);
    if (!customer.rows[0]) throw new HttpError(400, 'Client inexistant');

    const ids = items.map((i) => i.product_id);
    const { rows: products } = await client.query(
      'SELECT id, name, price, stock FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
      [ids]
    );
    const byId = new Map(products.map((p) => [p.id, p]));

    let total = 0;
    for (const item of items) {
      const p = byId.get(item.product_id);
      if (!p) throw new HttpError(400, `Produit ${item.product_id} inexistant`);
      if (p.stock < item.quantity) {
        throw new HttpError(409, `Stock insuffisant pour « ${p.name} » (disponible : ${p.stock})`);
      }
      item.unit_price = Number(p.price);
      total += item.unit_price * item.quantity;
    }
    total = Math.round(total * 1000) / 1000; // millimes

    const { rows } = await client.query(
      'INSERT INTO orders (customer_id, status, total) VALUES ($1, $2, $3) RETURNING id',
      [customer_id, 'PENDING', total]
    );
    const orderId = rows[0].id;

    for (const item of items) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)',
        [orderId, item.product_id, item.quantity, item.unit_price]
      );
      await client.query(
        'UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2',
        [item.quantity, item.product_id]
      );
    }
    return loadOrder(client, orderId);
  });

  ordersCreatedTotal.inc();
  orderRevenueTotal.inc(order.total);
  res.status(201).json(order);
}));

// Seul le statut est modifiable. Passer à CANCELLED remet le stock en place ;
// une commande annulée ne peut plus changer de statut.
router.put('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const { status } = validate(req.body, { status: { type: 'string', required: true, enum: STATUSES } });

  const order = await db.withTransaction(async (client) => {
    const { rows } = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Commande introuvable');
    const current = rows[0].status;
    if (current === 'CANCELLED' && status !== 'CANCELLED') {
      throw new HttpError(409, 'Une commande annulée ne peut pas être réactivée');
    }
    if (status === 'CANCELLED' && current !== 'CANCELLED') await restock(client, id);
    await client.query('UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2', [status, id]);
    return loadOrder(client, id);
  });
  res.json(order);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await db.withTransaction(async (client) => {
    const { rows } = await client.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [id]);
    if (!rows[0]) throw new HttpError(404, 'Commande introuvable');
    if (rows[0].status !== 'CANCELLED') await restock(client, id);
    await client.query('DELETE FROM orders WHERE id = $1', [id]);
  });
  res.status(204).end();
}));

module.exports = router;
module.exports.validateOrderBody = validateOrderBody;
