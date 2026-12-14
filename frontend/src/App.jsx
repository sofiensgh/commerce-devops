import { useEffect, useState } from 'react';
import Dashboard from './pages/Dashboard';
import Categories from './pages/Categories';
import Products from './pages/Products';
import Customers from './pages/Customers';
import Orders from './pages/Orders';

// Navigation par onglets synchronisée avec le hash de l'URL (#products...).
// Pas de routeur côté client : Nginx n'a donc besoin d'aucune règle spéciale.
const TABS = {
  dashboard: { label: 'Tableau de bord', Component: Dashboard },
  categories: { label: 'Catégories', Component: Categories },
  products: { label: 'Produits', Component: Products },
  customers: { label: 'Clients', Component: Customers },
  orders: { label: 'Commandes', Component: Orders },
};

const currentTab = () => {
  const hash = window.location.hash.replace('#', '');
  return TABS[hash] ? hash : 'dashboard';
};

export default function App() {
  const [tab, setTab] = useState(currentTab);

  useEffect(() => {
    const onHash = () => setTab(currentTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const { Component } = TABS[tab];

  return (
    <div className="layout">
      <header>
        <h1>🛒 Commerce</h1>
        <nav>
          {Object.entries(TABS).map(([key, { label }]) => (
            <a key={key} href={`#${key}`} className={key === tab ? 'active' : ''}>{label}</a>
          ))}
        </nav>
      </header>
      <main>
        <Component key={tab} />
      </main>
      <footer className="muted">
        Version {import.meta.env.VITE_APP_VERSION || 'dev'} — Express · React · PostgreSQL · Kubernetes
      </footer>
    </div>
  );
}
