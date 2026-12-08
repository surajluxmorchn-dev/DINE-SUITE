import './Orders.css';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Modal from '../../components/Modal.jsx';
import { Badge, Empty, PageHeader, StatusBadge } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOrders } from '../../hooks/useOrders.js';
import { api, errorMessage } from '../../services/api.js';
import { clock, elapsed, gstRateLabel, inr, itemExtras, lineGst, orderGst, orderTotal, orderTotalWithGst, where } from '../../utils/format.js';

const STEPS = [['Placed', 'createdAt'], ['Accepted', 'acceptedAt'], ['Preparing', 'startedAt'], ['Ready', 'readyAt'], ['Served', 'servedAt']];
const TABS = [['active', 'Active'], ['ready', 'Ready to serve'], ['draft', 'Drafts'], ['closed', 'Closed today']];
const isLive = (o) => !['draft', 'paid', 'cancelled'].includes(o.status);

function Timeline({ o }) {
  const reached = STEPS.filter(([, k]) => o[k]).length;
  return (
    <div className="steps" aria-label="Order progress">
      {STEPS.map(([label, k], i) => (
        <div key={label} className={`step ${i < reached ? 'done' : ''}`}><i />{label}<small>{o[k] ? clock(o[k]) : ''}</small></div>))}
    </div>
  );
}

export default function WaiterOrders() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const focus = Number(params.get('focus')) || 0;
  const { orders, act } = useOrders();
  const [tab, setTab] = useState('active');
  const [mine, setMine] = useState(false);
  const [bill, setBill] = useState(null);
  const [note, setNote] = useState('');
  const [history, setHistory] = useState({});   // order id -> events
  const [err, setErr] = useState('');

  const base = orders.filter((o) => !mine || o.waiter === user?.username);
  const lists = {
    active: base.filter(isLive),
    ready: base.filter((o) => isLive(o) && o.items.some((i) => i.status === 'ready')),
    draft: orders.filter((o) => o.status === 'draft' && o.waiter === user?.username),
    closed: base.filter((o) => ['paid', 'cancelled'].includes(o.status)),
  };
  const list = [...lists[tab]].reverse();

  const run = async (path, body, method) => {
    setErr('');
    const r = await act(path, body, method);
    if (!r.ok) setErr(errorMessage(r.data));
    return r;
  };
  const showHistory = async (id) => {
    if (history[id]) return setHistory((h) => { const n = { ...h }; delete n[id]; return n; });
    const r = await api(`orders/${id}/`);
    if (r.ok) setHistory((h) => ({ ...h, [id]: r.data.events }));
  };
  const sendBill = async () => {
    const r = await run(`orders/${bill.id}/request-bill/`, { note });
    if (r.ok) { setBill(null); setNote(''); }
  };

  return (
    <>
      <PageHeader title="Orders" subtitle="Follow every order, serve what the kitchen marks ready and ask for the bill">
        {/* <label className="row muted"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /></label> */}
      </PageHeader>
      <div className="pills">{TABS.map(([k, l]) => <button key={k} className={`pill ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}<small>{lists[k].length}</small></button>)}</div>
      {err && <div className="alert" role="alert">{err}</div>}
      {list.length === 0 && <Empty text={tab === 'ready' ? 'Nothing is waiting to be served' : 'No orders here'} />}

      <div className="cards">
        {list.map((o) => {
          const ready = o.items.filter((i) => i.status === 'ready');
          return (
            <div key={o.id} className={`order-card ${o.status} ${o.id === focus ? 'focus' : ''}`}>
              <div className="oc-head">
                <div><b>{where(o)}</b> <small className="muted">#{o.kot} · {o.waiterName}</small></div>
                <div className="row">{o.onHold && <Badge tone="red">on hold</Badge>}{o.billRequested && <Badge tone="amber">bill requested</Badge>}<StatusBadge status={o.status} /></div>
              </div>
              {o.orderType === 'delivery' && <div className="muted">📍 {o.address} · {o.phone}</div>}
              {isLive(o) && <Timeline o={o} />}
              {o.items.map((i) => (
                <div key={i.lineId} className="iline">
                  <div><b>{i.qty} ×</b> {i.name}{itemExtras(i) && <small> {itemExtras(i)}</small>}<small className="iline-gst"> GST {i.gstPct ?? 0}% · {inr(lineGst(i))}</small>{i.note && <div className="inote">📝 {i.note}</div>}</div>
                  <div className="row"><span className={`ist ${i.status}`}>{i.status}</span>
                    {i.status === 'ready' && isLive(o) && <button className="btn sm green" onClick={() => run(`orders/${o.id}/serve/`, { items: [i.lineId] })}>Serve</button>}</div>
                </div>))}
              {o.notes && <div className="inote">🗒️ Kitchen note: {o.notes}</div>}
              <div className="kv"><span>Items subtotal</span><b>{inr(orderTotal(o))}</b></div>
              <div className="kv"><span>GST ({gstRateLabel(o)})</span><b>{inr(orderGst(o))}</b></div>
              <div className="kv total"><span>{o.status === 'draft' ? 'Draft total incl. GST' : `Total incl. GST · ${elapsed(o.createdAt)} ago`}</span><b>{inr(orderTotalWithGst(o))}</b></div>

              <div className="row">
                {isLive(o) && ready.length > 0 && <button className="btn sm green" onClick={() => run(`orders/${o.id}/serve/`, {})}>Serve all ready ({ready.length})</button>}
                {isLive(o) && <button className="btn sm ghost" onClick={() => nav(`/waiter/new-order?order=${o.id}`)}>+ Add items</button>}
                {isLive(o) && !o.billRequested && <button className="btn sm ghost" onClick={() => setBill(o)}>🔔 Request bill</button>}
                {o.status === 'draft' && <>
                  <button className="btn sm" onClick={() => run(`orders/${o.id}/send/`, {})}>Send to kitchen</button>
                  <button className="btn sm ghost" onClick={() => nav(`/waiter/new-order?order=${o.id}`)}>Edit</button>
                  <button className="btn sm ghost" onClick={() => run(`orders/${o.id}/`, undefined, 'DELETE')}>Delete</button></>}
                {o.status !== 'draft' && <button className="btn sm ghost" onClick={() => showHistory(o.id)}>{history[o.id] ? 'Hide history' : 'History'}</button>}
              </div>
              {history[o.id] && <div className="hist">{history[o.id].map((e, i) => <div key={i}><b>{clock(e.at)}</b> {e.action.replace(/_/g, ' ')}{e.detail && ` · ${e.detail}`}<small> by {e.by}</small></div>)}</div>}
            </div>);
        })}
      </div>

      {bill && (
        <Modal title="Request bill" subtitle={`${where(bill)} · ${inr(orderTotalWithGst(bill))} including GST · service charge extra`} onClose={() => setBill(null)}
          footer={<><button className="btn ghost" onClick={() => setBill(null)}>Cancel</button><button className="btn" onClick={sendBill}>Notify cashier</button></>}>
          <div className="kv"><span>Items subtotal</span><b>{inr(orderTotal(bill))}</b></div>
          <div className="kv"><span>GST ({gstRateLabel(bill)})</span><b>{inr(orderGst(bill))}</b></div>
          <div className="kv total"><span>Total including GST</span><b>{inr(orderTotalWithGst(bill))}</b></div>
          <div className="field" style={{ marginTop: 14 }}><label>Note for the cashier (optional)</label>
            <input maxLength={200} value={note} placeholder="e.g. Guest is ready to pay" onChange={(e) => setNote(e.target.value)} /></div>
        </Modal>)}
    </>
  );
}
