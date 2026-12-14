const { Pool } = require('pg');
const config = require('./config');

// Un seul pool de connexions partagé par toute l'application.
const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  max: config.db.max,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  // Erreur sur un client inactif (ex. PostgreSQL redémarré) : on log sans crasher.
  console.error('[db] erreur inattendue sur un client inactif :', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

// Exécute `fn(client)` dans une transaction (BEGIN/COMMIT, ROLLBACK si erreur).
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function ping() {
  await pool.query('SELECT 1');
}

async function close() {
  await pool.end();
}

module.exports = { pool, query, withTransaction, ping, close };
