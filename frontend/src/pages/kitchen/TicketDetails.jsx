import './kitchen.css';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Modal from '../../components/Modal.jsx';
import { Empty, PageHeader, StatusBadge, Table } from '../../components/ui.jsx';
import { api, errorMessage } from '../../services/api.js';
import { clock, dateTime, itemExtras, STATIONS, where } from '../../utils/format.js';

const TABS = ['Items', 'Notes', 'Guest info', 'Order history'];

export default function TicketDetails() {
  const { id } = useParams();
  const [o, setO] = useState(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState('Items');
  const [dlg, setDlg] = useState('');   // '', hold, cancel
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const r = await api(`orders/${id}/`);
    if (r.ok) setO(r.data); else if (r.status === 404) setMissing(true);
  }, [id]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 6000);
    return () => clearInterval(t);
  }, [load]);

  const post = async (path, body) => {
    setErr('');
    const r = await api(path, { method: 'POST', body });
    if (!r.ok) { setErr(errorMessage(r.data)); return false; }
    await load();
    return true;
  };
  const closeDlg = () => { setDlg(''); setReason(''); setErr(''); };

  if (missing) return <Empty text="Ticket not found" />;
  if (!o) return <div className="splash">Loading ticket...</div>;
  const live = ['new', 'accepted', 'preparing', 'ready'].includes(o.status);

  return (
    <>
      <PageHeader title="Ticket Details" subtitle="Complete order information, customisations and notes.">
        <Link className="btn ghost sm" to="/kitchen" style={{ textDecoration: 'none' }}>← Back to orders</Link>
        <button className="btn sm" onClick={() => window.print()}>🖨️ Print KOT</button>
      </PageHeader>

      <div className="panel">
        <div className="tkt-head">
          <div><h3>KOT #{o.kot} <StatusBadge status={o.status} /> {o.onHold && <span className="badge b-red">on hold</span>}</h3>
            <div className="tkt-sub">{where(o)} · {o.orderType === 'dine_in' ? `${o.guests} guests` : o.orderType.replace('_', ' ')} · Received {dateTime(new Date(o.createdAt).toISOString())}</div></div>
          {live && (
            <div className="row">
              {o.status === 'new' && <button className="btn sm ghost" disabled={o.onHold} onClick={() => post(`orders/${o.id}/status/`, { status: 'accepted' })}>Accept</button>}
              {['new', 'accepted'].includes(o.status) && <button className="btn sm" disabled={o.onHold} onClick={() => post(`orders/${o.id}/status/`, { status: 'preparing' })}>Start preparation</button>}
              {o.status === 'preparing' && <button className="btn sm green" disabled={o.onHold} onClick={() => post(`orders/${o.id}/status/`, { status: 'ready' })}>Mark order ready</button>}
              {o.onHold ? <button className="btn sm ghost" onClick={() => post(`orders/${o.id}/hold/`, { hold: false })}>Resume</button>
                : o.status !== 'ready' && <button className="btn sm ghost" onClick={() => setDlg('hold')}>Put on hold</button>}
              <button className="btn sm danger" onClick={() => setDlg('cancel')}>Cancel order</button>
            </div>)}
        </div>
        {err && !dlg && <div className="alert" role="alert">{err}</div>}
      </div>

      <div className="pills">{TABS.map((t) => <button key={t} className={`pill ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</button>)}</div>

      {tab === 'Items' && (
        <div className="panel"><Table head={['#', 'Item', 'Customisation / notes', 'Station', 'Qty', 'Status', '']}>
          {o.items.map((i, n) => (
            <tr key={i.lineId}>
              <td>{n + 1}</td><td><b>{i.name}</b></td>
              <td>{itemExtras(i)}{i.note && <div className="kt-note">📝 {i.note}</div>}</td>
              <td>{STATIONS[i.station] || i.station}</td><td>{i.qty}</td>
              <td><span className={`ist ${i.status}`}>{i.status}</span></td>
              <td>{live && !o.onHold && i.status === 'pending' && <button className="btn sm" onClick={() => post(`orders/${o.id}/items/${i.lineId}/status/`, { status: 'preparing' })}>Start</button>}
                {live && !o.onHold && i.status === 'preparing' && <button className="btn sm green" onClick={() => post(`orders/${o.id}/items/${i.lineId}/status/`, { status: 'ready' })}>Ready</button>}</td>
            </tr>))}
        </Table>
        <div className="kv total"><span>Total items</span><b>{o.items.reduce((s, i) => s + i.qty, 0)}</b></div></div>)}

      {tab === 'Notes' && (
        <div className="panel">
          {o.notes && <div className="kt-cnote">Customer notes: {o.notes}</div>}
          {o.items.filter((i) => i.note).map((i) => <div key={i.lineId} className="kv"><span>{i.name}</span><b className="kt-note">{i.note}</b></div>)}
          {!o.notes && !o.items.some((i) => i.note) && <Empty text="No notes on this ticket" />}
        </div>)}

      {tab === 'Guest info' && (
        <div className="panel">
          <div className="kv"><span>Service</span><b>{o.orderType.replace('_', ' ')}</b></div>
          <div className="kv"><span>Table</span><b>{where(o)}{o.combinedWith.length ? ` + ${o.combinedWith.map((n) => `T${n}`).join(', ')}` : ''}</b></div>
          <div className="kv"><span>Guests</span><b>{o.guests}</b></div>
          <div className="kv"><span>Customer</span><b>{o.customerName || 'Walk-in'}</b></div>
          {o.phone && <div className="kv"><span>Phone</span><b>{o.phone}</b></div>}
          {o.address && <div className="kv"><span>Address</span><b>{o.address}</b></div>}
          <div className="kv"><span>Waiter</span><b>{o.waiterName}</b></div>
        </div>)}

      {tab === 'Order history' && (
        <div className="panel">{o.events.length === 0 ? <Empty text="No history yet" /> : o.events.map((e, i) => (
          <div key={i} className="kv"><span><b>{clock(e.at)}</b> · {e.action.replace(/_/g, ' ')}{e.detail && ` · ${e.detail}`}</span><span className="muted">{e.by}</span></div>))}</div>)}

      {dlg && (
        <Modal title={dlg === 'hold' ? 'Put order on hold' : 'Cancel order'} subtitle={`KOT #${o.kot} · ${where(o)}`} onClose={closeDlg}
          footer={<><button className="btn ghost" onClick={closeDlg}>Back</button>
            <button className={`btn ${dlg === 'cancel' ? 'danger' : ''}`} onClick={async () => {
              const ok = await post(`orders/${o.id}/${dlg === 'hold' ? 'hold' : 'cancel'}/`, { hold: true, reason });
              if (ok) closeDlg();
            }}>{dlg === 'hold' ? 'Put on hold' : 'Cancel order'}</button></>}>
          <div className="field"><label>Reason{dlg === 'cancel' ? '' : ' (optional)'}</label>
            <input maxLength={200} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={dlg === 'cancel' ? 'Why is this order cancelled? (min 5 characters)' : 'e.g. Waiting for guest'} /></div>
          {err && <div className="alert" role="alert">{err}</div>}
        </Modal>)}

      <div className="kot-print">
        <h2>KOT #{o.kot}</h2>
        <div>{where(o)} · {o.orderType.replace('_', ' ')}</div><div>{dateTime(new Date(o.createdAt).toISOString())}</div><hr />
        {o.items.map((i) => <div key={i.lineId}><b>{i.qty} x {i.name}</b>{itemExtras(i) && ` (${itemExtras(i)})`}{i.note && <div>  NOTE: {i.note}</div>}</div>)}
        <hr />{o.notes && <div>NOTES: {o.notes}</div>}<div>Waiter: {o.waiterName}</div>
      </div>
    </>
  );
}
