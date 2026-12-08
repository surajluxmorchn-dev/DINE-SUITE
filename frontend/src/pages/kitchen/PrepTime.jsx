// frontend/src/pages/kitchen/PrepTime.jsx
import './PrepTime.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, ChevronDown, Search, Timer, Users,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { clock } from '../../utils/format.js';

const TABS = [
  ['all', 'All Orders'],
  ['on_time', 'On-Time'],
  ['approaching', 'Approaching'],
  ['delayed', 'Delayed'],
];
const LABEL = { on_time: 'On Time', approaching: 'Approaching', delayed: 'Delayed' };

const pad2 = (n) => String(n).padStart(2, '0');
const tableText = (row) => {
  const label = String(row.label || '');
  return /^T\d+$/.test(label) ? `T${pad2(label.slice(1))}` : (label || '—');
};
const minutes = (n) => `${Math.max(0, Math.round(n))} min`;

export default function PrepTime() {
  const { data, loading, error } = useApi('kitchen/prep-times/', { poll: 4000 });
  const [range, setRange] = useState('today');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const raw = Array.isArray(data?.items) ? data.items : [];

  const rows = raw.map((row) => {
    const began = row.startedAt || row.receivedAt || now;
    const elapsed = Math.max(0, Math.floor((now - began) / 60000));
    const target = row.target || 10;
    const state = elapsed > target
      ? 'delayed'
      : elapsed >= Math.max(1, Math.round(target * 0.8))
        ? 'approaching'
        : 'on_time';
    return { ...row, mins: elapsed, target, state };
  });

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const weekStart = dayStart.getTime() - 6 * 86400000;
  const dated = rows.filter((row) => {
    if (range === 'all') return true;
    const at = row.receivedAt || 0;
    return at >= (range === 'week' ? weekStart : dayStart.getTime());
  });

  const term = q.trim().toLowerCase().replace(/^#/, '');
  const searched = dated.filter((row) => !term
    || String(row.kot).toLowerCase().includes(term)
    || String(row.name || '').toLowerCase().includes(term)
    || String(row.label || '').toLowerCase().includes(term));

  const counts = {
    all: searched.length,
    on_time: searched.filter((row) => row.state === 'on_time').length,
    approaching: searched.filter((row) => row.state === 'approaching').length,
    delayed: searched.filter((row) => row.state === 'delayed').length,
  };
  const statCounts = {
    on_time: dated.filter((row) => row.state === 'on_time').length,
    delayed: dated.filter((row) => row.state === 'delayed').length,
  };

  const list = searched.filter((row) => tab === 'all' || row.state === tab);
  const avgPrep = Number(data?.avgPrep || 0);

  return (
    <div className="pt-page">
      <header className="pt-head">
        <div>
          <h1>Kitchen Preparation Time Monitor</h1>
          <p>Track elapsed time, compare with target time and identify delays.</p>
        </div>
        <label className="pt-range">
          <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Preparation time range">
            <option value="today">Today</option>
            <option value="week">This Week</option>
            <option value="all">All Active</option>
          </select>
          <ChevronDown size={20} />
        </label>
      </header>

      {error && <div className="pt-alert" role="alert">{error}</div>}

      <section className="pt-stats" aria-label="Preparation summary">
        <div className="pt-stat is-active">
          <b>{dated.length}</b>
          <span><Users size={18} /> Active Order</span>
        </div>
        <div className="pt-stat is-avg">
          <b>{avgPrep}<small>min</small></b>
          <span>Average Preparation Time</span>
        </div>
        <div className="pt-stat is-ontime">
          <b>{statCounts.on_time}</b>
          <span><CheckCircle2 size={18} /> On-Time Orders</span>
        </div>
        <div className="pt-stat is-delayed">
          <b>{statCounts.delayed}</b>
          <span><AlertTriangle size={18} /> Delayed Orders</span>
        </div>
      </section>

      <div className="pt-toolbar">
        <div className="pt-tabs" role="tablist" aria-label="Filter by preparation state">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`pt-tab is-${key} ${tab === key ? 'is-on' : ''}`}
              onClick={() => setTab(key)}
            >
              {label} ({counts[key]})
            </button>
          ))}
        </div>
        <label className="pt-search">
          <Search size={20} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search KOT or item..."
            aria-label="Search KOT or item"
          />
        </label>
      </div>

      {loading && !rows.length ? (
        <div className="pt-state"><span className="pt-spinner" />Loading preparation times...</div>
      ) : list.length === 0 ? (
        <div className="pt-state">
          <span><Timer size={28} /></span>
          <h3>No dishes match this view</h3>
          <p>Try another tab or search. Active dishes appear here automatically.</p>
        </div>
      ) : (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <thead>
              <tr>
                <th>KOT #</th>
                <th>Table</th>
                <th>Item</th>
                <th>Received</th>
                <th>Start Time</th>
                <th>Elapsed</th>
                <th>Target</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr key={row.lineId}>
                  <td className="pt-kot">#{row.kot}</td>
                  <td>{tableText(row)}</td>
                  <td className="pt-item">{row.name}</td>
                  <td>{clock(row.receivedAt)}</td>
                  <td>{clock(row.startedAt)}</td>
                  <td className={`pt-elapsed is-${row.state}`}>{minutes(row.mins)}</td>
                  <td>{minutes(row.target)}</td>
                  <td>
                    <span className={`pt-pill is-${row.state}`}>{LABEL[row.state]}</span>
                  </td>
                  <td>
                    <Link className="pt-view" to={`/kitchen/ticket/${row.orderId}`}>View</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}