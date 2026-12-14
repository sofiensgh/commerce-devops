import CrudPage from '../components/CrudPage';
import { api } from '../api';

const columns = [
  { key: 'name', label: 'Nom', render: (c) => `${c.first_name} ${c.last_name}` },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Téléphone' },
  { key: 'address', label: 'Adresse' },
  { key: 'order_count', label: 'Commandes' },
];

const fields = [
  { name: 'first_name', label: 'Prénom', required: true },
  { name: 'last_name', label: 'Nom', required: true },
  { name: 'email', label: 'Email', type: 'email', required: true },
  { name: 'phone', label: 'Téléphone', type: 'tel' },
  { name: 'address', label: 'Adresse', type: 'textarea' },
];

export default function Customers() {
  return <CrudPage title="Clients" resource={api.customers} columns={columns} fields={fields} />;
}
