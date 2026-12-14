const config = require('./config');
const db = require('./db');
const { createApp } = require('./app');
const { migrate, seedDemoData } = require('./migrate');

// Au démarrage, PostgreSQL peut ne pas encore être prêt (docker-compose,
// pod Kubernetes) : on réessaie la migration plusieurs fois avant d'abandonner.
async function migrateWithRetry(retries = 15, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await migrate();
      console.log('[startup] schéma de base de données à jour');
      return;
    } catch (err) {
      console.warn(`[startup] base indisponible (tentative ${attempt}/${retries}) : ${err.message}`);
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function main() {
  await migrateWithRetry();
  if (config.seedDemoData && (await seedDemoData())) {
    console.log('[startup] données de démonstration insérées');
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[startup] API commerce à l'écoute sur le port ${config.port} (${config.env})`);
  });

  // Arrêt propre : Kubernetes envoie SIGTERM avant de tuer le pod. On arrête
  // d'accepter des connexions, on termine les requêtes en cours, puis on
  // ferme le pool PostgreSQL.
  const shutdown = (signal) => {
    console.log(`[shutdown] ${signal} reçu, arrêt en cours...`);
    server.close(async () => {
      await db.close().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[startup] échec du démarrage :', err);
  process.exit(1);
});
