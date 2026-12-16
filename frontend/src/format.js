const currency = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'TND' });
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

export const formatPrice = (value) => currency.format(Number(value) || 0);

export const formatDate = (value) => (value ? dateTime.format(new Date(value)) : '—');

export const STATUS_LABELS = {
  PENDING: 'En attente',
  PAID: 'Payée',
  SHIPPED: 'Expédiée',
  CANCELLED: 'Annulée',
};

// Total d'un panier [{ product_id, quantity }] à partir de la liste des produits.
export function cartTotal(lines, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  return lines.reduce((sum, l) => sum + (byId.get(Number(l.product_id))?.price || 0) * (Number(l.quantity) || 0), 0);
}

// Convertit les valeurs d'un formulaire (toutes des chaînes) vers les types attendus par l'API.
export function toPayload(values, fields) {
  const out = {};
  for (const f of fields) {
    const raw = values[f.name];
    if (raw === '' || raw === undefined) {
      out[f.name] = f.required ? raw : null;
    } else if (f.type === 'number' || f.type === 'select-number') {
      out[f.name] = Number(raw);
    } else {
      out[f.name] = raw;
    }
  }
  return out;
}
