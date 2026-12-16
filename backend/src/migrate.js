const db = require('./db');

// Schéma idempotent (IF NOT EXISTS) : on peut le rejouer à chaque démarrage
// sans risque. Pour un vrai projet on utiliserait un outil de migrations
// versionnées (node-pg-migrate, Knex, Prisma...).
const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(150) NOT NULL,
  sku         VARCHAR(50)  NOT NULL UNIQUE,
  description TEXT,
  price       NUMERIC(11,3) NOT NULL CHECK (price >= 0),
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id          SERIAL PRIMARY KEY,
  first_name  VARCHAR(100) NOT NULL,
  last_name   VARCHAR(100) NOT NULL,
  email       VARCHAR(200) NOT NULL UNIQUE,
  phone       VARCHAR(30),
  address     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id          SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  status      VARCHAR(20) NOT NULL DEFAULT 'PENDING'
              CHECK (status IN ('PENDING','PAID','SHIPPED','CANCELLED')),
  total       NUMERIC(13,3) NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id          SERIAL PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  unit_price  NUMERIC(11,3) NOT NULL CHECK (unit_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer   ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- Bases créées avant le passage au dinar (3 décimales = millimes) : on élargit
-- les colonnes une seule fois, sans perte de données.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'products'
      AND column_name = 'price' AND numeric_scale < 3
  ) THEN
    ALTER TABLE products    ALTER COLUMN price      TYPE NUMERIC(11,3);
    ALTER TABLE orders      ALTER COLUMN total      TYPE NUMERIC(13,3);
    ALTER TABLE order_items ALTER COLUMN unit_price TYPE NUMERIC(11,3);
  END IF;
END $$;
`;

// Verrou consultatif PostgreSQL : avec 2 réplicas de l'API qui démarrent en
// même temps, un seul applique le schéma, l'autre attend (évite les courses
// sur CREATE TABLE IF NOT EXISTS).
const MIGRATION_LOCK_ID = 727274;

async function migrate() {
  const client = await db.pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    await client.query(SCHEMA);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]).catch(() => {});
    client.release();
  }
}

async function seedDemoData() {
  const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM categories');
  if (rows[0].n > 0) return false;

  await db.withTransaction(async (client) => {
    const cats = await client.query(
      `INSERT INTO categories (name, description) VALUES
        ('Informatique', 'Ordinateurs et accessoires'),
        ('Maison', 'Équipement de la maison'),
        ('Livres', 'Romans et ouvrages techniques')
       RETURNING id, name`
    );
    const id = Object.fromEntries(cats.rows.map((c) => [c.name, c.id]));
    await client.query(
      `INSERT INTO products (name, sku, description, price, stock, category_id) VALUES
        ('Clavier mécanique', 'INF-001', 'Clavier AZERTY switches rouges', 89.90, 25, $1),
        ('Souris sans fil',   'INF-002', 'Souris ergonomique 2.4 GHz',     29.50, 60, $1),
        ('Lampe de bureau',   'MAI-001', 'Lampe LED orientable',           34.00, 15, $2),
        ('Kubernetes en action', 'LIV-001', 'Livre DevOps',                45.00, 10, $3)`,
      [id.Informatique, id.Maison, id.Livres]
    );
    await client.query(
      `INSERT INTO customers (first_name, last_name, email, phone, address) VALUES
        ('Amine', 'Ben Ali', 'amine.benali@example.com', '+216 20 000 000', 'Tunis'),
        ('Sarra', 'Trabelsi', 'sarra.trabelsi@example.com', '+216 50 000 000', 'Sfax')`
    );
  });
  return true;
}

// Permet aussi `node src/migrate.js` en ligne de commande.
if (require.main === module) {
  migrate()
    .then(() => {
      console.log('[migrate] schéma appliqué');
      return db.close();
    })
    .catch((err) => {
      console.error('[migrate] échec :', err);
      process.exit(1);
    });
}

module.exports = { migrate, seedDemoData };
