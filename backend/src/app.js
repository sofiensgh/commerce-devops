const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const config = require('./config');
const db = require('./db');
const { metricsMiddleware, metricsHandler } = require('./metrics');
const { notFoundHandler, errorHandler } = require('./errors');

// L'app est construite séparément du serveur (server.js) pour pouvoir
// être testée avec supertest sans ouvrir de port.
function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));
  if (config.env !== 'test') {
    // On n'encombre pas les logs avec les sondes Kubernetes et le scrape Prometheus.
    app.use(morgan('combined', { skip: (req) => req.path.startsWith('/health') || req.path === '/metrics' }));
  }
  app.use(metricsMiddleware);

  // --- Sondes Kubernetes ---------------------------------------------------
  // Liveness : le processus répond -> sinon Kubernetes redémarre le conteneur.
  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));

  // Readiness : l'API peut servir du trafic (base joignable) -> sinon le pod
  // est retiré du Service, sans être redémarré.
  const readiness = async (_req, res) => {
    try {
      await db.ping();
      res.json({ status: 'ok', database: 'up', uptime: process.uptime() });
    } catch (err) {
      res.status(503).json({ status: 'error', database: 'down', error: err.message });
    }
  };
  app.get('/health', readiness);
  app.get('/api/health', readiness); // exposé via l'Ingress pour les smoke tests

  // --- Métriques Prometheus (non exposées par l'Ingress) --------------------
  app.get('/metrics', metricsHandler);

  // --- API REST CRUD --------------------------------------------------------
  // mount() mémorise le préfixe pour le label "route" des métriques.
  const mount = (path, router) => app.use(path, (req, _res, next) => {
    req.routeBase = req.baseUrl;
    next();
  }, router);
  mount('/api/categories', require('./routes/categories'));
  mount('/api/products', require('./routes/products'));
  mount('/api/customers', require('./routes/customers'));
  mount('/api/orders', require('./routes/orders'));
  mount('/api/stats', require('./routes/stats'));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
