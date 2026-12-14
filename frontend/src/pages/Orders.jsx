import { useCallback, useEffect, useState } from 'react';
import { api, formatError } from '../api';
import { cartTotal, formatDate, formatPrice, STATUS_LABELS } from '../format';

const emptyLine = () => ({ product_id: '', quantity: 1 });

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [lines, setLines] = useState([emptyLine()]);
  const [statusFilter, setStatusFilter] = useState('');
  const [detail, setDetail] = useState(null);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const [o, c, p] = await Promise.all([
        api.orders.list({ status: statusFilter }),
        api.customers.list(),
        api.products.list(),
      ]);
      setOrders(o);
      setCustomers(c);
      setProducts(p);
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  const setLine = (idx, patch) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const submit = async (e) => {
    e.preventDefault();
    try {
      const order = await api.orders.create({
        customer_id: Number(customerId),
        items: lines
          .filter((l) => l.product_id)
          .map((l) => ({ product_id: Number(l.product_id), quantity: Number(l.quantity) })),
      });
      setMessage({ type: 'success', text: `Commande #${order.id} créée (${formatPrice(order.total)})` });
      setCustomerId('');
      setLines([emptyLine()]);
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  const changeStatus = async (order, status) => {
    try {
      const updated = await api.orders.update(order.id, { status });
      if (detail?.id === order.id) setDetail(updated);
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  const remove = async (order) => {
    if (!window.confirm(`Supprimer la commande #${order.id} ? Le stock sera restitué.`)) return;
    try {
      await api.orders.remove(order.id);
      if (detail?.id === order.id) setDetail(null);
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  const showDetail = async (order) => {
    try {
      setDetail(await api.orders.get(order.id));
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  return (
    <section>
      <h2>Commandes</h2>

      {message && (
        <div className={`alert alert-${message.type}`} role="alert">
          {message.text}
          <button type="button" className="link" onClick={() => setMessage(null)}>×</button>
        </div>
      )}

      <form className="card" onSubmit={submit}>
        <h3>Nouvelle commande</h3>
        <label>
          <span>Client *</span>
          <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">— Choisir un client —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.first_name} {c.last_name} ({c.email})</option>
            ))}
          </select>
        </label>

        {lines.map((line, idx) => (
          <div className="order-line" key={idx}>
            <select required value={line.product_id} onChange={(e) => setLine(idx, { product_id: e.target.value })}>
              <option value="">— Produit —</option>
              {products.map((p) => (
                <option key={p.id} value={p.id} disabled={p.stock === 0}>
                  {p.name} — {formatPrice(p.price)} (stock {p.stock})
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              required
              value={line.quantity}
              onChange={(e) => setLine(idx, { quantity: e.target.value })}
            />
            <button
              type="button"
              className="danger"
              disabled={lines.length === 1}
              onClick={() => setLines((ls) => ls.filter((_, i) => i !== idx))}
            >
              Retirer
            </button>
          </div>
        ))}

        <div className="actions">
          <button type="button" onClick={() => setLines((ls) => [...ls, emptyLine()])}>+ Ajouter une ligne</button>
          <strong>Total estimé : {formatPrice(cartTotal(lines, products))}</strong>
          <button type="submit" className="primary">Valider la commande</button>
        </div>
      </form>

      <div className="card">
        <select className="search" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {orders.length === 0 ? (
          <p className="muted">Aucune commande.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th><th>Date</th><th>Client</th><th>Articles</th><th>Total</th><th>Statut</th><th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>{o.id}</td>
                  <td>{formatDate(o.created_at)}</td>
                  <td>{o.customer_name}</td>
                  <td>{o.item_count}</td>
                  <td>{formatPrice(o.total)}</td>
                  <td>
                    <select
                      className={`status status-${o.status}`}
                      value={o.status}
                      disabled={o.status === 'CANCELLED'}
                      onChange={(e) => changeStatus(o, e.target.value)}
                    >
                      {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td className="row-actions">
                    <button type="button" onClick={() => showDetail(o)}>Détail</button>
                    <button type="button" className="danger" onClick={() => remove(o)}>Supprimer</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {detail && (
        <div className="card">
          <h3>
            Commande #{detail.id} — {detail.customer_name} — {STATUS_LABELS[detail.status]}
            <button type="button" className="link" onClick={() => setDetail(null)}>×</button>
          </h3>
          <table>
            <thead>
              <tr><th>SKU</th><th>Produit</th><th>Quantité</th><th>Prix unitaire</th><th>Sous-total</th></tr>
            </thead>
            <tbody>
              {detail.items.map((i) => (
                <tr key={i.id}>
                  <td>{i.sku}</td>
                  <td>{i.product_name}</td>
                  <td>{i.quantity}</td>
                  <td>{formatPrice(i.unit_price)}</td>
                  <td>{formatPrice(i.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="total">Total : {formatPrice(detail.total)}</p>
        </div>
      )}
    </section>
  );
}
