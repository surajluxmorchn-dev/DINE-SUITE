import { PageHeader } from '../../components/ui.jsx';
import UserManagement from '../../components/UserManagement.jsx';

export default function OwnerUsers() {
  return (<><PageHeader title="Manage Users" subtitle="Create logins for owners, managers, staff, waiters, kitchen and cashiers" /><UserManagement role="owner" /></>);
}
