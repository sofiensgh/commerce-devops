// Client HTTP minimal autour de fetch.
// VITE_API_URL est injecté AU BUILD (Vite remplace import.meta.env.*) ;
// par défaut on utilise un chemin relatif "/api" -> même origine que le
// frontend, routée par Nginx / l'Ingress : l'image reste identique quel que
// soit l'environnement (pas besoin de rebuild par IP/domaine).
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function formatError(err) {
  if (err instanceof ApiError && Array.isArray(err.details) && err.details.length) {
    return `${err.message} : ${err.details.join(', ')}`;
  }
  return err?.message || 'Erreur inconnue';
}

async function request(method, path, body) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Erreur HTTP ${res.status}`, data?.details);
  }
  return data;
}

// Fabrique un client CRUD pour une ressource REST (/categories, /products...).
export function resource(name) {
  return {
    list: (query = {}) => {
      const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null));
      return request('GET', `/${name}${qs.toString() ? `?${qs}` : ''}`);
    },
    get: (id) => request('GET', `/${name}/${id}`),
    create: (data) => request('POST', `/${name}`, data),
    update: (id, data) => request('PUT', `/${name}/${id}`, data),
    remove: (id) => request('DELETE', `/${name}/${id}`),
  };
}

export const api = {
  categories: resource('categories'),
  products: resource('products'),
  customers: resource('customers'),
  orders: resource('orders'),
  stats: () => request('GET', '/stats'),
  health: () => request('GET', '/health'),
};
