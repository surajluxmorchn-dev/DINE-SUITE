import './kitchen.css';
import { useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { Empty, PageHeader, StatCard, Table } from '../../components/ui.jsx';
import { useMenu } from '../../hooks/useMenu.js';
import { api, errorMessage } from '../../services/api.js';
import { inr, STATIONS } from '../../utils/format.js';

export default function KitchenMenu() {
  const { menu, loading, reload } = useMenu({ all: true });
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [off, setOff] = useState(null);   // item being switched off
  const [reason, setReason] = useState('Out of stock');
  const [err, setErr] = useState('');

  const cats = ['All', ...new Set(menu.map((m) => m.cat))];
  const list = menu.filter((m) => (cat === 'All' || m.cat === cat) && m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const unavailable = menu.filter((m) => !m.available).length;
  const highlight = (value) => { const term=q.trim(); if(!term) return value; const at=value.toLowerCase().indexOf(term.toLowerCase()); return at<0?value:<>{value.slice(0,at)}<mark>{value.slice(at,at+term.length)}</mark>{value.slice(at+term.length)}</>; };

  const set = async (m, available, why = '') => {
    setErr('');
    const r = await api(`menu/${m.id}/availability/`, { method: 'POST', body: { available, reason: why } });
    if (!r.ok) return setErr(errorMessage(r.data));
    setOff(null); setReason('Out of stock');
    await reload();
  };

  return (
    <>
      <PageHeader title="Menu Availability" subtitle="Switch dishes off when they run out. Waiters are notified straight away." />
      <div className="stats">
        <StatCard icon="🍽️" label="Total items" value={menu.length} />
        <StatCard icon="✅" label="Available" value={menu.length - unavailable} />
        <StatCard icon="⛔" label="Unavailable" value={unavailable} />
      </div>
      <div className="kt-tabs-row">
        <div className="pills" style={{ margin: 0 }}>{cats.map((c) => <button key={c} className={`pill ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
        <input className="kt-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search menu items..." aria-label="Search menu" />
      </div>
      {err && <div className="alert" role="alert">{err}</div>}
      {loading ? <div className="splash">Loading menu...</div> : list.length === 0 ? <Empty text="No items match" /> : (
        <div className="panel"><Table head={['Item', 'Category', 'Station', 'Price', 'Available quantity', 'Status', 'Action']}>
          {list.map((m) => (
            <tr key={m.id}>
              <td>{m.icon} <b>{highlight(m.name)}</b></td><td>{m.cat}</td><td>{STATIONS[m.station] || m.station}</td><td>{inr(m.price)}</td><td><b>{m.stock ?? 0}</b></td>
              <td>{m.available ? <span className="badge b-green">Available</span> : <span className="badge b-red">Unavailable{m.reason ? ` · ${m.reason}` : ''}</span>}</td>
              <td>{m.available ? <button className="btn sm ghost" onClick={() => setOff(m)}>Mark unavailable</button>
                : <button className="btn sm green" onClick={() => set(m, true)}>Mark available</button>}</td>
            </tr>))}
        </Table></div>)}

      {off && (
        <Modal title={`Mark ${off.name} unavailable`} onClose={() => setOff(null)}
          footer={<><button className="btn ghost" onClick={() => setOff(null)}>Cancel</button><button className="btn danger" onClick={() => set(off, false, reason)}>Mark unavailable</button></>}>
          <div className="field"><label>Reason</label><input maxLength={100} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        </Modal>)}
    </>
  );
}
