const client = require('prom-client');

// Registre dédié (plutôt que le registre global) : plus facile à tester.
const register = new client.Registry();

// Label ajouté à TOUTES les métriques : permet de filtrer dans PromQL
// avec {app="commerce-backend"} quel que soit le nom du job Prometheus.
register.setDefaultLabels({ app: 'commerce-backend' });

// Métriques par défaut de Node.js : CPU, mémoire, event loop lag, GC, handles...
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Nombre total de requêtes HTTP',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Durée des requêtes HTTP en secondes',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const ordersCreatedTotal = new client.Counter({
  name: 'commerce_orders_created_total',
  help: 'Nombre de commandes créées',
  registers: [register],
});

const orderRevenueTotal = new client.Counter({
  name: 'commerce_order_revenue_total',
  help: 'Chiffre d\'affaires cumulé des commandes créées',
  registers: [register],
});

// Middleware Express : mesure chaque requête quand la réponse est envoyée.
// On utilise le "pattern" de route (/api/products/:id) et non l'URL réelle
// (/api/products/42) pour éviter l'explosion de cardinalité des labels.
function metricsMiddleware(req, res, next) {
  if (req.path === '/metrics') return next();
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    // req.baseUrl est réinitialisé par Express à la sortie du routeur : on
    // utilise req.routeBase mémorisé au montage (voir mount() dans app.js).
    let route = 'unmatched';
    if (req.route) {
      const base = req.routeBase || '';
      route = req.route.path === '/' && base ? base : `${base}${req.route.path}`;
    }
    const labels = { method: req.method, route, status_code: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    end(labels);
  });
  next();
}

async function metricsHandler(_req, res) {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}

module.exports = {
  register,
  metricsMiddleware,
  metricsHandler,
  ordersCreatedTotal,
  orderRevenueTotal,
};
