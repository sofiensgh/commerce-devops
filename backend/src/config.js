// Configuration centralisée : tout vient des variables d'environnement
// (fichier .env en local, ConfigMap + Secret dans Kubernetes).
function int(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

const config = {
  env: process.env.NODE_ENV || 'development',
  port: int(process.env.PORT, 3000),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  seedDemoData: process.env.SEED_DEMO_DATA === 'true',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: int(process.env.DB_PORT, 5432),
    database: process.env.DB_NAME || 'commerce',
    user: process.env.DB_USER || 'commerce',
    password: process.env.DB_PASSWORD || 'commerce',
    max: int(process.env.DB_POOL_MAX, 10),
  },
};

module.exports = config;
