import {
  ArrowLeft,
  AtSign,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_CONFIG } from '../../routes/roleConfig.jsx';
import './Account.css';

const ACCESS = {
  owner: ['Restaurant overview and reports', 'Team and user management', 'Complaint inbox'],
  manager: ['Menu, inventory and reports', 'Staff, shifts and attendance', 'Team and audit log'],
  cashier: ['Billing and payments', 'Attendance and clock in', 'Personal shift schedule'],
  kitchen: ['Live orders and stations', 'Menu availability and stock', 'Attendance and shift schedule'],
  waiter: ['Tables, orders and reservations', 'Daily checklist and attendance', 'Personal shift schedule'],
  admin: ['Daily checklist', 'Attendance and clock in', 'Personal shift schedule'],
};

export default function AccountProfile() {
  const { user } = useAuth();
  const role = user?.role;
  const roleLabel = ROLE_CONFIG[role]?.label || 'Staff';
  const displayName = user?.first_name || user?.username || 'Account';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const contactDetails = [
    { icon: AtSign, label: 'Username', value: user?.username },
    { icon: Mail, label: 'Email address', value: user?.email },
    { icon: Phone, label: 'Phone number', value: user?.phone },
  ];

  return (
    <div className="account-page">
      <Link className="account-back" to={`/${role}`}>
        <ArrowLeft size={16} /> Back to dashboard
      </Link>

      <header className="account-page-head">
        <span className="account-eyebrow">My account</span>
        <h1>Profile</h1>
        <p>Your personal details and workspace access in one place.</p>
      </header>

      <section className="account-hero">
        <div className="account-hero-avatar" data-role={role}>{initials || <UserRound size={34} />}</div>
        <div className="account-hero-copy">
          <span>{roleLabel} account</span>
          <h2>{displayName}</h2>
          <p>@{user?.username || 'account'}</p>
        </div>
        <div className="account-hero-status">
          <ShieldCheck size={17} />
          <span><small>Account status</small><b>{user?.is_active === false ? 'Inactive' : 'Active'}</b></span>
        </div>
      </section>

      <div className="account-grid">
        <section className="account-card">
          <div className="account-card-head">
            <span><UserRound size={19} /></span>
            <div><h2>Personal details</h2><p>Information saved with your account.</p></div>
          </div>
          <dl className="account-detail-list">
            {contactDetails.map(({ icon: Icon, label, value }) => (
              <div key={label}>
                <dt><Icon size={16} />{label}</dt>
                <dd>{value || 'Not added'}</dd>
              </div>
            ))}
            <div>
              <dt><KeyRound size={16} />Password</dt>
              <dd>••••••••</dd>
            </div>
          </dl>
        </section>

        <section className="account-card">
          <div className="account-card-head">
            <span><CheckCircle2 size={19} /></span>
            <div><h2>Workspace access</h2><p>Available for your {roleLabel.toLowerCase()} role.</p></div>
          </div>
          <ul className="account-access-list">
            {(ACCESS[role] || ACCESS.admin).map((item) => (
              <li key={item}><CheckCircle2 size={16} />{item}</li>
            ))}
          </ul>
          <div className="account-note">
            Need to update your name, email or phone? Contact your restaurant manager.
          </div>
        </section>
      </div>
    </div>
  );
}
