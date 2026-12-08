import { useState } from 'react';
import { ArrowLeft, Bell, CheckCircle2, Mail, Phone, ShieldCheck, UserRound } from 'lucide-react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_CONFIG } from '../../routes/roleConfig.jsx';
import { readProfilePreferences, saveProfilePreferences } from '../../utils/profilePreferences.js';
import './Account.css';

export default function AccountSettings() {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState(readProfilePreferences);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const role = user?.role;
  const roleLabel = ROLE_CONFIG[role]?.label || 'Staff';
  const displayName = user?.first_name || user?.username || 'Account';

  const toggle = (key) => {
    setPreferences((current) => ({ ...current, [key]: !current[key] }));
    setMessage('');
    setError('');
  };

  const save = (event) => {
    event.preventDefault();
    const saved = saveProfilePreferences(preferences);
    setError(saved ? '' : 'Your browser could not save these preferences.');
    setMessage(saved ? 'Profile menu preferences saved.' : '');
  };

  return (
    <div className="account-page">
      <Link className="account-back" to={`/${role}`}>
        <ArrowLeft size={16} /> Back to dashboard
      </Link>

      <header className="account-page-head">
        <span className="account-eyebrow">My account</span>
        <h1>Settings</h1>
        <p>Choose what appears in your profile menu.</p>
      </header>

      <div className="account-grid account-settings-grid">
        <form className="account-card" onSubmit={save}>
          <div className="account-card-head">
            <span><Bell size={19} /></span>
            <div><h2>Profile menu</h2><p>These display preferences are saved on this browser.</p></div>
          </div>

          <div className="account-preference-list">
            <label className="account-toggle">
              <input type="checkbox" checked={preferences.showContactDetails} onChange={() => toggle('showContactDetails')} />
              <span className="account-toggle-track" aria-hidden="true"><i /></span>
              <span className="account-toggle-icon"><Mail size={17} /></span>
              <span><b>Contact details</b><small>Show email and phone number in the profile menu.</small></span>
            </label>
            <label className="account-toggle">
              <input type="checkbox" checked={preferences.showAccountStatus} onChange={() => toggle('showAccountStatus')} />
              <span className="account-toggle-track" aria-hidden="true"><i /></span>
              <span className="account-toggle-icon"><ShieldCheck size={17} /></span>
              <span><b>Account status</b><small>Show whether this account is active.</small></span>
            </label>
            <label className="account-toggle">
              <input type="checkbox" checked disabled readOnly />
              <span className="account-toggle-track is-checked" aria-hidden="true"><i /></span>
              <span className="account-toggle-icon"><Phone size={17} /></span>
              <span><b>Role information</b><small>Your {roleLabel.toLowerCase()} role is always shown.</small></span>
            </label>
          </div>

          {error && <div className="account-message error" role="alert">{error}</div>}
          {message && <div className="account-message success" role="status"><CheckCircle2 size={16} />{message}</div>}
          <button className="account-save" type="submit">Save preferences</button>
        </form>

        <section className="account-card">
          <div className="account-card-head">
            <span><UserRound size={19} /></span>
            <div><h2>Current session</h2><p>You are signed in on this device.</p></div>
          </div>

          <div className="account-session-user">
            <span className="account-session-avatar">{(displayName[0] || 'A').toUpperCase()}</span>
            <div><b>{displayName}</b><small>{roleLabel} · @{user?.username || 'account'}</small></div>
            <span className="account-session-active"><i />Active</span>
          </div>

          <div className="account-session-info">
            <ShieldCheck size={17} />
            <p>Your session is protected by your account password.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
