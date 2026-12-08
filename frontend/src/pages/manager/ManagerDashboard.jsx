// frontend/src/pages/manager/ManagerDashboard.jsx
import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import Modal from '../../components/Modal.jsx';
import './ManagerDashboard.css';

const ACCESS = [
  ['Staff attendance', 'Who is working, late or absent today.'],
  ['Total sales', "Today's revenue, paid bills and average bill."],
  ['Orders and billing', 'Live orders, bills and payment status.'],
  ['Cash collection', 'Cash and UPI collection during the shift.'],
  ['Pending orders', 'Orders waiting to be served or billed.'],
  ['Inventory details', 'Stock levels and low-stock alerts.'],
];

const MANAGERS = [
  { key: 'morning', label: 'Morning Shift Manager', title: 'Morning Shift Details', time: '9 AM – 5 PM' },
  { key: 'night', label: 'Night Shift Manager', title: 'Night Shift Details', time: '10 PM – 6 AM' },
];

const initialKey = () => {
  const h = new Date().getHours();
  return h >= 17 || h < 9 ? 'night' : 'morning';
};

export default function ManagerDashboard() {
  const [who, setWho] = useState(initialKey);
  const [accessOpen, setAccessOpen] = useState(false);
  const active = MANAGERS.find((m) => m.key === who) || MANAGERS[0];

  return (
    <div className="mgr-page">
      <div className="mgr-inner">
        <h1 className="mgr-title">Manager Dashboard</h1>

        <label className="mgr-label" htmlFor="mgr-who">Logged in as</label>
        <div className="mgr-select-wrap">
          <select
            id="mgr-who"
            className="mgr-select"
            value={who}
            onChange={(e) => setWho(e.target.value)}
          >
            {MANAGERS.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
          <ChevronDown size={18} className="mgr-chevron" aria-hidden="true" />
        </div>

        <section className="mgr-card">
          <div className="mgr-card-head">
            <h2>{active.title}</h2>
            <button type="button" className="mgr-access-btn" onClick={() => setAccessOpen(true)}>
              View Access
            </button>
          </div>

          <p className="mgr-time">{active.time}</p>

          <ul className="mgr-list">
            {ACCESS.map(([name]) => (
              <li key={name}>{name}</li>
            ))}
          </ul>

          <p className="mgr-note">Read-only view for both managers</p>
        </section>
      </div>

      {accessOpen && (
        <Modal
          title={`${active.label} access`}
          subtitle="Read-only view for both managers"
          onClose={() => setAccessOpen(false)}
          footer={
            <button type="button" className="mgr-done" onClick={() => setAccessOpen(false)}>
              Done
            </button>
          }
        >
          <ul className="mgr-access-list">
            {ACCESS.map(([name, desc]) => (
              <li key={name}>
                <span className="mgr-check" aria-hidden="true"><Check size={13} /></span>
                <div>
                  <b>{name}</b>
                  <span>{desc}</span>
                </div>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  );
}