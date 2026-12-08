import { useEffect, useState } from 'react';
import { Search, ShieldCheck, UserPlus, Users } from 'lucide-react';
import PasswordInput from './PasswordInput.jsx';
import { api, fieldErrors } from '../services/api.js';
import { normalizeUsername, validateAccountFields } from '../utils/validation.js';
import { Badge, Card, Table } from './ui.jsx';
import './UserManagement.css';

const ALL = ['manager', 'waiter', 'kitchen', 'cashier', 'owner'];
const ROLE_LABELS = {
  manager: 'Manager',
  admin: 'Admin',
  waiter: 'Waiter',
  kitchen: 'Kitchen',
  cashier: 'Cashier',
  owner: 'Owner',
};

export default function UserManagement({ role }) {
  const roles = role === 'owner' ? ALL : ALL.slice(1, -1);
  const empty = {
    username: '', first_name: '', email: '', phone: '', password: '', confirm_password: '', role: roles[0],
  };
  const [form, setForm] = useState(empty);
  const [errs, setErrs] = useState({});
  const [msg, setMsg] = useState({ text: '', ok: false });
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/users/').then((r) => r.ok && setUsers(r.data));
  useEffect(() => { load(); }, []);
  const set = (k) => (e) => {
    const value = k === 'username'
      ? normalizeUsername(e.target.value)
      : k === 'phone'
        ? e.target.value.replace(/\D/g, '').slice(0, 10)
        : e.target.value;
    setForm({ ...form, [k]: value });
  };
  const pending = users.filter((u) => !u.is_active && u.role === 'manager');

  const [resetUser, setResetUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [search, setSearch] = useState('');
  const filteredUsers = users.filter((u) => `${u.username} ${u.first_name} ${u.role}`.toLowerCase().includes(search.toLowerCase()));
  const resetPassword = async () => {
    const r = await api(`/api/users/${resetUser.id}/password/`, { method: 'POST', body: { password: newPassword } });
    setMsg(r.ok ? { text: 'Password reset successfully', ok: true } : { text: r.data.password?.[0] || r.data.detail || 'Password reset failed', ok: false });
    if (r.ok) { setResetUser(null); setNewPassword(''); }
  };

  const setActive = async (u, is_active) => {
    if (!is_active && !window.confirm(`Remove login access for ${u.first_name || u.username}? Their history will be retained.`)) return;
    const r = await api(`/api/users/${u.id}/`, { method: 'PATCH', body: { is_active } });
    setMsg(r.ok ? { text: `${u.first_name || u.username} ${is_active ? 'is active' : 'was deactivated'}`, ok: true } : { text: r.data.detail || 'Could not change this user', ok: false });
    load();
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ text: '', ok: false });
    const { errors, normalized } = validateAccountFields(form);
    if (!roles.includes(form.role)) errors.role = 'Please select a valid role.';
    setErrs(errors);
    if (Object.keys(errors).length) return;
    setBusy(true);
    const r = await api('/api/users/', { method: 'POST', body: { ...normalized, role: form.role } });
    setBusy(false);
    if (r.ok) { setForm(empty); setMsg({ text: `User "${r.data.username}" created`, ok: true }); load(); }
    else { setErrs(fieldErrors(r.data)); if (r.data.detail) setMsg({ text: r.data.detail, ok: false }); }
  };

  const field = (k, label, type = 'text', max, hint = '') => {
    const inputProps = {
      id: `user-${k}`,
      name: `create-user-${k}`,
      className: `um-input${errs[k] ? ' bad' : ''}`,
      value: form[k],
      onChange: set(k),
      maxLength: max,
      inputMode: k === 'phone' ? 'numeric' : undefined,
      autoComplete: k === 'password' || k === 'confirm_password' ? 'new-password' : 'off',
    };

    return (
      <div className="field um-field">
        <label htmlFor={`user-${k}`}>{label}</label>
        {type === 'password'
          ? <PasswordInput {...inputProps} placeholder={k === 'password' ? 'Enter password' : 'Confirm password'} />
          : <input {...inputProps} type={type} />}
        <div className="err">{errs[k]}</div>
        {hint && <small className="muted">{hint}</small>}
      </div>
    );
  };

  return (
    <div className="user-management">
      <section className="um-overview" aria-label="User overview">
        <div className="um-stat">
          <span className="um-stat-icon"><Users size={18} aria-hidden="true" /></span>
          <span><small>Total users</small><strong>{users.length}</strong></span>
        </div>
        <div className="um-stat">
          <span className="um-stat-icon um-stat-icon-active"><ShieldCheck size={18} aria-hidden="true" /></span>
          <span><small>Active users</small><strong>{users.filter((u) => u.is_active).length}</strong></span>
        </div>
        <div className="um-stat">
          <span className="um-stat-icon um-stat-icon-pending"><UserPlus size={18} aria-hidden="true" /></span>
          <span><small>Awaiting approval</small><strong>{pending.length}</strong></span>
        </div>
      </section>
      <div className="grid-2 user-management-grid">
        <Card className="um-card um-create-card" title={<span className="um-card-title"><span className="um-card-icon"><UserPlus size={17} aria-hidden="true" /></span>Add new user</span>}>
          <form className="um-create-form" onSubmit={submit} autoComplete="off" noValidate>
            <p className="um-form-intro">Create a sign-in account and choose the access level for this team member.</p>
            <div className="um-fields-grid">
              {field('username', 'Username (used to login)', 'text', 30)}
              {field('first_name', 'Full name', 'text', 50)}
              {field('email', 'Email', 'email', 120)}
              {field('phone', 'Phone number', 'tel', 10)}
              <div className="um-password-field">
                {field('password', 'Password', 'password', 64, '8-64 characters; include uppercase, lowercase, a number and a symbol. Avoid username-based or common passwords.')}
              </div>
              {field('confirm_password', 'Confirm password', 'password', 64, 'Must match the password exactly.')}
              <div className="field um-field"><label htmlFor="user-role">Role</label>
                <select id="user-role" className="um-input" value={form.role} onChange={set('role')}>
                  {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
                <div className="err">{errs.role}</div></div>
            </div>
            {msg.text && <div className={`alert ${msg.ok ? 'ok' : ''}`}>{msg.text}</div>}
            <button className="btn full um-submit-btn" disabled={busy}>{busy ? 'Creating...' : 'Create user'}</button>
          </form>
        </Card>
        <div>
          {pending.length > 0 && (
            <Card className="um-card um-pending-card" title={<span className="um-card-title"><span className="um-card-icon um-card-icon-pending"><UserPlus size={17} aria-hidden="true" /></span>Waiting for approval <span className="um-count">{pending.length}</span></span>}>
            <div className="um-table-container">
              <Table head={['Username', 'Name', '']}>
                {pending.map((u) => <tr key={u.id}><td data-label="Username"><b>{u.username}</b></td><td data-label="Name">{u.first_name || '-'}</td>
                  <td data-label="Action"><button className="btn sm um-approve-btn" onClick={() => setActive(u, true)}>Approve</button></td></tr>)}
              </Table>
            </div>
            </Card>)}
          <Card className="um-card um-users-card" title={<span className="um-card-title"><span className="um-card-icon"><Users size={17} aria-hidden="true" /></span>Users <span className="um-count">{users.length}</span></span>}>
            <div className="um-table-toolbar">
              <p>Manage staff access and account details.</p>
              <label className="um-search">
                <Search size={16} aria-hidden="true" />
                <input aria-label="Search users" placeholder="Search users..." value={search} onChange={e => setSearch(e.target.value)} />
              </label>
            </div>
            <div className="um-table-container">
              <Table head={['Username', 'Name', 'Role', 'Status', 'Actions']}>
                {filteredUsers.length ? filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Username"><b className="um-username">{u.username}</b></td>
                    <td data-label="Name">{u.first_name || '-'}</td>
                    <td data-label="Role"><Badge tone="blue">{ROLE_LABELS[u.role] || u.role}</Badge></td>
                    <td data-label="Status">
                      {u.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="amber">Inactive</Badge>}
                    </td>
                    <td data-label="Actions">
                      {u.role === 'owner'
                        ? <span className="um-readonly">Owner account</span>
                        : (
                          <div className="um-row-actions">
                            <button className="btn sm ghost" onClick={() => setActive(u, !u.is_active)}>
                              {u.is_active ? 'Remove access' : 'Restore access'}
                            </button>
                            <button className="btn sm ghost" onClick={() => { setResetUser(u); setNewPassword(''); }}>
                              Reset password
                            </button>
                          </div>
                        )}
                    </td>
                  </tr>
                )) : (
                  <tr><td className="um-empty" colSpan="5">{search ? 'No users match your search.' : 'No users to display yet.'}</td></tr>
                )}
              </Table>
            </div>
          </Card>
        </div>
      </div>
      {resetUser && <div className="modal-backdrop"><div className="modal"><h3>Reset password for {resetUser.username}</h3><input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="New password (8+ characters)"/><div className="modal-actions"><button className="btn ghost" onClick={() => setResetUser(null)}>Cancel</button><button className="btn" onClick={resetPassword}>Save password</button></div></div></div>}
    </div>
  );
}