import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatError } from '../api';
import { toPayload } from '../format';

// Page CRUD générique pilotée par configuration :
//  - resource : client API (list/create/update/remove)
//  - columns  : [{ key, label, render? }]
//  - fields   : [{ name, label, type, required, options? }]
// Utilisée pour les catégories, produits et clients.
export default function CrudPage({ title, resource, columns, fields, searchable = true, emptyValues }) {
  const initial = useMemo(
    () => emptyValues || Object.fromEntries(fields.map((f) => [f.name, ''])),
    [fields, emptyValues]
  );
  const [items, setItems] = useState([]);
  const [values, setValues] = useState(initial);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await resource.list(searchable ? { search } : {}));
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    } finally {
      setLoading(false);
    }
  }, [resource, search, searchable]);

  useEffect(() => {
    const t = setTimeout(load, 250); // petit "debounce" sur la recherche
    return () => clearTimeout(t);
  }, [load]);

  const reset = () => {
    setValues(initial);
    setEditingId(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = toPayload(values, fields);
      if (editingId) {
        await resource.update(editingId, payload);
        setMessage({ type: 'success', text: `${title} : élément mis à jour` });
      } else {
        await resource.create(payload);
        setMessage({ type: 'success', text: `${title} : élément créé` });
      }
      reset();
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  const edit = (item) => {
    setEditingId(item.id);
    setValues(Object.fromEntries(fields.map((f) => [f.name, item[f.name] ?? ''])));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (item) => {
    if (!window.confirm('Supprimer cet élément ?')) return;
    try {
      await resource.remove(item.id);
      setMessage({ type: 'success', text: 'Élément supprimé' });
      if (editingId === item.id) reset();
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: formatError(err) });
    }
  };

  return (
    <section>
      <h2>{title}</h2>

      {message && (
        <div className={`alert alert-${message.type}`} role="alert">
          {message.text}
          <button type="button" className="link" onClick={() => setMessage(null)}>×</button>
        </div>
      )}

      <form className="card form-grid" onSubmit={submit}>
        <h3>{editingId ? `Modifier #${editingId}` : 'Ajouter'}</h3>
        {fields.map((f) => (
          <label key={f.name} className={f.type === 'textarea' ? 'full' : ''}>
            <span>{f.label}{f.required && ' *'}</span>
            <Field field={f} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />
          </label>
        ))}
        <div className="actions full">
          <button type="submit" className="primary">{editingId ? 'Enregistrer' : 'Créer'}</button>
          {editingId && <button type="button" onClick={reset}>Annuler</button>}
        </div>
      </form>

      <div className="card">
        {searchable && (
          <input
            className="search"
            placeholder="Rechercher..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        {loading ? (
          <p className="muted">Chargement...</p>
        ) : items.length === 0 ? (
          <p className="muted">Aucun élément.</p>
        ) : (
          <table>
            <thead>
              <tr>
                {columns.map((c) => <th key={c.key}>{c.label}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  {columns.map((c) => <td key={c.key}>{c.render ? c.render(item) : item[c.key] ?? '—'}</td>)}
                  <td className="row-actions">
                    <button type="button" onClick={() => edit(item)}>Modifier</button>
                    <button type="button" className="danger" onClick={() => remove(item)}>Supprimer</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function Field({ field, value, onChange }) {
  const common = { value: value ?? '', required: field.required, onChange: (e) => onChange(e.target.value) };
  switch (field.type) {
    case 'textarea':
      return <textarea rows={2} {...common} />;
    case 'number':
      return <input type="number" step={field.step || 'any'} min={field.min} {...common} />;
    case 'select-number':
      return (
        <select {...common}>
          <option value="">— Aucune —</option>
          {(field.options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    default:
      return <input type={field.type || 'text'} {...common} />;
  }
}
