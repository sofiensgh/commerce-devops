import { useEffect, useState } from 'react';
import { api, formatError } from '../api';
import { formatPrice } from '../format';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.stats().then(setStats).catch((err) => setError(formatError(err)));
    api.health().then(setHealth).catch(() => setHealth({ status: 'error', database: 'down' }));
  }, []);

  if (error) return <div className="alert alert-error">API injoignable : {error}</div>;
  if (!stats) return <p className="muted">Chargement...</p>;

  const tiles = [
    ['Catégories', stats.categories],
    ['Produits', stats.products],
    ['Clients', stats.customers],
    ['Commandes', stats.orders],
    ["Chiffre d'affaires", formatPrice(stats.revenue)],
    ['Produits en stock faible (< 5)', stats.low_stock],
  ];

  return (
    <section>
      <h2>Tableau de bord</h2>
      <div className="tiles">
        {tiles.map(([label, value]) => (
          <div className="card tile" key={label}>
            <span className="muted">{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {health && (
        <p className="muted">
          Santé API : <span className={health.status === 'ok' ? 'badge badge-ok' : 'badge badge-warn'}>{health.status}</span>
          {' '}— base de données : {health.database}
        </p>
      )}
    </section>
  );
}
