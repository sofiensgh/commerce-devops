import CrudPage from '../components/CrudPage';
import { api } from '../api';

const columns = [
  { key: 'id', label: '#' },
  { key: 'name', label: 'Nom' },
  { key: 'description', label: 'Description' },
  { key: 'product_count', label: 'Produits' },
];

const fields = [
  { name: 'name', label: 'Nom', required: true },
  { name: 'description', label: 'Description', type: 'textarea' },
];

export default function Categories() {
  return <CrudPage title="Catégories" resource={api.categories} columns={columns} fields={fields} searchable={false} />;
}
