import { useEffect, useMemo, useState } from 'react';
import CrudPage from '../components/CrudPage';
import { api } from '../api';
import { formatPrice } from '../format';

const columns = [
  { key: 'sku', label: 'SKU' },
  { key: 'name', label: 'Nom' },
  { key: 'category_name', label: 'Catégorie' },
  { key: 'price', label: 'Prix', render: (p) => formatPrice(p.price) },
  {
    key: 'stock',
    label: 'Stock',
    render: (p) => <span className={p.stock < 5 ? 'badge badge-warn' : 'badge'}>{p.stock}</span>,
  },
];

export default function Products() {
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    api.categories.list().then(setCategories).catch(() => setCategories([]));
  }, []);

  const fields = useMemo(() => [
    { name: 'name', label: 'Nom', required: true },
    { name: 'sku', label: 'SKU (lettres, chiffres, - _)', required: true },
    { name: 'price', label: 'Prix (TND)', type: 'number', required: true, min: 0, step: '0.001' },
    { name: 'stock', label: 'Stock', type: 'number', required: true, min: 0, step: '1' },
    {
      name: 'category_id',
      label: 'Catégorie',
      type: 'select-number',
      options: categories.map((c) => ({ value: c.id, label: c.name })),
    },
    { name: 'description', label: 'Description', type: 'textarea' },
  ], [categories]);

  return <CrudPage title="Produits" resource={api.products} columns={columns} fields={fields} />;
}
